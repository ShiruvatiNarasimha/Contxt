"""The connection pipeline end to end, on the Halcyon sample company: seed, connect,
sync, re-sync, resume, exclude, see, disconnect, purge."""

import uuid
from typing import Any

import pytest
from httpx import AsyncClient
from procrastinate.testing import InMemoryConnector
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api import tenancy
from muse_api.connectors import sample as sample_module
from muse_api.connectors.sample import company
from muse_api.ingestion.pipeline import IngestStats
from muse_api.models import (
    Chunk,
    Document,
    Identity,
    Principal,
    PrincipalClosure,
    PrincipalKind,
    PrincipalMember,
    SyncState,
    SyncStatus,
)
from muse_api.permissions.graph import rebuild_closure
from muse_api.retrieval.acl import audience_for_user, audience_of, principals_for_identity
from muse_api.runtime import Runtime
from muse_api.services import sync
from tests.factories import SignedIn, create_workspace, sign_in


class Halcyon:
    def __init__(self, owner: SignedIn, workspace_id: uuid.UUID) -> None:
        self.owner = owner
        self.id = workspace_id
        self.slug = "halcyon"


@pytest.fixture
async def halcyon(client: AsyncClient, session: AsyncSession) -> Halcyon:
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


# ── Seeding ──────────────────────────────────────────────────────────────────


async def test_a_sample_workspace_starts_with_the_company_directory(
    halcyon: Halcyon, session: AsyncSession, client: AsyncClient
) -> None:
    people = len(company().people)
    assert await count(session, select(func.count()).select_from(Identity)) == people
    async with session.begin():
        seat = (
            await session.execute(select(Identity).where(Identity.external_id == "tom"))
        ).scalar_one()
    assert seat.user_id == uuid.UUID(halcyon.owner.user_id)
    assert seat.display_name == "Tom Becker"
    # Every principal is in its own closure, plus its groups.
    principals = await count(session, select(func.count()).select_from(Principal))
    closure = await count(session, select(func.count()).select_from(PrincipalClosure))
    assert closure > principals
    workspace = (await client.get("/v1/workspaces/halcyon", headers=halcyon.owner.headers)).json()
    assert workspace["as_of"] == "2026-09-24T09:12:00-04:00"
    listed = (
        await client.get("/v1/workspaces/halcyon/connections", headers=halcyon.owner.headers)
    ).json()
    assert listed["people"] == people
    assert set(listed["available"]) == {
        "slack",
        "google",
        "teams",
        "notion",
        "linear",
        "github",
        "hubspot",
    }


# ── Connect and sync ─────────────────────────────────────────────────────────


async def test_connecting_enqueues_one_sync_even_if_asked_twice(
    halcyon: Halcyon, client: AsyncClient, jobs: InMemoryConnector
) -> None:
    await connect(client, halcyon, "slack")
    await client.post(
        f"/v1/workspaces/{halcyon.slug}/connections/slack/sync", headers=halcyon.owner.headers
    )
    starts = [j for j in jobs.jobs.values() if j["task_name"] == "sync.start"]
    assert len(starts) == 1
    assert starts[0]["queueing_lock"].startswith("sync-start:")
    assert starts[0]["args"]["workspace_id"] == str(halcyon.id)


