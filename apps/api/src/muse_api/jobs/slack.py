"""Slack event jobs: one event each (services/slack_events.py).

An event about a channel takes that channel's sync lock, so it never runs at the same
time as a backfill page of the channel, yet its higher priority puts it ahead of the
pages waiting behind it: a removed member loses access in seconds, not after the
backfill.
"""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.jobs.context import defer, tenant_job
from muse_api.jobs.ingest import defer_embed
from muse_api.jobs.sync import defer_page, defer_purge, stream_lock
from muse_api.runtime import Runtime
from muse_api.services import slack_events
from muse_api.worker import app

# Questions to Luno first, then everything else Slack tells it; both ahead of syncing.
PRIORITY = {"interactive": 30, "webhooks": 20}


@app.task(name="slack.event", queue="webhooks", priority=PRIORITY["webhooks"], retry=3)
@tenant_job
async def slack_event(
    session: AsyncSession, rt: Runtime, workspace_id: uuid.UUID, event_id: str
) -> None:
    outcome = await slack_events.handle(session, rt, workspace_id, event_id)
    if outcome.connection_id is None:
        return
    workspace, connection = str(workspace_id), str(outcome.connection_id)
    if outcome.retry_after is not None:
        # Slack asked Luno to slow down: the same event, later, instead of sleeping.
        await defer_event(
            workspace,
            event_id,
            connection_id=connection,
            stream=outcome.stream,
            queue=outcome.queue,
            delay_seconds=outcome.retry_after,
        )
        return
    for stream in outcome.read:
        await defer_page(workspace, connection, stream)
    if outcome.wrote:
        await defer_embed(workspace)
    if outcome.purge:
        await defer_purge(workspace, connection, "Slack", "an admin in Slack")


async def defer_event(
    workspace_id: str,
    event_id: str,
    *,
    connection_id: str,
    stream: str | None,
    queue: str,
    delay_seconds: float | None = None,
) -> int | None:
    return await defer(
        slack_event,
        lock=stream_lock(connection_id, stream) if stream else None,
        queueing_lock=f"slack-event:{event_id}",
        queue=queue,
        priority=PRIORITY.get(queue, PRIORITY["webhooks"]),
        delay_seconds=delay_seconds,
        workspace_id=workspace_id,
        event_id=event_id,
    )
