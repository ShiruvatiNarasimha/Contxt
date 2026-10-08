"""Slack, for real (docs/PLAN.md M5): installing over OAuth, then reading people,
channels, members and threads — each thread open to exactly its channel's members.
Slack itself is `tests/fake_slack.py`, served through respx; no network."""

import uuid
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pytest
import respx
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api import tenancy
from muse_api.config import Settings
from muse_api.connectors.slack import plain_text
from muse_api.connectors.slack.oauth import BOT_SCOPES
from muse_api.models import (
    AuditEvent,
    Chunk,
    Connection,
    ConnectionStatus,
    Document,
    Identity,
    OAuthState,
    ProviderAccount,
    Secret,
    SyncState,
)
from muse_api.runtime import Runtime, create_runtime
from muse_api.services import sync
from tests.conftest import build_app
from tests.factories import SignedIn, create_workspace, sign_in
from tests.fake_slack import CLIENT_ID, CLIENT_SECRET, CODE, TOKEN, FakeSlack

pytestmark = pytest.mark.usefixtures("jobs")


@pytest.fixture
def slack_settings(settings: Settings) -> Settings:
    return settings.model_copy(
        update={
            "slack_client_id": CLIENT_ID,
            "slack_client_secret": SecretStr(CLIENT_SECRET),
            "slack_signing_secret": SecretStr("slack-signing-secret"),
        }
    )


@pytest.fixture
def slack_app(slack_settings: Settings, session: AsyncSession) -> FastAPI:
    return build_app(slack_settings, session)


@pytest.fixture
async def client(slack_app: FastAPI) -> AsyncIterator[AsyncClient]:
    async with (
        slack_app.router.lifespan_context(slack_app),
        AsyncClient(transport=ASGITransport(app=slack_app), base_url="http://test") as client,
    ):
        yield client


@pytest.fixture
async def rt(slack_settings: Settings, engine: object) -> AsyncIterator[Runtime]:
    runtime = create_runtime(slack_settings, engine=engine)  # type: ignore[arg-type]
    yield runtime
    await runtime.http.aclose()


@pytest.fixture
def slack() -> FakeSlack:
    return FakeSlack()


@pytest.fixture
def slack_api(slack: FakeSlack) -> Iterator[respx.MockRouter]:
    with respx.mock(assert_all_called=False) as router:
        slack.mock(router)
        yield router


class Acme:
    def __init__(self, alice: SignedIn, workspace_id: uuid.UUID) -> None:
        self.alice = alice
        self.id = workspace_id
        self.slug = "acme"


@pytest.fixture
async def acme(client: AsyncClient, session: AsyncSession) -> Acme:
    """A real (not sample) workspace, owned by Alice."""
    alice = await sign_in(client, "alice@acmecorp.io", "Alice Adams")
    created = await create_workspace(client, alice, "Acme", sample_data=False)
    return Acme(alice, uuid.UUID(str(created["id"])))


async def start_install(client: AsyncClient, acme: Acme, who: SignedIn) -> str:
    response = await client.post(
        f"/v1/workspaces/{acme.slug}/connections/slack", headers=who.headers
    )
    assert response.status_code == 202, response.text
    url = response.json()["authorize_url"]
    return str(parse_qs(urlparse(url).query)["state"][0])


async def finish(
    client: AsyncClient, who: SignedIn, state: str, **body: str | None
) -> dict[str, object]:
    response = await client.post(
        "/v1/oauth/slack/callback", json={"state": state, **body}, headers=who.headers
    )
    assert response.status_code == 200, response.text
    data: dict[str, object] = response.json()
    return data


async def install(client: AsyncClient, acme: Acme) -> uuid.UUID:
    state = await start_install(client, acme, acme.alice)
    done = await finish(client, acme.alice, state, code=CODE)
    assert done["error"] is None, done
    connection = done["connection"]
    assert isinstance(connection, dict)
    return uuid.UUID(str(connection["id"]))


def as_worker(session: AsyncSession, acme: Acme) -> None:
    """Bind the session the way a job's is (requests rebind it to whoever called)."""
    tenancy.bind(session, workspace_id=acme.id, user_id=None)


