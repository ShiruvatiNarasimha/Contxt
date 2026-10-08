"""Fixtures for Slack, for real: a deployment with the Slack app set up, Slack itself
in memory (`fake_slack.py`, served through respx; no network), and Acme's Luno
workspace, owned by Alice."""

import uuid
from collections.abc import AsyncIterator, Iterator

import pytest
import respx
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.config import Settings
from muse_api.runtime import Runtime, create_runtime
from tests.conftest import build_app
from tests.factories import create_workspace, sign_in
from tests.slack.fake_slack import CLIENT_ID, CLIENT_SECRET, SIGNING_SECRET, FakeSlack
from tests.slack.helpers import Acme


@pytest.fixture
def slack_settings(settings: Settings) -> Settings:
    return settings.model_copy(
        update={
            "slack_client_id": CLIENT_ID,
            "slack_client_secret": SecretStr(CLIENT_SECRET),
            "slack_signing_secret": SecretStr(SIGNING_SECRET),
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


@pytest.fixture
async def acme(client: AsyncClient, session: AsyncSession) -> Acme:
    """A real (not sample) workspace, owned by Alice."""
    alice = await sign_in(client, "alice@acmecorp.io", "Alice Adams")
    created = await create_workspace(client, alice, "Acme", sample_data=False)
    return Acme(alice, uuid.UUID(str(created["id"])))