async def test_full_sync_reads_everything_except_exclusions(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    connection_id = await connect(client, halcyon, "slack")
    stats = await run_sync(session, runtime, halcyon, connection_id)

    slack = sample_docs("slack")
    excluded = [d for d in slack if d["location"].startswith("Slack › #people-ops")]
    assert excluded, "the sample has a #people-ops thread"
    assert stats.created == len(slack) - len(excluded)
    stored = await count(session, select(func.count()).select_from(Document))
    assert stored == len(slack) - len(excluded)
    assert await count(session, select(func.count()).select_from(Chunk)) >= stored
    async with session.begin():
        state = await session.get(SyncState, (connection_id, "#people-ops"))
    assert state is not None
    assert state.status == SyncStatus.excluded

    view = (
        await client.get(
            f"/v1/workspaces/{halcyon.slug}/connections/slack", headers=halcyon.owner.headers
        )
    ).json()
    assert view["status"] == "active"
    assert view["documents"] == stored
    assert view["syncing"] is True  # passages still waiting for embeddings


async def test_resyncing_unchanged_content_writes_nothing(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    connection_id = await connect(client, halcyon, "notion")
    first = await run_sync(session, runtime, halcyon, connection_id)
    # The worker would start from scratch on a manual resync: clear the cursors.
    async with session.begin():
        for state in (await session.execute(select(SyncState))).scalars():
            state.cursor = None
    again = await run_sync(session, runtime, halcyon, connection_id)
    assert first.created > 0
    assert (again.created, again.updated, again.acl_updated, again.deleted) == (0, 0, 0, 0)
    assert again.unchanged == first.created


async def test_a_restarted_backfill_resumes_from_the_saved_cursor(
    halcyon: Halcyon,
    client: AsyncClient,
    session: AsyncSession,
    runtime: Runtime,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(sample_module, "PAGE_SIZE", 1)
    connection_id = await connect(client, halcyon, "google")
    streams = await sync.start(session, runtime, halcyon.id, connection_id)
    stream = "Gmail"
    assert stream in streams
    first = await sync.page(session, runtime, halcyon.id, connection_id, stream)
    assert first.more
    assert first.stats.created == 1
    # The worker dies here. A new job picks the stream up again:
    second = await sync.page(session, runtime, halcyon.id, connection_id, stream)
    assert second.stats.created == 1
    assert second.stats.unchanged == 0
    async with session.begin():
        state = await session.get(SyncState, (connection_id, stream))
    assert state is not None
    assert state.cursor == {"offset": 2}


async def test_embedding_catches_up(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    connection_id = await connect(client, halcyon, "linear")
    await run_sync(session, runtime, halcyon, connection_id)
    remaining, _ = await sync.embed_batch(session, runtime)
    assert remaining == 0
    async with session.begin():
        models = set((await session.execute(select(Chunk.embedding_model))).scalars())
    assert models == {runtime.embedder.model}


# ── Permissions ──────────────────────────────────────────────────────────────


async def visible_titles(session: AsyncSession, audience: Any) -> set[str]:
    async with session.begin():
        rows = await session.execute(
            select(Document.title).where(
                audience.filter(Document.acl), Document.deleted_at.is_(None)
            )
        )
        return set(rows.scalars())


async def test_people_see_only_what_their_tools_let_them(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    connection_id = await connect(client, halcyon, "google")
    await run_sync(session, runtime, halcyon, connection_id)

    async with session.begin():
        me = await audience_for_user(session, uuid.UUID(halcyon.owner.user_id))
        sam_id = (
            await session.execute(select(Identity.id).where(Identity.external_id == "sam"))
        ).scalar_one()
        sam = await principals_for_identity(session, sam_id, "Sam Ortiz")
    mine = await visible_titles(session, me)
    interns = await visible_titles(session, audience_of(sam))
    both = await visible_titles(session, audience_of(*me.readers, sam))

    # Tom (the owner's seat) is in leadership; the Q3 board deck is leadership-only.
    assert "Q3 board update" in mine
    # Sam, a support intern, can't open it; nor can a conversation that includes Sam.
    assert "Q3 board update" not in interns
    assert "Q3 board update" not in both
    # Marcus's mailbox is Marcus's alone — not even the workspace owner reads it.
    assert "Open invoices — action required" not in mine
    assert both == mine & interns


async def test_leaving_a_group_removes_access_at_the_next_closure_rebuild(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    connection_id = await connect(client, halcyon, "google")
    await run_sync(session, runtime, halcyon, connection_id)
    async with session.begin():
        leadership = (
            await session.execute(
                select(Principal.id).where(
                    Principal.kind == PrincipalKind.group, Principal.external_id == "leadership"
                )
            )
        ).scalar_one()
        seat = (
            await session.execute(
                select(Principal.id)
                .join(Identity, Identity.id == Principal.identity_id)
                .where(Identity.external_id == "tom")
            )
        ).scalar_one()
        # Tom leaves the leadership group at the source.
        await session.execute(
            delete(PrincipalMember).where(
                PrincipalMember.group_id == leadership, PrincipalMember.member_id == seat
            )
        )
    before = await visible_titles(session, await _me(session, halcyon))
    assert "Q3 board update" in before  # the closure hasn't been rebuilt yet
    async with session.begin():
        await rebuild_closure(session, workspace_id=halcyon.id)
    after = await visible_titles(session, await _me(session, halcyon))
    assert "Q3 board update" not in after


async def _me(session: AsyncSession, h: Halcyon) -> Any:
    async with session.begin():
        return await audience_for_user(session, uuid.UUID(h.owner.user_id))


# ── Privacy and disconnection ────────────────────────────────────────────────


async def test_excluding_a_channel_later_deletes_what_was_read(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    connection_id = await connect(client, halcyon, "slack")
    await run_sync(session, runtime, halcyon, connection_id)
    eng = "#eng-atlas · retries proposal"
    assert eng in await visible_titles(session, await _me(session, halcyon))

    added = await client.post(
        f"/v1/workspaces/{halcyon.slug}/exclusions",
        json={"provider": "slack", "kind": "channel", "external_id": "#eng-atlas"},
        headers=halcyon.owner.headers,
    )
    assert added.status_code == 201
    await run_sync(session, runtime, halcyon, connection_id)
    assert eng not in await visible_titles(session, await _me(session, halcyon))
    async with session.begin():
        leftover = (
            await session.execute(
                select(func.count())
                .select_from(Chunk)
                .join(Document, Document.id == Chunk.document_id)
                .where(Document.stream == "#eng-atlas")
            )
        ).scalar_one()
    assert leftover == 0

    removed = await client.delete(
        f"/v1/workspaces/{halcyon.slug}/exclusions/{added.json()['id']}",
        headers=halcyon.owner.headers,
    )
    assert removed.status_code == 204
    await run_sync(session, runtime, halcyon, connection_id)
    assert eng in await visible_titles(session, await _me(session, halcyon))


async def test_disconnecting_hides_everything_at_once_and_the_purge_removes_it(
    halcyon: Halcyon,
    client: AsyncClient,
    session: AsyncSession,
    runtime: Runtime,
    jobs: InMemoryConnector,
) -> None:
    connection_id = await connect(client, halcyon, "github")
    await run_sync(session, runtime, halcyon, connection_id)
    assert await visible_titles(session, await _me(session, halcyon))

    out = await client.delete(
        f"/v1/workspaces/{halcyon.slug}/connections/github", headers=halcyon.owner.headers
    )
    assert out.status_code == 202
    assert await visible_titles(session, await _me(session, halcyon)) == set()
    purges = [j for j in jobs.jobs.values() if j["task_name"] == "sync.purge"]
    assert len(purges) == 1

    counts = await sync.purge(session, halcyon.id, connection_id)
    assert counts.documents == len(sample_docs("github"))
    assert await count(session, select(func.count()).select_from(Document)) == 0
    assert await count(session, select(func.count()).select_from(Chunk)) == 0
    listed = (
        await client.get(
            f"/v1/workspaces/{halcyon.slug}/connections", headers=halcyon.owner.headers
        )
    ).json()
    assert listed["connections"] == []


async def test_tools_outside_the_sample_cannot_be_connected(
    halcyon: Halcyon, client: AsyncClient
) -> None:
    response = await client.post(
        f"/v1/workspaces/{halcyon.slug}/connections/jira", headers=halcyon.owner.headers
    )
    assert response.status_code == 409
    assert "doesn’t use Jira" in response.json()["detail"]


async def test_only_admins_connect_tools(halcyon: Halcyon, client: AsyncClient) -> None:
    await client.post(
        f"/v1/workspaces/{halcyon.slug}/invitations",
        json={"emails": ["sam@halcyon.io"]},
        headers=halcyon.owner.headers,
    )
    sam = await sign_in(client, "sam@halcyon.io")
    await client.get("/v1/me", headers=sam.headers)
    response = await client.post(
        f"/v1/workspaces/{halcyon.slug}/connections/slack", headers=sam.headers
    )
    assert response.status_code == 403


async def test_streams_left_out_when_connecting_are_never_fetched(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    preview = await client.get(
        f"/v1/workspaces/{halcyon.slug}/connections/slack/streams", headers=halcyon.owner.headers
    )
    streams = {s["key"]: s for s in preview.json()["streams"]}
    assert streams["#eng-atlas"]["excludable"] is True
    assert streams["#people-ops"]["excluded"] is True  # the sample workspace default

    response = await client.post(
        f"/v1/workspaces/{halcyon.slug}/connections/slack",
        json={"exclude": ["#eng-atlas"]},
        headers=halcyon.owner.headers,
    )
    assert response.status_code == 202
    connection_id = uuid.UUID(response.json()["connection"]["id"])
    stats = await run_sync(session, runtime, halcyon, connection_id)
    assert stats.created > 0
    async with session.begin():
        read = (
            await session.execute(
                select(func.count()).select_from(Document).where(Document.stream == "#eng-atlas")
            )
        ).scalar_one()
    assert read == 0


async def test_pausing_stops_reading_and_resuming_continues(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    connection_id = await connect(client, halcyon, "notion")
    paused = await client.patch(
        f"/v1/workspaces/{halcyon.slug}/connections/notion",
        json={"paused": True},
        headers=halcyon.owner.headers,
    )
    assert paused.status_code == 200
    assert paused.json()["status"] == "paused"
    assert await sync.start(session, runtime, halcyon.id, connection_id) == []

    resumed = await client.patch(
        f"/v1/workspaces/{halcyon.slug}/connections/notion",
        json={"paused": False},
        headers=halcyon.owner.headers,
    )
    assert resumed.json()["status"] == "active"
    assert (await run_sync(session, runtime, halcyon, connection_id)).created > 0
    detail = (
        await client.get(
            f"/v1/workspaces/{halcyon.slug}/connections/notion", headers=halcyon.owner.headers
        )
    ).json()
    assert [a["action"] for a in detail["activity"]][:3] == ["resumed", "paused", "connected"]


async def test_toggling_a_stream_from_the_connection_page(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    connection_id = await connect(client, halcyon, "slack")
    await run_sync(session, runtime, halcyon, connection_id)
    general = "#general · all-hands"
    assert general in await visible_titles(session, await _me(session, halcyon))

    off = await client.put(
        f"/v1/workspaces/{halcyon.slug}/connections/slack/exclusion",
        json={"stream": "#general", "excluded": True},
        headers=halcyon.owner.headers,
    )
    assert off.status_code == 200
    streams = {s["key"]: s for s in off.json()["streams"]}
    assert streams["#general"]["status"] == "excluded"
    assert streams["#general"]["excludable"] is True
    # Hidden at once, before any job runs…
    assert general not in await visible_titles(session, await _me(session, halcyon))
    # …and its passages deleted for good by the next sync start.
    await run_sync(session, runtime, halcyon, connection_id)
    passages = (
        select(func.count())
        .select_from(Chunk)
        .join(Document, Document.id == Chunk.document_id)
        .where(Document.stream == "#general")
    )
    assert await count(session, passages) == 0
    detail = (
        await client.get(
            f"/v1/workspaces/{halcyon.slug}/connections/slack", headers=halcyon.owner.headers
        )
    ).json()
    assert {s["key"]: s["documents"] for s in detail["streams"]}["#general"] == 0
    assert detail["activity"][0]["action"] == "excluded"

    on = await client.put(
        f"/v1/workspaces/{halcyon.slug}/connections/slack/exclusion",
        json={"stream": "#general", "excluded": False},
        headers=halcyon.owner.headers,
    )
    assert {s["key"]: s for s in on.json()["streams"]}["#general"]["status"] == "pending"
    await run_sync(session, runtime, halcyon, connection_id)
    assert general in await visible_titles(session, await _me(session, halcyon))
    assert await count(session, passages) > 0

    bad = await client.put(
        f"/v1/workspaces/{halcyon.slug}/connections/slack/exclusion",
        json={"stream": "no such thing", "excluded": True},
        headers=halcyon.owner.headers,
    )
    assert bad.status_code == 400


async def test_only_channels_and_folders_can_be_left_out_on_their_own(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    connection_id = await connect(client, halcyon, "google")
    await run_sync(session, runtime, halcyon, connection_id)
    streams = {
        s["key"]: s
        for s in (
            await client.get(
                f"/v1/workspaces/{halcyon.slug}/connections/google", headers=halcyon.owner.headers
            )
        ).json()["streams"]
    }
    assert streams["Gmail"]["excludable"] is False
    assert streams["Drive › Leadership"]["excludable"] is True
    refused = await client.put(
        f"/v1/workspaces/{halcyon.slug}/connections/google/exclusion",
        json={"stream": "Gmail", "excluded": True},
        headers=halcyon.owner.headers,
    )
    assert refused.status_code == 400
