"""The audit log: who did what, when, to what. Append-only (the runtime role cannot
update or delete rows). Names, ids and counts — never message bodies."""

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.models import ActorType, AuditCategory, AuditEvent


@dataclass(frozen=True)
class Actor:
    type: ActorType
    id: uuid.UUID | None
    name: str

    @classmethod
    def user(cls, user_id: uuid.UUID, name: str) -> "Actor":
        return cls(ActorType.user, user_id, name)

    @classmethod
    def luno(cls) -> "Actor":
        return cls(ActorType.luno, None, "Luno")

    @classmethod
    def rule(cls, name: str) -> "Actor":
        return cls(ActorType.rule, None, name)


def add(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    actor: Actor,
    action: str,
    category: AuditCategory | str,
    target: tuple[str, str | None, str],
    detail: str | None = None,
    attributes: dict[str, Any] | None = None,
    ip: str | None = None,
) -> AuditEvent:
    """Add an audit event to the caller's transaction (it commits with the change)."""
    target_type, target_id, target_label = target
    event = AuditEvent(
        workspace_id=workspace_id,
        actor_type=actor.type,
        actor_id=actor.id,
        actor_name=actor.name[:200],
        action=action[:60],
        category=AuditCategory(category),
        target_type=target_type[:40],
        target_id=target_id[:200] if target_id else None,
        target_label=target_label[:300],
        detail=detail[:500] if detail else None,
        attributes=attributes or {},
        ip=ip,
    )
    session.add(event)
    return event


async def record(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    actor: Actor,
    action: str,
    category: AuditCategory | str,
    target: tuple[str, str | None, str],
    detail: str | None = None,
    attributes: dict[str, Any] | None = None,
    ip: str | None = None,
) -> None:
    """Record an event in its own transaction."""
    async with session.begin():
        add(
            session,
            workspace_id=workspace_id,
            actor=actor,
            action=action,
            category=category,
            target=target,
            detail=detail,
            attributes=attributes,
            ip=ip,
        )


def query(
    *,
    category: AuditCategory | None = None,
    before: datetime | None = None,
    after: datetime | None = None,
    limit: int = 100,
) -> Select[AuditEvent]:
    stmt = select(AuditEvent).order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
    if category:
        stmt = stmt.where(AuditEvent.category == category)
    if before:
        stmt = stmt.where(AuditEvent.created_at < before)
    if after:
        stmt = stmt.where(AuditEvent.created_at >= after)
    return stmt.limit(limit)
