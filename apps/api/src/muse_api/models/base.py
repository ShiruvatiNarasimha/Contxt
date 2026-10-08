from datetime import datetime
from enum import StrEnum
from typing import Any, ClassVar

from sqlalchemy import DateTime, Enum, MetaData, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# Deterministic constraint names, so Alembic autogenerate produces stable,
# reviewable migrations and every constraint can be dropped by name.
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)
    # Every datetime column is timezone-aware. Naive datetimes are a bug.
    type_annotation_map: ClassVar[dict[Any, Any]] = {datetime: DateTime(timezone=True)}


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())


def pg_enum(enum: type[StrEnum], name: str) -> Enum:
    """A native Postgres enum that stores the members' values ('owner'), not names."""
    return Enum(
        enum,
        name=name,
        native_enum=True,
        values_callable=lambda members: [m.value for m in members],
        validate_strings=True,
    )


# Tables whose rows belong to one workspace. Each has a `workspace_id` column and
# row-level security forced on it (migrations/rls.py); the isolation test in
# tests/test_tenancy.py discovers them from this set. Add a table here when you
# create it.
TENANT_TABLES: set[str] = set()


def tenant_table(name: str) -> str:
    """Register `name` as a tenant table and return it (use as `__tablename__`)."""
    TENANT_TABLES.add(name)
    return name


# Tables that name a workspace but are read before any workspace is known (a pending
# OAuth state, which workspace a Slack team belongs to). They hold ids, short labels
# and timestamps only — never content — and tests/test_tenancy.py checks that.
GLOBAL_TABLES: set[str] = set()


def global_table(name: str) -> str:
    """Register `name` as a global table that names a workspace (use as `__tablename__`)."""
    GLOBAL_TABLES.add(name)
    return name
