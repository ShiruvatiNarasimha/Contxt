"""Connecting tools: connect, disconnect, resync, and what each connection is doing.

Workspace-wide connections are made by admins. In sample workspaces a tool connects
to the Halcyon sample company at once; real tools go through their OAuth flow
(connectors land provider by provider).
"""

import json
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime

import httpx
from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.config import Settings
from muse_api.connectors.base import ConnectorContext, StreamInfo
from muse_api.connectors.oauth import Installation
from muse_api.connectors.registry import connector_for, live_providers, sample_providers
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
    ProviderAccount,
    Secret,
    SyncState,
    SyncStatus,
    User,
)
from muse_api.runtime import Runtime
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


def available(access: WorkspaceAccess, provider: str, settings: Settings) -> bool:
    if access.workspace.sample_data:
        return provider in sample_providers()
    return provider in live_providers(settings)


def available_providers(access: WorkspaceAccess, settings: Settings) -> frozenset[str]:
    return sample_providers() if access.workspace.sample_data else live_providers(settings)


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
    """Create (or revive) a sample workspace's connection to the sample company's
    `provider`, ready to sync. `exclude` lists (kind, external id, label) targets never
    to read, recorded before the first sync can fetch anything. Real tools are
    installed over OAuth instead (`install`)."""
    if provider not in PROVIDER_NAMES:
        raise HTTPException(404, "Luno doesn’t know that tool.")
    if not access.workspace.sample_data:
        # Real tools are installed over OAuth (services/oauth.py), never created here.
        raise HTTPException(409, f"{provider_name(provider)} connects through its own sign-in.")
    if provider not in sample_providers():
        raise HTTPException(
            409,
            f"The sample company doesn’t use {provider_name(provider)}. "
            "Create a workspace for your own tools to connect it.",
        )
    workspace_id = access.workspace.id
    mode = ConnectionMode.sample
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
            detail="Sample company data",
        )
    return connection_id


async def install(
    session: AsyncSession,
    rt: Runtime,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    user_name: str,
    provider: str,
    installation: Installation,
) -> uuid.UUID:
    """Keep what a provider granted and ready the workspace's connection to sync: the
    tokens encrypted (bound to this workspace), the tool's account routed here for its
    webhooks. One Luno workspace per tool account."""
    workspace_id = access.workspace.id
    sealed = await rt.encryptor.encrypt(
        json.dumps(installation.credentials).encode(), workspace_id=workspace_id
    )
    now = datetime.now(UTC)
    async with session.begin():
        route = await session.get(
            ProviderAccount, (provider, installation.external_account_id), with_for_update=True
        )
        if route is not None and route.workspace_id != workspace_id:
            # Never say which workspace: that would leak across tenants.
            raise HTTPException(
                409,
                f"This {provider_name(provider)} workspace is already connected to another "
                "Luno workspace. Disconnect it there first.",
            )
        secret = Secret(
            workspace_id=workspace_id,
            purpose=f"{provider}:oauth",
            ciphertext=sealed.ciphertext,
            encrypted_dek=sealed.encrypted_dek,
            key_id=sealed.key_id,
        )
        session.add(secret)
        await session.flush()
        connection = (
            await session.execute(
                select(Connection).where(
                    Connection.provider == provider, Connection.owner_user_id.is_(None)
                )
            )
        ).scalar_one_or_none()
        replaced = connection.secret_id if connection is not None else None
        if connection is None:
            connection = Connection(workspace_id=workspace_id, provider=provider)
            session.add(connection)
        connection.mode = ConnectionMode.live
        connection.status = ConnectionStatus.connecting
        connection.installed_by = user_id
        connection.secret_id = secret.id
        connection.scopes = installation.scopes
        connection.external_account_id = installation.external_account_id
        connection.external_account_name = installation.external_account_name
        connection.settings = {**(connection.settings or {}), **installation.settings}
        connection.revoked_at = None
        connection.last_error = None
        await session.flush()
        if replaced is not None:
            await session.execute(delete(Secret).where(Secret.id == replaced))
        if route is None:
            session.add(
                ProviderAccount(
                    provider=provider,
                    external_account_id=installation.external_account_id,
                    workspace_id=workspace_id,
                    connection_id=connection.id,
                )
            )
        else:
            route.connection_id = connection.id
        audit.add(
            session,
            workspace_id=workspace_id,
            actor=audit.Actor.user(user_id, user_name),
            action="connected",
            category="connection",
            target=("connection", str(connection.id), provider_name(provider)),
            detail=installation.external_account_name,
            attributes={"scopes": installation.scopes, "at": now.isoformat()},
        )
    return connection.id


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
    connection_id = await revoke(
        session,
        workspace_id=access.workspace.id,
        provider=provider,
        actor=audit.Actor.user(user_id, user_name),
        detail="Everything read from it is being deleted",
    )
    if connection_id is None:
        raise HTTPException(404, "That tool isn’t connected.")
    return connection_id


async def revoke(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    provider: str,
    actor: audit.Actor,
    detail: str,
    connection_id: uuid.UUID | None = None,
) -> uuid.UUID | None:
    """Stop using the workspace's connection to `provider` (only if it is still
    `connection_id`, when given): everything read from it hidden in this transaction,
    its webhooks routed nowhere. Returns the connection's id, or None when it isn't
    connected. The caller queues the purge."""
    now = datetime.now(UTC)
    async with session.begin():
        # Locked for update: a sync page writing at this moment holds a key-share lock
        # on the row (sync.live), so it finishes first and its documents are hidden
        # below — or it waits, sees the connection revoked, and writes nothing.
        stmt = select(Connection.id).where(
            Connection.provider == provider,
            Connection.owner_user_id.is_(None),
            Connection.status != ConnectionStatus.revoked,
        )
        if connection_id is not None:
            stmt = stmt.where(Connection.id == connection_id)
        found = (await session.execute(stmt.with_for_update())).scalar_one_or_none()
        if found is None:
            return None
        await session.execute(
            update(Connection)
            .where(Connection.id == found)
            .values(status=ConnectionStatus.revoked, revoked_at=now)
        )
        await session.execute(
            update(Document)
            .where(Document.connection_id == found, Document.deleted_at.is_(None))
            .values(deleted_at=now)
        )
        # Its webhooks go nowhere from now on, and the account can be connected elsewhere.
        await session.execute(delete(ProviderAccount).where(ProviderAccount.connection_id == found))
        audit.add(
            session,
            workspace_id=workspace_id,
            actor=actor,
            action="disconnected",
            category="connection",
            target=("connection", str(found), provider_name(provider)),
            detail=detail,
        )
    return found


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
