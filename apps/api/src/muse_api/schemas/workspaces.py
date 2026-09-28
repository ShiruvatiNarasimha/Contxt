import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from muse_api.models import MemberRole, MemberStatus
from muse_api.schemas.auth import UserOut
from muse_api.schemas.common import Input


class WorkspaceCreate(Input):
    name: str = Field(min_length=2, max_length=60)
    region: Literal["us", "eu"] = "us"
    size: str | None = Field(default=None, max_length=20)
    # The creator's job, as they describe it ("COO").
    title: str | None = Field(default=None, max_length=60)
    uses: list[Annotated[str, Field(max_length=60)]] = Field(default_factory=list, max_length=8)
    # Explore Luno on the synthetic Halcyon company instead of your own tools.
    sample_data: bool = False


class WorkspaceOut(BaseModel):
    id: uuid.UUID
    slug: str
    name: str
    region: Literal["us", "eu"]
    size: str | None
    plan: str
    sample_data: bool
    created_at: datetime
    onboarded_at: datetime | None
    # The caller's own membership.
    role: MemberRole
    title: str | None


class MeOut(BaseModel):
    user: UserOut
    workspaces: list[WorkspaceOut]


class MemberOut(BaseModel):
    user_id: uuid.UUID
    name: str
    email: str
    avatar_url: str | None
    role: MemberRole
    status: MemberStatus
    title: str | None
    joined_at: datetime
    last_active_at: datetime | None


class MemberList(BaseModel):
    members: list[MemberOut]