async def run_sync(
    session: AsyncSession, rt: Runtime, acme: Acme, connection_id: uuid.UUID
) -> None:
    as_worker(session, acme)
    for stream in await sync.start(session, rt, acme.id, connection_id):
        while (await sync.page(session, rt, acme.id, connection_id, stream)).more:
            pass


async def titles(client: AsyncClient, acme: Acme, who: SignedIn, q: str) -> list[str]:
    response = await client.get(
        f"/v1/workspaces/{acme.slug}/search", params={"q": q}, headers=who.headers
    )
    assert response.status_code == 200, response.text
    return [r["title"] for r in response.json()["results"]]


async def join(client: AsyncClient, acme: Acme, email: str, name: str) -> SignedIn:
    invited = await client.post(
        f"/v1/workspaces/{acme.slug}/invitations",
        json={"emails": [email]},
        headers=acme.alice.headers,
    )
    assert invited.status_code == 201, invited.text
    person = await sign_in(client, email, name)
    await client.get("/v1/me", headers=person.headers)
    return person


# ── Installing ────────────────────────────────────────────────────────────────


async def test_slack_is_offered_only_when_its_app_is_set_up(
    client: AsyncClient, acme: Acme, settings: Settings, session: AsyncSession
) -> None:
    listed = await client.get(f"/v1/workspaces/{acme.slug}/connections", headers=acme.alice.headers)
    assert listed.json()["available"] == ["slack"]

    plain = build_app(settings, session)
    async with (
        plain.router.lifespan_context(plain),
        AsyncClient(transport=ASGITransport(app=plain), base_url="http://test") as other,
    ):
        listed = await other.get(
            f"/v1/workspaces/{acme.slug}/connections", headers=acme.alice.headers
        )
        assert listed.json()["available"] == []
        refused = await other.post(
            f"/v1/workspaces/{acme.slug}/connections/slack", headers=acme.alice.headers
        )
        assert refused.status_code == 409
        assert "isn’t set up on this deployment" in refused.json()["detail"]


async def test_connecting_sends_the_admin_to_slack_with_a_single_use_state(
    client: AsyncClient, acme: Acme, session: AsyncSession, slack_settings: Settings
) -> None:
    response = await client.post(
        f"/v1/workspaces/{acme.slug}/connections/slack", headers=acme.alice.headers
    )
    assert response.status_code == 202
    body = response.json()
    assert body["connection"] is None
    url = urlparse(body["authorize_url"])
    query = {k: v[0] for k, v in parse_qs(url.query).items()}
    assert f"{url.scheme}://{url.netloc}{url.path}" == "https://slack.com/oauth/v2/authorize"
    assert query["client_id"] == CLIENT_ID
    assert query["redirect_uri"] == f"{slack_settings.web_url}/connect/slack/callback"
    assert set(query["scope"].split(",")) >= {"channels:history", "groups:history", "im:history"}
    # No user token, no DMs between people.
    assert "user_scope" not in query
    assert not any(
        s.startswith(("mpim:", "im:read", "im:write")) for s in query["scope"].split(",")
    )
    # Only a hash of the state is kept.
    async with session.begin():
        hashes = list((await session.execute(select(OAuthState.state_hash))).scalars())
    assert len(hashes) == 1
    assert query["state"].encode() not in hashes[0]


async def test_only_admins_connect_tools(
    client: AsyncClient, acme: Acme, slack_api: respx.MockRouter
) -> None:
    bob = await join(client, acme, "bob@acmecorp.io", "Bob Brown")
    response = await client.post(
        f"/v1/workspaces/{acme.slug}/connections/slack", headers=bob.headers
    )
    assert response.status_code == 403


