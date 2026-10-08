"""Request authentication and workspace resolution, as FastAPI dependencies.

Every authenticated route depends on `CurrentUser`; every workspace route on
`CurrentWorkspace` (or `WorkspaceAdmin`), which also binds the request's database
session to that workspace for row-level security. There is no other path: a route
that forgets these gets no user and sees no tenant rows.
"""

from typing import Annotated

import structlog
from fastapi import Depends, HTTPException, Path, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from muse_api import tenancy
from muse_api.config import Settings
from muse_api.deps import SessionDep
from muse_api.mail import Mailer, create_mailer
from muse_api.services import auth as auth_service
from muse_api.services import workspaces as workspace_service
from muse_api.services.auth import Authenticated
from muse_api.services.workspaces import WorkspaceAccess

_bearer = HTTPBearer(
    auto_error=False,
    bearerFormat="opaque",
    description="A session token from sign-in (`luno_st_…`).",
)


def unauthorized(detail: str = "Sign in to continue.") -> HTTPException:
    return HTTPException(401, detail, headers={"WWW-Authenticate": "Bearer"})


def get_settings_dep(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


SettingsDep = Annotated[Settings, Depends(get_settings_dep)]


def get_mailer(request: Request, settings: SettingsDep) -> Mailer:
    return create_mailer(settings, request.app.state.http)


MailerDep = Annotated[Mailer, Depends(get_mailer)]


async def current_user(
    session: SessionDep,
    settings: SettingsDep,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Authenticated:
    if credentials is None:
        raise unauthorized()
    auth = await auth_service.resolve(session, settings, credentials.credentials)
    if auth is None:
        raise unauthorized("Your session has ended. Sign in again.")
    tenancy.bind(session, workspace_id=None, user_id=auth.user_id)
    tenancy.bind_verified_email(session, auth.email if auth.email_verified else None)
    structlog.contextvars.bind_contextvars(user_id=str(auth.user_id))
    return auth


CurrentUser = Annotated[Authenticated, Depends(current_user)]


async def current_workspace(
    session: SessionDep,
    auth: CurrentUser,
    slug: Annotated[str, Path(min_length=1, max_length=48, pattern=r"^[a-z0-9-]+$")],
) -> WorkspaceAccess:
    access = await workspace_service.access(session, slug=slug, user_id=auth.user_id)
    if access is None:
        # Same answer whether the workspace doesn't exist or isn't yours.
        raise HTTPException(404, "Workspace not found.")
    structlog.contextvars.bind_contextvars(workspace_id=str(access.workspace.id))
    return access


CurrentWorkspace = Annotated[WorkspaceAccess, Depends(current_workspace)]


async def workspace_admin(access: CurrentWorkspace) -> WorkspaceAccess:
    if not access.is_admin:
        raise HTTPException(403, "Only workspace owners and admins can do this.")
    return access


WorkspaceAdmin = Annotated[WorkspaceAccess, Depends(workspace_admin)]
