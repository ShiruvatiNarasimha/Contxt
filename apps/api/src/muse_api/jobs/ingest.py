"""Embedding and permission maintenance jobs."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.jobs.context import defer, tenant_job
from muse_api.permissions.graph import link_identities, rebuild_closure
from muse_api.runtime import Runtime
from muse_api.services import sync
from muse_api.worker import app


@app.task(name="ingest.embed", queue="incremental", retry=3)
@tenant_job
async def embed_pending(session: AsyncSession, rt: Runtime, workspace_id: uuid.UUID) -> None:
    remaining, retry_after = await sync.embed_batch(session, rt)
    if remaining:
        await defer_embed(str(workspace_id), delay_seconds=retry_after)


async def defer_embed(workspace_id: str, delay_seconds: float | None = None) -> int | None:
    return await defer(
        embed_pending,
        queueing_lock=f"embed:{workspace_id}",
        delay_seconds=delay_seconds,
        workspace_id=workspace_id,
    )


@app.task(name="acl.rebuild", queue="incremental", retry=3)
@tenant_job
async def rebuild_access(session: AsyncSession, rt: Runtime, workspace_id: uuid.UUID) -> None:
    async with session.begin():
        await rebuild_closure(session, workspace_id=workspace_id)
        await link_identities(session)


async def defer_rebuild(workspace_id: str) -> int | None:
    return await defer(
        rebuild_access, queueing_lock=f"acl:{workspace_id}", workspace_id=workspace_id
    )