async def test_installing_keeps_the_token_encrypted_and_starts_reading(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
    jobs: object,
) -> None:
    state = await start_install(client, acme, acme.alice)
    done = await finish(client, acme.alice, state, code=CODE)
    assert done["slug"] == "acme"
    assert done["error"] is None
    connection = done["connection"]
    assert isinstance(connection, dict)
    assert connection["mode"] == "live"
    assert connection["status"] == "connecting"

    # The code was exchanged with the app's credentials and the same redirect address.
    (exchange,) = slack.calls_to("oauth.v2.access")
    assert exchange == {"code": CODE, "redirect_uri": "http://web.test/connect/slack/callback"}

    tenancy.bind(session, workspace_id=acme.id, user_id=None)
    async with session.begin():
        row = (await session.execute(select(Connection))).scalar_one()
        secret = (await session.execute(select(Secret))).scalar_one()
        route = (await session.execute(select(ProviderAccount))).scalar_one()
        audit = (
            await session.execute(select(AuditEvent).where(AuditEvent.action == "connected"))
        ).scalar_one()
    assert row.external_account_id == "T0ACME"
    assert row.external_account_name == "Acme"
    assert row.settings["bot_user_id"] == "U0LUNO"
    assert row.settings["team_url"] == "https://acme.slack.com/"
    assert TOKEN.encode() not in secret.ciphertext
    assert (route.workspace_id, route.connection_id) == (acme.id, row.id)
    assert audit.detail == "Acme"
    # The first sync is queued.
    queued = [j["task_name"] for j in jobs.jobs.values()]  # type: ignore[attr-defined]
    assert "sync.start" in queued

    # The state was spent.
    again = await client.post(
        "/v1/oauth/slack/callback",
        json={"state": state, "code": CODE},
        headers=acme.alice.headers,
    )
    assert again.status_code == 400


async def test_a_state_belongs_to_the_admin_who_started(
    client: AsyncClient, acme: Acme, slack_api: respx.MockRouter
) -> None:
    state = await start_install(client, acme, acme.alice)
    mallory = await sign_in(client, "mallory@mallory.io", "Mallory")
    response = await client.post(
        "/v1/oauth/slack/callback", json={"state": state, "code": CODE}, headers=mallory.headers
    )
    assert response.status_code == 400


async def test_refusals_come_back_in_words(
    client: AsyncClient, acme: Acme, slack: FakeSlack, slack_api: respx.MockRouter
) -> None:
    cancelled = await finish(
        client, acme.alice, await start_install(client, acme, acme.alice), error="access_denied"
    )
    assert cancelled == {
        "slug": "acme",
        "provider": "slack",
        "connection": None,
        "error": "Slack wasn’t connected: access wasn’t granted.",
    }
    slack.oauth_error = "bad_redirect_uri"
    refused = await finish(
        client, acme.alice, await start_install(client, acme, acme.alice), code=CODE
    )
    assert "redirect URL" in str(refused["error"])
    slack.oauth_error = None
    slack.scopes = "channels:history,chat:write"
    narrow = await finish(
        client, acme.alice, await start_install(client, acme, acme.alice), code=CODE
    )
    assert "missing permissions" in str(narrow["error"])
    assert narrow["connection"] is None


async def test_a_slack_workspace_belongs_to_one_luno_workspace(
    client: AsyncClient, acme: Acme, slack_api: respx.MockRouter
) -> None:
    await install(client, acme)
    zed = await sign_in(client, "zed@otherco.io", "Zed")
    await create_workspace(client, zed, "Other Co", sample_data=False)
    state = (
        await client.post("/v1/workspaces/other-co/connections/slack", headers=zed.headers)
    ).json()["authorize_url"]
    done = await finish(client, zed, parse_qs(urlparse(state).query)["state"][0], code=CODE)
    assert done["connection"] is None
    assert "already connected to another Luno workspace" in str(done["error"])
    # …without saying which.
    assert "acme" not in str(done["error"]).lower()


# ── Reading ───────────────────────────────────────────────────────────────────


