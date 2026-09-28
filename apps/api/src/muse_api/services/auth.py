"""Sign-in sessions: create them after the identity provider vouches for someone,
resolve them on every request, end them at sign-out.

The token itself is returned once, at sign-in; the database keeps a hash.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import structlog
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.auth.tokens import SESSION_PREFIX, hash_token, looks_like, new_token
from muse_api.auth.workos import Authentication
from muse_api.config import Settings
from muse_api.models import AuthSession, User

log = structlog.get_logger(__name__)

# Writing `last_used_at` on every request would turn reads into writes; once every
# few minutes is enough to slide the expiry and show "last active".
TOUCH_EVERY = timedelta(minutes=5)


@dataclass(frozen=True)
class IssuedSession:
    token: str
    expires_at: datetime
    user: User


@dataclass(frozen=True)
class Authenticated:
    user_id: uuid.UUID
    session_id: uuid.UUID
    email: str
    name: str


def _now() -> datetime:
    return datetime.now(UTC)


async def _upsert_user(
    session: AsyncSession, *, subject: str, email: str, name: str, avatar_url: str | None
) -> User:
    stmt = (
        insert(User)
        .values(
            auth_subject=subject,
            email=email.lower(),
            name=name,
            avatar_url=avatar_url,
            last_seen_at=_now(),
        )
        .on_conflict_do_update(
            index_elements=[User.auth_subject],
            set_={
                "email": email.lower(),
                "name": name,
                "avatar_url": avatar_url,
                "last_seen_at": _now(),
            },
        )
        .returning(User)
    )
    user: User = (await session.execute(stmt)).scalar_one()
    return user


async def _issue(
    session: AsyncSession,
    settings: Settings,
    *,
    user: User,
    method: str,
    user_agent: str | None,
    provider_session_id: str | None = None,
) -> IssuedSession:
    token = new_token(SESSION_PREFIX)
    now = _now()
    absolute = now + timedelta(days=settings.session_max_days)
    expires = min(now + timedelta(days=settings.session_idle_days), absolute)
    session.add(
        AuthSession(
            user_id=user.id,
            token_hash=hash_token(token),
            method=method,
            expires_at=expires,
            absolute_expires_at=absolute,
            last_used_at=now,
            user_agent=(user_agent or "")[:300] or None,
            provider_session_id=provider_session_id,
        )
    )
    return IssuedSession(token=token, expires_at=expires, user=user)


async def sign_in_dev(
    session: AsyncSession,
    settings: Settings,
    *,
    email: str,
    name: str,
    user_agent: str | None,
) -> IssuedSession:
    """Dev mode only: trust the name and email the person typed."""
    async with session.begin():
        user = await _upsert_user(
            session, subject=f"dev:{email.lower()}", email=email, name=name, avatar_url=None
        )
        issued = await _issue(session, settings, user=user, method="dev", user_agent=user_agent)
    log.info("auth.signed_in", method="dev", user_id=str(user.id))
    return issued


async def sign_in_workos(
    session: AsyncSession,
    settings: Settings,
    authentication: Authentication,
    *,
    user_agent: str | None,
) -> IssuedSession:
    who = authentication.user
    async with session.begin():
        user = await _upsert_user(
            session,
            subject=f"workos:{who.id}",
            email=who.email,
            name=who.name,
            avatar_url=who.avatar_url,
        )
        issued = await _issue(
            session,
            settings,
            user=user,
            method=f"workos:{authentication.method or 'unknown'}",
            user_agent=user_agent,
            provider_session_id=authentication.session_id,
        )
    log.info("auth.signed_in", method="workos", user_id=str(user.id))
    return issued


async def resolve(session: AsyncSession, settings: Settings, token: str) -> Authenticated | None:
    """The live session for a bearer token, or None. Slides the expiry when used."""
    if not looks_like(token, SESSION_PREFIX):
        return None
    now = _now()
    async with session.begin():
        row = (
            await session.execute(
                select(AuthSession, User)
                .join(User, User.id == AuthSession.user_id)
                .where(
                    AuthSession.token_hash == hash_token(token),
                    AuthSession.revoked_at.is_(None),
                    AuthSession.expires_at > now,
                )
            )
        ).one_or_none()
        if row is None:
            return None
        auth_session, user = row
        if now - auth_session.last_used_at >= TOUCH_EVERY:
            await session.execute(
                update(AuthSession)
                .where(AuthSession.id == auth_session.id)
                .values(
                    last_used_at=now,
                    expires_at=min(
                        now + timedelta(days=settings.session_idle_days),
                        auth_session.absolute_expires_at,
                    ),
                )
            )
            await session.execute(update(User).where(User.id == user.id).values(last_seen_at=now))
    return Authenticated(
        user_id=user.id, session_id=auth_session.id, email=user.email, name=user.name
    )


async def sign_out(session: AsyncSession, session_id: uuid.UUID) -> str | None:
    """Revoke a session. Returns the identity provider's session id, if any, to end too."""
    async with session.begin():
        provider_session_id = (
            await session.execute(
                update(AuthSession)
                .where(AuthSession.id == session_id, AuthSession.revoked_at.is_(None))
                .values(revoked_at=_now())
                .returning(AuthSession.provider_session_id)
            )
        ).scalar_one_or_none()
    log.info("auth.signed_out", session_id=str(session_id))
    return provider_session_id
