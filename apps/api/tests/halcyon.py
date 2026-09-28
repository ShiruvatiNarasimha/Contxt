"""The Halcyon sample workspace, for tests that need real synced content: a
workspace owned by Tom Becker (tom@halcyon.io), connected tools synced the way the
worker would, and helpers to count and look things up."""

import uuid
from typing import Any

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api import tenancy
from muse_api.connectors.sample import company
from muse_api.ingestion.pipeline import IngestStats
from muse_api.runtime import Runtime
from muse_api.services import sync
from tests.factories import SignedIn, create_workspace, sign_in


class Halcyon:
    def __init__(self, owner: SignedIn, workspace_id: uuid.UUID) -> None:
        self.owner = owner
        self.id = workspace_id
        self.slug = "halcyon"


async def make_halcyon(client: AsyncClient, session: AsyncSession) -> Halcyon:
    tom = await sign_in(client, "tom@halcyon.io", "Tom Becker")
    created = await create_workspace(client, tom, "Halcyon", sample_data=True, title="COO")
    workspace_id = uuid.UUID(str(created["id"]))
    tenancy.bind(session, workspace_id=workspace_id, user_id=None)
    return Halcyon(tom, workspace_id)


async def connect(client: AsyncClient, h: Halcyon, provider: str) -> uuid.UUID:
    response = await client.post(
        f"/v1/workspaces/{h.slug}/connections/{provider}", headers=h.owner.headers
    )
    assert response.status_code == 202, response.text
    return uuid.UUID(response.json()["connection"]["id"])


async def run_sync(
    session: AsyncSession, rt: Runtime, h: Halcyon, connection_id: uuid.UUID
) -> IngestStats:
    """What the worker does: start, then every page of every stream."""
    total = IngestStats()
    for stream in await sync.start(session, rt, h.id, connection_id):
        while True:
            outcome = await sync.page(session, rt, h.id, connection_id, stream)
            total.add(outcome.stats)
            if not outcome.more:
                break
    return total


async def count(session: AsyncSession, stmt: Any) -> int:
    async with session.begin():
        return int((await session.execute(stmt)).scalar_one())


def sample_docs(provider: str) -> list[dict[str, Any]]:
    c = company()
    return [d for d in c.documents if c.provider_of(d["app"]) == provider]


async def join(client: AsyncClient, h: Halcyon, email: str, name: str | None = None) -> SignedIn:
    """Invite someone from the sample company and let them sign in (they join on
    their first `/v1/me`, and their account links to their Halcyon identity)."""
    response = await client.post(
        f"/v1/workspaces/{h.slug}/invitations",
        json={"emails": [email]},
        headers=h.owner.headers,
    )
    assert response.status_code == 201, response.text
    person = await sign_in(client, email, name)
    await client.get("/v1/me", headers=person.headers)
    return person
