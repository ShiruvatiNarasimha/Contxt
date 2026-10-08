"""The background worker (Procrastinate, Postgres-backed).

    procrastinate --app=muse_api.worker.app worker          # all queues
    procrastinate --app=muse_api.worker.app worker -q interactive -q webhooks

Queues, most urgent first (architecture.md §9.1): interactive, webhooks, incremental,
backfill, extraction, maintenance. Jobs are idempotent, process one page, never
sleep (they re-enqueue themselves with a delay), and carry `workspace_id`.
"""

from typing import Any

from procrastinate import App, PsycopgConnector
from psycopg import AsyncConnection, sql
from sqlalchemy import make_url

from muse_api.config import get_settings

QUEUES = ("interactive", "webhooks", "incremental", "backfill", "extraction", "maintenance")


def _conninfo(url: str) -> str:
    return make_url(url).set(drivername="postgresql").render_as_string(hide_password=False)


async def _configure(conn: AsyncConnection[Any]) -> None:
    role = get_settings().db_runtime_role
    if role:
        await conn.execute(sql.SQL("SET ROLE {}").format(sql.Identifier(role)))
        await conn.commit()


def _connector() -> PsycopgConnector:
    settings = get_settings()
    return PsycopgConnector(
        conninfo=_conninfo(settings.database_url),
        configure=_configure,
        min_size=1,
        max_size=settings.db_pool_size,
    )


app = App(
    connector=_connector(),
    import_paths=["muse_api.jobs.sync", "muse_api.jobs.ingest", "muse_api.jobs.slack"],
    worker_defaults={"queues": list(QUEUES), "concurrency": 8, "delete_jobs": "successful"},
)