async def test_people_channels_and_threads_are_read_with_their_members(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
) -> None:
    connection_id = await install(client, acme)
    await run_sync(session, rt, acme, connection_id)

    tenancy.bind(session, workspace_id=acme.id, user_id=None)
    async with session.begin():
        docs = {
            d.external_id: d
            for d in (
                await session.execute(select(Document).where(Document.deleted_at.is_(None)))
            ).scalars()
        }
        people = {i.external_id: i for i in (await session.execute(select(Identity))).scalars()}
        streams = list((await session.execute(select(SyncState.stream))).scalars())

    # Only channels the bot is in: never #random.
    assert sorted(streams) == ["channel:C0GENERAL", "channel:C0LEADS", "people"]
    assert set(docs) == {
        "C0GENERAL:1790000000.000100",
        "C0GENERAL:1790000300.000400",
        "C0LEADS:1790000600.000700",
    }
    thread = docs["C0GENERAL:1790000000.000100"]
    assert thread.title == "#general · Should we move the Atlas launch to Oct 14?"
    assert thread.location == "Slack › #general"
    assert thread.url == "https://acme.slack.com/archives/C0GENERAL/p1790000000000100"
    async with session.begin():
        passages = list(
            (
                await session.execute(select(Chunk.body).where(Chunk.document_id == thread.id))
            ).scalars()
        )
    text = " ".join(passages)
    # The root and Bob's reply, entities decoded; Luno's own reply in the thread is not read.
    assert "Should we move the Atlas launch to Oct 14?" in text
    assert "Yes & soon: the load test failed at 2k rps." in text
    assert "Here is what I found." not in text
    mention = docs["C0GENERAL:1790000300.000400"]
    async with session.begin():
        cara = " ".join(
            (
                await session.execute(select(Chunk.body).where(Chunk.document_id == mention.id))
            ).scalars()
        )
    assert "@Alice Adams the customer note is ready: draft (https://docs.acme.test/note)" in cara

    # People, with emails, linked to Luno accounts; Victor is from another company.
    assert people["U0ALICE"].email == "alice@acmecorp.io"
    assert people["U0ALICE"].user_id is not None
    assert people["U0VIC"].is_external is True
    assert people["U0LUNO"].is_bot is True

    # Joins, other bots and Luno's own answers are never read.
    assert "PR #12 merged" not in await titles(client, acme, acme.alice, "PR merged")
    assert await titles(client, acme, acme.alice, "Here is what I found") == []


async def test_a_private_channel_is_open_only_to_its_members(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack_api: respx.MockRouter,
) -> None:
    connection_id = await install(client, acme)
    bob = await join(client, acme, "bob@acmecorp.io", "Bob Brown")
    await run_sync(session, rt, acme, connection_id)

    assert await titles(client, acme, acme.alice, "Q4 budget") == [
        "#leads · The Q4 budget is 2.1M: keep it in this…"
    ]
    assert await titles(client, acme, bob, "Q4 budget") == []
    # Both can read #general.
    assert await titles(client, acme, bob, "Atlas launch Oct 14") == [
        "#general · Should we move the Atlas launch to Oct 14?"
    ]


async def test_message_markup_reads_as_text() -> None:
    names = {"U0ALICE": "Alice Adams"}
    assert (
        plain_text(
            "<@U0ALICE> see <https://x.test/a|the doc> in <#C1|general> &amp; <!here>", names
        )
        == "@Alice Adams see the doc (https://x.test/a) in #general & @here"
    )
    assert plain_text("<@U0NOBODY|nobody> <mailto:a@b.test|a@b.test>", names) == "@nobody a@b.test"


async def test_rate_limits_and_revoked_tokens(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
) -> None:
    connection_id = await install(client, acme)
    as_worker(session, acme)
    streams = await sync.start(session, rt, acme.id, connection_id)
    assert "channel:C0GENERAL" in streams
    await sync.page(session, rt, acme.id, connection_id, "channel:C0GENERAL")  # members
    slack.limited["conversations.history"] = 42
    outcome = await sync.page(session, rt, acme.id, connection_id, "channel:C0GENERAL")
    # Slack asked to wait: the job comes back after Retry-After, from the same cursor.
    assert (outcome.more, outcome.retry_after) == (True, 42.0)
    outcome = await sync.page(session, rt, acme.id, connection_id, "channel:C0GENERAL")
    assert outcome.more is False
    assert outcome.stats.wrote

    slack.revoked = True
    as_worker(session, acme)
    assert await sync.start(session, rt, acme.id, connection_id) == []
    tenancy.bind(session, workspace_id=acme.id, user_id=None)
    async with session.begin():
        row = (await session.execute(select(Connection))).scalar_one()
    assert row.status == ConnectionStatus.error
    assert row.last_error == "The tool no longer accepts Luno’s access. Reconnect it."


async def test_later_runs_read_only_what_is_new(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
) -> None:
    connection_id = await install(client, acme)
    await run_sync(session, rt, acme, connection_id)
    slack.messages["C0GENERAL"].append(
        {"ts": "1790001000.000900", "user": "U0BOB", "text": "Launch post is drafted for Oct 14."}
    )
    before = len(slack.calls_to("conversations.history"))
    await run_sync(session, rt, acme, connection_id)
    history = slack.calls_to("conversations.history")[before:]
    general = [h for h in history if h["channel"] == "C0GENERAL"]
    # From the newest message seen (even one Luno skips), not from the backfill horizon.
    assert general[0]["oldest"] == "1790000500.000600"
    assert "#general · Launch post is drafted for Oct 14." in await titles(
        client, acme, acme.alice, "launch post drafted"
    )


