# Import every model here so `Base.metadata` is complete for Alembic.
from muse_api.models.base import Base
from muse_api.models.waitlist import WaitlistEntry

__all__ = ["Base", "WaitlistEntry"]
