"""oauth states and provider accounts

Connecting a real tool (Slack first) goes through OAuth: `oauth_states` holds each
pending authorization's state as a hash, single use, for minutes. `provider_accounts`
routes a provider's webhooks (a Slack team's events) to the one workspace that
installed it. Neither is a tenant table: both are looked up before a workspace is
known, and hold ids only.

Revision ID: 07c79ef76adc
Revises: c0b95ac0ec59
Create Date: 2026-09-28 21:12:18.448196
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "07c79ef76adc"
down_revision: str | None = "c0b95ac0ec59"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "oauth_states",
        sa.Column("state_hash", sa.LargeBinary(length=32), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("provider", sa.String(length=40), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_oauth_states_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspaces.id"],
            name=op.f("fk_oauth_states_workspace_id_workspaces"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("state_hash", name=op.f("pk_oauth_states")),
    )
    op.create_table(
        "provider_accounts",
        sa.Column("provider", sa.String(length=40), nullable=False),
        sa.Column("external_account_id", sa.String(length=200), nullable=False),
        sa.Column("workspace_id", sa.Uuid(), nullable=False),
        sa.Column("connection_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["connection_id"],
            ["connections.id"],
            name=op.f("fk_provider_accounts_connection_id_connections"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspaces.id"],
            name=op.f("fk_provider_accounts_workspace_id_workspaces"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "provider", "external_account_id", name=op.f("pk_provider_accounts")
        ),
    )
    op.create_index(
        "ix_provider_accounts_workspace_id", "provider_accounts", ["workspace_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_provider_accounts_workspace_id", table_name="provider_accounts")
    op.drop_table("provider_accounts")
    op.drop_table("oauth_states")
