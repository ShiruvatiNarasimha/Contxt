"""The permission graph: identities, principals, memberships and their closure
(architecture.md §6.3, §8).

Connectors report *who exists and who is in what*; this module stores it and keeps
the materialized closure (`principal_closure`) exact. Retrieval never walks the
graph: it asks the closure which principals a reader "is", then filters with one
array-overlap predicate.

All functions run inside the workspace the session is bound to.
"""

import uuid
from dataclasses import dataclass

import structlog
from sqlalchemy import delete, func, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.connectors.base import Directory, IdentityRef, PrincipalRef
from muse_api.models import (
    Identity,
    Membership,
    MemberStatus,
    Principal,
    PrincipalClosure,
    PrincipalKind,
    PrincipalMember,
    User,
)

log = structlog.get_logger(__name__)


@dataclass(frozen=True)
class DirectoryResult:
    identities: dict[IdentityRef, uuid.UUID]
    principals: dict[PrincipalRef, uuid.UUID]
    memberships_added: int
    memberships_removed: int

    @property
    def changed(self) -> bool:
        return bool(self.memberships_added or self.memberships_removed)


def identity_principal(ref: IdentityRef) -> PrincipalRef:
    return PrincipalRef(PrincipalKind.identity, ref.provider, ref.external_id)


async def upsert_directory(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    connection_id: uuid.UUID | None,
    directory: Directory,
) -> DirectoryResult:
    """Store identities, principals and memberships. Idempotent.

    Memberships are replaced per group: a group the directory mentions ends up with
    exactly the members listed; groups it doesn't mention are left alone. Stub
    identities (known only by id so far) are created if missing and never overwrite
    what is already known.
    """
    identities: dict[IdentityRef, uuid.UUID] = {}
    for spec in directory.identities:
        values = {
            "workspace_id": workspace_id,
            "connection_id": connection_id,
            "provider": spec.ref.provider,
            "external_id": spec.ref.external_id,
            "email": spec.email.lower() if spec.email else None,
            "display_name": spec.display_name,
            "title": spec.title,
            "team": spec.team,
            "company": spec.company,
            "is_external": spec.is_external,
            "is_bot": spec.is_bot,
            "attributes": spec.attributes,
        }
        ins = insert(Identity).values(**values)
        if spec.stub:
            found = (
                await session.execute(
                    ins.on_conflict_do_nothing(constraint="uq_identities_source").returning(
                        Identity.id
                    )
                )
            ).scalar_one_or_none()
            identities[spec.ref] = (
                found
                or (
                    await session.execute(
                        select(Identity.id).where(
                            Identity.provider == spec.ref.provider,
                            Identity.external_id == spec.ref.external_id,
                        )
                    )
                ).scalar_one()
            )
            continue
        upsert = ins.on_conflict_do_update(
            constraint="uq_identities_source",
            set_={k: ins.excluded[k] for k in values if k != "workspace_id"},
        ).returning(Identity.id)
        identities[spec.ref] = (await session.execute(upsert)).scalar_one()

    principals: dict[PrincipalRef, uuid.UUID] = {}
    specs = [
        (identity_principal(s.ref), s.display_name, None, False, identities[s.ref], s.stub)
        for s in directory.identities
    ] + [(p.ref, p.display_name, p.source, p.is_shared, None, False) for p in directory.principals]
    for ref, name, source, shared, identity_id, stub in specs:
        values = {
            "workspace_id": workspace_id,
            "connection_id": connection_id,
            "kind": ref.kind,
            "provider": ref.provider,
            "external_id": ref.external_id,
            "display_name": name,
            "source": source,
            "is_shared": shared,
            "identity_id": identity_id,
        }
        p_ins = insert(Principal).values(**values)
        if stub:
            found = (
                await session.execute(
                    p_ins.on_conflict_do_nothing(constraint="uq_principals_source").returning(
                        Principal.id
                    )
                )
            ).scalar_one_or_none()
            principals[ref] = (
                found
                or (
                    await session.execute(
                        select(Principal.id).where(
                            Principal.kind == ref.kind,
                            Principal.provider == ref.provider,
                            Principal.external_id == ref.external_id,
                        )
                    )
                ).scalar_one()
            )
            continue
        refreshed = ("display_name", "source", "is_shared", "identity_id")
        p_upsert = p_ins.on_conflict_do_update(
            constraint="uq_principals_source",
            set_={k: p_ins.excluded[k] for k in refreshed},
        ).returning(Principal.id)
        principals[ref] = (await session.execute(p_upsert)).scalar_one()

    missing = {ref for pair in directory.memberships for ref in pair if ref not in principals}
    if missing:
        rows = await session.execute(
            select(Principal.id, Principal.kind, Principal.provider, Principal.external_id)
        )
        known = {PrincipalRef(k, p, e): i for i, k, p, e in rows}
        for ref in missing:
            if ref in known:
                principals[ref] = known[ref]

    desired: dict[uuid.UUID, set[uuid.UUID]] = {}
    for group, member in directory.memberships:
        if group not in principals or member not in principals:
            # Narrow, never widen: a membership we can't place grants nothing.
            log.warning("permissions.unknown_membership", kind=group.kind.value)
            continue
        desired.setdefault(principals[group], set()).add(principals[member])

    added = removed = 0
    for group_id, members in desired.items():
        current = set(
            (
                await session.execute(
                    select(PrincipalMember.member_id).where(PrincipalMember.group_id == group_id)
                )
            ).scalars()
        )
        gone = current - members
        new = members - current
        if gone:
            await session.execute(
                delete(PrincipalMember).where(
                    PrincipalMember.group_id == group_id, PrincipalMember.member_id.in_(gone)
                )
            )
        if new:
            await session.execute(
                insert(PrincipalMember).values(
                    [
                        {"workspace_id": workspace_id, "group_id": group_id, "member_id": m}
                        for m in new
                    ]
                )
            )
        added += len(new)
        removed += len(gone)

    return DirectoryResult(identities, principals, added, removed)


