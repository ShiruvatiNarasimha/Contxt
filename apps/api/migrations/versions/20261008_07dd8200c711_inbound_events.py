"""inbound events

Webhook events from connected tools (Slack first), keyed by the provider's own event
id so a redelivered event is handled once. A tenant table with forced row-level
security: the payload can hold message text, and is dropped once the event is handled.

Revision ID: 07dd8200c711
Revises: 07c79ef76adc
Create Date: 2026-10-08 20:16:45.001466
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from muse_api.migration_helpers import disable_tenant_rls, enable_tenant_rls

revision: str = "07dd8200c711"
down_revision: str | None = "07c79ef76adc"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "inbound_events",
        sa.Column("provider", sa.String(length=40), nullable=False),
        sa.Column("event_id", sa.String(length=200), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("connection_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=80), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "received_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("error", sa.String(length=500), nullable=True),
        sa.ForeignKeyConstraint(
            ["connection_id"],
            ["connections.id"],
            name=op.f("fk_inbound_events_connection_id_connections"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspaces.id"],
            name=op.f("fk_inbound_events_workspace_id_workspaces"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("provider", "event_id", name=op.f("pk_inbound_events")),
    )
    op.create_index(
        "ix_inbound_events_workspace_id_received_at",
        "inbound_events",
        ["workspace_id", "received_at"],
        unique=False,
    )
    enable_tenant_rls("inbound_events")


def downgrade() -> None:
    disable_tenant_rls("inbound_events")
    op.drop_index("ix_inbound_events_workspace_id_received_at", table_name="inbound_events")
    op.drop_table("inbound_events")
