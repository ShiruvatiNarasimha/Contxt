import uuid
from enum import StrEnum
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    false,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from muse_api.ids import uuid7
from muse_api.models.base import Base, TimestampMixin, pg_enum, tenant_table


class Identity(TimestampMixin, Base):
    """A person (or bot) in a source system. Linked to a Luno user by verified email
    when there is one; customers and ex-employees stay identities only."""

    __tablename__ = tenant_table("identities")
    __table_args__ = (
        UniqueConstraint("workspace_id", "provider", "external_id", name="uq_identities_source"),
        CheckConstraint("email = lower(email)", name="email_lowercase"),
        Index("ix_identities_user_id", "user_id"),
        Index("ix_identities_workspace_email", "workspace_id", "email"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    connection_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("connections.id", ondelete="CASCADE")
    )
    provider: Mapped[str] = mapped_column(String(40))
    external_id: Mapped[str] = mapped_column(String(200))
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    email: Mapped[str | None] = mapped_column(String(320))
    display_name: Mapped[str] = mapped_column(String(200))
    title: Mapped[str | None] = mapped_column(String(200))
    team: Mapped[str | None] = mapped_column(String(100))
    # People from another company (a customer in a shared channel).
    company: Mapped[str | None] = mapped_column(String(200))
    is_external: Mapped[bool] = mapped_column(server_default=false())
    is_bot: Mapped[bool] = mapped_column(server_default=false())
    attributes: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))


class PrincipalKind(StrEnum):
    identity = "identity"
    group = "group"
    channel = "channel"
    domain = "domain"
    workspace = "workspace"


class Principal(TimestampMixin, Base):
    """Anything a document's ACL can name: a person, a group, a channel, a domain,
    or everyone in the workspace (architecture.md §6.3, §8)."""

    __tablename__ = tenant_table("principals")
    __table_args__ = (
        UniqueConstraint(
            "workspace_id", "provider", "kind", "external_id", name="uq_principals_source"
        ),
        Index("ix_principals_identity_id", "identity_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    connection_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("connections.id", ondelete="CASCADE")
    )
    kind: Mapped[PrincipalKind] = mapped_column(pg_enum(PrincipalKind, "principal_kind"))
    provider: Mapped[str] = mapped_column(String(40))
    external_id: Mapped[str] = mapped_column(String(300))
    display_name: Mapped[str] = mapped_column(String(200))
    # Where the membership comes from, in words ("Slack private channel").
    source: Mapped[str | None] = mapped_column(String(200))
    identity_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("identities.id", ondelete="CASCADE")
    )
    # Shared with people from other companies (Slack Connect, Teams shared channels).
    is_shared: Mapped[bool] = mapped_column(server_default=false())


class PrincipalMember(Base):
    """`member_id` belongs to the group, channel or workspace `group_id`."""

    __tablename__ = tenant_table("principal_members")
    __table_args__ = (Index("ix_principal_members_member_id", "member_id"),)

    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    group_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("principals.id", ondelete="CASCADE"), primary_key=True
    )
    member_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("principals.id", ondelete="CASCADE"), primary_key=True
    )


class PrincipalClosure(Base):
    """Materialized closure: principal `member_id` is, directly or transitively, in
    `group_id` (every principal is also in itself). Rebuilt by `acl.rebuild_closure`
    whenever memberships change; retrieval reads only this."""

    __tablename__ = tenant_table("principal_closure")
    __table_args__ = (Index("ix_principal_closure_group_id", "group_id"),)

    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    member_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("principals.id", ondelete="CASCADE"), primary_key=True
    )
    group_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("principals.id", ondelete="CASCADE"), primary_key=True
    )
