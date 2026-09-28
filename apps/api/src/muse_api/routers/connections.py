import uuid

from fastapi import APIRouter, HTTPException, Request, Response, status
from sqlalchemy import delete, select

from muse_api.auth.deps import CurrentUser, CurrentWorkspace, WorkspaceAdmin
from muse_api.connectors.registry import LIVE, sample_providers
from muse_api.deps import SessionDep
from muse_api.jobs.sync import defer_purge, defer_start
from muse_api.models import AuditEvent, Exclusion, ExclusionKind, User
from muse_api.schemas.connections import (
    ActivityOut,
    ConnectionList,
    ConnectionOut,
    ConnectionUpdate,
    ConnectRequest,
    ConnectStarted,
    StreamExclusion,
    StreamOut,
    StreamPreview,
    StreamPreviewList,
)
from muse_api.schemas.workspaces import ExclusionIn, ExclusionList, ExclusionOut
from muse_api.services import audit
from muse_api.services import connections as connection_service
from muse_api.services.connections import ConnectionView, provider_name

router = APIRouter(prefix="/v1/workspaces/{slug}", tags=["connections"])


def connection_out(v: ConnectionView) -> ConnectionOut:
    return ConnectionOut(
        id=v.id,
        provider=v.provider,
        name=v.name,
        mode=v.mode.value,
        status=v.status.value,
        connected_at=v.connected_at,
        connected_by=v.connected_by,
        last_synced_at=v.last_synced_at,
        last_error=v.last_error,
        documents=v.documents,
        passages=v.passages,
        embedded=v.embedded,
        syncing=v.syncing,
        progress=v.progress,
        streams=[
            StreamOut(
                key=s.key,
                label=s.label,
                detail=s.detail,
                status=s.status.value,
                documents=s.documents,
                backfill_done=s.backfill_done,
                last_run_at=s.last_run_at,
                last_error=s.last_error,
            )
            for s in v.streams
        ],
    )


@router.get("/connections")
async def list_connections(access: CurrentWorkspace, session: SessionDep) -> ConnectionList:
    views = await connection_service.list_connections(session)
    available = sample_providers() if access.workspace.sample_data else frozenset(LIVE)
    return ConnectionList(
        connections=[connection_out(v) for v in views], available=sorted(available)
    )


@router.get("/connections/{provider}")
async def get_connection(
    provider: str, access: CurrentWorkspace, session: SessionDep
) -> ConnectionOut:
    view = await connection_service.get_connection(session, provider)
    if view is None:
        raise HTTPException(404, "That tool isn’t connected.")
    out = connection_out(view)
    async with session.begin():
        events = (
            await session.execute(
                audit.query(limit=20).where(
                    AuditEvent.target_type == "connection",
                    AuditEvent.target_id == str(view.id),
                )
            )
        ).scalars()
        out.activity = [
            ActivityOut(at=e.created_at, actor=e.actor_name, action=e.action, detail=e.detail)
            for e in events
        ]
    return out


@router.patch("/connections/{provider}")
async def update_connection(
    provider: str,
    data: ConnectionUpdate,
    access: WorkspaceAdmin,
    auth: CurrentUser,
    session: SessionDep,
) -> ConnectionOut:
    """Pause (keep what was read, read nothing new) or resume from the saved cursors."""
    connection_id = await connection_service.set_paused(
        session,
        access,
        user_id=auth.user_id,
        user_name=auth.name,
        provider=provider,
        paused=data.paused,
    )
    if not data.paused:
        await defer_start(str(access.workspace.id), str(connection_id))
    view = await connection_service.get_connection(session, provider)
    if view is None:
        raise HTTPException(404, "That tool isn’t connected.")
    return connection_out(view)


