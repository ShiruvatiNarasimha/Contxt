"""Sync orchestration (architecture.md §9.1): start a connection, run one page of one
stream, purge a disconnected connection, embed what's waiting.

Each function does its I/O outside transactions and its writes inside short ones.
A page's documents and the stream's next cursor commit together, so a worker killed
mid-backfill resumes exactly after the last committed page.
"""

import json
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, cast

import structlog
from sqlalchemy import CursorResult, Result, delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.connectors.base import (
    ConnectorContext,
    CredentialsRevoked,
    Directory,
    ProviderError,
    RateLimited,
)
from muse_api.connectors.registry import NotAvailable, connector_for
from muse_api.ingestion.embeddings import EmbeddingRateLimited
from muse_api.ingestion.pipeline import IngestStats, ingest_page
from muse_api.models import (
    Chunk,
    Connection,
    ConnectionMode,
    ConnectionStatus,
    Document,
    Exclusion,
    Identity,
    Principal,
    Secret,
    SyncState,
    SyncStatus,
    User,
    Workspace,
)
from muse_api.permissions.graph import (
    DirectoryResult,
    link_identities,
    rebuild_closure,
    upsert_directory,
)
from muse_api.runtime import Runtime
from muse_api.security.crypto import Envelope

log = structlog.get_logger(__name__)

RECONNECT = "The tool no longer accepts Luno’s access. Reconnect it."


def _now() -> datetime:
    return datetime.now(UTC)


async def context(
    session: AsyncSession,
    rt: Runtime,
    workspace_id: uuid.UUID,
    connection: Connection,
    *,
    names: bool = True,
) -> ConnectorContext:
    """What a connector needs to read for this connection: its settings, its decrypted
    credentials and (with `names`) the people it already knows, for mentions."""
    workspace = (
        await session.execute(select(Workspace).where(Workspace.id == workspace_id))
    ).scalar_one()
    installer = None
    if connection.installed_by:
        installer = (
            await session.execute(select(User).where(User.id == connection.installed_by))
        ).scalar_one_or_none()
    credentials: dict[str, Any] | None = None
    if connection.mode == ConnectionMode.live and connection.secret_id:
        secret = (
            await session.execute(select(Secret).where(Secret.id == connection.secret_id))
        ).scalar_one()
        plaintext = await rt.encryptor.decrypt(
            Envelope(secret.ciphertext, secret.encrypted_dek, secret.key_id),
            workspace_id=workspace_id,
        )
        credentials = json.loads(plaintext)
    known: dict[str, str] = {}
    if names and connection.mode == ConnectionMode.live:
        known = dict(
            (
                await session.execute(
                    select(Identity.external_id, Identity.display_name).where(
                        Identity.provider == connection.provider
                    )
                )
            ).all()
        )
    return ConnectorContext(
        workspace_id=workspace_id,
        workspace_name=workspace.name,
        connection_id=connection.id,
        mode=connection.mode,
        settings=connection.settings,
        http=rt.http,
        credentials=credentials,
        owner_name=installer.name if installer else None,
        owner_email=installer.email if installer else None,
        names=known,
    )


async def live(session: AsyncSession, connection_id: uuid.UUID) -> bool:
    """Whether what was just read may still be written: the connection exists and
    hasn't been disconnected. Call it first in the transaction that writes. It holds a
    key-share lock on the connection until that transaction ends, so a disconnect
    (which locks the row for update) either waits for the write and then hides it, or
    commits first and this says no — never a write that outlives the purge."""
    status = (
        await session.execute(
            select(Connection.status)
            .where(Connection.id == connection_id)
            .with_for_update(read=True, key_share=True)
        )
    ).scalar_one_or_none()
    return status is not None and status != ConnectionStatus.revoked


async def apply_directory(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    connection_id: uuid.UUID,
    directory: Directory,
    closure: bool = True,
) -> DirectoryResult:
    """Who exists and who is in what, in the caller's transaction: stored, linked to
    Luno accounts by verified email and, unless the caller knows nothing it changes
    can grant or remove access (`closure=False`), reflected in the closure — which is
    when a revocation takes effect."""
    result = await upsert_directory(
        session, workspace_id=workspace_id, connection_id=connection_id, directory=directory
    )
    if closure:
        await rebuild_closure(session, workspace_id=workspace_id)
    await link_identities(session)
    return result


