"""Slack's Events API (docs/PLAN.md M5): signed deliveries only, each event handled
once, and every event re-reading what it points at — so replies, edits, deletions and
membership changes reach Luno within seconds, and a removal never waits."""

import json
import time
import uuid
from pathlib import Path
from typing import Any

import pytest
import respx
from httpx import ASGITransport, AsyncClient
from procrastinate.testing import InMemoryConnector
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from structlog.testing import capture_logs

from muse_api.config import Settings
from muse_api.jobs.slack import slack_event
from muse_api.models import (
    AuditEvent,
    Chunk,
    Connection,
    ConnectionStatus,
    Document,
    Identity,
    InboundEvent,
    ProviderAccount,
    SyncState,
)
from muse_api.runtime import Runtime
from muse_api.services import slack_events
from tests.conftest import build_app
from tests.slack.fake_slack import BOT_ID, BOT_USER, ROOT, TEAM, FakeSlack
from tests.slack.helpers import (
    Acme,
    as_worker,
    deliver,
    envelope,
    handle_events,
    install,
    join,
    queued_events,
    run_sync,
    send,
    signed_headers,
    titles,
)

pytestmark = pytest.mark.usefixtures("jobs")

BUDGET = "#leads · The Q4 budget is 2.1M: keep it in this…"
ATLAS = "#general · Should we move the Atlas launch to Oct 14?"


def message(channel: str, **fields: Any) -> dict[str, Any]:
    kind = "group" if channel == "C0LEADS" else "channel"
    return {"type": "message", "channel": channel, "channel_type": kind, **fields}


async def synced(client: AsyncClient, acme: Acme, session: AsyncSession, rt: Runtime) -> uuid.UUID:
    connection_id = await install(client, acme)
    await run_sync(session, rt, acme, connection_id)
    return connection_id


async def passages(session: AsyncSession, acme: Acme, external_id: str) -> str:
    as_worker(session, acme)
    async with session.begin():
        bodies = (
            await session.execute(
                select(Chunk.body)
                .join(Document, Document.id == Chunk.document_id)
                .where(Document.external_id == external_id, Document.deleted_at.is_(None))
            )
        ).scalars()
        return " ".join(bodies)


# ── Delivery ──────────────────────────────────────────────────────────────────


