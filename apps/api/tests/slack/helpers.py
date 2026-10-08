"""Steps the Slack tests share: installing Luno, syncing as a worker would, searching
as a person, and delivering signed events the way Slack does."""

import json
import time
import uuid
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
from httpx import AsyncClient
from procrastinate.testing import InMemoryConnector
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api import tenancy
from muse_api.connectors.slack.signature import signature_for
from muse_api.runtime import Runtime
from muse_api.services import slack_events, sync
from tests.factories import SignedIn, sign_in
from tests.slack.fake_slack import BOT_USER, CODE, SIGNING_SECRET, TEAM


class Acme:
    def __init__(self, alice: SignedIn, workspace_id: uuid.UUID) -> None:
        self.alice = alice
        self.id = workspace_id
        self.slug = "acme"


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


async def read(
    session: AsyncSession, rt: Runtime, acme: Acme, connection_id: uuid.UUID, stream: str
) -> None:
    """One stream, page after page, as its jobs would."""
    as_worker(session, acme)
    while (await sync.page(session, rt, acme.id, connection_id, stream)).more:
        pass


async def run_sync(
    session: AsyncSession, rt: Runtime, acme: Acme, connection_id: uuid.UUID
) -> None:
    as_worker(session, acme)
    for stream in await sync.start(session, rt, acme.id, connection_id):
        await read(session, rt, acme, connection_id, stream)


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


# ── Events ────────────────────────────────────────────────────────────────────

_event_ids = iter(range(1, 1_000_000))


def envelope(
    event: dict[str, Any], *, event_id: str | None = None, team: str = TEAM
) -> dict[str, Any]:
    """An Events API delivery, shaped as Slack sends it (`authorizations` names the
    installation it is for)."""
    return {
        "token": "deprecated-verification-token",
        "team_id": team,
        "api_app_id": "A0LUNO",
        "event": event,
        "type": "event_callback",
        "event_id": event_id or f"Ev{next(_event_ids):08d}",
        "event_time": 1790001000,
        "authorizations": [
            {
                "enterprise_id": None,
                "team_id": team,
                "user_id": BOT_USER,
                "is_bot": True,
                "is_enterprise_install": False,
            }
        ],
        "is_ext_shared_channel": False,
        "event_context": "4-eyJldCI6Im1lc3NhZ2UifQ",
    }


def signed_headers(
    body: bytes, *, secret: str = SIGNING_SECRET, timestamp: int | None = None
) -> dict[str, str]:
    sent = str(int(time.time()) if timestamp is None else timestamp)
    return {
        "content-type": "application/json",
        "x-slack-request-timestamp": sent,
        "x-slack-signature": signature_for(secret, sent, body),
    }


async def deliver(client: AsyncClient, payload: dict[str, Any], **headers: str) -> httpx.Response:
    """POST a payload to the events URL, signed with the app's signing secret."""
    body = json.dumps(payload).encode()
    return await client.post(
        "/v1/slack/events", content=body, headers={**signed_headers(body), **headers}
    )


async def send(client: AsyncClient, event: dict[str, Any], **options: Any) -> str:
    """Deliver one event; returns its event id."""
    payload = envelope(event, **options)
    response = await deliver(client, payload)
    assert response.status_code == 200, response.text
    return str(payload["event_id"])


def queued_events(jobs: InMemoryConnector) -> list[dict[str, Any]]:
    return [
        j for j in jobs.jobs.values() if j["task_name"] == "slack.event" and j["status"] == "todo"
    ]


async def handle_events(
    session: AsyncSession, rt: Runtime, acme: Acme, jobs: InMemoryConnector
) -> list[slack_events.Outcome]:
    """Run the queued event jobs as a worker would — then any streams they started."""
    outcomes = []
    for job in queued_events(jobs):
        job["status"] = "succeeded"
        as_worker(session, acme)
        outcome = await slack_events.handle(session, rt, acme.id, job["args"]["event_id"])
        for stream in outcome.read:
            assert outcome.connection_id is not None
            await read(session, rt, acme, outcome.connection_id, stream)
        outcomes.append(outcome)
    return outcomes
