import structlog
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.models import WaitlistEntry
from muse_api.schemas.waitlist import WaitlistCreate

log = structlog.get_logger(__name__)


async def join_waitlist(session: AsyncSession, data: WaitlistCreate) -> bool:
    """Add an address to the waitlist. Idempotent; returns True if it was new."""
    stmt = (
        insert(WaitlistEntry)
        .values(
            email=data.email.lower(),
            company=data.company or None,
            source=data.source or None,
        )
        .on_conflict_do_nothing(index_elements=[WaitlistEntry.email])
        .returning(WaitlistEntry.id)
    )
    async with session.begin():
        created = (await session.execute(stmt)).scalar_one_or_none() is not None

    # Never log the address itself; the domain is enough to spot a pattern.
    log.info("waitlist.joined", created=created, domain=data.email.rsplit("@", 1)[-1].lower())
    return created