# Row-level security already confines both tables to the bound workspace; the
# explicit filters keep the query correct even without it (defence in depth).
_CLOSURE = text(
    """
    INSERT INTO principal_closure (workspace_id, member_id, group_id)
    WITH RECURSIVE reach(member_id, group_id) AS (
        SELECT id, id FROM principals WHERE workspace_id = :workspace_id
        UNION
        SELECT reach.member_id, pm.group_id
        FROM reach
        JOIN principal_members pm
          ON pm.member_id = reach.group_id AND pm.workspace_id = :workspace_id
    )
    SELECT :workspace_id, member_id, group_id FROM reach
    """
)


async def rebuild_closure(session: AsyncSession, *, workspace_id: uuid.UUID) -> int:
    """Recompute which groups every principal belongs to, transitively.

    Runs in the caller's transaction, so readers see either the old closure or the
    new one, never a half-built one. Revocation takes effect when this commits.
    """
    await session.execute(
        delete(PrincipalClosure).where(PrincipalClosure.workspace_id == workspace_id)
    )
    await session.execute(_CLOSURE, {"workspace_id": workspace_id})
    count: int = (
        await session.execute(
            select(func.count())
            .select_from(PrincipalClosure)
            .where(PrincipalClosure.workspace_id == workspace_id)
        )
    ).scalar_one()
    log.info("permissions.closure_rebuilt", rows=count)
    return count


async def link_identities(session: AsyncSession) -> int:
    """Link unlinked identities to workspace members with the same verified email."""
    members = (
        select(User.id, User.email)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.status == MemberStatus.active, User.email_verified.is_(True))
        .subquery()
    )
    result = await session.execute(
        update(Identity)
        .where(
            Identity.user_id.is_(None),
            Identity.email.is_not(None),
            Identity.email == members.c.email,
        )
        .values(user_id=members.c.id)
        .returning(Identity.id)
    )
    linked = len(result.all())
    if linked:
        log.info("permissions.identities_linked", count=linked)
    return linked
