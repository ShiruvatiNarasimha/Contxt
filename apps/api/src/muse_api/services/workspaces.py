"""Workspaces and memberships: create a workspace, find the ones a person belongs to,
list its members."""

import secrets
import unicodedata
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import structlog
from sqlalchemy import case, insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api import tenancy
from muse_api.ids import uuid7
from muse_api.models import (
    Exclusion,
    ExclusionKind,
    MemberRole,
    Membership,
    MemberStatus,
    Region,
    User,
    Workspace,
)
from muse_api.schemas.workspaces import WorkspaceCreate
from muse_api.services import audit, sample

log = structlog.get_logger(__name__)

# Slugs are the first path segment of every product URL (/<slug>/ask), so they must
# never shadow a route of the web app or look like an official page.
RESERVED_SLUGS = frozenset(
    {
        "admin", "api", "app", "apple-icon", "auth", "blog", "callback", "docs", "favicon-ico",
        "help", "icon", "invite", "invites", "login", "logout", "luno", "new", "onboarding",
        "opengraph-image", "pricing", "privacy", "robots-txt", "security", "settings", "signin",
        "signout", "signup", "sitemap-xml", "static", "status", "support", "terms", "www",
    }
)  # fmt: skip

ACTIVE_EVERY = timedelta(minutes=5)


def slugify(name: str) -> str:
    folded = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    out: list[str] = []
    for ch in folded:
        if ch.isalnum():
            out.append(ch)
        elif out and out[-1] != "-":
            out.append("-")
    slug = "".join(out).strip("-")[:32].strip("-")
    return slug or "workspace"


def _slug_candidates(base: str) -> Iterator[str]:
    if base not in RESERVED_SLUGS:
        yield base
    for n in range(2, 20):
        yield f"{base}-{n}"
    while True:
        yield f"{base}-{secrets.token_hex(3)}"


@dataclass(frozen=True)
class WorkspaceAccess:
    workspace: Workspace
    role: MemberRole
    title: str | None

    @property
    def is_admin(self) -> bool:
        return self.role in (MemberRole.owner, MemberRole.admin)


async def create_workspace(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    user_name: str,
    user_email: str,
    data: WorkspaceCreate,
) -> WorkspaceAccess:
    """Create a workspace with the caller as its owner.

    Slugs are unique across all workspaces, which row-level security rightly hides
    from us, so each candidate is tried in a savepoint and the unique constraint decides.
    """
    workspace_id = uuid7()
    tenancy.bind(session, workspace_id=workspace_id, user_id=user_id)
    settings = {"uses": data.uses}
    async with session.begin():
        for slug in _slug_candidates(slugify(data.name)):
            try:
                async with session.begin_nested():
                    await session.execute(
                        insert(Workspace).values(
                            id=workspace_id,
                            slug=slug,
                            name=data.name,
                            region=Region(data.region),
                            size=data.size or None,
                            sample_data=data.sample_data,
                            settings=settings,
                        )
                    )
                break
            except IntegrityError:
                continue
        await session.execute(
            insert(Membership).values(
                workspace_id=workspace_id,
                user_id=user_id,
                role=MemberRole.owner,
                status=MemberStatus.active,
                title=data.title or None,
                last_active_at=datetime.now(UTC),
            )
        )
        exclusions = [
            (e.provider, ExclusionKind(e.kind), e.external_id, e.label)
            for e in data.exclusions or []
        ]
        if data.sample_data:
            if data.exclusions is None:
                exclusions = [(p, k, x, None) for p, k, x in sample.DEFAULT_EXCLUSIONS]
            await sample.seed(
                session,
                workspace_id=workspace_id,
                workspace_name=data.name,
                owner_id=user_id,
                owner_name=user_name,
                owner_email=user_email,
            )
        for provider, kind, external_id, label in exclusions:
            session.add(
                Exclusion(
                    workspace_id=workspace_id,
                    provider=provider,
                    kind=kind,
                    external_id=external_id,
                    label=label or external_id,
                    created_by=user_id,
                )
            )
        workspace = (
            await session.execute(select(Workspace).where(Workspace.id == workspace_id))
        ).scalar_one()
    log.info("workspace.created", workspace_id=str(workspace_id), sample=data.sample_data)
    return WorkspaceAccess(workspace=workspace, role=MemberRole.owner, title=data.title or None)


