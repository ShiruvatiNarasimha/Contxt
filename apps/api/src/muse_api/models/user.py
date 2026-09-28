import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, LargeBinary, String, false
from sqlalchemy.orm import Mapped, mapped_column

from muse_api.ids import uuid7
from muse_api.models.base import Base, TimestampMixin


class User(TimestampMixin, Base):
    """A person who can sign in to Luno. Global: not scoped to a workspace.

    `auth_subject` is who the identity provider says they are ("workos:user_01…",
    or "dev:<email>" in dev mode); email is not unique on its own because two
    providers may know the same address.
    """

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("email = lower(email)", name="email_lowercase"),
        Index("ix_users_email", "email"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    auth_subject: Mapped[str] = mapped_column(String(200), unique=True)
    email: Mapped[str] = mapped_column(String(320))
    # Whether the identity provider vouched for the address. Invitations are only
    # accepted for verified addresses.
    email_verified: Mapped[bool] = mapped_column(server_default=false())
    name: Mapped[str] = mapped_column(String(120))
    avatar_url: Mapped[str | None] = mapped_column(String(1000))
    last_seen_at: Mapped[datetime | None]


class AuthSession(TimestampMixin, Base):
    """A signed-in browser (or client). The bearer token is stored only as a hash.

    Sessions slide: each use pushes `expires_at` forward, never past
    `absolute_expires_at`. Signing out or removing the user revokes them at once.
    """

    __tablename__ = "auth_sessions"
    __table_args__ = (Index("ix_auth_sessions_user_id", "user_id"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    token_hash: Mapped[bytes] = mapped_column(LargeBinary(32), unique=True)
    method: Mapped[str] = mapped_column(String(40))
    expires_at: Mapped[datetime]
    absolute_expires_at: Mapped[datetime]
    last_used_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
    user_agent: Mapped[str | None] = mapped_column(String(300))
    # The identity provider's own session, ended too when the person signs out.
    provider_session_id: Mapped[str | None] = mapped_column(String(100))
