"""What Luno never reads: channels, folders, labels, people and domains an admin left
out. An exclusion applies before anything is fetched — the next sync start skips it
and deletes whatever was read from it before (services/sync.py).

`add` and `remove` run in the caller's transaction; `exclude` and `include` are the
same in their own.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.models import Exclusion, ExclusionKind, User
from muse_api.services import audit
from muse_api.services.workspaces import WorkspaceAccess

EXCLUDED = "Nothing from it is read, and anything already read is deleted"
INCLUDED = "Luno reads it again"

AuditTarget = tuple[str, str | None, str]


@dataclass(frozen=True)
class ExclusionView:
    id: uuid.UUID
    provider: str
    kind: ExclusionKind
    external_id: str
    label: str
    created_by: str | None
    created_at: datetime


async def list_exclusions(session: AsyncSession) -> list[ExclusionView]:
    async with session.begin():
        rows = (
            await session.execute(
                select(Exclusion, User.name)
                .outerjoin(User, User.id == Exclusion.created_by)
                .order_by(Exclusion.created_at)
            )
        ).all()
    return [_view(e, name) for e, name in rows]


def _view(e: Exclusion, created_by: str | None) -> ExclusionView:
    return ExclusionView(
        id=e.id,
        provider=e.provider,
        kind=e.kind,
        external_id=e.external_id,
        label=e.label,
        created_by=created_by,
        created_at=e.created_at,
    )


async def add(
    session: AsyncSession,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    user_name: str,
    provider: str,
    kind: ExclusionKind,
    external_id: str,
    label: str,
    audit_target: AuditTarget | None = None,
) -> ExclusionView:
    """Exclude a target (in the caller's transaction). Excluding one that is excluded
    already changes nothing."""
    existing = (
        await session.execute(
            select(Exclusion, User.name)
            .outerjoin(User, User.id == Exclusion.created_by)
            .where(
                Exclusion.provider == provider,
                Exclusion.kind == kind,
                Exclusion.external_id == external_id,
            )
        )
    ).one_or_none()
    if existing is not None:
        exclusion, created_by = existing
        return _view(exclusion, created_by)
    exclusion = Exclusion(
        workspace_id=access.workspace.id,
        provider=provider,
        kind=kind,
        external_id=external_id,
        label=label,
        created_by=user_id,
    )
    session.add(exclusion)
    await session.flush()
    audit.add(
        session,
        workspace_id=access.workspace.id,
        actor=audit.Actor.user(user_id, user_name),
        action="excluded",
        category="access",
        target=audit_target or ("exclusion", external_id, f"{label} from Luno"),
        detail=EXCLUDED,
    )
    return _view(exclusion, user_name)


async def remove(
    session: AsyncSession,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    user_name: str,
    exclusion_id: uuid.UUID | None = None,
    target: tuple[str, ExclusionKind, str] | None = None,
    audit_target: AuditTarget | None = None,
) -> Exclusion | None:
    """Read a target again (in the caller's transaction), by id or by (provider,
    kind, external id). Returns what was removed, or None if nothing was."""
    stmt = delete(Exclusion).returning(Exclusion)
    if exclusion_id is not None:
        stmt = stmt.where(Exclusion.id == exclusion_id)
    elif target is not None:
        provider, kind, external_id = target
        stmt = stmt.where(
            Exclusion.provider == provider,
            Exclusion.kind == kind,
            Exclusion.external_id == external_id,
        )
    else:
        raise ValueError("Say which exclusion to remove.")
    removed = (await session.execute(stmt)).scalar_one_or_none()
    if removed is not None:
        audit.add(
            session,
            workspace_id=access.workspace.id,
            actor=audit.Actor.user(user_id, user_name),
            action="included",
            category="access",
            target=audit_target
            or ("exclusion", removed.external_id, f"{removed.label} in Luno again"),
            detail=INCLUDED,
        )
    return removed


async def exclude(
    session: AsyncSession,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    user_name: str,
    provider: str,
    kind: ExclusionKind,
    external_id: str,
    label: str,
) -> ExclusionView:
    async with session.begin():
        return await add(
            session,
            access,
            user_id=user_id,
            user_name=user_name,
            provider=provider,
            kind=kind,
            external_id=external_id,
            label=label,
        )


async def include(
    session: AsyncSession,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    user_name: str,
    exclusion_id: uuid.UUID,
) -> Exclusion | None:
    async with session.begin():
        return await remove(
            session, access, user_id=user_id, user_name=user_name, exclusion_id=exclusion_id
        )
