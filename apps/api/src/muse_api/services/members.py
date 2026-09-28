"""Members and invitations: invite people by email, accept invitations at sign-in,
change roles.

An invitation is accepted when someone signs in with the invited address *and* their
identity provider verified it. The invitation fixes the role; the person who
accepts it can't change it (only lifecycle columns are writable, see the migration).
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import structlog
from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api import tenancy
from muse_api.mail import Mail, Mailer, MailError
from muse_api.models import Invitation, MemberRole, Membership, MemberStatus, User, Workspace
from muse_api.permissions.graph import link_identities
from muse_api.services.workspaces import Member, WorkspaceAccess

log = structlog.get_logger(__name__)

INVITATION_TTL = timedelta(days=14)


def _now() -> datetime:
    return datetime.now(UTC)


# ── Invitations ──────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class InviteResult:
    invited: list[Invitation]
    already_members: list[str]
    already_invited: list[str]


async def invite(
    session: AsyncSession,
    access: WorkspaceAccess,
    *,
    inviter_id: uuid.UUID,
    emails: list[str],
    role: MemberRole,
) -> InviteResult:
    """Invite addresses to the workspace the session is bound to. Idempotent per
    address: existing members and pending invitations are reported, not duplicated."""
    if role == MemberRole.owner:
        raise HTTPException(400, "Invite people as members or admins.")
    wanted = sorted({e.strip().lower() for e in emails if e.strip()})
    workspace_id = access.workspace.id
    async with session.begin():
        members = set(
            (
                await session.execute(
                    select(User.email)
                    .join(Membership, Membership.user_id == User.id)
                    .where(User.email.in_(wanted), Membership.status == MemberStatus.active)
                )
            ).scalars()
        )
        pending = set(
            (
                await session.execute(
                    select(Invitation.email).where(
                        Invitation.email.in_(wanted),
                        Invitation.accepted_at.is_(None),
                        Invitation.revoked_at.is_(None),
                        Invitation.expires_at > _now(),
                    )
                )
            ).scalars()
        )
        # An expired invitation still holds the "pending" unique slot; retire it.
        await session.execute(
            update(Invitation)
            .where(
                Invitation.email.in_(wanted),
                Invitation.accepted_at.is_(None),
                Invitation.revoked_at.is_(None),
                Invitation.expires_at <= _now(),
            )
            .values(revoked_at=_now())
        )
        fresh = [e for e in wanted if e not in members and e not in pending]
        invited: list[Invitation] = []
        for email in fresh:
            invitation = Invitation(
                workspace_id=workspace_id,
                email=email,
                role=role,
                invited_by=inviter_id,
                expires_at=_now() + INVITATION_TTL,
            )
            session.add(invitation)
            invited.append(invitation)
    log.info("members.invited", count=len(invited), role=role.value)
    return InviteResult(
        invited=invited, already_members=sorted(members), already_invited=sorted(pending)
    )


async def send_invitation_emails(
    mailer: Mailer,
    *,
    invitations: list[Invitation],
    workspace: Workspace,
    inviter_name: str,
    web_url: str,
) -> int:
    """Email each invitee. Failures are logged, not raised: the invitation stands and
    works the moment they sign in with that address."""
    sent = 0
    link = f"{web_url.rstrip('/')}/signup"
    for invitation in invitations:
        text = (
            f"{inviter_name} invited you to {workspace.name} on Luno.\n\n"
            "Luno is your company's shared memory: ask a question and get an answer "
            "with its sources, drawn only from what you can already open.\n\n"
            f"Sign in with this address ({invitation.email}) to join:\n{link}\n\n"
            f"The invitation expires on {invitation.expires_at:%b %d, %Y}."
        )
        html = (
            f"<p>{_escape(inviter_name)} invited you to <strong>{_escape(workspace.name)}"
            "</strong> on Luno.</p><p>Luno is your company’s shared memory: ask a question "
            "and get an answer with its sources, drawn only from what you can already "
            f'open.</p><p><a href="{link}">Join {_escape(workspace.name)}</a> — sign in with '
            f"{_escape(invitation.email)}.</p><p>The invitation expires on "
            f"{invitation.expires_at:%b %d, %Y}.</p>"
        )
        try:
            await mailer.send(
                Mail(
                    to=invitation.email,
                    subject=f"{inviter_name} invited you to {workspace.name} on Luno",
                    text=text,
                    html=html,
                    idempotency_key=f"invitation-{invitation.id}",
                )
            )
            sent += 1
        except MailError:
            log.warning("members.invitation_email_failed", invitation_id=str(invitation.id))
    return sent


def _escape(value: str) -> str:
    return (
        value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")
    )


async def list_invitations(session: AsyncSession) -> list[Invitation]:
    async with session.begin():
        rows = (
            await session.execute(
                select(Invitation)
                .where(
                    Invitation.accepted_at.is_(None),
                    Invitation.revoked_at.is_(None),
                    Invitation.expires_at > _now(),
                )
                .order_by(Invitation.created_at.desc())
            )
        ).scalars()
        return list(rows)


async def revoke_invitation(session: AsyncSession, invitation_id: uuid.UUID) -> None:
    async with session.begin():
        revoked = (
            await session.execute(
                update(Invitation)
                .where(
                    Invitation.id == invitation_id,
                    Invitation.accepted_at.is_(None),
                    Invitation.revoked_at.is_(None),
                )
                .values(revoked_at=_now())
                .returning(Invitation.id)
            )
        ).scalar_one_or_none()
    if revoked is None:
        raise HTTPException(404, "That invitation isn’t pending.")


async def accept_pending(session: AsyncSession, *, user_id: uuid.UUID) -> list[uuid.UUID]:
    """Join every workspace this person's verified address was invited to.

    Relies on the session's verified-email binding: without it (an unverified
    address) row-level security shows no invitations and nothing happens.
    """
    now = _now()
    async with session.begin():
        pending = list(
            (
                await session.execute(
                    select(Invitation).where(
                        Invitation.accepted_at.is_(None),
                        Invitation.revoked_at.is_(None),
                        Invitation.expires_at > now,
                    )
                )
            ).scalars()
        )
    joined: list[uuid.UUID] = []
    for invitation in pending:
        tenancy.bind(session, workspace_id=invitation.workspace_id, user_id=user_id)
        async with session.begin():
            stmt = (
                insert(Membership)
                .values(
                    workspace_id=invitation.workspace_id,
                    user_id=user_id,
                    role=invitation.role,
                    status=MemberStatus.active,
                )
                .on_conflict_do_update(
                    index_elements=[Membership.workspace_id, Membership.user_id],
                    set_={"status": MemberStatus.active, "role": invitation.role},
                    # Someone who is already a member keeps the role they have.
                    where=Membership.status != MemberStatus.active,
                )
            )
            await session.execute(stmt)
            await session.execute(
                update(Invitation).where(Invitation.id == invitation.id).values(accepted_at=now)
            )
            # Their seat in the connected tools (same verified email) becomes theirs
            # now, not at the next sync: what they can open is known from day one.
            await link_identities(session)
        joined.append(invitation.workspace_id)
    tenancy.bind(session, workspace_id=None, user_id=user_id)
    if joined:
        log.info("members.invitations_accepted", count=len(joined))
    return joined


# ── Roles ────────────────────────────────────────────────────────────────────


async def set_role(session: AsyncSession, *, user_id: uuid.UUID, role: MemberRole) -> Member:
    """Change a member's role in the bound workspace. Owners are changed by an
    ownership transfer, never here."""
    if role == MemberRole.owner:
        raise HTTPException(400, "Ownership can’t be granted here.")
    async with session.begin():
        row = (
            await session.execute(
                select(User, Membership)
                .join(Membership, Membership.user_id == User.id)
                .where(User.id == user_id, Membership.status != MemberStatus.removed)
            )
        ).one_or_none()
        if row is None:
            raise HTTPException(404, "That person isn’t a member of this workspace.")
        user, membership = row
        if membership.role == MemberRole.owner:
            raise HTTPException(400, "The owner’s role can’t be changed.")
        membership.role = role
    return Member(user=user, membership=membership)


async def active_member_count(session: AsyncSession) -> int:
    async with session.begin():
        return int(
            (
                await session.execute(
                    select(func.count())
                    .select_from(Membership)
                    .where(Membership.status == MemberStatus.active)
                )
            ).scalar_one()
        )
