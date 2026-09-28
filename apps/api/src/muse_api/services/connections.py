"""Connecting tools: connect, disconnect, resync, and what each connection is doing.

Workspace-wide connections are made by admins. In sample workspaces a tool connects
to the Halcyon sample company at once; real tools go through their OAuth flow
(connectors land provider by provider).
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime

import httpx
from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.connectors.base import ConnectorContext, StreamInfo
from muse_api.connectors.registry import LIVE, connector_for, sample_providers
from muse_api.models import (
    AuditEvent,
    Chunk,
    Connection,
    ConnectionMode,
    ConnectionStatus,
    Document,
    Exclusion,
    ExclusionKind,
    Identity,
    SyncState,
    SyncStatus,
    User,
)
from muse_api.services import audit, exclusions
from muse_api.services.workspaces import WorkspaceAccess

PROVIDER_NAMES: dict[str, str] = {
    "slack": "Slack",
    "google": "Google Workspace",
    "teams": "Microsoft Teams",
    "notion": "Notion",
    "linear": "Linear",
    "github": "GitHub",
    "hubspot": "HubSpot",
    "jira": "Jira",
    "outlook": "Outlook",
    "sharepoint": "SharePoint & OneDrive",
    "confluence": "Confluence",
    "salesforce": "Salesforce",
    "zoom": "Zoom",
    "zendesk": "Zendesk",
    "intercom": "Intercom",
    "asana": "Asana",
}


def provider_name(provider: str) -> str:
    return PROVIDER_NAMES.get(provider, provider.title())


@dataclass(frozen=True)
class StreamView:
    key: str
    label: str
    detail: str | None
    status: SyncStatus
    documents: int
    backfill_done: bool
    last_run_at: datetime | None
    last_error: str | None
    # Can be left out on its own (a channel, a folder).
    excludable: bool = False


@dataclass(frozen=True)
class ConnectionView:
    id: uuid.UUID
    provider: str
    name: str
    mode: ConnectionMode
    status: ConnectionStatus
    connected_at: datetime | None
    connected_by: str | None
    last_synced_at: datetime | None
    last_error: str | None
    documents: int
    passages: int
    embedded: int
    streams: list[StreamView] = field(default_factory=list)

    @property
    def syncing(self) -> bool:
        if self.status in (ConnectionStatus.revoked, ConnectionStatus.error):
            return False
        if self.status == ConnectionStatus.connecting:
            return True
        return (
            any(s.status in (SyncStatus.pending, SyncStatus.running) for s in self.streams)
            or self.embedded < self.passages
        )

    @property
    def progress(self) -> float:
        """0–1: streams backfilled, then passages embedded."""
        if self.status == ConnectionStatus.connecting:
            return 0.05
        live = [s for s in self.streams if s.status != SyncStatus.excluded]
        streams = sum(s.backfill_done for s in live) / len(live) if live else 1.0
        embedded = self.embedded / self.passages if self.passages else 1.0
        return round(0.05 + 0.65 * streams + 0.30 * embedded, 3)


async def _views(session: AsyncSession, provider: str | None = None) -> list[ConnectionView]:
    stmt = (
        select(Connection, User.name)
        .outerjoin(User, User.id == Connection.installed_by)
        .where(Connection.status != ConnectionStatus.revoked)
        .order_by(Connection.created_at)
    )
    if provider:
        stmt = stmt.where(Connection.provider == provider)
    rows = (await session.execute(stmt)).all()
    if not rows:
        return []
    ids = [c.id for c, _ in rows]
    streams: dict[uuid.UUID, list[StreamView]] = {i: [] for i in ids}
    for s in (
        await session.execute(
            select(SyncState).where(SyncState.connection_id.in_(ids)).order_by(SyncState.stream)
        )
    ).scalars():
        streams[s.connection_id].append(
            StreamView(
                key=s.stream,
                label=s.label,
                detail=s.detail,
                status=s.status,
                documents=s.documents,
                backfill_done=s.backfill_done,
                last_run_at=s.last_run_at,
                last_error=s.last_error,
                excludable=s.exclusion_kind is not None,
            )
        )
    counts = {
        cid: (docs, passages, embedded)
        for cid, docs, passages, embedded in (
            await session.execute(
                select(
                    Document.connection_id,
                    func.count(func.distinct(Document.id)),
                    func.count(Chunk.id),
                    func.count(Chunk.embedding),
                )
                .outerjoin(Chunk, Chunk.document_id == Document.id)
                .where(Document.connection_id.in_(ids), Document.deleted_at.is_(None))
                .group_by(Document.connection_id)
            )
        ).all()
    }
    return [
        ConnectionView(
            id=c.id,
            provider=c.provider,
            name=provider_name(c.provider),
            mode=c.mode,
            status=c.status,
            connected_at=c.connected_at or c.created_at,
            connected_by=installer,
            last_synced_at=c.last_synced_at,
            last_error=c.last_error,
            documents=counts.get(c.id, (0, 0, 0))[0],
            passages=counts.get(c.id, (0, 0, 0))[1],
            embedded=counts.get(c.id, (0, 0, 0))[2],
            streams=streams[c.id],
        )
        for c, installer in rows
    ]


async def list_connections(session: AsyncSession) -> tuple[list[ConnectionView], int]:
    """The workspace's connections, and how many people their directories know."""
    async with session.begin():
        views = await _views(session)
        people = (
            await session.execute(
                select(func.count()).select_from(Identity).where(Identity.is_bot.is_(False))
            )
        ).scalar_one()
    return views, people


