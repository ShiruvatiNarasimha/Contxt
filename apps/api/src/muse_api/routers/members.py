import uuid

from fastapi import APIRouter, Response, status

from muse_api.auth.deps import CurrentUser, MailerDep, SettingsDep, WorkspaceAdmin
from muse_api.deps import SessionDep
from muse_api.models import Invitation, MemberRole
from muse_api.schemas.workspaces import (
    InvitationCreate,
    InvitationList,
    InvitationOut,
    InviteOut,
    MemberOut,
    MemberRoleUpdate,
)
from muse_api.services import members as member_service
from muse_api.services.workspaces import Member

router = APIRouter(prefix="/v1/workspaces/{slug}", tags=["members"])


def member_out(m: Member) -> MemberOut:
    return MemberOut(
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


def invitation_out(i: Invitation) -> InvitationOut:
    return InvitationOut(
        id=i.id, email=i.email, role=i.role, created_at=i.created_at, expires_at=i.expires_at
    )


@router.patch("/members/{user_id}")
async def update_member(
    user_id: uuid.UUID, data: MemberRoleUpdate, access: WorkspaceAdmin, session: SessionDep
) -> MemberOut:
    """Make someone an admin or a member. The owner's role never changes here."""
    member = await member_service.set_role(session, user_id=user_id, role=MemberRole(data.role))
    return member_out(member)


@router.get("/invitations")
async def list_invitations(access: WorkspaceAdmin, session: SessionDep) -> InvitationList:
    invitations = await member_service.list_invitations(session)
    return InvitationList(invitations=[invitation_out(i) for i in invitations])


@router.post("/invitations", status_code=status.HTTP_201_CREATED)
async def create_invitations(
    data: InvitationCreate,
    access: WorkspaceAdmin,
    auth: CurrentUser,
    session: SessionDep,
    settings: SettingsDep,
    mailer: MailerDep,
) -> InviteOut:
    result = await member_service.invite(
        session,
        access,
        inviter_id=auth.user_id,
        emails=[str(e) for e in data.emails],
        role=MemberRole(data.role),
    )
    sent = await member_service.send_invitation_emails(
        mailer,
        invitations=result.invited,
        workspace=access.workspace,
        inviter_name=auth.name,
        web_url=settings.web_url,
    )
    return InviteOut(
        invited=[invitation_out(i) for i in result.invited],
        already_members=result.already_members,
        already_invited=result.already_invited,
        emails_sent=sent,
    )


@router.delete("/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_invitation(
    invitation_id: uuid.UUID, access: WorkspaceAdmin, session: SessionDep
) -> Response:
    await member_service.revoke_invitation(session, invitation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
