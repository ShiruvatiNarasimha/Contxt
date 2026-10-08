from fastapi import APIRouter, status

from muse_api.auth.deps import CurrentUser, CurrentWorkspace, WorkspaceAdmin
from muse_api.deps import SessionDep
from muse_api.schemas.auth import ProfileUpdate, UserOut
from muse_api.schemas.workspaces import (
    MemberList,
    MemberOut,
    MeOut,
    WorkspaceCreate,
    WorkspaceOut,
    WorkspaceUpdate,
)
from muse_api.services import auth as auth_service
from muse_api.services import members as member_service
from muse_api.services import workspaces as workspace_service
from muse_api.services.workspaces import WorkspaceAccess

router = APIRouter(tags=["workspaces"])


def workspace_out(access: WorkspaceAccess) -> WorkspaceOut:
    w = access.workspace
    return WorkspaceOut(
        id=w.id,
        slug=w.slug,
        name=w.name,
        region=w.region.value,
        size=w.size,
        plan=w.plan,
        sample_data=w.sample_data,
        created_at=w.created_at,
        onboarded_at=w.onboarded_at,
        role=access.role,
        title=access.title,
        as_of=w.settings.get("as_of"),
        timezone=w.settings.get("timezone"),
    )


@router.get("/v1/me")
async def me(auth: CurrentUser, session: SessionDep) -> MeOut:
    """Who is signed in, and the workspaces they belong to. Joins any workspace the
    person's verified address was invited to first."""
    await member_service.accept_pending(session, user_id=auth.user_id)
    workspaces = await workspace_service.list_for_user(session, auth.user_id)
    user = await workspace_service.get_user(session, auth.user_id)
    return MeOut(
        user=UserOut(id=user.id, name=user.name, email=user.email, avatar_url=user.avatar_url),
        workspaces=[workspace_out(w) for w in workspaces],
    )


@router.patch("/v1/me")
async def update_me(data: ProfileUpdate, auth: CurrentUser, session: SessionDep) -> UserOut:
    user = await auth_service.update_profile(session, auth.user_id, name=data.name)
    return UserOut(id=user.id, name=user.name, email=user.email, avatar_url=user.avatar_url)


@router.post("/v1/workspaces", status_code=status.HTTP_201_CREATED)
async def create_workspace(
    data: WorkspaceCreate, auth: CurrentUser, session: SessionDep
) -> WorkspaceOut:
    access = await workspace_service.create_workspace(
        session, user_id=auth.user_id, user_name=auth.name, user_email=auth.email, data=data
    )
    return workspace_out(access)


@router.get("/v1/workspaces/{slug}")
async def get_workspace(access: CurrentWorkspace) -> WorkspaceOut:
    return workspace_out(access)


@router.patch("/v1/workspaces/{slug}")
async def update_workspace(
    data: WorkspaceUpdate, access: WorkspaceAdmin, auth: CurrentUser, session: SessionDep
) -> WorkspaceOut:
    updated = await workspace_service.update_workspace(
        session,
        access,
        user_id=auth.user_id,
        user_name=auth.name,
        name=data.name,
        size=data.size,
        onboarded=data.onboarded,
    )
    return workspace_out(updated)


@router.get("/v1/workspaces/{slug}/members")
async def list_members(access: CurrentWorkspace, session: SessionDep) -> MemberList:
    members = await workspace_service.list_members(session)
    return MemberList(
        members=[
            MemberOut(
                user_id=m.user.id,
                name=m.user.name,
                email=m.user.email,
                avatar_url=m.user.avatar_url,
                role=m.membership.role,
                status=m.membership.status,
                title=m.membership.title,
                joined_at=m.membership.created_at,
                last_active_at=m.membership.last_active_at,
            )
            for m in members
        ]
    )
