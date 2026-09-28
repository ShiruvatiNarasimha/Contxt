"""The world the evals run in: a fresh database holding the Halcyon sample company, with
every tool connected and synced the way the worker would do it (embeddings included),
and the people the cases ask as, signed in and linked to their identities.

The app runs in-process with its real lifespan and runtime, as `muse_app` (row-level
security applies, as in production). Nothing here reaches around the permission
system: questions are asked the way the API asks them.
"""

import asyncio
import os
import tempfile
import uuid
from collections.abc import AsyncIterator, Iterable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import psycopg
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from procrastinate.testing import InMemoryConnector
from psycopg import sql
from sqlalchemy import make_url, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from muse_api import tenancy
from muse_api.config import Settings
from muse_api.connectors.registry import sample_providers
from muse_api.main import create_app
from muse_api.models import Document
from muse_api.runtime import Runtime
from muse_api.services import sync
from muse_api.worker import app as job_app

API_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATABASE_URL = "postgresql+psycopg://muse:muse@localhost:5432/muse_eval"
SLUG = "halcyon"


def eval_settings(outbox: Path, **overrides: Any) -> Settings:
    """Settings from the environment and `.env` (model and search keys), pointed at the
    eval database. No daily answer budget: a mid-run switch to the no-model fallback
    would quietly change what is measured; `--max-usd` caps the run instead."""
    return Settings(
        env="development",
        database_url=os.environ.get("MUSE_EVAL_DATABASE_URL", DEFAULT_DATABASE_URL),
        auth_mode="dev",
        log_level="WARNING",
        mail_transport="outbox",
        mail_outbox_dir=str(outbox),
        llm_daily_budget_usd=0,
        **overrides,
    )


def recreate_database(settings: Settings) -> None:
    """Drop and recreate the eval database, migrated to head."""
    url = make_url(settings.database_url)
    if not (url.database or "").endswith("_eval"):
        raise SystemExit(
            f"Refusing to recreate {url.database!r}: eval databases must end in _eval "
            "(set MUSE_EVAL_DATABASE_URL)."
        )
    admin = url.set(drivername="postgresql", database="postgres").render_as_string(
        hide_password=False
    )
    name = sql.Identifier(url.database or "")
    with psycopg.connect(admin, autocommit=True) as conn:
        conn.execute(sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(name))
        conn.execute(sql.SQL("CREATE DATABASE {}").format(name))
    cfg = Config(str(API_ROOT / "alembic.ini"))
    cfg.attributes["database_url"] = settings.database_url
    cfg.attributes["configure_logger"] = False
    command.upgrade(cfg, "head")


@dataclass(frozen=True)
class Person:
    key: str
    name: str
    user_id: uuid.UUID
    token: str

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token}"}


@dataclass
class World:
    app: FastAPI
    client: AsyncClient
    workspace_id: uuid.UUID
    people: dict[str, Person]
    # database document id → sample document id
    documents: dict[uuid.UUID, str]
    # channel label → audience id to ask with ("channel:<id>")
    channels: dict[str, str]
    # person's name → directory identity id (for previews)
    identities: dict[str, uuid.UUID]

    @property
    def settings(self) -> Settings:
        settings: Settings = self.app.state.settings
        return settings

    @property
    def runtime(self) -> Runtime:
        runtime: Runtime = self.app.state.runtime
        return runtime

    @property
    def sessionmaker(self) -> async_sessionmaker[AsyncSession]:
        maker: async_sessionmaker[AsyncSession] = self.app.state.sessionmaker
        return maker


async def _sign_in(client: AsyncClient, key: str, name: str, email: str) -> Person:
    response = await client.post("/v1/auth/dev", json={"email": email, "name": name})
    response.raise_for_status()
    body = response.json()
    return Person(key, name, uuid.UUID(body["user"]["id"]), body["token"])


async def _sync_everything(
    world_session: AsyncSession,
    rt: Runtime,
    workspace_id: uuid.UUID,
    connection_ids: list[uuid.UUID],
) -> None:
    for connection_id in connection_ids:
        for stream in await sync.start(world_session, rt, workspace_id, connection_id):
            while (await sync.page(world_session, rt, workspace_id, connection_id, stream)).more:
                pass
    # What the embedding job does, until nothing waits.
    while True:
        remaining, retry_after = await sync.embed_batch(world_session, rt)
        if not remaining:
            break
        if retry_after:
            await asyncio.sleep(retry_after)


@asynccontextmanager
async def open_world(settings: Settings, askers: Iterable[str]) -> AsyncIterator[World]:
    """The Halcyon workspace, owned by its "me" (Tom), with `askers` joined."""
    from evals.cases import Sample

    sample = Sample()
    # Alembic's env runs its own event loop, so migrate from a worker thread.
    await asyncio.to_thread(recreate_database, settings)
    app = create_app(settings)
    # Connecting a tool enqueues its sync; the world runs syncs inline instead.
    with job_app.replace_connector(InMemoryConnector()):
        async with (
            app.router.lifespan_context(app),
            AsyncClient(transport=ASGITransport(app=app), base_url="http://eval") as client,
        ):
            me = sample.people[sample.me]
            owner = await _sign_in(client, sample.me, me["name"], me["email"])
            created = await client.post(
                "/v1/workspaces",
                json={"name": "Halcyon", "sample_data": True, "title": me["title"]},
                headers=owner.headers,
            )
            created.raise_for_status()
            workspace_id = uuid.UUID(created.json()["id"])

            connection_ids: list[uuid.UUID] = []
            for provider in sorted(sample_providers()):
                response = await client.post(
                    f"/v1/workspaces/{SLUG}/connections/{provider}", headers=owner.headers
                )
                response.raise_for_status()
                connection_ids.append(uuid.UUID(response.json()["connection"]["id"]))

            rt: Runtime = app.state.runtime
            maker: async_sessionmaker[AsyncSession] = app.state.sessionmaker
            async with maker() as session:
                tenancy.bind(session, workspace_id=workspace_id, user_id=None)
                await _sync_everything(session, rt, workspace_id, connection_ids)

            people = {sample.me: owner}
            others = sorted(set(askers) - {sample.me})
            if others:
                invited = await client.post(
                    f"/v1/workspaces/{SLUG}/invitations",
                    json={"emails": [sample.people[k]["email"] for k in others]},
                    headers=owner.headers,
                )
                invited.raise_for_status()
            for key in others:
                p = sample.people[key]
                person = await _sign_in(client, key, p["name"], p["email"])
                # Joining happens on the first /v1/me; it links their identity.
                (await client.get("/v1/me", headers=person.headers)).raise_for_status()
                people[key] = person

            async with maker() as session:
                tenancy.bind(session, workspace_id=workspace_id, user_id=None)
                async with session.begin():
                    documents = dict(
                        (await session.execute(select(Document.id, Document.external_id))).all()
                    )
            audiences = (
                await client.get(f"/v1/workspaces/{SLUG}/audiences", headers=owner.headers)
            ).json()
            yield World(
                app=app,
                client=client,
                workspace_id=workspace_id,
                people=people,
                documents=documents,
                channels={a["label"]: a["id"] for a in audiences["audiences"]},
                identities={p["name"]: uuid.UUID(p["id"]) for p in audiences["people"]},
            )


def scratch_dir() -> Path:
    return Path(tempfile.mkdtemp(prefix="luno-eval-"))
