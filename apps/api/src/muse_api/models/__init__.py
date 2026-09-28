# Import every model here so `Base.metadata` is complete for Alembic.
from muse_api.models.base import TENANT_TABLES, Base
from muse_api.models.user import AuthSession, User
from muse_api.models.waitlist import WaitlistEntry
from muse_api.models.workspace import (
    Invitation,
    MemberRole,
    Membership,
    MemberStatus,
    Region,
    Workspace,
)

__all__ = [
    "TENANT_TABLES",
    "AuthSession",
    "Base",
    "Invitation",
    "MemberRole",
    "MemberStatus",
    "Membership",
    "Region",
    "User",
    "WaitlistEntry",
    "Workspace",
]
