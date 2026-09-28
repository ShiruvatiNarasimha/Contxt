import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class StreamOut(BaseModel):
    key: str
    label: str
    detail: str | None
    status: Literal["pending", "running", "idle", "error", "excluded"]
    documents: int
    backfill_done: bool
    last_run_at: datetime | None
    last_error: str | None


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


class ConnectionList(BaseModel):
    connections: list[ConnectionOut]
    # Tools this workspace can connect right now (sample content, or a configured
    # OAuth app on this deployment).
    available: list[str]


class ConnectStarted(BaseModel):
    connection: ConnectionOut | None
    # For real tools: where to send the browser to grant access.
    authorize_url: str | None = None
