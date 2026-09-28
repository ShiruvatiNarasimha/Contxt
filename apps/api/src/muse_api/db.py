from collections.abc import AsyncIterator
from typing import Any

from fastapi import Request
from psycopg import sql
from sqlalchemy import event
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

import muse_api.tenancy  # noqa: F401  (registers the hook that applies RLS bindings)
from muse_api.config import Settings


def create_engine(settings: Settings) -> AsyncEngine:
    engine = create_async_engine(
        settings.database_url,
        pool_size=settings.db_pool_size,
        max_overflow=settings.db_max_overflow,
        pool_pre_ping=True,
    )
    if settings.db_runtime_role:
        use_role(engine, settings.db_runtime_role)
    return engine


def use_role(engine: AsyncEngine, role: str) -> None:
    """Run every new connection as `role`, so the app never acts as the table owner.

    Owners (and superusers) bypass row-level security; `muse_app` does not. The
    pool keeps the role for the connection's lifetime (it resets with ROLLBACK,
    which does not touch the session role).
    """

    @event.listens_for(engine.sync_engine, "connect")
    def _set_role(dbapi_connection: Any, _record: Any) -> None:
        with dbapi_connection.cursor() as cursor:
            cursor.execute(sql.SQL("SET ROLE {}").format(sql.Identifier(role)))
        dbapi_connection.commit()


def create_sessionmaker(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    # expire_on_commit=False: objects stay readable after commit, which is what
    # response serialisation needs. Reload explicitly when freshness matters.
    return async_sessionmaker(engine, expire_on_commit=False)


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    """FastAPI dependency: one session per request, closed afterwards.

    Services own their transactions (`async with session.begin(): ...`). The
    tenancy dependencies bind the session to a user and workspace before any
    transaction starts (see `muse_api.tenancy`).
    """
    sessionmaker: async_sessionmaker[AsyncSession] = request.app.state.sessionmaker
    async with sessionmaker() as session:
        yield session
