import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, false, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from muse_api.ids import uuid7
from muse_api.models.base import Base, TimestampMixin, pg_enum, tenant_table


class Region(StrEnum):
    us = "us"
    eu = "eu"


class MemberRole(StrEnum):
    owner = "owner"
    admin = "admin"
    member = "member"


class MemberStatus(StrEnum):
    active = "active"
    invited = "invited"
    removed = "removed"


class Workspace(TimestampMixin, Base):
    """A company's Luno. Visible to its members only (row-level security).

    `sample_data` workspaces run on the synthetic Halcyon company instead of real
    tools: connecting a tool loads its sample content through the same pipeline.
    """

    __tablename__ = "workspaces"
    __table_args__ = (CheckConstraint(r"slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'", name="slug_format"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    slug: Mapped[str] = mapped_column(String(48), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    region: Mapped[Region] = mapped_column(pg_enum(Region, "region"))
    size: Mapped[str | None] = mapped_column(String(20))
    plan: Mapped[str] = mapped_column(String(20), server_default="trial")
    sample_data: Mapped[bool] = mapped_column(server_default=false())
    workos_organization_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    settings: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    onboarded_at: Mapped[datetime | None]
    deleted_at: Mapped[datetime | None]


class Membership(TimestampMixin, Base):
    __tablename__ = tenant_table("memberships")
    __table_args__ = (Index("ix_memberships_user_id", "user_id"),)

    workspace_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    role: Mapped[MemberRole] = mapped_column(pg_enum(MemberRole, "member_role"))
    status: Mapped[MemberStatus] = mapped_column(
        pg_enum(MemberStatus, "member_status"), server_default=MemberStatus.active.value
    )
    # What they do at the company ("COO"), as they told us.
    title: Mapped[str | None] = mapped_column(String(80))
    last_active_at: Mapped[datetime | None]


class Invitation(TimestampMixin, Base):
    """An invitation to join a workspace. Accepted automatically when someone signs in
    with this (verified) address. Role and address never change: revoke and re-invite."""

    __tablename__ = tenant_table("invitations")
    __table_args__ = (
        CheckConstraint("email = lower(email)", name="email_lowercase"),
        CheckConstraint("role <> 'owner'", name="not_owner"),
        # One pending invitation per address and workspace.
        Index(
            "uq_invitations_pending",
            "workspace_id",
            "email",
            unique=True,
            postgresql_where=text("accepted_at IS NULL AND revoked_at IS NULL"),
        ),
        Index("ix_invitations_email", "email"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    email: Mapped[str] = mapped_column(String(320))
    role: Mapped[MemberRole] = mapped_column(pg_enum(MemberRole, "member_role"))
    invited_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    expires_at: Mapped[datetime]
    accepted_at: Mapped[datetime | None]
    revoked_at: Mapped[datetime | None]
