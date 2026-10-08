import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, EmailStr, Field

from muse_api.models import MemberRole, MemberStatus
from muse_api.schemas.auth import UserOut
from muse_api.schemas.common import Input


class ExclusionIn(Input):
    provider: str = Field(min_length=1, max_length=40)
    kind: Literal["channel", "folder", "label", "person", "domain"]
    external_id: str = Field(min_length=1, max_length=300)
    label: str | None = Field(default=None, max_length=200)


class ExclusionOut(BaseModel):
    id: uuid.UUID
    provider: str
    kind: str
    external_id: str
    label: str
    created_by: str | None
    created_at: datetime


class ExclusionList(BaseModel):
    exclusions: list[ExclusionOut]


class WorkspaceCreate(Input):
    name: str = Field(min_length=2, max_length=60)
    region: Literal["us", "eu"] = "us"
    size: str | None = Field(default=None, max_length=20)
    # The creator's job, as they describe it ("COO").
    title: str | None = Field(default=None, max_length=60)
    uses: list[Annotated[str, Field(max_length=60)]] = Field(default_factory=list, max_length=8)
    # Explore Luno on the synthetic Halcyon company instead of your own tools.
    sample_data: bool = False
    # Never read these, from the first sync on. Sample workspaces default to HR's
    # private channel and Legal's drive when this is left out.
    exclusions: list[ExclusionIn] | None = Field(default=None, max_length=50)


class WorkspaceUpdate(Input):
    name: str | None = Field(default=None, min_length=2, max_length=60)
    size: str | None = Field(default=None, max_length=20)
    # Setup is finished (onboarding's last step). Can't be undone.
    onboarded: bool = False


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
    # Sample workspaces are a snapshot: the moment their story is "now".
    as_of: datetime | None = None
    timezone: str | None = None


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


class MemberRoleUpdate(Input):
    role: Literal["admin", "member"]


class InvitationCreate(Input):
    emails: list[EmailStr] = Field(min_length=1, max_length=50)
    role: Literal["admin", "member"] = "member"


class InvitationOut(BaseModel):
    id: uuid.UUID
    email: str
    role: MemberRole
    created_at: datetime
    expires_at: datetime


class InvitationList(BaseModel):
    invitations: list[InvitationOut]


class InviteOut(BaseModel):
    invited: list[InvitationOut]
    # Reported back so the UI can say why nothing happened for these.
    already_members: list[str]
    already_invited: list[str]
    emails_sent: int