async def start(
    session: AsyncSession, rt: Runtime, workspace_id: uuid.UUID, connection_id: uuid.UUID
) -> list[str]:
    """Refresh the connection's directory and streams. Returns the streams to sync."""
    async with session.begin():
        connection = await session.get(Connection, connection_id)
        if connection is None or connection.status in (
            ConnectionStatus.revoked,
            ConnectionStatus.paused,
        ):
            return []
        ctx = await context(session, rt, workspace_id, connection)
        # Streams added after this (by an event) aren't in the listing below; they
        # mustn't be mistaken for streams the tool stopped offering. (The wall clock,
        # not now(): that is when this transaction began.)
        listed_at: datetime = (await session.execute(select(func.clock_timestamp()))).scalar_one()
    try:
        connector = connector_for(connection.provider, connection.mode)
        directory = await connector.directory(ctx)
        streams = await connector.streams(ctx)
    except CredentialsRevoked:
        await fail(session, connection_id, RECONNECT)
        return []
    except ProviderError as exc:
        await fail(session, connection_id, exc.message)
        return []
    except NotAvailable:
        await fail(session, connection_id, "This tool can’t be synced on this deployment.")
        return []

    async with session.begin():
        if not await live(session, connection_id):
            return []
        if directory.identities or directory.principals:
            result = await apply_directory(
                session, workspace_id=workspace_id, connection_id=connection_id, directory=directory
            )
            log.info("sync.directory", identities=len(result.identities), changed=result.changed)
        excluded = {
            (e.kind, e.external_id)
            for e in (
                await session.execute(
                    select(Exclusion).where(Exclusion.provider == connection.provider)
                )
            ).scalars()
        }
        runnable: list[str] = []
        excluded_streams: list[str] = []
        for info in streams:
            is_excluded = info.exclusion is not None and info.exclusion in excluded
            stmt = insert(SyncState).values(
                workspace_id=workspace_id,
                connection_id=connection_id,
                stream=info.key,
                label=info.label,
                detail=info.detail,
                status=SyncStatus.excluded if is_excluded else SyncStatus.pending,
                exclusion_kind=info.exclusion[0] if info.exclusion else None,
                exclusion_target=info.exclusion[1] if info.exclusion else None,
            )
            await session.execute(
                stmt.on_conflict_do_update(
                    index_elements=[SyncState.connection_id, SyncState.stream],
                    set_={
                        "label": stmt.excluded.label,
                        "detail": stmt.excluded.detail,
                        "exclusion_kind": stmt.excluded.exclusion_kind,
                        "exclusion_target": stmt.excluded.exclusion_target,
                        # An exclusion added or lifted since the last run takes effect now.
                        "status": SyncStatus.excluded if is_excluded else SyncStatus.pending,
                    },
                )
            )
            if is_excluded:
                excluded_streams.append(info.key)
            else:
                runnable.append(info.key)
        if excluded_streams:
            # Excluded means never readable: drop anything read before the exclusion.
            hidden, removed = await _forget(session, connection_id, excluded_streams)
            await session.execute(
                update(SyncState)
                .where(
                    SyncState.connection_id == connection_id,
                    SyncState.stream.in_(excluded_streams),
                    SyncState.documents != 0,
                )
                .values(documents=0, cursor=None, backfill_done=False)
            )
            if hidden or removed:
                log.info("sync.excluded_removed", documents=hidden, passages=removed)
        offered = {info.key for info in streams}
        vanished = [
            stream
            for stream in (
                await session.execute(
                    select(SyncState.stream).where(
                        SyncState.connection_id == connection_id,
                        SyncState.created_at < listed_at,
                    )
                )
            ).scalars()
            if stream not in offered
        ]
        if vanished:
            # A stream the tool no longer offers (the bot left the channel, it was
            # deleted) can't be checked for access any more: narrow, never widen.
            hidden, removed = await forget_streams(session, connection_id, vanished)
            log.info("sync.streams_gone", streams=len(vanished), documents=hidden, passages=removed)
        await session.execute(
            update(Connection)
            .where(Connection.id == connection_id, Connection.status != ConnectionStatus.revoked)
            .values(
                status=ConnectionStatus.active,
                connected_at=func.coalesce(Connection.connected_at, _now()),
                last_error=None,
            )
        )
    return runnable


