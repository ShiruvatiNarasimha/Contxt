# Import every model here so `Base.metadata` is complete for Alembic.
from muse_api.models.access import (
    Identity,
    Principal,
    PrincipalClosure,
    PrincipalKind,
    PrincipalMember,
)
from muse_api.models.audit import ActorType, AuditCategory, AuditEvent
from muse_api.models.base import GLOBAL_TABLES, TENANT_TABLES, Base
from muse_api.models.connection import (
    Connection,
    ConnectionMode,
    ConnectionStatus,
    Exclusion,
    ExclusionKind,
    InboundEvent,
    OAuthState,
    ProviderAccount,
    Secret,
    SyncState,
    SyncStatus,
)
from muse_api.models.content import EMBEDDING_DIMENSIONS, Chunk, Document, DocumentKind
from muse_api.models.conversation import (
    Answer,
    AnswerFeedback,
    AnswerSource,
    AnswerStatus,
    Conversation,
    FeedbackRating,
    UsageEvent,
)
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
    "GLOBAL_TABLES",
    "TENANT_TABLES",
    "ActorType",
    "Answer",
    "AnswerFeedback",
    "AnswerSource",
    "AnswerStatus",
    "AuditCategory",
    "AuditEvent",
    "AuthSession",
    "Base",
    "Chunk",
    "Connection",
    "ConnectionMode",
    "ConnectionStatus",
    "Conversation",
    "Document",
    "DocumentKind",
    "Exclusion",
    "ExclusionKind",
    "FeedbackRating",
    "Identity",
    "InboundEvent",
    "Invitation",
    "MemberRole",
    "MemberStatus",
    "Membership",
    "OAuthState",
    "Principal",
    "PrincipalClosure",
    "PrincipalKind",
    "PrincipalMember",
    "ProviderAccount",
    "Region",
    "Secret",
    "SyncState",
    "SyncStatus",
    "UsageEvent",
    "User",
    "WaitlistEntry",
    "Workspace",
]