@router.put("/connections/{provider}/exclusion")
async def set_stream_exclusion(
    provider: str,
    data: StreamExclusion,
    access: WorkspaceAdmin,
    auth: CurrentUser,
    request: Request,
    session: SessionDep,
) -> ConnectionOut:
    """Leave one stream (a channel, a folder) out, or read it again."""
    connection_id = await connection_service.connection_id_for(session, provider)
    target = None
    for info, _ in await connection_service.preview_streams(
        session, access, provider, request.app.state.http
    ):
        if info.key == data.stream:
            target = info
    if target is None or target.exclusion is None:
        raise HTTPException(400, "That can’t be left out on its own.")
    kind, external_id = target.exclusion
    async with session.begin():
        existing = (
            await session.execute(
                select(Exclusion).where(
                    Exclusion.provider == provider,
                    Exclusion.kind == kind,
                    Exclusion.external_id == external_id,
                )
            )
        ).scalar_one_or_none()
        if data.excluded and existing is None:
            session.add(
                Exclusion(
                    workspace_id=access.workspace.id,
                    provider=provider,
                    kind=kind,
                    external_id=external_id,
                    label=target.label,
                    created_by=auth.user_id,
                )
            )
        elif not data.excluded and existing is not None:
            await session.delete(existing)
        if (existing is None) == data.excluded:
            audit.add(
                session,
                workspace_id=access.workspace.id,
                actor=audit.Actor.user(auth.user_id, auth.name),
                action="excluded" if data.excluded else "included",
                category="access",
                target=(
                    "connection",
                    str(connection_id),
                    f"{target.label} ({provider_name(provider)})",
                ),
                detail=(
                    "Nothing from it is read, and anything already read is deleted"
                    if data.excluded
                    else "Luno reads it again"
                ),
            )
    await defer_start(str(access.workspace.id), str(connection_id))
    view = await connection_service.get_connection(session, provider)
    if view is None:
        raise HTTPException(404, "That tool isn’t connected.")
    return connection_out(view)


@router.get("/connections/{provider}/streams")
async def preview_streams(
    provider: str, access: WorkspaceAdmin, request: Request, session: SessionDep
) -> StreamPreviewList:
    """What connecting the tool would read, so people can leave things out first."""
    streams = await connection_service.preview_streams(
        session, access, provider, request.app.state.http
    )
    return StreamPreviewList(
        streams=[
            StreamPreview(
                key=info.key,
                label=info.label,
                detail=info.detail,
                excludable=info.exclusion is not None,
                excluded=excluded,
            )
            for info, excluded in streams
        ]
    )


@router.post("/connections/{provider}", status_code=status.HTTP_202_ACCEPTED)
async def connect(
    provider: str,
    access: WorkspaceAdmin,
    auth: CurrentUser,
    request: Request,
    session: SessionDep,
    data: ConnectRequest | None = None,
) -> ConnectStarted:
    """Connect a tool for the whole workspace and start reading it. Streams listed in
    `exclude` become exclusions before anything is fetched."""
    exclude: list[tuple[ExclusionKind, str, str]] = []
    if data and data.exclude:
        wanted = set(data.exclude)
        for info, _ in await connection_service.preview_streams(
            session, access, provider, request.app.state.http
        ):
            if info.key in wanted and info.exclusion is not None:
                kind, external_id = info.exclusion
                exclude.append((kind, external_id, info.label))
    connection_id = await connection_service.connect(
        session,
        access,
        user_id=auth.user_id,
        user_name=auth.name,
        provider=provider,
        exclude=exclude,
    )
    await defer_start(str(access.workspace.id), str(connection_id))
    view = await connection_service.get_connection(session, provider)
    return ConnectStarted(connection=connection_out(view) if view else None)


@router.post("/connections/{provider}/sync", status_code=status.HTTP_202_ACCEPTED)
async def resync(provider: str, access: WorkspaceAdmin, session: SessionDep) -> ConnectionOut:
    connection_id = await connection_service.connection_id_for(session, provider)
    await defer_start(str(access.workspace.id), str(connection_id))
    view = await connection_service.get_connection(session, provider)
    if view is None:
        raise HTTPException(404, "That tool isn’t connected.")
    return connection_out(view)


