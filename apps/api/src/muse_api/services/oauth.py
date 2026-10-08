"""Connecting a real tool over OAuth (architecture.md §6.2, security.md §2).

`begin` records a single-use state and returns the provider's consent page. The
provider sends the admin back to the web app, which hands the code and state to
`finish` with the admin's own session. Only then does a connection exist: its tokens
are encrypted before they are stored, and the tool's account is routed to this
workspace for its webhooks. The state is kept only as a hash, expires in minutes, and
is bound to the admin who started, so a code can't be replayed or redeemed by
someone else.
"""

import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.connectors.oauth import InstallFailed
from muse_api.connectors.registry import OAUTH
from muse_api.models import OAuthState, Workspace
from muse_api.runtime import Runtime
from muse_api.services import connections, workspaces
from muse_api.services.connections import provider_name
from muse_api.services.workspaces import WorkspaceAccess

STATE_TTL = timedelta(minutes=10)


def _hash(state: str) -> bytes:
    return hashlib.sha256(state.encode()).digest()


async def begin(
    session: AsyncSession,
    rt: Runtime,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    provider: str,
) -> str:
    """Where to send the admin to grant access."""
    oauth = OAUTH.get(provider)
    if oauth is None or not connections.available(access, provider, rt.settings):
        raise HTTPException(
            409,
            f"{provider_name(provider)} isn’t set up on this deployment yet. "
            "An administrator needs to add its OAuth app.",
        )
    state = secrets.token_urlsafe(32)
    now = datetime.now(UTC)
    async with session.begin():
        await session.execute(delete(OAuthState).where(OAuthState.expires_at < now))
        session.add(
            OAuthState(
                state_hash=_hash(state),
                user_id=user_id,
                workspace_id=access.workspace.id,
                provider=provider,
                expires_at=now + STATE_TTL,
            )
        )
    return oauth.authorize_url(rt.settings, state)


@dataclass(frozen=True)
class Finished:
    slug: str
    provider: str
    connection_id: uuid.UUID | None
    # Why nothing was connected, for the admin.
    error: str | None = None


async def finish(
    session: AsyncSession,
    rt: Runtime,
    *,
    user_id: uuid.UUID,
    user_name: str,
    provider: str,
    state: str,
    code: str | None,
    error: str | None,
) -> Finished:
    """Redeem the provider's answer. The state is spent whatever happens next."""
    async with session.begin():
        pending = (
            await session.execute(
                delete(OAuthState)
                .where(OAuthState.state_hash == _hash(state))
                .returning(OAuthState)
            )
        ).scalar_one_or_none()
    if (
        pending is None
        or pending.provider != provider
        or pending.user_id != user_id
        or pending.expires_at < datetime.now(UTC)
    ):
        raise HTTPException(
            400, "That connection link has expired or was already used. Start connecting again."
        )
    async with session.begin():
        slug = (
            await session.execute(
                select(Workspace.slug).where(Workspace.id == pending.workspace_id)
            )
        ).scalar_one_or_none()
    access = await workspaces.access(session, slug=slug, user_id=user_id) if slug else None
    if access is None or not access.is_admin or slug is None:
        raise HTTPException(403, "Only workspace owners and admins can connect tools.")

    name = provider_name(provider)
    if error or not code:
        return Finished(
            slug,
            provider,
            None,
            f"{name} wasn’t connected: access wasn’t granted."
            if error == "access_denied"
            else f"{name} wasn’t connected. Try again.",
        )
    try:
        installation = await OAUTH[provider].exchange(rt.http, rt.settings, code)
    except InstallFailed as exc:
        return Finished(slug, provider, None, str(exc))
    try:
        connection_id = await connections.install(
            session,
            rt,
            access,
            user_id=user_id,
            user_name=user_name,
            provider=provider,
            installation=installation,
        )
    except HTTPException as exc:
        return Finished(slug, provider, None, str(exc.detail))
    return Finished(slug, provider, connection_id)