async def list_for_user(session: AsyncSession, user_id: uuid.UUID) -> list[WorkspaceAccess]:
    tenancy.bind(session, workspace_id=None, user_id=user_id)
    async with session.begin():
        rows = (
            await session.execute(
                select(Workspace, Membership.role, Membership.title)
                .join(Membership, Membership.workspace_id == Workspace.id)
                .where(
                    Membership.user_id == user_id,
                    Membership.status == MemberStatus.active,
                    Workspace.deleted_at.is_(None),
                )
                .order_by(Workspace.created_at)
            )
        ).all()
    return [WorkspaceAccess(workspace=w, role=role, title=title) for w, role, title in rows]


async def access(session: AsyncSession, *, slug: str, user_id: uuid.UUID) -> WorkspaceAccess | None:
    """The caller's access to the workspace at `slug`, or None if they aren't a member.

    Leaves the session bound to that workspace when access is granted.
    """
    tenancy.bind(session, workspace_id=None, user_id=user_id)
    now = datetime.now(UTC)
    async with session.begin():
        row = (
            await session.execute(
                select(Workspace, Membership)
                .join(Membership, Membership.workspace_id == Workspace.id)
                .where(
                    Workspace.slug == slug.lower(),
                    Workspace.deleted_at.is_(None),
                    Membership.user_id == user_id,
                    Membership.status == MemberStatus.active,
                )
            )
        ).one_or_none()
    if row is None:
        return None
    workspace, membership = row
    tenancy.bind(session, workspace_id=workspace.id, user_id=user_id)
    if membership.last_active_at is None or now - membership.last_active_at >= ACTIVE_EVERY:
        async with session.begin():
            await session.execute(
                update(Membership)
                .where(Membership.workspace_id == workspace.id, Membership.user_id == user_id)
                .values(last_active_at=now)
            )
    return WorkspaceAccess(workspace=workspace, role=membership.role, title=membership.title)


@dataclass(frozen=True)
class Member:
    user: User
    membership: Membership


async def list_members(session: AsyncSession) -> list[Member]:
    """Members of the workspace the session is bound to: owners first, then by name."""
    rank = case(
        (Membership.role == MemberRole.owner, 0),
        (Membership.role == MemberRole.admin, 1),
        else_=2,
    )
    async with session.begin():
        rows = (
            await session.execute(
                select(User, Membership)
                .join(Membership, Membership.user_id == User.id)
                .where(Membership.status != MemberStatus.removed)
                .order_by(rank, User.name)
            )
        ).all()
    return [Member(user=u, membership=m) for u, m in rows]


async def get_user(session: AsyncSession, user_id: uuid.UUID) -> User:
    async with session.begin():
        user: User = (await session.execute(select(User).where(User.id == user_id))).scalar_one()
    return user


async def update_workspace(
    session: AsyncSession,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    user_name: str,
    name: str | None = None,
    size: str | None = None,
    onboarded: bool = False,
) -> WorkspaceAccess:
    """Rename the workspace, change its size, or mark setup finished. The address
    (slug) never changes: links people shared keep working."""
    values: dict[str, object] = {}
    if name is not None and name != access.workspace.name:
        values["name"] = name
    if size is not None:
        values["size"] = size
    if onboarded and access.workspace.onboarded_at is None:
        values["onboarded_at"] = datetime.now(UTC)
    if not values:
        return access
    async with session.begin():
        workspace = (
            await session.execute(
                update(Workspace)
                .where(Workspace.id == access.workspace.id)
                .values(**values)
                .returning(Workspace)
            )
        ).scalar_one()
        if "name" in values:
            audit.add(
                session,
                workspace_id=workspace.id,
                actor=audit.Actor.user(user_id, user_name),
                action="renamed",
                category="admin",
                target=("workspace", str(workspace.id), workspace.name),
                detail=f"Was {access.workspace.name}",
            )
    return WorkspaceAccess(workspace=workspace, role=access.role, title=access.title)
