import os
from collections.abc import AsyncIterator, Iterator
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from procrastinate.testing import InMemoryConnector
from psycopg import sql
from sqlalchemy import make_url, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine

from muse_api.config import Settings
from muse_api.db import get_session
from muse_api.llm.fake import FakeLLM
from muse_api.main import create_app
from muse_api.runtime import Runtime, create_runtime
from muse_api.worker import app as job_app
from tests.halcyon import Halcyon, make_halcyon

API_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_TEST_DATABASE_URL = "postgresql+psycopg://muse:muse@localhost:5432/muse_test"


@pytest.fixture(scope="session")
def settings(tmp_path_factory: pytest.TempPathFactory) -> Settings:
    url = os.environ.get("MUSE_TEST_DATABASE_URL", DEFAULT_TEST_DATABASE_URL)
    return Settings(
        env="test",
        database_url=url,
        log_level="WARNING",
        auth_mode="dev",
        web_url="http://web.test",
        mail_transport="outbox",
        mail_outbox_dir=str(tmp_path_factory.mktemp("outbox")),
    )


@pytest.fixture(scope="session")
def database_url(settings: Settings) -> Iterator[str]:
    """Create a throwaway database, migrate it to head, drop it after the run.

    Tests run against real Postgres, never SQLite: constraints, ON CONFLICT,
    row-level security and pgvector behave differently enough to hide real bugs.
    """
    url = make_url(settings.database_url)
    if not (url.database or "").endswith("_test"):
        pytest.exit(f"Refusing to recreate {url.database!r}: test databases must end in _test.")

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

    yield settings.database_url

    with psycopg.connect(admin, autocommit=True) as conn:
        conn.execute(sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(name))


@pytest.fixture(scope="session")
async def engine(database_url: str) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(database_url)
    yield engine
    await engine.dispose()


@pytest.fixture
async def session(engine: AsyncEngine) -> AsyncIterator[AsyncSession]:
    """A session inside a transaction that is rolled back after each test.

    The transaction runs as `muse_app`, the runtime role, so every test exercises
    row-level security exactly as production does. Service code still calls
    `session.begin()`/commit; with join_transaction_mode="create_savepoint" those
    become savepoints, so tests are isolated without truncating tables.
    """
    async with engine.connect() as conn:
        outer = await conn.begin()
        await conn.execute(text("SET LOCAL ROLE muse_app"))
        session = AsyncSession(
            bind=conn, join_transaction_mode="create_savepoint", expire_on_commit=False
        )
        try:
            yield session
        finally:
            await session.close()
            await outer.rollback()


def build_app(settings: Settings, session: AsyncSession) -> FastAPI:
    app = create_app(settings)

    async def use_test_session() -> AsyncIterator[AsyncSession]:
        yield session

    app.dependency_overrides[get_session] = use_test_session
    return app


@pytest.fixture
def jobs() -> Iterator[InMemoryConnector]:
    """Jobs the code under test enqueued, kept in memory (never in the database, so
    nothing outlives the test's transaction). Inspect `jobs.jobs`."""
    connector = InMemoryConnector()
    with job_app.replace_connector(connector):
        yield connector


@pytest.fixture
def app(settings: Settings, session: AsyncSession) -> FastAPI:
    return build_app(settings, session)


@pytest.fixture
async def client(app: FastAPI, jobs: InMemoryConnector) -> AsyncIterator[AsyncClient]:
    # Run the real lifespan (startup and shutdown), not a stand-in.
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
    ):
        yield client


@pytest.fixture
def llm(app: FastAPI, client: AsyncClient) -> FakeLLM:
    """The language model the running app answers with: a fake (tests never call a
    real model). Inspect `llm.requests` for exactly what reached it."""
    fake = FakeLLM()
    app.state.runtime.llm = fake
    return fake


@pytest.fixture
async def runtime(settings: Settings, engine: AsyncEngine) -> AsyncIterator[Runtime]:
    """What jobs run with, for calling pipeline services directly in tests."""
    rt = create_runtime(settings, engine=engine)
    yield rt
    await rt.http.aclose()


@pytest.fixture
async def halcyon(client: AsyncClient, session: AsyncSession) -> Halcyon:
    """A sample workspace for the Halcyon company, owned by Tom Becker."""
    return await make_halcyon(client, session)
