"""Tenant binding for row-level security (architecture.md §7).

Every tenant table is protected by a policy on `app.workspace_id`; memberships and
workspaces are also visible to the user they belong to through `app.user_id`. A
session is *bound* once (by the request's auth dependencies, or by a job), and every
transaction it starts applies the binding with `set_config(..., is_local => true)`
before running anything else. Services cannot forget to scope a query, because an
unbound transaction sees no tenant rows at all.
"""

import uuid
from typing import Any

from sqlalchemy import event, text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session, SessionTransaction

_WORKSPACE = "muse.workspace_id"
_USER = "muse.user_id"

_APPLY = text(
    "SELECT set_config('app.workspace_id', :workspace_id, true), "
    "set_config('app.user_id', :user_id, true)"
)


def bind(
    session: AsyncSession | Session,
    *,
    workspace_id: uuid.UUID | None,
    user_id: uuid.UUID | None,
) -> None:
    """Scope every later transaction on `session` to this workspace and user.

    Takes effect from the next transaction; call it before `session.begin()`.
    """
    session.info[_WORKSPACE] = workspace_id
    session.info[_USER] = user_id


def bound_workspace(session: AsyncSession | Session) -> uuid.UUID | None:
    value: uuid.UUID | None = session.info.get(_WORKSPACE)
    return value


@event.listens_for(Session, "after_begin")
def _apply_binding(session: Session, _tx: SessionTransaction, connection: Connection) -> None:
    params: dict[str, Any] = {
        "workspace_id": str(session.info.get(_WORKSPACE) or ""),
        "user_id": str(session.info.get(_USER) or ""),
    }
    connection.execute(_APPLY, params)
