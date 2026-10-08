"""Slack's Events API (docs/PLAN.md M5, architecture.md §3.2, §8.4).

Slack POSTs every event the app subscribes to (slack/manifest.yaml) to
/v1/slack/events. `receive` runs in that request, once the signature checks out: it
routes the event to the Luno workspace its Slack workspace is connected to and records
it under Slack's own event id, so a redelivery (Slack retries when it doesn't get a 200
within 3 seconds) changes nothing. `handle` runs in a job, one event at a time.

An event is a hint, never the truth. Handling one re-reads what it points at — a
message its whole thread, a membership change the channel's member list, a channel
change the channel — so events that arrive late, twice or out of order leave the same
result, and one that never arrives is made good by the next sync. Channel events run
under their channel's sync lock: an event and a backfill page of the same channel
never interleave.

| Event                                            | Effect                                 |
| ------------------------------------------------ | -------------------------------------- |
| message: new, edited or deleted, in a channel    | its thread re-read: kept, changed, gone |
| member_joined/left_channel, someone              | the channel's member list replaced     |
| member_joined/left_channel (Luno), channel_* and | the channel re-read: read from now on, |
| group_*: rename, archive, delete, left           | renamed, or forgotten                  |
| team_join, user_change                           | the person's name, email and title     |
| app_uninstalled, tokens_revoked (bot)            | disconnected; everything read deleted  |

Narrow, never widen: when the source can't be re-read — Luno is paused, its token
stopped working, Slack asks it to slow down — what an event takes away is applied at
once anyway (a member removed from a channel, a channel forgotten, a thread with a
deleted message set aside until it can be re-read); nothing is ever added that way.

Payloads can hold message text: each is dropped once its event is handled, and events
are kept a week (to recognise redeliveries), then deleted.
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import structlog
from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api import tenancy
from muse_api.connectors.base import (
    ConnectorContext,
    CredentialsRevoked,
    Directory,
    ProviderError,
    RateLimited,
    SyncPage,
)
from muse_api.connectors.slack import (
    CHANNEL_GONE,
    PEOPLE,
    PROVIDER,
    SlackConnector,
    channel_info,
    channel_location,
    channel_principal,
    channel_stream,
    person,
    speaks,
    thread_id,
    thread_title,
)
from muse_api.connectors.slack.client import SlackError
from muse_api.ingestion.pipeline import delete_documents, ingest_page
from muse_api.models import (
    Chunk,
    Connection,
    ConnectionStatus,
    Document,
    Exclusion,
    ExclusionKind,
    Identity,
    InboundEvent,
    Principal,
    PrincipalKind,
    PrincipalMember,
    ProviderAccount,
    SyncState,
    SyncStatus,
)
from muse_api.permissions.graph import rebuild_closure
from muse_api.runtime import Runtime
from muse_api.services import audit, connections, sync

log = structlog.get_logger(__name__)

# Long enough to recognise any redelivery (Slack retries for minutes, not days).
KEEP_EVENTS = timedelta(days=7)

_CHANNEL = frozenset(
    {
        "channel_rename",
        "group_rename",
        "channel_archive",
        "group_archive",
        "channel_unarchive",
        "group_unarchive",
        "channel_deleted",
        "group_deleted",
        "channel_left",
        "group_left",
    }
)
_CHANNEL_GONE = frozenset({"channel_deleted", "group_deleted", "channel_left", "group_left"})
_MEMBERS = frozenset({"member_joined_channel", "member_left_channel"})
_PEOPLE = frozenset({"team_join", "user_change"})
_UNINSTALLED = frozenset({"app_uninstalled", "tokens_revoked"})
# Connections whose events are re-read from Slack (paused and broken ones only narrow).
_READING = (ConnectionStatus.active, ConnectionStatus.connecting)
# Every event slack/manifest.yaml subscribes to (message events by their subscription
# names), and nothing it doesn't — a test keeps the two in step.
EVENTS = (
    _CHANNEL
    | _MEMBERS
    | _PEOPLE
    | _UNINSTALLED
    | {"message.channels", "message.groups", "message.im", "app_mention", "app_home_opened"}
)


@dataclass(frozen=True)
class Received:
    """A new event, recorded: its job runs on `queue`, under the sync lock of
    `stream` when it has one."""

    workspace_id: uuid.UUID
    connection_id: uuid.UUID
    event_id: str
    stream: str | None
    queue: str


@dataclass
class Outcome:
    connection_id: uuid.UUID | None = None
    stream: str | None = None
    queue: str = "webhooks"
    # Slack asked Luno to slow down: handle the event again after this many seconds.
    retry_after: float | None = None
    # Streams to read now (a channel Luno was just invited to).
    read: list[str] = field(default_factory=list)
    # Passages were written: embed them.
    wrote: bool = False
    # The connection was revoked: purge everything read from it.
    purge: bool = False


def team_of(envelope: dict[str, Any]) -> str | None:
    """The Slack workspace an event is delivered for: the installation named in
    `authorizations`, as Slack's own Bolt reads it — in a channel shared with another
    company, the envelope's `team_id` can be the other company's."""
    for authorization in envelope.get("authorizations") or []:
        if isinstance(authorization, dict) and authorization.get("team_id"):
            return str(authorization["team_id"])
    team = envelope.get("team_id")
    return str(team) if team else None


def kind_of(event: dict[str, Any]) -> str:
    kind = str(event.get("type") or "unknown")
    subtype = event.get("subtype")
    return f"{kind}:{subtype}" if kind == "message" and subtype else kind


def _channel_of(event: dict[str, Any]) -> str | None:
    channel = event.get("channel")
    if isinstance(channel, dict):  # channel_rename, group_rename
        channel = channel.get("id")
    return str(channel) if channel else None


def route(event: dict[str, Any]) -> tuple[str | None, str]:
    """(The stream whose sync lock the event's job takes, the job's queue.)"""
    kind = str(event.get("type") or "")
    if kind == "app_mention" or (kind == "message" and event.get("channel_type") == "im"):
        # Questions to Luno (M5.4) never wait behind syncing.
        return None, "interactive"
    if kind in _PEOPLE:
        return PEOPLE, "webhooks"
    channel = _channel_of(event)
    if channel and (kind == "message" or kind in _MEMBERS or kind in _CHANNEL):
        return channel_stream(channel), "webhooks"
    return None, "webhooks"


def thread_of(event: dict[str, Any], bot_user_id: str) -> str | None:
    """The thread a message event changes, or None when it changes nothing Luno
    keeps (a bot, a join, Luno's own answer, an unfurl added to a message)."""
    subtype = event.get("subtype")
    if subtype == "message_replied":
        return None  # the reply itself arrives as its own event
    if subtype == "message_changed":
        new, old = event.get("message") or {}, event.get("previous_message") or {}
        if old and all(new.get(k) == old.get(k) for k in ("text", "files", "subtype")):
            return None
        said = [new, old]
    elif subtype == "message_deleted":
        said = [event.get("previous_message") or {}]
    else:
        said = [event]
    for message in said:
        if speaks(message, bot_user_id):
            ts = message.get("thread_ts") or message.get("ts")
            return str(ts) if ts else None
    return None


# ── Receiving (in the request) ────────────────────────────────────────────────


async def receive(session: AsyncSession, envelope: dict[str, Any]) -> Received | None:
    """Record an `event_callback` delivery for the workspace it belongs to. Returns
    what to queue, or None when there's nothing to do: a redelivery of an event that
    was handled, or an event for a Slack workspace that isn't connected to Luno."""
    event = envelope.get("event")
    event_id = envelope.get("event_id")
    team = team_of(envelope)
    if not isinstance(event, dict) or not isinstance(event_id, str) or not team:
        return None
    if not 0 < len(event_id) <= 200:
        return None
    async with session.begin():
        found = (
            await session.execute(
                select(ProviderAccount.workspace_id, ProviderAccount.connection_id).where(
                    ProviderAccount.provider == PROVIDER,
                    ProviderAccount.external_account_id == team,
                )
            )
        ).one_or_none()
    if found is None:
        log.info("slack.event_unrouted", kind=kind_of(event))
        return None
    workspace_id, connection_id = found
    tenancy.bind(session, workspace_id=workspace_id, user_id=None)
    async with session.begin():
        recorded = (
            await session.execute(
                insert(InboundEvent)
                .values(
                    provider=PROVIDER,
                    event_id=event_id,
                    workspace_id=workspace_id,
                    connection_id=connection_id,
                    kind=kind_of(event)[:80],
                    payload={"team": team, "event": event},
                )
                .on_conflict_do_nothing(
                    index_elements=[InboundEvent.provider, InboundEvent.event_id]
                )
                .returning(InboundEvent.event_id)
            )
        ).scalar_one_or_none()
        if recorded is None:
            # Seen before. Queue it again only if it wasn't handled (its first job
            # may never have been queued); a job still waiting makes this a no-op.
            handled = (
                await session.execute(
                    select(InboundEvent.processed_at).where(
                        InboundEvent.provider == PROVIDER, InboundEvent.event_id == event_id
                    )
                )
            ).one_or_none()
            if handled is None or handled.processed_at is not None:
                return None
    stream, queue = route(event)
    return Received(workspace_id, connection_id, event_id, stream, queue)


# ── Handling (in a job) ───────────────────────────────────────────────────────


async def handle(
    session: AsyncSession, rt: Runtime, workspace_id: uuid.UUID, event_id: str
) -> Outcome:
    """Apply one recorded event, once."""
    async with session.begin():
        row = (
            await session.execute(
                select(InboundEvent.connection_id, InboundEvent.payload).where(
                    InboundEvent.provider == PROVIDER,
                    InboundEvent.event_id == event_id,
                    InboundEvent.processed_at.is_(None),
                )
            )
        ).one_or_none()
        if row is None:
            return Outcome()
        payload: dict[str, Any] = row.payload or {}
        event: dict[str, Any] = payload.get("event") or {}
        connection = await session.get(Connection, row.connection_id, populate_existing=True)
        current = (
            connection is not None
            and connection.status != ConnectionStatus.revoked
            # Reconnected to another Slack workspace since: not this event's.
            and connection.external_account_id == payload.get("team")
        )
        ctx = None
        if current and connection is not None and connection.status in _READING:
            ctx = await sync.context(
                session, rt, workspace_id, connection, names=event.get("type") == "message"
            )

    stream, queue = route(event)
    outcome = Outcome(connection_id=row.connection_id, stream=stream, queue=queue)
    error: str | None = None
    try:
        if connection is None or not current:
            pass
        elif event.get("type") in _UNINSTALLED:
            outcome.purge = await _uninstalled(session, workspace_id, connection.id, event)
        elif ctx is None:
            # Paused, or its token stopped working: nothing new is read, but what the
            # event takes away still applies.
            await _narrow(session, workspace_id, connection, event)
        else:
            try:
                await _reread(session, workspace_id, connection, ctx, event, outcome)
            except (RateLimited, CredentialsRevoked, ProviderError):
                await _narrow(session, workspace_id, connection, event)
                raise
    except RateLimited as exc:
        outcome.retry_after = exc.retry_after
        return outcome
    except CredentialsRevoked:
        await sync.fail(session, row.connection_id, sync.RECONNECT)
        error = "Slack no longer accepts Luno’s access."
    except ProviderError as exc:
        error = exc.message

    async with session.begin():
        now = datetime.now(UTC)
        await session.execute(
            update(InboundEvent)
            .where(InboundEvent.provider == PROVIDER, InboundEvent.event_id == event_id)
            .values(processed_at=now, payload=None, error=error[:500] if error else None)
        )
        await session.execute(
            delete(InboundEvent).where(InboundEvent.received_at < now - KEEP_EVENTS)
        )
    log.info("slack.event", kind=kind_of(event), error=bool(error), wrote=outcome.wrote)
    return outcome


async def _reread(
    session: AsyncSession,
    workspace_id: uuid.UUID,
    connection: Connection,
    ctx: ConnectorContext,
    event: dict[str, Any],
    outcome: Outcome,
) -> None:
    kind = event.get("type")
    channel_id = _channel_of(event)
    bot_user_id = str(connection.settings.get("bot_user_id") or "")
    if kind == "message" and channel_id and event.get("channel_type") not in ("im", "mpim"):
        thread_ts = thread_of(event, bot_user_id)
        if thread_ts:
            await _thread(session, workspace_id, connection, ctx, channel_id, thread_ts, outcome)
    elif kind in _MEMBERS and channel_id:
        if event.get("user") == bot_user_id:
            await _channel(session, workspace_id, connection, ctx, channel_id, outcome)
        else:
            await _members(session, workspace_id, connection, ctx, channel_id, outcome)
    elif kind in _CHANNEL and channel_id:
        await _channel(session, workspace_id, connection, ctx, channel_id, outcome)
    elif kind in _PEOPLE:
        await _person(session, workspace_id, connection, event)
    # app_mention, messages to Luno and app_home_opened are answered in M5.4 and M5.5.


async def _readable(
    session: AsyncSession, connection_id: uuid.UUID, stream: str
) -> SyncState | None:
    """The channel's stream, if Luno reads it (it exists, and isn't left out)."""
    async with session.begin():
        state = await session.get(SyncState, (connection_id, stream), populate_existing=True)
    if state is None or state.status == SyncStatus.excluded:
        return None
    return state


async def _thread(
    session: AsyncSession,
    workspace_id: uuid.UUID,
    connection: Connection,
    ctx: ConnectorContext,
    channel_id: str,
    thread_ts: str,
    outcome: Outcome,
) -> None:
    stream = channel_stream(channel_id)
    state = await _readable(session, connection.id, stream)
    if state is None:
        return
    channel = {"id": channel_id, "name": state.label.removeprefix("#")}
    try:
        document = await SlackConnector().thread(ctx, channel, thread_ts)
    except SlackError as exc:
        if exc.error in CHANNEL_GONE:
            await _channel(session, workspace_id, connection, ctx, channel_id, outcome)
            return
        raise
    page = SyncPage(
        documents=[document] if document else [],
        deleted=[] if document else [thread_id(channel_id, thread_ts)],
    )
    async with session.begin():
        if not await sync.live(session, connection.id):
            return
        stats = await ingest_page(
            session,
            workspace_id=workspace_id,
            connection_id=connection.id,
            provider=PROVIDER,
            stream=stream,
            page=page,
        )
        await _recount(session, connection.id, stream)
    outcome.wrote = outcome.wrote or stats.wrote


async def _members(
    session: AsyncSession,
    workspace_id: uuid.UUID,
    connection: Connection,
    ctx: ConnectorContext,
    channel_id: str,
    outcome: Outcome,
) -> None:
    if await _readable(session, connection.id, channel_stream(channel_id)) is None:
        return
    try:
        directory = await SlackConnector().members(ctx, channel_id)
    except SlackError as exc:
        if exc.error in CHANNEL_GONE:
            await _channel(session, workspace_id, connection, ctx, channel_id, outcome)
            return
        raise
    async with session.begin():
        if not await sync.live(session, connection.id):
            return
        result = await sync.apply_directory(
            session, workspace_id=workspace_id, connection_id=connection.id, directory=directory
        )
    log.info(
        "slack.members",
        added=result.memberships_added,
        removed=result.memberships_removed,
    )


async def _channel(
    session: AsyncSession,
    workspace_id: uuid.UUID,
    connection: Connection,
    ctx: ConnectorContext,
    channel_id: str,
    outcome: Outcome,
) -> None:
    """Re-read a channel: read it from now on (Luno was invited), keep its name and
    state current (renamed, archived), or forget it (deleted, or Luno was removed)."""
    channel = await SlackConnector().channel(ctx, channel_id)
    stream = channel_stream(channel_id)
    async with session.begin():
        if not await sync.live(session, connection.id):
            return
        state = await session.get(SyncState, (connection.id, stream), populate_existing=True)
        if channel is None:
            if state is not None:
                hidden, removed = await sync.forget_streams(session, connection.id, [stream])
                log.info("slack.channel_forgotten", documents=hidden, passages=removed)
            return
        info = channel_info(channel)
        await sync.apply_directory(
            session,
            workspace_id=workspace_id,
            connection_id=connection.id,
            directory=Directory(principals=[channel_principal(channel)]),
            closure=state is None,
        )
        if state is None:
            excluded = (
                await session.execute(
                    select(Exclusion.id).where(
                        Exclusion.provider == PROVIDER,
                        Exclusion.kind == ExclusionKind.channel,
                        Exclusion.external_id == channel_id,
                    )
                )
            ).first() is not None
            added = (
                await session.execute(
                    insert(SyncState)
                    .values(
                        workspace_id=workspace_id,
                        connection_id=connection.id,
                        stream=stream,
                        label=info.label,
                        detail=info.detail,
                        status=SyncStatus.excluded if excluded else SyncStatus.pending,
                        exclusion_kind=ExclusionKind.channel,
                        exclusion_target=channel_id,
                    )
                    # A sync start may have just listed it too.
                    .on_conflict_do_nothing(
                        index_elements=[SyncState.connection_id, SyncState.stream]
                    )
                    .returning(SyncState.stream)
                )
            ).scalar_one_or_none()
            if added and not excluded:
                outcome.read.append(stream)
            return
        if state.label != info.label:
            await _rename(session, connection.id, stream, state.label, info.label)
        state.label = info.label
        state.detail = info.detail


async def _rename(
    session: AsyncSession, connection_id: uuid.UUID, stream: str, old: str, new: str
) -> None:
    """Threads already read say where they are in their title, location and passage
    headers: they move to the new name now, without re-reading Slack."""
    old_title, new_title = thread_title(old, ""), thread_title(new, "")
    documents = select(Document.id).where(
        Document.connection_id == connection_id, Document.stream == stream
    )
    await session.execute(
        update(Document)
        .where(Document.id.in_(documents), Document.title.startswith(old_title, autoescape=True))
        .values(
            title=func.concat(new_title, func.substr(Document.title, len(old_title) + 1)),
            location=channel_location(new),
        )
    )
    # Passage headers read "[<location>] <title>" (ingestion/chunking.py).
    await session.execute(
        update(Chunk)
        .where(Chunk.document_id.in_(documents))
        .values(
            text=func.replace(
                Chunk.text,
                f"[{channel_location(old)}] {old_title}",
                f"[{channel_location(new)}] {new_title}",
            )
        )
    )


async def _person(
    session: AsyncSession, workspace_id: uuid.UUID, connection: Connection, event: dict[str, Any]
) -> None:
    user = event.get("user")
    if not isinstance(user, dict) or not user.get("id"):
        return
    spec = person(user, str(connection.settings.get("team_id") or ""))
    async with session.begin():
        if not await sync.live(session, connection.id):
            return
        known = (
            await session.execute(
                select(Identity.id).where(
                    Identity.provider == PROVIDER, Identity.external_id == spec.ref.external_id
                )
            )
        ).scalar_one_or_none()
        # A new person needs their place in the closure; a changed name doesn't.
        await sync.apply_directory(
            session,
            workspace_id=workspace_id,
            connection_id=connection.id,
            directory=Directory(identities=[spec]),
            closure=known is None,
        )


async def _uninstalled(
    session: AsyncSession, workspace_id: uuid.UUID, connection_id: uuid.UUID, event: dict[str, Any]
) -> bool:
    if event.get("type") == "tokens_revoked" and not (event.get("tokens") or {}).get("bot"):
        return False  # only people's tokens, and Luno holds none
    revoked = await connections.revoke(
        session,
        workspace_id=workspace_id,
        provider=PROVIDER,
        actor=audit.Actor.luno(),
        detail="Luno was removed from Slack, so everything read from it is being deleted",
        connection_id=connection_id,
    )
    return revoked is not None


async def _narrow(
    session: AsyncSession, workspace_id: uuid.UUID, connection: Connection, event: dict[str, Any]
) -> None:
    """What the event takes away, applied without asking Slack (it can't be asked
    right now). Re-reading later makes it exact again."""
    kind = event.get("type")
    channel_id = _channel_of(event)
    if not channel_id:
        return
    bot_user_id = str(connection.settings.get("bot_user_id") or "")
    stream = channel_stream(channel_id)
    user = event.get("user")
    async with session.begin():
        if kind in _CHANNEL_GONE or (kind == "member_left_channel" and user == bot_user_id):
            hidden, removed = await sync.forget_streams(session, connection.id, [stream])
            log.info("slack.channel_forgotten", documents=hidden, passages=removed)
        elif kind == "member_left_channel" and isinstance(user, str):
            group = select(Principal.id).where(
                Principal.kind == PrincipalKind.channel,
                Principal.provider == PROVIDER,
                Principal.external_id == channel_id,
            )
            member = select(Principal.id).where(
                Principal.kind == PrincipalKind.identity,
                Principal.provider == PROVIDER,
                Principal.external_id == user,
            )
            gone = (
                await session.execute(
                    delete(PrincipalMember)
                    .where(
                        PrincipalMember.group_id.in_(group), PrincipalMember.member_id.in_(member)
                    )
                    .returning(PrincipalMember.member_id)
                )
            ).all()
            if gone:
                await rebuild_closure(session, workspace_id=workspace_id)
        elif kind == "message" and event.get("subtype") == "message_deleted":
            thread_ts = thread_of(event, bot_user_id)
            if thread_ts:
                await delete_documents(
                    session, provider=PROVIDER, external_ids=[thread_id(channel_id, thread_ts)]
                )
                await _recount(session, connection.id, stream)


async def _recount(session: AsyncSession, connection_id: uuid.UUID, stream: str) -> None:
    documents = await sync.count_documents(session, connection_id, stream)
    await session.execute(
        update(SyncState)
        .where(SyncState.connection_id == connection_id, SyncState.stream == stream)
        .values(documents=documents)
    )
