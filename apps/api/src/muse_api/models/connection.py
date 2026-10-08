import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import (
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    LargeBinary,
    String,
    UniqueConstraint,
    false,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from muse_api.ids import uuid7
from muse_api.models.base import Base, TimestampMixin, global_table, pg_enum, tenant_table


class ConnectionStatus(StrEnum):
    connecting = "connecting"
    active = "active"
    paused = "paused"
    error = "error"
    revoked = "revoked"


class ConnectionMode(StrEnum):
    # The real provider, over OAuth.
    live = "live"
    # The synthetic Halcyon company (sample workspaces only).
    sample = "sample"


class Secret(TimestampMixin, Base):
    """An encrypted credential (OAuth tokens). Envelope encryption: the data key is
    itself encrypted with a key-encryption key (local or KMS); both are bound to the
    workspace, so a row copied into another workspace cannot be decrypted."""

    __tablename__ = tenant_table("secrets")

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    purpose: Mapped[str] = mapped_column(String(80))
    ciphertext: Mapped[bytes] = mapped_column(LargeBinary)
    encrypted_dek: Mapped[bytes] = mapped_column(LargeBinary)
    key_id: Mapped[str] = mapped_column(String(300))
    rotated_at: Mapped[datetime | None]


class Connection(TimestampMixin, Base):
    """One tool connected to a workspace. Workspace-wide (a Slack install) when
    `owner_user_id` is null; personal (someone's Gmail) otherwise."""

    __tablename__ = tenant_table("connections")
    __table_args__ = (
        UniqueConstraint(
            "workspace_id",
            "provider",
            "owner_user_id",
            name="uq_connections_workspace_provider_owner",
            postgresql_nulls_not_distinct=True,
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    provider: Mapped[str] = mapped_column(String(40))
    mode: Mapped[ConnectionMode] = mapped_column(pg_enum(ConnectionMode, "connection_mode"))
    status: Mapped[ConnectionStatus] = mapped_column(pg_enum(ConnectionStatus, "connection_status"))
    owner_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    installed_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    secret_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("secrets.id", ondelete="SET NULL")
    )
    scopes: Mapped[list[str]] = mapped_column(
        ARRAY(String(200)), server_default=text("'{}'::varchar[]")
    )
    # The account on the provider's side ("T012AB3C4" for a Slack team).
    external_account_id: Mapped[str | None] = mapped_column(String(200))
    external_account_name: Mapped[str | None] = mapped_column(String(200))
    settings: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    connected_at: Mapped[datetime | None]
    last_synced_at: Mapped[datetime | None]
    last_error: Mapped[str | None] = mapped_column(String(500))
    revoked_at: Mapped[datetime | None]


class SyncStatus(StrEnum):
    pending = "pending"
    running = "running"
    idle = "idle"
    error = "error"
    excluded = "excluded"


class ExclusionKind(StrEnum):
    channel = "channel"
    folder = "folder"
    label = "label"
    person = "person"
    domain = "domain"


class SyncState(TimestampMixin, Base):
    """Where one stream of a connection is: its cursor, whether the backfill is done.

    A stream is one independently paginated feed ("slack:channel:C0123", "gmail").
    The cursor is saved in the same transaction as the page it came with, so a
    restarted job resumes exactly where the last committed page ended.
    """

    __tablename__ = tenant_table("sync_states")
    __table_args__ = (
        ForeignKeyConstraint(
            ["connection_id"],
            ["connections.id"],
            name="fk_sync_states_connection_id_connections",
            ondelete="CASCADE",
        ),
    )

    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    connection_id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    stream: Mapped[str] = mapped_column(String(300), primary_key=True)
    label: Mapped[str] = mapped_column(String(200))
    detail: Mapped[str | None] = mapped_column(String(200))
    status: Mapped[SyncStatus] = mapped_column(
        pg_enum(SyncStatus, "sync_status"), server_default=SyncStatus.pending.value
    )
    cursor: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    backfill_done: Mapped[bool] = mapped_column(server_default=false())
    documents: Mapped[int] = mapped_column(server_default=text("0"))
    last_run_at: Mapped[datetime | None]
    last_error: Mapped[str | None] = mapped_column(String(500))
    # What excluding this stream on its own means (a channel, a folder), if it can be.
    exclusion_kind: Mapped[ExclusionKind | None] = mapped_column(
        pg_enum(ExclusionKind, "exclusion_kind")
    )
    exclusion_target: Mapped[str | None] = mapped_column(String(300))


class Exclusion(TimestampMixin, Base):
    """Something Luno never reads. Applied at sync time (never fetched) and again at
    retrieval time."""

    __tablename__ = tenant_table("exclusions")
    __table_args__ = (
        UniqueConstraint(
            "workspace_id", "provider", "kind", "external_id", name="uq_exclusions_target"
        ),
        Index("ix_exclusions_workspace_id", "workspace_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    provider: Mapped[str] = mapped_column(String(40))
    kind: Mapped[ExclusionKind] = mapped_column(pg_enum(ExclusionKind, "exclusion_kind"))
    external_id: Mapped[str] = mapped_column(String(300))
    label: Mapped[str] = mapped_column(String(200))
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )


class OAuthState(Base):
    """A pending OAuth authorization: the random `state` sent to the provider, kept
    only as a hash, with who asked and for which workspace. Single use; expires in
    minutes. Not a tenant table: the callback finds it by its state, before it knows
    the workspace. Ids only."""

    __tablename__ = global_table("oauth_states")

    state_hash: Mapped[bytes] = mapped_column(LargeBinary(32), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    provider: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    expires_at: Mapped[datetime]


class ProviderAccount(Base):
    """Which Luno workspace a provider account (a Slack team) belongs to, so the
    provider's webhooks can be routed before any workspace is known. One workspace
    per account. Not a tenant table; ids only."""

    __tablename__ = global_table("provider_accounts")
    __table_args__ = (Index("ix_provider_accounts_workspace_id", "workspace_id"),)

    provider: Mapped[str] = mapped_column(String(40), primary_key=True)
    external_account_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    connection_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("connections.id", ondelete="CASCADE")
    )
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class InboundEvent(Base):
    """A provider's webhook event, kept to process it exactly once (architecture.md
    §3.2): the provider's event id is the key, so a retried delivery changes nothing.
    The payload can hold message text: it is dropped as soon as the event is handled."""

    __tablename__ = tenant_table("inbound_events")
    __table_args__ = (
        Index("ix_inbound_events_workspace_id_received_at", "workspace_id", "received_at"),
    )

    provider: Mapped[str] = mapped_column(String(40), primary_key=True)
    event_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    connection_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("connections.id", ondelete="CASCADE")
    )
    kind: Mapped[str] = mapped_column(String(80))
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    received_at: Mapped[datetime] = mapped_column(server_default=func.now())
    processed_at: Mapped[datetime | None]
    error: Mapped[str | None] = mapped_column(String(500))