async def get_connection(session: AsyncSession, provider: str) -> ConnectionView | None:
    async with session.begin():
        views = await _views(session, provider)
    return views[0] if views else None


def available(access: WorkspaceAccess, provider: str) -> bool:
    if access.workspace.sample_data:
        return provider in sample_providers()
    return provider in LIVE


async def preview_streams(
    session: AsyncSession, access: WorkspaceAccess, provider: str, http: httpx.AsyncClient
) -> list[tuple[StreamInfo, bool]]:
    """What connecting `provider` would read, before connecting it, with whether each
    stream is already excluded. Only the sample company knows this in advance; real
    tools list their streams after access is granted."""
    if not access.workspace.sample_data or provider not in sample_providers():
        return []
    ctx = ConnectorContext(
        workspace_id=access.workspace.id,
        workspace_name=access.workspace.name,
        connection_id=uuid.UUID(int=0),
        mode=ConnectionMode.sample,
        settings={},
        http=http,
    )
    streams = await connector_for(provider, ConnectionMode.sample).streams(ctx)
    async with session.begin():
        excluded = {
            (e.kind, e.external_id)
            for e in (
                await session.execute(select(Exclusion).where(Exclusion.provider == provider))
            ).scalars()
        }
    return [(s, s.exclusion is not None and s.exclusion in excluded) for s in streams]


async def connect(
    session: AsyncSession,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    user_name: str,
    provider: str,
    exclude: list[tuple[ExclusionKind, str, str]] | None = None,
) -> uuid.UUID:
    """Create (or revive) the workspace's connection to `provider`, ready to sync.
    `exclude` lists (kind, external id, label) targets never to read, recorded before
    the first sync can fetch anything."""
    if provider not in PROVIDER_NAMES:
        raise HTTPException(404, "Luno doesn’t know that tool.")
    sample = access.workspace.sample_data
    if not available(access, provider):
        if sample:
            raise HTTPException(
                409,
                f"The sample company doesn’t use {provider_name(provider)}. "
                "Create a workspace for your own tools to connect it.",
            )
        raise HTTPException(
            409,
            f"{provider_name(provider)} isn’t set up on this deployment yet. "
            "An administrator needs to add its OAuth app.",
        )
    workspace_id = access.workspace.id
    mode = ConnectionMode.sample if sample else ConnectionMode.live
    async with session.begin():
        stmt = insert(Connection).values(
            workspace_id=workspace_id,
            provider=provider,
            mode=mode,
            status=ConnectionStatus.connecting,
            installed_by=user_id,
            owner_user_id=None,
        )
        connection_id: uuid.UUID = (
            await session.execute(
                stmt.on_conflict_do_update(
                    constraint="uq_connections_workspace_provider_owner",
                    set_={
                        "status": ConnectionStatus.connecting,
                        "installed_by": user_id,
                        "revoked_at": None,
                        "last_error": None,
                        "connected_at": None,
                        "last_synced_at": None,
                    },
                    # Reconnecting a live connection keeps its secret; a revoked one
                    # starts over.
                    where=Connection.status == ConnectionStatus.revoked,
                ).returning(Connection.id)
            )
        ).scalar_one_or_none() or (
            await session.execute(
                select(Connection.id).where(
                    Connection.provider == provider, Connection.owner_user_id.is_(None)
                )
            )
        ).scalar_one()
        for kind, external_id, label in exclude or []:
            await session.execute(
                insert(Exclusion)
                .values(
                    workspace_id=workspace_id,
                    provider=provider,
                    kind=kind,
                    external_id=external_id,
                    label=label,
                    created_by=user_id,
                )
                .on_conflict_do_nothing(constraint="uq_exclusions_target")
            )
        audit.add(
            session,
            workspace_id=workspace_id,
            actor=audit.Actor.user(user_id, user_name),
            action="connected",
            category="connection",
            target=("connection", str(connection_id), provider_name(provider)),
            detail="Sample company data" if sample else None,
        )
    return connection_id