async def test_events_must_be_signed_by_slack(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    await install(client, acme)
    body = json.dumps(envelope(message("C0GENERAL", user="U0BOB", text="Atlas", ts="1.2"))).encode()
    tampered = body.replace(b"Atlas", b"Atlaz")
    attempts = {
        "unsigned": (body, {"content-type": "application/json"}),
        "tampered": (tampered, signed_headers(body)),
        "stale": (body, signed_headers(body, timestamp=int(time.time()) - 6 * 60)),
        "another secret": (body, signed_headers(body, secret="someone-elses-secret")),
    }
    with capture_logs() as logs:
        for name, (content, headers) in attempts.items():
            response = await client.post("/v1/slack/events", content=content, headers=headers)
            assert response.status_code == 401, name
            assert response.headers["content-type"].startswith("application/problem+json")
    refused = [entry for entry in logs if entry["event"] == "slack.signature_refused"]
    assert len(refused) == len(attempts)
    # Logged without what was sent.
    assert "Atlas" not in repr(logs)
    assert queued_events(jobs) == []
    as_worker(session, acme)
    async with session.begin():
        assert (await session.execute(select(InboundEvent))).first() is None

    # The same delivery, signed now, goes through.
    response = await client.post("/v1/slack/events", content=body, headers=signed_headers(body))
    assert response.status_code == 200


async def test_slack_checks_the_events_url(client: AsyncClient) -> None:
    challenge = "3eZbrw1aBm2rZgRNFdxV2595E9CY3gmdALWMmHkvFXO7tYXAYM8P"
    response = await deliver(
        client,
        {"token": "Jhj5dZrVaK7ZwHHjRyZWjbDl", "challenge": challenge, "type": "url_verification"},
    )
    assert response.status_code == 200
    assert response.json() == {"challenge": challenge}


async def test_without_the_slack_app_there_is_no_events_url(
    settings: Settings, session: AsyncSession
) -> None:
    plain = build_app(settings, session)
    async with (
        plain.router.lifespan_context(plain),
        AsyncClient(transport=ASGITransport(app=plain), base_url="http://test") as other,
    ):
        response = await deliver(other, {"type": "url_verification", "challenge": "x"})
    assert response.status_code == 404


async def test_a_redelivered_event_is_handled_once(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    connection_id = await synced(client, acme, session, rt)
    reply = {"ts": "1790002000.001000", "thread_ts": ROOT, "user": "U0CARA", "text": "Noted."}
    slack.messages["C0GENERAL"].append(reply)
    payload = envelope(message("C0GENERAL", **reply))
    assert (await deliver(client, payload)).status_code == 200
    # Slack didn't hear back in time and sends it again: same event id.
    again = await deliver(client, payload, **{"x-slack-retry-num": "1"})
    assert again.status_code == 200

    (job,) = queued_events(jobs)
    assert job["args"] == {"workspace_id": str(acme.id), "event_id": payload["event_id"]}
    # Under the channel's sync lock, ahead of syncing.
    assert job["lock"] == f"sync:{connection_id}:channel:C0GENERAL"
    assert (job["queue_name"], job["priority"]) == ("webhooks", 20)

    before = len(slack.calls_to("conversations.replies"))
    await handle_events(session, rt, acme, jobs)
    assert len(slack.calls_to("conversations.replies")) == before + 1
    as_worker(session, acme)
    async with session.begin():
        (row,) = (await session.execute(select(InboundEvent))).scalars()
    assert row.kind == "message"
    assert row.processed_at is not None
    # What it said is not kept once it's handled.
    assert row.payload is None

    # Handled: a later redelivery queues nothing, and handling it again does nothing.
    assert (await deliver(client, payload)).status_code == 200
    assert queued_events(jobs) == []
    as_worker(session, acme)
    assert await slack_events.handle(session, rt, acme.id, str(payload["event_id"])) == (
        slack_events.Outcome()
    )


async def test_events_from_a_slack_workspace_luno_isnt_connected_to_are_dropped(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    await install(client, acme)
    await send(client, message("C0OTHER", user="U0ZED", text="hi", ts="1.1"), team="T0STRANGER")
    assert queued_events(jobs) == []
    as_worker(session, acme)
    async with session.begin():
        assert (await session.execute(select(InboundEvent))).first() is None


async def test_the_event_job_queues_what_its_event_needs(
    client: AsyncClient, jobs: InMemoryConnector, monkeypatch: pytest.MonkeyPatch
) -> None:
    workspace_id, connection_id = uuid.uuid4(), uuid.uuid4()
    outcomes = iter(
        [
            slack_events.Outcome(
                connection_id=connection_id, stream="channel:C1", read=["channel:C1"], wrote=True
            ),
            slack_events.Outcome(
                connection_id=connection_id, stream="channel:C1", retry_after=42.0
            ),
            slack_events.Outcome(connection_id=connection_id, purge=True),
        ]
    )

    async def handled(*args: object) -> slack_events.Outcome:
        return next(outcomes)

    monkeypatch.setattr(slack_events, "handle", handled)
    await slack_event(workspace_id=str(workspace_id), event_id="Ev1")
    assert sorted(j["task_name"] for j in jobs.jobs.values()) == ["ingest.embed", "sync.page"]

    jobs.jobs.clear()
    await slack_event(workspace_id=str(workspace_id), event_id="Ev2")
    (retry,) = jobs.jobs.values()
    # The same event, later, under the same lock.
    assert (retry["task_name"], retry["args"]["event_id"]) == ("slack.event", "Ev2")
    assert retry["lock"] == f"sync:{connection_id}:channel:C1"
    assert retry["scheduled_at"] is not None

    jobs.jobs.clear()
    await slack_event(workspace_id=str(workspace_id), event_id="Ev3")
    (purge,) = jobs.jobs.values()
    assert purge["task_name"] == "sync.purge"


def test_the_manifest_subscribes_to_exactly_the_events_luno_handles() -> None:
    manifest = (Path(__file__).resolve().parents[4] / "slack" / "manifest.yaml").read_text()
    listed = manifest.split("    bot_events:\n", 1)[1]
    events = []
    for line in listed.splitlines():
        if not line.startswith("      - "):
            break
        events.append(line.removeprefix("      - ").strip())
    assert sorted(events) == sorted(slack_events.EVENTS)


# ── Messages ──────────────────────────────────────────────────────────────────


async def test_replies_edits_and_deletions_reach_luno(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    await synced(client, acme, session, rt)
    thread = f"C0GENERAL:{ROOT}"

    # A reply to a thread older than the last sync: only an event brings it.
    reply = {
        "ts": "1790002000.001000",
        "thread_ts": ROOT,
        "user": "U0CARA",
        "text": "Marketing needs the date by Friday.",
    }
    slack.messages["C0GENERAL"].append(reply)
    await send(client, message("C0GENERAL", **reply))
    (outcome,) = await handle_events(session, rt, acme, jobs)
    assert outcome.wrote
    assert "Marketing needs the date by Friday." in await passages(session, acme, thread)
    assert ATLAS in await titles(client, acme, acme.alice, "marketing date Friday")

    # Edited.
    edited = {
        **reply,
        "text": "Marketing needs the date by Thursday.",
        "edited": {"user": "U0CARA", "ts": "1790002100.000000"},
    }
    slack.messages["C0GENERAL"][-1] = edited
    await send(
        client,
        message(
            "C0GENERAL",
            subtype="message_changed",
            hidden=True,
            ts="1790002100.000200",
            message=edited,
            previous_message=reply,
        ),
    )
    await handle_events(session, rt, acme, jobs)
    text = await passages(session, acme, thread)
    assert "by Thursday" in text
    assert "by Friday" not in text

    # A message on its own, deleted: its document goes with it.
    note = next(m for m in slack.messages["C0GENERAL"] if m["ts"] == "1790000300.000400")
    slack.messages["C0GENERAL"].remove(note)
    await send(
        client,
        message(
            "C0GENERAL",
            subtype="message_deleted",
            hidden=True,
            ts="1790002200.000300",
            deleted_ts=note["ts"],
            previous_message=note,
        ),
    )
    await handle_events(session, rt, acme, jobs)
    assert await titles(client, acme, acme.alice, "customer note ready") == []


async def test_bots_joins_and_lunos_own_answers_are_not_read(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    await synced(client, acme, session, rt)
    await send(
        client,
        message(
            "C0GENERAL",
            user=BOT_USER,
            bot_id=BOT_ID,
            text="Here is what I found.",
            ts="1790002000.000700",
            thread_ts=ROOT,
        ),
    )
    await send(
        client,
        message(
            "C0GENERAL",
            subtype="bot_message",
            bot_id="B0GITHUB",
            text="PR #13 merged",
            ts="1790002001.000100",
        ),
    )
    await send(
        client,
        message(
            "C0GENERAL",
            subtype="channel_join",
            user="U0CARA",
            text="<@U0CARA> has joined the channel",
            ts="1790002002.000100",
        ),
    )
    # An unfurl attached to a message changes nothing Luno keeps.
    said = {"user": "U0BOB", "text": "See https://acme.test/plan", "ts": "1790002003.000100"}
    await send(
        client,
        message(
            "C0GENERAL",
            subtype="message_changed",
            hidden=True,
            ts="1790002004.000100",
            message={**said, "attachments": [{"title": "Plan"}]},
            previous_message=said,
        ),
    )
    before = len(slack.calls)
    outcomes = await handle_events(session, rt, acme, jobs)
    assert len(outcomes) == 4
    assert len(slack.calls) == before


async def test_a_channel_left_out_is_never_read(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    await synced(client, acme, session, rt)
    left_out = await client.put(
        f"/v1/workspaces/{acme.slug}/connections/slack/exclusion",
        json={"stream": "channel:C0LEADS", "excluded": True},
        headers=acme.alice.headers,
    )
    assert left_out.status_code == 200, left_out.text
    jobs.jobs.clear()
    secret = {
        "ts": "1790002000.000900",
        "user": "U0ALICE",
        "text": "Board meeting moved to Monday.",
    }
    slack.messages["C0LEADS"].append(secret)
    await send(client, message("C0LEADS", **secret))
    await send(
        client,
        {
            "type": "member_joined_channel",
            "user": "U0BOB",
            "channel": "C0LEADS",
            "channel_type": "G",
            "team": TEAM,
        },
    )
    before = len(slack.calls)
    await handle_events(session, rt, acme, jobs)
    assert len(slack.calls) == before
    assert await titles(client, acme, acme.alice, "board meeting Monday") == []


# ── Who is in what ────────────────────────────────────────────────────────────


async def test_someone_who_leaves_a_private_channel_loses_it_at_once(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    bob = await join(client, acme, "bob@acmecorp.io", "Bob Brown")
    await synced(client, acme, session, rt)
    assert await titles(client, acme, bob, "Q4 budget") == []

    slack.channels["C0LEADS"]["members"].append("U0BOB")
    joined = {
        "type": "member_joined_channel",
        "user": "U0BOB",
        "channel": "C0LEADS",
        "channel_type": "G",
        "team": TEAM,
        "inviter": "U0ALICE",
    }
    await send(client, joined)
    await handle_events(session, rt, acme, jobs)
    assert await titles(client, acme, bob, "Q4 budget") == [BUDGET]

    slack.channels["C0LEADS"]["members"].remove("U0BOB")
    await send(client, {**joined, "type": "member_left_channel"})
    await handle_events(session, rt, acme, jobs)
    assert await titles(client, acme, bob, "Q4 budget") == []
    assert await titles(client, acme, acme.alice, "Q4 budget") == [BUDGET]


async def test_leaving_takes_effect_even_while_slack_asks_luno_to_wait(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    bob = await join(client, acme, "bob@acmecorp.io", "Bob Brown")
    slack.channels["C0LEADS"]["members"].append("U0BOB")
    await synced(client, acme, session, rt)
    assert await titles(client, acme, bob, "Q4 budget") == [BUDGET]

    slack.channels["C0LEADS"]["members"].remove("U0BOB")
    slack.limited["conversations.members"] = 30
    await send(
        client,
        {
            "type": "member_left_channel",
            "user": "U0BOB",
            "channel": "C0LEADS",
            "channel_type": "G",
            "team": TEAM,
        },
    )
    (outcome,) = await handle_events(session, rt, acme, jobs)
    # Slack's list can't be read for 30 seconds: Bob is removed now, the list re-read then.
    assert outcome.retry_after == 30
    assert await titles(client, acme, bob, "Q4 budget") == []
    assert await titles(client, acme, acme.alice, "Q4 budget") == [BUDGET]


async def test_while_paused_nothing_new_is_read_but_removals_still_apply(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    bob = await join(client, acme, "bob@acmecorp.io", "Bob Brown")
    slack.channels["C0LEADS"]["members"].append("U0BOB")
    await synced(client, acme, session, rt)
    paused = await client.patch(
        f"/v1/workspaces/{acme.slug}/connections/slack",
        json={"paused": True},
        headers=acme.alice.headers,
    )
    assert paused.status_code == 200, paused.text

    news = {"ts": "1790002000.000900", "user": "U0ALICE", "text": "Hiring freeze starts in May."}
    slack.messages["C0LEADS"].append(news)
    await send(client, message("C0LEADS", **news))
    slack.channels["C0LEADS"]["members"].remove("U0BOB")
    await send(
        client,
        {
            "type": "member_left_channel",
            "user": "U0BOB",
            "channel": "C0LEADS",
            "channel_type": "G",
            "team": TEAM,
        },
    )
    before = len(slack.calls)
    await handle_events(session, rt, acme, jobs)
    assert len(slack.calls) == before
    assert await titles(client, acme, acme.alice, "hiring freeze May") == []
    assert await titles(client, acme, bob, "Q4 budget") == []


async def test_luno_reads_a_channel_as_soon_as_it_is_invited(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    bob = await join(client, acme, "bob@acmecorp.io", "Bob Brown")
    connection_id = await synced(client, acme, session, rt)
    slack.channels["C0RANDOM"]["is_member"] = True
    slack.channels["C0RANDOM"]["members"].append(BOT_USER)
    await send(
        client,
        {
            "type": "member_joined_channel",
            "user": BOT_USER,
            "channel": "C0RANDOM",
            "channel_type": "C",
            "team": TEAM,
            "inviter": "U0BOB",
        },
    )
    (outcome,) = await handle_events(session, rt, acme, jobs)
    assert (outcome.connection_id, outcome.read) == (connection_id, ["channel:C0RANDOM"])
    assert await titles(client, acme, bob, "lunch") == ["#random · Lunch?"]
    # Its members only: Cara isn't in #random.
    cara = await join(client, acme, "cara@acmecorp.io", "Cara Chen")
    assert await titles(client, acme, cara, "lunch") == []
    # A sync starting now keeps it.
    await run_sync(session, rt, acme, connection_id)
    assert await titles(client, acme, bob, "lunch") == ["#random · Lunch?"]


async def test_a_channel_luno_is_removed_from_is_forgotten_at_once(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    await synced(client, acme, session, rt)
    slack.channels["C0LEADS"]["is_member"] = False
    slack.channels["C0LEADS"]["members"].remove(BOT_USER)
    await send(client, {"type": "group_left", "channel": "C0LEADS"})
    await handle_events(session, rt, acme, jobs)
    assert await titles(client, acme, acme.alice, "Q4 budget") == []
    as_worker(session, acme)
    async with session.begin():
        streams = set((await session.execute(select(SyncState.stream))).scalars())
    assert "channel:C0LEADS" not in streams


async def test_a_renamed_channel_shows_its_new_name(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    connection_id = await synced(client, acme, session, rt)
    slack.channels["C0GENERAL"]["name"] = "announcements"
    await send(
        client,
        {
            "type": "channel_rename",
            "channel": {"id": "C0GENERAL", "name": "announcements", "created": 1360782804},
        },
    )
    await handle_events(session, rt, acme, jobs)
    renamed = "#announcements · Should we move the Atlas launch to Oct 14?"
    assert await titles(client, acme, acme.alice, "Atlas launch Oct 14") == [renamed]
    # Its passages say where they are now, so the new name finds them.
    assert renamed in await titles(client, acme, acme.alice, "announcements")
    as_worker(session, acme)
    async with session.begin():
        state = await session.get(
            SyncState, (connection_id, "channel:C0GENERAL"), populate_existing=True
        )
        location = (
            await session.execute(
                select(Document.location).where(Document.external_id == f"C0GENERAL:{ROOT}")
            )
        ).scalar_one()
    assert state is not None
    assert state.label == "#announcements"
    assert location == "Slack › #announcements"


async def test_an_archived_channel_stays_readable_to_its_members(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    connection_id = await synced(client, acme, session, rt)
    slack.channels["C0LEADS"]["is_archived"] = True
    await send(client, {"type": "group_archive", "channel": "C0LEADS"})
    await handle_events(session, rt, acme, jobs)
    assert await titles(client, acme, acme.alice, "Q4 budget") == [BUDGET]
    await run_sync(session, rt, acme, connection_id)
    assert await titles(client, acme, acme.alice, "Q4 budget") == [BUDGET]
    as_worker(session, acme)
    async with session.begin():
        state = await session.get(
            SyncState, (connection_id, "channel:C0LEADS"), populate_existing=True
        )
    assert state is not None
    assert state.detail is not None
    assert state.detail.endswith("· archived")


# ── People ────────────────────────────────────────────────────────────────────


async def test_new_and_changed_people_arrive_through_events(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    await synced(client, acme, session, rt)
    dana = {
        "id": "U0DANA",
        "team_id": TEAM,
        "name": "dana",
        "profile": {
            "real_name": "Dana Diaz",
            "display_name": "Dana",
            "email": "Dana@acmecorp.io",
            "title": "Designer",
        },
    }
    await send(client, {"type": "team_join", "user": dana})
    bob = next(u for u in slack.users if u["id"] == "U0BOB")
    await send(
        client,
        {
            "type": "user_change",
            "user": {**bob, "profile": {**bob["profile"], "real_name": "Robert Brown"}},
        },
    )
    before = len(slack.calls)
    await handle_events(session, rt, acme, jobs)
    # Everything was in the events: Slack wasn't asked.
    assert len(slack.calls) == before
    as_worker(session, acme)
    async with session.begin():
        people = {
            i.external_id: i
            for i in (
                await session.execute(select(Identity).execution_options(populate_existing=True))
            ).scalars()
        }
    assert (people["U0DANA"].display_name, people["U0DANA"].email, people["U0DANA"].title) == (
        "Dana Diaz",
        "dana@acmecorp.io",
        "Designer",
    )
    assert people["U0BOB"].display_name == "Robert Brown"


# ── Uninstalling ──────────────────────────────────────────────────────────────


async def test_removing_luno_from_slack_disconnects_it(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    connection_id = await synced(client, acme, session, rt)
    await send(client, {"type": "app_uninstalled"})
    (outcome,) = await handle_events(session, rt, acme, jobs)
    assert outcome.purge
    assert await titles(client, acme, acme.alice, "Atlas launch Oct 14") == []
    as_worker(session, acme)
    async with session.begin():
        status = (
            await session.execute(
                select(Connection.status)
                .where(Connection.id == connection_id)
                .execution_options(populate_existing=True)
            )
        ).scalar_one()
        routes = (await session.execute(select(ProviderAccount))).first()
        audit = (
            await session.execute(
                select(AuditEvent.actor_name, AuditEvent.detail).where(
                    AuditEvent.action == "disconnected"
                )
            )
        ).one()
    assert status == ConnectionStatus.revoked
    assert routes is None
    assert audit == (
        "Luno",
        "Luno was removed from Slack, so everything read from it is being deleted",
    )
    # Slack's later events go nowhere.
    await send(
        client, message("C0GENERAL", user="U0BOB", text="still there?", ts="1790003000.000100")
    )
    assert queued_events(jobs) == []


async def test_a_revoked_bot_token_disconnects_too_but_a_persons_token_does_not(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: InMemoryConnector,
) -> None:
    await synced(client, acme, session, rt)
    await send(client, {"type": "tokens_revoked", "tokens": {"oauth": ["U0ALICE"]}})
    (outcome,) = await handle_events(session, rt, acme, jobs)
    assert not outcome.purge
    assert await titles(client, acme, acme.alice, "Atlas launch Oct 14") == [ATLAS]
    await send(client, {"type": "tokens_revoked", "tokens": {"bot": [BOT_USER]}})
    (outcome,) = await handle_events(session, rt, acme, jobs)
    assert outcome.purge
    assert await titles(client, acme, acme.alice, "Atlas launch Oct 14") == []
