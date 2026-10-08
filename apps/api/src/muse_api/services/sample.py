"""Sample workspaces: the Halcyon company's directory, seeded at creation.

Like a directory sync, it creates every person, group and channel up front; each
tool's content arrives when that tool is connected. The workspace owner takes Tom
Becker's seat (COO), so every permission rule plays out from a real vantage point.
"""

import uuid

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.connectors.base import IdentityRef
from muse_api.connectors.sample import PROVIDER, company, sample_directory
from muse_api.models import ExclusionKind, Identity, Workspace
from muse_api.permissions.graph import link_identities, rebuild_closure, upsert_directory

# What the onboarding privacy step starts with: HR's private channel and Legal's drive.
DEFAULT_EXCLUSIONS: list[tuple[str, ExclusionKind, str]] = [
    ("slack", ExclusionKind.channel, "#people-ops"),
    ("google", ExclusionKind.folder, "Drive › Legal"),
]


async def seed(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    workspace_name: str,
    owner_id: uuid.UUID,
    owner_name: str,
    owner_email: str,
) -> None:
    """Seed the directory. Runs in the caller's transaction."""
    directory = sample_directory(
        workspace_name=workspace_name, owner_name=owner_name, owner_email=owner_email
    )
    result = await upsert_directory(
        session, workspace_id=workspace_id, connection_id=None, directory=directory
    )
    seat = result.identities[IdentityRef(PROVIDER, company().me)]
    await session.execute(update(Identity).where(Identity.id == seat).values(user_id=owner_id))
    await rebuild_closure(session, workspace_id=workspace_id)
    await link_identities(session)
    await session.execute(
        update(Workspace)
        .where(Workspace.id == workspace_id)
        .values(
            settings=Workspace.settings.op("||")(
                {
                    "as_of": company().reference_now.isoformat(),
                    "timezone": company().raw["timezone"],
                }
            )
        )
    )