async def test_a_channel_the_bot_leaves_is_forgotten(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
) -> None:
    """Luno can't check who's in a channel it was removed from: narrow, never widen."""
    connection_id = await install(client, acme)
    await run_sync(session, rt, acme, connection_id)
    assert await titles(client, acme, acme.alice, "Q4 budget")
    slack.channels["C0LEADS"]["is_member"] = False
    await run_sync(session, rt, acme, connection_id)
    assert await titles(client, acme, acme.alice, "Q4 budget") == []
    tenancy.bind(session, workspace_id=acme.id, user_id=None)
    async with session.begin():
        streams = set((await session.execute(select(SyncState.stream))).scalars())
    assert "channel:C0LEADS" not in streams


async def test_members_known_before_their_names_are_filled_in_later(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack_api: respx.MockRouter,
) -> None:
    connection_id = await install(client, acme)
    as_worker(session, acme)
    await sync.start(session, rt, acme.id, connection_id)
    # A channel's members before the people stream reaches them: placeholders.
    await sync.page(session, rt, acme.id, connection_id, "channel:C0LEADS")
    async with session.begin():
        stub = (
            await session.execute(
                select(Identity.display_name).where(Identity.external_id == "U0ALICE")
            )
        ).scalar_one()
    assert stub == "U0ALICE"
    while (await sync.page(session, rt, acme.id, connection_id, "people")).more:
        pass
    # …then the people stream fills them in; a later member list never undoes that.
    await sync.page(session, rt, acme.id, connection_id, "channel:C0GENERAL")
    async with session.begin():
        name, email = (
            await session.execute(
                select(Identity.display_name, Identity.email).where(
                    Identity.external_id == "U0ALICE"
                )
            )
        ).one()
    assert (name, email) == ("Alice Adams", "alice@acmecorp.io")


def test_the_manifest_asks_for_exactly_the_scopes_luno_checks() -> None:
    manifest = (Path(__file__).resolve().parents[3] / "slack" / "manifest.yaml").read_text()
    bot = manifest.split("    bot:\n", 1)[1]
    scopes = []
    for line in bot.splitlines():
        if not line.startswith("      - "):
            break
        scopes.append(line.removeprefix("      - ").strip())
    assert sorted(scopes) == sorted(BOT_SCOPES)
    assert "token_rotation_enabled: false" in manifest
    assert "/connect/slack/callback" in manifest


async def test_a_slack_error_on_one_channel_stops_that_channel_and_says_why(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
) -> None:
    connection_id = await install(client, acme)
    slack.failing[("conversations.history", "C0LEADS")] = "missing_scope"
    await run_sync(session, rt, acme, connection_id)
    as_worker(session, acme)
    async with session.begin():
        states = {s.stream: s for s in (await session.execute(select(SyncState))).scalars()}
        status = (await session.execute(select(Connection.status))).scalar_one()
    leads = states["channel:C0LEADS"]
    assert leads.status.value == "error"
    assert leads.last_error == "Slack refused to share this (missing_scope)."
    # The rest of Slack still reads.
    assert states["channel:C0GENERAL"].status.value == "idle"
    assert status == ConnectionStatus.active
    assert await titles(client, acme, acme.alice, "Atlas launch Oct 14")


async def test_a_slack_error_while_listing_channels_marks_the_connection(
    client: AsyncClient,
    acme: Acme,
    session: AsyncSession,
    rt: Runtime,
    slack: FakeSlack,
    slack_api: respx.MockRouter,
) -> None:
    connection_id = await install(client, acme)
    slack.failing[("conversations.list", "")] = "missing_scope"
    as_worker(session, acme)
    assert await sync.start(session, rt, acme.id, connection_id) == []
    async with session.begin():
        row = (await session.execute(select(Connection))).scalar_one()
    assert row.status == ConnectionStatus.error
    assert row.last_error == "Slack refused to share this (missing_scope)."
