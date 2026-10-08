from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from muse_api.auth.deps import CurrentUser, SettingsDep
from muse_api.auth.workos import WorkOSClient, WorkOSError
from muse_api.deps import SessionDep
from muse_api.schemas.auth import (
    AuthConfig,
    AuthorizationURL,
    DevSignIn,
    SessionOut,
    UserOut,
    WorkOSAuthorize,
    WorkOSCallback,
)
from muse_api.services import auth as auth_service
from muse_api.services.auth import IssuedSession

router = APIRouter(prefix="/v1/auth", tags=["auth"])

# WorkOS reports these when it needs the person to do something on its own pages
# first; AuthKit normally handles them before redirecting back.
_WORKOS_MESSAGES = {
    "email_verification_required": "Verify your email address, then sign in again.",
    "sso_required": "Your company requires single sign-on. Use “Single sign-on (SSO)”.",
    "organization_selection_required": "Choose your organization on the sign-in page.",
}


def _client_user_agent(request: Request) -> str | None:
    # The web app calls us server-side and forwards the browser's user agent.
    return request.headers.get("x-client-user-agent") or request.headers.get("user-agent")


def _session_out(issued: IssuedSession) -> SessionOut:
    return SessionOut(
        token=issued.token,
        expires_at=issued.expires_at,
        user=UserOut(
            id=issued.user.id,
            name=issued.user.name,
            email=issued.user.email,
            avatar_url=issued.user.avatar_url,
        ),
    )


def _workos(request: Request, settings: SettingsDep) -> WorkOSClient:
    if settings.auth_mode != "workos":
        raise HTTPException(404, "WorkOS sign-in isn't enabled on this deployment.")
    return WorkOSClient(settings, request.app.state.http)


WorkOSDep = Annotated[WorkOSClient, Depends(_workos)]


@router.get("/config")
async def auth_config(settings: SettingsDep) -> AuthConfig:
    return AuthConfig(mode=settings.auth_mode, providers=["google", "microsoft", "email", "sso"])


@router.post("/dev", status_code=status.HTTP_201_CREATED)
async def dev_sign_in(
    data: DevSignIn, request: Request, session: SessionDep, settings: SettingsDep
) -> SessionOut:
    """Sign in by name and email, no password. Only in dev mode (never in production)."""
    if settings.auth_mode != "dev" or settings.is_production:
        raise HTTPException(404, "Dev sign-in isn't enabled on this deployment.")
    issued = await auth_service.sign_in_dev(
        session,
        settings,
        email=str(data.email),
        name=data.name,
        user_agent=_client_user_agent(request),
    )
    return _session_out(issued)


@router.post("/workos/authorize")
async def workos_authorize(
    data: WorkOSAuthorize, settings: SettingsDep, workos: WorkOSDep
) -> AuthorizationURL:
    """Where to send the browser to sign in. The web app keeps `state` and the PKCE
    verifier in a cookie and checks them when WorkOS redirects back."""
    expected = f"{settings.web_url.rstrip('/')}/auth/callback"
    if data.redirect_uri != expected:
        raise HTTPException(400, "That redirect address isn't allowed.")
    url = workos.authorization_url(
        provider=data.provider,
        redirect_uri=data.redirect_uri,
        state=data.state,
        code_challenge=data.code_challenge,
        login_hint=str(data.login_hint) if data.login_hint else None,
        screen_hint=data.screen_hint,
    )
    return AuthorizationURL(url=url)


@router.post("/workos/callback", status_code=status.HTTP_201_CREATED)
async def workos_callback(
    data: WorkOSCallback,
    request: Request,
    session: SessionDep,
    settings: SettingsDep,
    workos: WorkOSDep,
) -> SessionOut:
    try:
        authentication = await workos.authenticate_with_code(
            code=data.code,
            code_verifier=data.code_verifier,
            user_agent=_client_user_agent(request),
        )
    except WorkOSError as exc:
        message = _WORKOS_MESSAGES.get(exc.code or "", "Sign-in didn’t complete. Try again.")
        raise HTTPException(400, message) from exc
    issued = await auth_service.sign_in_workos(
        session, settings, authentication, user_agent=_client_user_agent(request)
    )
    return _session_out(issued)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    auth: CurrentUser, request: Request, session: SessionDep, settings: SettingsDep
) -> Response:
    provider_session_id = await auth_service.sign_out(session, auth.session_id)
    if provider_session_id and settings.auth_mode == "workos":
        await WorkOSClient(settings, request.app.state.http).revoke_session(provider_session_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
