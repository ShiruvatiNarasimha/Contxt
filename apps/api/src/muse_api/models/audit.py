import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from muse_api.ids import uuid7
from muse_api.models.base import Base, pg_enum, tenant_table


class ActorType(StrEnum):
    user = "user"
    luno = "luno"
    rule = "rule"
    system = "system"


class AuditCategory(StrEnum):
    action = "action"
    access = "access"
    connection = "connection"
    policy = "policy"
    knowledge = "knowledge"
    security = "security"
    admin = "admin"


class AuditEvent(Base):
    """Who did what, when, to what (architecture.md §6.6). Append-only: the runtime
    role can insert and read, never update or delete. Ids, names and counts only —
    never message bodies or document text."""

    __tablename__ = tenant_table("audit_log")
    __table_args__ = (
        Index("ix_audit_log_workspace_created", "workspace_id", text("created_at DESC")),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    actor_type: Mapped[ActorType] = mapped_column(pg_enum(ActorType, "audit_actor_type"))
    actor_id: Mapped[uuid.UUID | None]
    # Kept as it was at the time, so the log still reads right after someone leaves.
    actor_name: Mapped[str] = mapped_column(String(200))
    action: Mapped[str] = mapped_column(String(60))
    category: Mapped[AuditCategory] = mapped_column(pg_enum(AuditCategory, "audit_category"))
    target_type: Mapped[str] = mapped_column(String(40))
    target_id: Mapped[str | None] = mapped_column(String(200))
    target_label: Mapped[str] = mapped_column(String(300))
    detail: Mapped[str | None] = mapped_column(String(500))
    attributes: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    ip: Mapped[str | None] = mapped_column(String(64))