async def forget_streams(
    session: AsyncSession, connection_id: uuid.UUID, streams: list[str]
) -> tuple[int, int]:
    """Streams Luno can no longer read (the bot left the channel, it was deleted):
    everything read from them forgotten, and the streams with it. Returns (documents
    hidden, passages removed)."""
    hidden, removed = await _forget(session, connection_id, streams)
    await session.execute(
        delete(SyncState).where(
            SyncState.connection_id == connection_id, SyncState.stream.in_(streams)
        )
    )
    return hidden, removed


async def count_documents(session: AsyncSession, connection_id: uuid.UUID, stream: str) -> int:
    count: int = (
        await session.execute(
            select(func.count())
            .select_from(Document)
            .where(
                Document.connection_id == connection_id,
                Document.stream == stream,
                Document.deleted_at.is_(None),
            )
        )
    ).scalar_one()
    return count


async def _forget(
    session: AsyncSession, connection_id: uuid.UUID, streams: list[str]
) -> tuple[int, int]:
    """Make everything read from `streams` unreadable: hidden at once (deleted_at),
    its passages gone for good. Returns (documents hidden, passages removed)."""
    documents = select(Document.id).where(
        Document.connection_id == connection_id, Document.stream.in_(streams)
    )
    hidden = _rowcount(
        await session.execute(
            update(Document)
            .where(Document.id.in_(documents), Document.deleted_at.is_(None))
            .values(deleted_at=_now())
        )
    )
    removed = _rowcount(
        await session.execute(delete(Chunk).where(Chunk.document_id.in_(documents)))
    )
    return hidden, removed


def _rowcount(result: Result[Any]) -> int:
    return cast("CursorResult[Any]", result).rowcount


async def fail(session: AsyncSession, connection_id: uuid.UUID, message: str) -> None:
    """The connection stops until an admin acts (`message` says what to do)."""
    async with session.begin():
        await session.execute(
            update(Connection)
            .where(Connection.id == connection_id, Connection.status != ConnectionStatus.revoked)
            .values(status=ConnectionStatus.error, last_error=message[:500])
        )


@dataclass
class PageOutcome:
    more: bool
    retry_after: float | None = None
    stats: IngestStats = field(default_factory=IngestStats)


async def page(
    session: AsyncSession,
    rt: Runtime,
    workspace_id: uuid.UUID,
    connection_id: uuid.UUID,
    stream: str,
) -> PageOutcome:
    """Fetch and apply one page of one stream."""
    async with session.begin():
        connection = await session.get(Connection, connection_id)
        state = await session.get(SyncState, (connection_id, stream))
        if (
            connection is None
            or state is None
            or connection.status
            in (ConnectionStatus.revoked, ConnectionStatus.error, ConnectionStatus.paused)
            or state.status == SyncStatus.excluded
        ):
            return PageOutcome(more=False)
        cursor = state.cursor
        provider, mode = connection.provider, connection.mode
        ctx = await context(session, rt, workspace_id, connection)
        state.status = SyncStatus.running
    try:
        fetched = await connector_for(provider, mode).sync(ctx, stream, cursor)
    except RateLimited as exc:
        return PageOutcome(more=True, retry_after=exc.retry_after)
    except CredentialsRevoked:
        await fail(session, connection_id, RECONNECT)
        return PageOutcome(more=False)
    except ProviderError as exc:
        # This stream stops and says why; the tool's other streams carry on.
        async with session.begin():
            await session.execute(
                update(SyncState)
                .where(SyncState.connection_id == connection_id, SyncState.stream == stream)
                .values(status=SyncStatus.error, last_error=exc.message[:500], last_run_at=_now())
            )
        return PageOutcome(more=False)

    more = fetched.next_cursor is not None
    async with session.begin():
        if not await live(session, connection_id):
            return PageOutcome(more=False)
        if fetched.directory is not None:
            # Who is in what, before the documents that name them in their ACLs.
            await apply_directory(
                session,
                workspace_id=workspace_id,
                connection_id=connection_id,
                directory=fetched.directory,
            )
        stats = await ingest_page(
            session,
            workspace_id=workspace_id,
            connection_id=connection_id,
            provider=provider,
            stream=stream,
            page=fetched,
        )
        documents = await count_documents(session, connection_id, stream)
        await session.execute(
            update(SyncState)
            .where(SyncState.connection_id == connection_id, SyncState.stream == stream)
            .values(
                # Caught up: the next run starts where the connector says (new messages
                # since …), or from the top.
                cursor=fetched.next_cursor if more else fetched.resume,
                backfill_done=SyncState.backfill_done | (not more),
                status=SyncStatus.running if more else SyncStatus.idle,
                documents=documents,
                last_run_at=_now(),
                last_error=None,
            )
        )
        if not more:
            busy = (
                await session.execute(
                    select(func.count())
                    .select_from(SyncState)
                    .where(
                        SyncState.connection_id == connection_id,
                        SyncState.status.in_([SyncStatus.pending, SyncStatus.running]),
                    )
                )
            ).scalar_one()
            if busy == 0:
                await session.execute(
                    update(Connection)
                    .where(Connection.id == connection_id)
                    .values(last_synced_at=_now())
                )
    log.info(
        "sync.page",
        stream_hash=hash(stream) & 0xFFFF,
        created=stats.created,
        updated=stats.updated,
        acl_updated=stats.acl_updated,
        unchanged=stats.unchanged,
        deleted=stats.deleted,
        chunks=stats.chunks,
        more=more,
    )
    return PageOutcome(more=more, stats=stats)


