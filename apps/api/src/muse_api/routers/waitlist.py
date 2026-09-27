from fastapi import APIRouter, status

from muse_api.deps import SessionDep
from muse_api.schemas.waitlist import WaitlistAccepted, WaitlistCreate
from muse_api.services.waitlist import join_waitlist

router = APIRouter(prefix="/v1/waitlist", tags=["waitlist"])


@router.post("", status_code=status.HTTP_202_ACCEPTED)
async def create_waitlist_entry(data: WaitlistCreate, session: SessionDep) -> WaitlistAccepted:
    await join_waitlist(session, data)
    return WaitlistAccepted()
