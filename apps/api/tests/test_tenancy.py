"""Tenant isolation, enforced by Postgres (architecture.md §7, security.md T1).

These tests talk to the database as `muse_app`, the role the API runs as. They
discover tenant tables from the model registry, so a new table is covered the day
it is added — and fails here until the seed below creates rows in it.
"""

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import JSON, String, Text, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api import tenancy
from muse_api.config import Settings
from muse_api.db import create_engine
from muse_api.llm.fake import FakeLLM
from muse_api.models import GLOBAL_TABLES, TENANT_TABLES, Base, InboundEvent, Secret
from muse_api.runtime import Runtime
from muse_api.services import sync
from tests.factories import create_workspace, sign_in

# Workspace → the person who asked in it (private tables are visible only to them).
owners: dict[uuid.UUID, uuid.UUID] = {}
PRIVATE = {"conversations", "answers", "answer_sources", "answer_feedback"}


@pytest.fixture
async def two_workspaces(
    client: AsyncClient, session: AsyncSession, runtime: Runtime, llm: FakeLLM
) -> tuple[uuid.UUID, uuid.UUID]:
    """Two sample workspaces with rows in every tenant table, made by the real code
    paths: seeding, invitations, connecting, syncing, storing a secret."""
    ids = []
    for email, name in (("a@alpha.io", "Alpha"), ("b@beta.io", "Beta")):
        who = await sign_in(client, email)
        created = await create_workspace(client, who, name, sample_data=True)
        slug, workspace_id = str(created["slug"]), uuid.UUID(str(created["id"]))
        invited = await client.post(
            f"/v1/workspaces/{slug}/invitations",
            json={"emails": [f"new@{slug}.io"]},
            headers=who.headers,
        )
        assert invited.status_code == 201, invited.text
        connected = await client.post(
            f"/v1/workspaces/{slug}/connections/slack", headers=who.headers
        )
        assert connected.status_code == 202, connected.text
        connection_id = uuid.UUID(connected.json()["connection"]["id"])
        tenancy.bind(session, workspace_id=workspace_id, user_id=None)
        streams = await sync.start(session, runtime, workspace_id, connection_id)
        await sync.page(session, runtime, workspace_id, connection_id, streams[0])
        # A question, its answer and sources, feedback and a usage event.
        asked = await client.post(
            f"/v1/workspaces/{slug}/ask", json={"question": "Pellam SSO"}, headers=who.headers
        )
        assert asked.status_code == 200, asked.text
        answer_id = asked.text.split('"answerId":"')[1].split('"')[0]
        rated = await client.put(
            f"/v1/workspaces/{slug}/answers/{answer_id}/feedback",
            json={"rating": "up"},
            headers=who.headers,
        )
        assert rated.status_code == 200, rated.text
        owners[workspace_id] = uuid.UUID(who.user_id)
        envelope = await runtime.encryptor.encrypt(b"{}", workspace_id=workspace_id)
        async with session.begin():
            session.add(
                Secret(
                    workspace_id=workspace_id,
                    purpose="test",
                    ciphertext=envelope.ciphertext,
                    encrypted_dek=envelope.encrypted_dek,
                    key_id=envelope.key_id,
                )
            )
            # A webhook event waiting to be handled (it can hold message text).
            session.add(
                InboundEvent(
                    provider="slack",
                    event_id=f"Ev-{slug}",
                    workspace_id=workspace_id,
                    connection_id=connection_id,
                    kind="message",
                    payload={"event": {"type": "message", "text": f"only for {name}"}},
                )
            )
        ids.append(workspace_id)
    return ids[0], ids[1]


def test_every_table_with_workspace_id_is_registered_as_a_tenant_table() -> None:
    with_column = {
        name
        for name, table in Base.metadata.tables.items()
        if "workspace_id" in table.columns and name not in {"workspaces"} | GLOBAL_TABLES
    }
    assert with_column == TENANT_TABLES