@router.delete("/connections/{provider}", status_code=status.HTTP_202_ACCEPTED)
async def disconnect(
    provider: str, access: WorkspaceAdmin, auth: CurrentUser, session: SessionDep
) -> Response:
    """Stop using a tool at once; everything read from it is deleted by a job."""
    connection_id = await connection_service.disconnect(
        session, access, user_id=auth.user_id, user_name=auth.name, provider=provider
    )
    await defer_purge(
        str(access.workspace.id), str(connection_id), provider_name(provider), auth.name
    )
    return Response(status_code=status.HTTP_202_ACCEPTED)


# ── Privacy: what Luno never reads ───────────────────────────────────────────


@router.get("/exclusions")
async def list_exclusions(access: CurrentWorkspace, session: SessionDep) -> ExclusionList:
    async with session.begin():
        rows = (
            await session.execute(
                select(Exclusion, User.name)
                .outerjoin(User, User.id == Exclusion.created_by)
                .order_by(Exclusion.created_at)
            )
        ).all()
    return ExclusionList(
        exclusions=[
            ExclusionOut(
                id=e.id,
                provider=e.provider,
                kind=e.kind.value,
                external_id=e.external_id,
                label=e.label,
                created_by=name,
                created_at=e.created_at,
            )
            for e, name in rows
        ]
    )


async def _resync(session: SessionDep, workspace_id: uuid.UUID, provider: str) -> None:
    """Exclusions take effect at the next sync start, which also drops what is now
    excluded; run it now for the affected tool."""
    try:
        connection_id = await connection_service.connection_id_for(session, provider)
    except HTTPException:
        return
    await defer_start(str(workspace_id), str(connection_id))


@router.post("/exclusions", status_code=status.HTTP_201_CREATED)
async def add_exclusion(
    data: ExclusionIn, access: WorkspaceAdmin, auth: CurrentUser, session: SessionDep
) -> ExclusionOut:
    async with session.begin():
        existing = (
            await session.execute(
                select(Exclusion).where(
                    Exclusion.provider == data.provider,
                    Exclusion.kind == ExclusionKind(data.kind),
                    Exclusion.external_id == data.external_id,
                )
            )
        ).scalar_one_or_none()
        exclusion = existing or Exclusion(
            workspace_id=access.workspace.id,
            provider=data.provider,
            kind=ExclusionKind(data.kind),
            external_id=data.external_id,
            label=data.label or data.external_id,
            created_by=auth.user_id,
        )
        if existing is None:
            session.add(exclusion)
            audit.add(
                session,
                workspace_id=access.workspace.id,
                actor=audit.Actor.user(auth.user_id, auth.name),
                action="excluded",
                category="access",
                target=("exclusion", data.external_id, f"{exclusion.label} from Luno"),
                detail="Nothing from it is read, and anything already read is deleted",
            )
    await _resync(session, access.workspace.id, data.provider)
    return ExclusionOut(
        id=exclusion.id,
        provider=exclusion.provider,
        kind=exclusion.kind.value,
        external_id=exclusion.external_id,
        label=exclusion.label,
        created_by=auth.name,
        created_at=exclusion.created_at,
    )


@router.delete("/exclusions/{exclusion_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_exclusion(
    exclusion_id: uuid.UUID, access: WorkspaceAdmin, auth: CurrentUser, session: SessionDep
) -> Response:
    async with session.begin():
        removed = (
            await session.execute(
                delete(Exclusion).where(Exclusion.id == exclusion_id).returning(Exclusion)
            )
        ).scalar_one_or_none()
        if removed is None:
            raise HTTPException(404, "That exclusion doesn’t exist.")
        audit.add(
            session,
            workspace_id=access.workspace.id,
            actor=audit.Actor.user(auth.user_id, auth.name),
            action="included",
            category="access",
            target=("exclusion", removed.external_id, f"{removed.label} in Luno again"),
        )
    await _resync(session, access.workspace.id, removed.provider)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
