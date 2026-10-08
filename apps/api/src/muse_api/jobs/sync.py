"""Connector sync jobs. One page per job; the next page is a new job."""

import uuid

import structlog
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.connectors.base import RateLimited
from muse_api.jobs.context import defer, tenant_job
from muse_api.jobs.ingest import defer_embed
from muse_api.runtime import Runtime
from muse_api.services import audit, sync
from muse_api.worker import app

log = structlog.get_logger(__name__)


def stream_lock(connection_id: str, stream: str) -> str:
    # Never two syncs of the same stream running, and never two queued.
    return f"sync:{connection_id}:{stream}"


@app.task(name="sync.start", queue="incremental")
@tenant_job
async def sync_start(
    session: AsyncSession, rt: Runtime, workspace_id: uuid.UUID, connection_id: str
) -> None:
    try:
        streams = await sync.start(session, rt, workspace_id, uuid.UUID(connection_id))
    except RateLimited as exc:
        # The tool asked us to slow down while listing what it holds: start over later.
        await defer_start(str(workspace_id), connection_id, delay_seconds=exc.retry_after)
        return
    for stream in streams:
        await defer_page(str(workspace_id), connection_id, stream)
    if not streams:
        await defer_embed(str(workspace_id))


async def defer_start(
    workspace_id: str, connection_id: str, delay_seconds: float | None = None
) -> int | None:
    return await defer(
        sync_start,
        queueing_lock=f"sync-start:{connection_id}",
        delay_seconds=delay_seconds,
        workspace_id=workspace_id,
        connection_id=connection_id,
    )


@app.task(name="sync.page", queue="backfill", retry=3)
@tenant_job
async def sync_page(
    session: AsyncSession,
    rt: Runtime,
    workspace_id: uuid.UUID,
    connection_id: str,
    stream: str,
) -> None:
    outcome = await sync.page(session, rt, workspace_id, uuid.UUID(connection_id), stream)
    if outcome.stats.wrote:
        await defer_embed(str(workspace_id))
    if outcome.more:
        # Re-enqueue instead of looping or sleeping: jobs stay short, restarts resume
        # from the committed cursor, and other tenants' work interleaves.
        await defer_page(
            str(workspace_id), connection_id, stream, delay_seconds=outcome.retry_after
        )


async def defer_page(
    workspace_id: str, connection_id: str, stream: str, delay_seconds: float | None = None
) -> int | None:
    key = stream_lock(connection_id, stream)
    return await defer(
        sync_page,
        lock=key,
        queueing_lock=key,
        delay_seconds=delay_seconds,
        workspace_id=workspace_id,
        connection_id=connection_id,
        stream=stream,
    )


@app.task(name="sync.purge", queue="maintenance", retry=3)
@tenant_job
async def sync_purge(
    session: AsyncSession,
    rt: Runtime,
    workspace_id: uuid.UUID,
    connection_id: str,
    provider_label: str,
    actor_name: str,
) -> None:
    counts = await sync.purge(session, workspace_id, uuid.UUID(connection_id))
    await audit.record(
        session,
        workspace_id=workspace_id,
        actor=audit.Actor.luno(),
        action="purged",
        category="connection",
        target=("connection", connection_id, provider_label),
        detail=(
            f"Deleted {counts.documents:,} documents and {counts.chunks:,} passages "
            f"after {actor_name} disconnected it"
        ),
        attributes=counts.__dict__,
    )


async def defer_purge(
    workspace_id: str, connection_id: str, provider_label: str, actor_name: str
) -> int | None:
    return await defer(
        sync_purge,
        queueing_lock=f"purge:{connection_id}",
        workspace_id=workspace_id,
        connection_id=connection_id,
        provider_label=provider_label,
        actor_name=actor_name,
    )
