"""The connector contract (architecture.md §9.1–9.2).

A connector turns one provider into three things the rest of Luno understands:
a directory (people, groups, channels and who is in what), streams of normalized
documents, each carrying its ACL as principal references, and deletions. It never
writes to the database; the ingestion pipeline does, so every provider gets the same
idempotency, permission and deletion guarantees.
"""

import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, ClassVar, Protocol

import httpx

from muse_api.models import ConnectionMode, DocumentKind, ExclusionKind, PrincipalKind


@dataclass(frozen=True)
class IdentityRef:
    """A person in the source system, by the source's own id."""

    provider: str
    external_id: str


@dataclass(frozen=True)
class PrincipalRef:
    """Anything an ACL can name, by the source's own id."""

    kind: PrincipalKind
    provider: str
    external_id: str


@dataclass(frozen=True)
class IdentitySpec:
    ref: IdentityRef
    display_name: str
    email: str | None = None
    title: str | None = None
    team: str | None = None
    company: str | None = None
    is_external: bool = False
    is_bot: bool = False
    attributes: dict[str, Any] = field(default_factory=dict)
    # Known only by id so far (a channel member the people stream hasn't reached):
    # created if missing, never overwriting what is already known about them.
    stub: bool = False


@dataclass(frozen=True)
class PrincipalSpec:
    ref: PrincipalRef
    display_name: str
    source: str | None = None
    is_shared: bool = False


@dataclass(frozen=True)
class Directory:
    """Who exists and who belongs to what. Identities automatically become identity
    principals; `memberships` are (group, member) pairs."""

    identities: Sequence[IdentitySpec] = ()
    principals: Sequence[PrincipalSpec] = ()
    memberships: Sequence[tuple[PrincipalRef, PrincipalRef]] = ()


@dataclass(frozen=True)
class Part:
    """One ordered piece of a document: a message, a section, a comment."""

    text: str
    occurred_at: datetime
    author: IdentityRef | None = None
    anchor: str | None = None


@dataclass(frozen=True)
class NormalizedDocument:
    external_id: str
    app: str
    kind: DocumentKind
    title: str
    parts: Sequence[Part]
    acl: Sequence[PrincipalRef]
    created_at: datetime
    updated_at: datetime
    url: str | None = None
    location: str | None = None
    status: str | None = None
    author: IdentityRef | None = None
    flags: Sequence[str] = ()
    attributes: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class StreamInfo:
    key: str
    label: str
    detail: str | None = None
    # Exclusion targets this stream matches (a channel, a folder).
    exclusion: tuple[ExclusionKind, str] | None = None


@dataclass(frozen=True)
class SyncPage:
    documents: Sequence[NormalizedDocument]
    deleted: Sequence[str] = ()
    # None means the stream has caught up.
    next_cursor: dict[str, Any] | None = None
    # Where the next run starts once caught up (new messages since …). None: from the top.
    resume: dict[str, Any] | None = None
    # People, groups and memberships learned on this page, applied before its documents
    # (a channel's members before its messages).
    directory: Directory | None = None


class RateLimited(Exception):
    """The provider asked us to slow down. The job re-enqueues itself after
    `retry_after` seconds instead of sleeping."""

    def __init__(self, retry_after: float) -> None:
        super().__init__(f"rate limited for {retry_after:.0f}s")
        self.retry_after = retry_after


class CredentialsRevoked(Exception):
    """The provider no longer accepts our token (uninstalled, revoked, expired)."""


class ProviderError(Exception):
    """The provider refused in a way retrying won't fix (a missing permission, a bad
    request). `message` is for the admin, on the connection's page."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


@dataclass(frozen=True)
class ConnectorContext:
    workspace_id: uuid.UUID
    workspace_name: str
    connection_id: uuid.UUID
    mode: ConnectionMode
    settings: dict[str, Any]
    http: httpx.AsyncClient
    # Decrypted credentials, only for live connections, only inside the worker.
    credentials: dict[str, Any] | None = None
    # The signed-in owner's name, for the sample company's “you”.
    owner_name: str | None = None
    owner_email: str | None = None
    # The provider's people already known, external id → name (for mentions).
    names: Mapping[str, str] = field(default_factory=dict)


class Connector(Protocol):
    provider: ClassVar[str]

    async def directory(self, ctx: ConnectorContext) -> Directory: ...

    async def streams(self, ctx: ConnectorContext) -> list[StreamInfo]: ...

    async def sync(
        self, ctx: ConnectorContext, stream: str, cursor: dict[str, Any] | None
    ) -> SyncPage: ...
