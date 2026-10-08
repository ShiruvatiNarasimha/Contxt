from fastapi import APIRouter, Request

from muse_api.auth.deps import CurrentUser
from muse_api.deps import SessionDep
from muse_api.jobs.sync import defer_start
from muse_api.routers.connections import connection_out
from muse_api.schemas.connections import OAuthCallbackIn, OAuthCallbackOut
from muse_api.services import connections as connection_service
from muse_api.services import oauth, workspaces

router = APIRouter(prefix="/v1/oauth", tags=["connections"])


@router.post("/{provider}/callback")
async def finish_install(
    provider: str, data: OAuthCallbackIn, auth: CurrentUser, request: Request, session: SessionDep
) -> OAuthCallbackOut:
    """Redeem a provider's OAuth answer (the web app forwards it with the admin's own
    session). The state is single use and bound to the admin who started; a refusal
    by the provider comes back as `error`, with the workspace to return to."""
    done = await oauth.finish(
        session,
        request.app.state.runtime,
        user_id=auth.user_id,
        user_name=auth.name,
        provider=provider,
        state=data.state,
        code=data.code,
        error=data.error,
    )
    view = None
    if done.connection_id is not None:
        access = await workspaces.access(session, slug=done.slug, user_id=auth.user_id)
        if access is not None:
            await defer_start(str(access.workspace.id), str(done.connection_id))
            view = await connection_service.get_connection(session, provider)
    return OAuthCallbackOut(
        slug=done.slug,
        provider=provider,
        connection=connection_out(view) if view else None,
        error=done.error,
    )