@dataclass(frozen=True)
class PurgeCounts:
    documents: int
    chunks: int
    identities: int
    principals: int


async def purge(
    session: AsyncSession, workspace_id: uuid.UUID, connection_id: uuid.UUID
) -> PurgeCounts:
    """Delete everything derived from a disconnected connection (architecture.md §8.4)."""
    async with session.begin():
        chunks = (
            await session.execute(
                select(func.count())
                .select_from(Chunk)
                .join(Document, Document.id == Chunk.document_id)
                .where(Document.connection_id == connection_id)
            )
        ).scalar_one()
        documents = len(
            (
                await session.execute(
                    delete(Document)
                    .where(Document.connection_id == connection_id)
                    .returning(Document.id)
                )
            ).all()
        )
        principals = len(
            (
                await session.execute(
                    delete(Principal)
                    .where(Principal.connection_id == connection_id)
                    .returning(Principal.id)
                )
            ).all()
        )
        identities = len(
            (
                await session.execute(
                    delete(Identity)
                    .where(Identity.connection_id == connection_id)
                    .returning(Identity.id)
                )
            ).all()
        )
        await session.execute(delete(SyncState).where(SyncState.connection_id == connection_id))
        secret_id = (
            await session.execute(
                select(Connection.secret_id).where(Connection.id == connection_id)
            )
        ).scalar_one_or_none()
        await session.execute(
            update(Connection).where(Connection.id == connection_id).values(secret_id=None)
        )
        if secret_id:
            await session.execute(delete(Secret).where(Secret.id == secret_id))
        if principals or identities:
            await rebuild_closure(session, workspace_id=workspace_id)
    counts = PurgeCounts(documents, chunks, identities, principals)
    log.info("sync.purged", **counts.__dict__)
    return counts


async def embed_batch(
    session: AsyncSession, rt: Runtime, *, limit: int | None = None
) -> tuple[int, float | None]:
    """Embed up to one batch of chunks that are waiting (or were embedded with another
    model). Returns (how many are still waiting, retry-after seconds if rate limited)."""
    embedder = rt.embedder
    stale = or_(Chunk.embedding.is_(None), Chunk.embedding_model != embedder.model)
    async with session.begin():
        rows = (
            await session.execute(
                select(Chunk.id, Chunk.text)
                .where(stale)
                .order_by(Chunk.occurred_at.desc())
                .limit(limit or embedder.batch_size)
            )
        ).all()
    if not rows:
        return 0, None
    try:
        vectors = await embedder.embed([text for _, text in rows], "document")
    except EmbeddingRateLimited as exc:
        return len(rows), exc.retry_after
    async with session.begin():
        for (chunk_id, _), vector in zip(rows, vectors, strict=True):
            await session.execute(
                update(Chunk)
                .where(Chunk.id == chunk_id)
                .values(embedding=vector, embedding_model=embedder.model)
            )
        remaining: int = (
            await session.execute(select(func.count()).select_from(Chunk).where(stale))
        ).scalar_one()
    return remaining, None
