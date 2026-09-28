# Import every model here so `Base.metadata` is complete for Alembic.
from muse_api.models.access import (
    Identity,
    Principal,
    PrincipalClosure,
    PrincipalKind,
    PrincipalMember,
)
from muse_api.models.audit import ActorType, AuditCategory, AuditEvent
from muse_api.models.base import TENANT_TABLES, Base
from muse_api.models.connection import (
    Connection,
    ConnectionMode,
    ConnectionStatus,
    Exclusion,
    ExclusionKind,
    Secret,
    SyncState,
    SyncStatus,
)
from muse_api.models.content import EMBEDDING_DIMENSIONS, Chunk, Document, DocumentKind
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
    "EMBEDDING_DIMENSIONS",
    "TENANT_TABLES",
    "ActorType",
    "AuditCategory",
    "AuditEvent",
    "AuthSession",
    "Base",
    "Chunk",
    "Connection",
    "ConnectionMode",
    "ConnectionStatus",
    "Document",
    "DocumentKind",
    "Exclusion",
    "ExclusionKind",
    "Identity",
    "Invitation",
    "MemberRole",
    "MemberStatus",
    "Membership",
    "Principal",
    "PrincipalClosure",
    "PrincipalKind",
    "PrincipalMember",
    "Region",
    "Secret",
    "SyncState",
    "SyncStatus",
    "User",
    "WaitlistEntry",
    "Workspace",
]
