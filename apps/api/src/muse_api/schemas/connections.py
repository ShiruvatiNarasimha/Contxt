import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from muse_api.schemas.common import Input


class StreamOut(BaseModel):
    key: str
    label: str
    detail: str | None
    status: Literal["pending", "running", "idle", "error", "excluded"]
    documents: int
    backfill_done: bool
    last_run_at: datetime | None
    last_error: str | None
    # Can be left out on its own (PUT …/exclusion).
    excludable: bool


class ActivityOut(BaseModel):
    at: datetime
    actor: str
    action: str
    # What it was done to, as people read it ("#general (Slack)").
    target: str
    detail: str | None


class ConnectionOut(BaseModel):
    id: uuid.UUID
    provider: str
    name: str
    mode: Literal["live", "sample"]
    status: Literal["connecting", "active", "paused", "error", "revoked"]
    connected_at: datetime | None
    connected_by: str | None
    last_synced_at: datetime | None
    last_error: str | None
    documents: int
    passages: int
    embedded: int
    syncing: bool
    # 0–1, streams read then passages embedded.
    progress: float
    streams: list[StreamOut]
    # Newest first; only on single-connection reads.
    activity: list[ActivityOut] = Field(default_factory=list)


class ConnectionList(BaseModel):
    connections: list[ConnectionOut]
    # Tools this workspace can connect right now (sample content, or a configured
    # OAuth app on this deployment).
    available: list[str]
    # People Luno knows from the connected tools' directories (not bots).
    people: int


class StreamPreview(BaseModel):
    key: str
    label: str
    detail: str | None
    # Can be left out (a channel, a folder) — becomes an exclusion before any fetch.
    excludable: bool
    excluded: bool


class StreamPreviewList(BaseModel):
    streams: list[StreamPreview]


class ConnectRequest(Input):
    # Stream keys (from the preview) to never read.
    exclude: list[str] = Field(default_factory=list, max_length=200)


class ConnectStarted(BaseModel):
    connection: ConnectionOut | None
    # For real tools: where to send the browser to grant access.
    authorize_url: str | None = None


class ConnectionUpdate(Input):
    paused: bool


class StreamExclusion(Input):
    stream: str = Field(min_length=1, max_length=300)
    excluded: bool


class OAuthCallbackIn(Input):
    # From the provider's redirect, as the web app received it.
    state: str = Field(min_length=16, max_length=200)
    code: str | None = Field(default=None, max_length=1000)
    # The provider's error when the admin didn't grant access ("access_denied").
    error: str | None = Field(default=None, max_length=200)


class OAuthCallbackOut(BaseModel):
    # Where to take the admin next.
    slug: str
    provider: str
    connection: ConnectionOut | None
    # Why nothing was connected, in words for the admin.
    error: str | None = None