def test_global_tables_that_name_a_workspace_hold_no_content() -> None:
    """The exceptions to row-level security are looked up before a workspace is known
    (OAuth states, webhook routing). They may hold ids, short labels and timestamps —
    never text, JSON or anything long enough to be content."""
    for name in GLOBAL_TABLES:
        for column in Base.metadata.tables[name].columns:
            kind = column.type
            assert not isinstance(kind, Text | JSON | JSONB | ARRAY), (name, column.name)
            if isinstance(kind, String):
                assert (kind.length or 10_000) <= 200, (name, column.name)


async def count(session: AsyncSession, table: str, workspace_id: uuid.UUID) -> int:
    async with session.begin():
        result = await session.execute(
            text(f"SELECT count(*) FROM {table} WHERE workspace_id = :w"),  # noqa: S608
            {"w": workspace_id},
        )
        return int(result.scalar_one())


@pytest.mark.parametrize("table", sorted(TENANT_TABLES))
async def test_a_workspace_never_reads_another_workspaces_rows(
    session: AsyncSession, two_workspaces: tuple[uuid.UUID, uuid.UUID], table: str
) -> None:
    alpha, beta = two_workspaces

    asker = owners[beta] if table in PRIVATE else None
    tenancy.bind(session, workspace_id=beta, user_id=asker)
    assert await count(session, table, beta) > 0, f"seed rows in {table} for this test"

    tenancy.bind(session, workspace_id=alpha, user_id=owners[alpha])
    assert await count(session, table, beta) == 0

    tenancy.bind(session, workspace_id=None, user_id=None)
    assert await count(session, table, beta) == 0


async def test_unbound_transactions_see_no_workspaces(
    session: AsyncSession, two_workspaces: tuple[uuid.UUID, uuid.UUID]
) -> None:
    tenancy.bind(session, workspace_id=None, user_id=None)
    async with session.begin():
        visible: int = (await session.execute(text("SELECT count(*) FROM workspaces"))).scalar_one()
    assert visible == 0


async def test_updates_cannot_reach_another_workspace(
    session: AsyncSession, two_workspaces: tuple[uuid.UUID, uuid.UUID]
) -> None:
    alpha, beta = two_workspaces
    tenancy.bind(session, workspace_id=alpha, user_id=None)
    async with session.begin():
        changed = await session.execute(
            text("UPDATE workspaces SET name = 'pwned' WHERE id = :b RETURNING id"), {"b": beta}
        )
        assert changed.all() == []


async def insert_membership(session: AsyncSession, workspace_id: uuid.UUID) -> None:
    async with session.begin():
        await session.execute(
            text(
                "INSERT INTO memberships (workspace_id, user_id, role) "
                "SELECT :w, id, 'owner' FROM users LIMIT 1"
            ),
            {"w": workspace_id},
        )


async def test_inserts_into_another_workspace_are_refused(
    session: AsyncSession, two_workspaces: tuple[uuid.UUID, uuid.UUID]
) -> None:
    alpha, beta = two_workspaces
    tenancy.bind(session, workspace_id=alpha, user_id=None)
    with pytest.raises(DBAPIError, match="row-level security"):
        await insert_membership(session, beta)


async def test_the_runtime_role_cannot_bypass_rls(session: AsyncSession) -> None:
    async with session.begin():
        row = (
            await session.execute(
                text(
                    "SELECT current_user, rolsuper, rolbypassrls FROM pg_roles "
                    "WHERE rolname = current_user"
                )
            )
        ).one()
        owned: int = (
            await session.execute(
                text("SELECT count(*) FROM pg_tables WHERE tableowner = current_user")
            )
        ).scalar_one()
    assert tuple(row) == ("muse_app", False, False)
    assert owned == 0


async def test_runtime_engine_connects_as_the_app_role(
    settings: Settings, database_url: str
) -> None:
    """`create_engine` is what the API and workers use; it must never run as the owner."""
    engine = create_engine(settings.model_copy(update={"database_url": database_url}))
    try:
        async with engine.connect() as conn:
            who: str = (await conn.execute(text("SELECT current_user"))).scalar_one()
    finally:
        await engine.dispose()
    assert who == "muse_app"
