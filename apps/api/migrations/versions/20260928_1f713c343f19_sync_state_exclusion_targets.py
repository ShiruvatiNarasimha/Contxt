"""sync state exclusion targets

Each stream remembers what excluding it on its own means (a channel, a folder), so
the web can offer the switch and the API can apply it without asking the tool.

Revision ID: 1f713c343f19
Revises: 73b831f3b11f
Create Date: 2026-09-28 18:46:21.575201
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "1f713c343f19"
down_revision: str | None = "73b831f3b11f"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Created with the exclusions table (73b831f3b11f).
exclusion_kind = postgresql.ENUM(
    "channel", "folder", "label", "person", "domain", name="exclusion_kind", create_type=False
)


def upgrade() -> None:
    op.add_column("sync_states", sa.Column("exclusion_kind", exclusion_kind, nullable=True))
    op.add_column(
        "sync_states", sa.Column("exclusion_target", sa.String(length=300), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("sync_states", "exclusion_target")
    op.drop_column("sync_states", "exclusion_kind")