async def disconnect(
    session: AsyncSession,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    user_name: str,
    provider: str,
) -> uuid.UUID:
    """Revoke at once — nothing from the tool is usable after this commits — and
    leave the purge of every derived row to a job."""
    now = datetime.now(UTC)
    async with session.begin():
        connection_id = (
            await session.execute(
                update(Connection)
                .where(
                    Connection.provider == provider,
                    Connection.owner_user_id.is_(None),
                    Connection.status != ConnectionStatus.revoked,
                )
                .values(status=ConnectionStatus.revoked, revoked_at=now)
                .returning(Connection.id)
            )
        ).scalar_one_or_none()
        if connection_id is None:
            raise HTTPException(404, "That tool isn’t connected.")
        await session.execute(
            update(Document)
            .where(Document.connection_id == connection_id, Document.deleted_at.is_(None))
            .values(deleted_at=now)
        )
        audit.add(
            session,
            workspace_id=access.workspace.id,
            actor=audit.Actor.user(user_id, user_name),
            action="disconnected",
            category="connection",
            target=("connection", str(connection_id), provider_name(provider)),
            detail="Everything read from it is being deleted",
        )
    return connection_id


async def connection_id_for(session: AsyncSession, provider: str) -> uuid.UUID:
    async with session.begin():
        connection_id = (
            await session.execute(
                select(Connection.id).where(
                    Connection.provider == provider,
                    Connection.owner_user_id.is_(None),
                    Connection.status != ConnectionStatus.revoked,
                )
            )
        ).scalar_one_or_none()
    if connection_id is None:
        raise HTTPException(404, "That tool isn’t connected.")
    return connection_id


async def set_paused(
    session: AsyncSession,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    user_name: str,
    provider: str,
    paused: bool,
) -> uuid.UUID:
    async with session.begin():
        connection_id = (
            await session.execute(
                update(Connection)
                .where(
                    Connection.provider == provider,
                    Connection.owner_user_id.is_(None),
                    Connection.status != ConnectionStatus.revoked,
                )
                .values(status=ConnectionStatus.paused if paused else ConnectionStatus.active)
                .returning(Connection.id)
            )
        ).scalar_one_or_none()
        if connection_id is None:
            raise HTTPException(404, "That tool isn’t connected.")
        audit.add(
            session,
            workspace_id=access.workspace.id,
            actor=audit.Actor.user(user_id, user_name),
            action="paused" if paused else "resumed",
            category="connection",
            target=("connection", str(connection_id), provider_name(provider)),
            detail="What was read stays; nothing new is read" if paused else None,
        )
    return connection_id


async def set_stream_excluded(
    session: AsyncSession,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    user_name: str,
    provider: str,
    stream: str,
    excluded: bool,
) -> uuid.UUID:
    """Leave one stream (a channel, a folder) out, or read it again. Leaving it out
    hides what was read from it at once; the next sync start deletes it for good."""
    connection_id = await connection_id_for(session, provider)
    async with session.begin():
        state = await session.get(SyncState, (connection_id, stream))
        if state is None or state.exclusion_kind is None or state.exclusion_target is None:
            raise HTTPException(400, "That can’t be left out on its own.")
        audit_target = (
            "connection",
            str(connection_id),
            f"{state.label} ({provider_name(provider)})",
        )
        if excluded:
            await exclusions.add(
                session,
                access,
                user_id=user_id,
                user_name=user_name,
                provider=provider,
                kind=state.exclusion_kind,
                external_id=state.exclusion_target,
                label=state.label,
                audit_target=audit_target,
            )
            await session.execute(
                update(Document)
                .where(
                    Document.connection_id == connection_id,
                    Document.stream == stream,
                    Document.deleted_at.is_(None),
                )
                .values(deleted_at=datetime.now(UTC))
            )
        else:
            await exclusions.remove(
                session,
                access,
                user_id=user_id,
                user_name=user_name,
                target=(provider, state.exclusion_kind, state.exclusion_target),
                audit_target=audit_target,
            )
        state.status = SyncStatus.excluded if excluded else SyncStatus.pending
    return connection_id


@dataclass(frozen=True)
class ActivityView:
    at: datetime
    actor: str
    action: str
    target: str
    detail: str | None


async def activity(
    session: AsyncSession, connection_id: uuid.UUID, limit: int = 20
) -> list[ActivityView]:
    """The connection's audit trail, newest first."""
    async with session.begin():
        events = (
            await session.execute(
                audit.query(limit=limit).where(
                    AuditEvent.target_type == "connection",
                    AuditEvent.target_id == str(connection_id),
                )
            )
        ).scalars()
        return [
            ActivityView(
                at=e.created_at,
                actor=e.actor_name,
                action=e.action,
                target=e.target_label,
                detail=e.detail,
            )
            for e in events
        ]
