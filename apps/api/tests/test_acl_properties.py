"""Property-based tests for the permission core (testing.md §2).

For random permission graphs — people, groups nested in groups (cycles included),
documents with random ACLs — the database filter must agree *exactly* with a
straightforward model: a reader sees a document iff some principal on its ACL is
reachable from them, and an audience sees it iff every reader does. Exactly: never
more (a leak), never less (an answer that should have been possible).
"""

import uuid
from datetime import UTC, datetime

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st
from sqlalchemy import insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api import tenancy
from muse_api.connectors.base import (
    Directory,
    IdentityRef,
    IdentitySpec,
    PrincipalRef,
    PrincipalSpec,
)
from muse_api.ids import uuid7
from muse_api.models import (
    Connection,
    ConnectionMode,
    ConnectionStatus,
    Document,
    DocumentKind,
    PrincipalKind,
    Region,
    Workspace,
)
from muse_api.permissions.graph import identity_principal, rebuild_closure, upsert_directory
from muse_api.retrieval.acl import audience_of, principals_for_identity

PEOPLE = 5
GROUPS = 4
P = "prop"


@st.composite
def worlds(draw: st.DrawFn) -> dict[str, object]:
    people = [f"p{i}" for i in range(draw(st.integers(1, PEOPLE)))]
    groups = [f"g{i}" for i in range(draw(st.integers(0, GROUPS)))]
    nodes = people + groups
    # group → members (people or other groups; cycles allowed)
    edges = {
        g: draw(st.lists(st.sampled_from(nodes), max_size=len(nodes), unique=True)) for g in groups
    }
    docs = draw(
        st.lists(
            st.lists(st.sampled_from(nodes), min_size=1, max_size=3, unique=True),
            min_size=1,
            max_size=8,
        )
    )
    audience = draw(
        st.lists(st.sampled_from(people), min_size=1, max_size=len(people), unique=True)
    )
    return {"people": people, "groups": groups, "edges": edges, "docs": docs, "audience": audience}


def reachable(start: str, edges: dict[str, list[str]]) -> set[str]:
    """Everything `start` belongs to, transitively (the model of the closure)."""
    seen = {start}
    frontier = [start]
    while frontier:
        node = frontier.pop()
        for group, members in edges.items():
            if node in members and group not in seen:
                seen.add(group)
                frontier.append(group)
    return seen


def ref(node: str) -> PrincipalRef:
    if node.startswith("p"):
        return identity_principal(IdentityRef(P, node))
    return PrincipalRef(PrincipalKind.group, P, node)


async def build(
    session: AsyncSession, world: dict[str, object]
) -> tuple[uuid.UUID, dict[str, uuid.UUID]]:
    workspace_id = uuid7()
    tenancy.bind(session, workspace_id=workspace_id, user_id=None)
    people: list[str] = world["people"]  # type: ignore[assignment]
    groups: list[str] = world["groups"]  # type: ignore[assignment]
    edges: dict[str, list[str]] = world["edges"]  # type: ignore[assignment]
    docs: list[list[str]] = world["docs"]  # type: ignore[assignment]
    async with session.begin():
        await session.execute(
            insert(Workspace).values(
                id=workspace_id, slug=f"w{workspace_id.hex[:12]}", name="W", region=Region.us
            )
        )
        connection_id = uuid7()
        await session.execute(
            insert(Connection).values(
                id=connection_id,
                workspace_id=workspace_id,
                provider="slack",
                mode=ConnectionMode.sample,
                status=ConnectionStatus.active,
            )
        )
        result = await upsert_directory(
            session,
            workspace_id=workspace_id,
            connection_id=None,
            directory=Directory(
                identities=[IdentitySpec(IdentityRef(P, p), p) for p in people],
                principals=[PrincipalSpec(ref(g), g) for g in groups],
                memberships=[(ref(g), ref(m)) for g, members in edges.items() for m in members],
            ),
        )
        await rebuild_closure(session, workspace_id=workspace_id)
        now = datetime.now(UTC)
        for i, acl in enumerate(docs):
            await session.execute(
                insert(Document).values(
                    workspace_id=workspace_id,
                    connection_id=connection_id,
                    stream="s",
                    provider="slack",
                    app="slack",
                    external_id=f"d{i}",
                    kind=DocumentKind.message_thread,
                    title=f"d{i}",
                    source_created_at=now,
                    source_updated_at=now,
                    content_hash=b"x" * 32,
                    acl=sorted({result.principals[ref(n)] for n in acl}),
                )
            )
    identity_ids = {p: result.identities[IdentityRef(P, p)] for p in people}
    return workspace_id, identity_ids


@settings(
    max_examples=60,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
@given(world=worlds())
async def test_the_database_filter_matches_the_model_exactly(
    session: AsyncSession, world: dict[str, object]
) -> None:
    _, identity_ids = await build(session, world)
    edges: dict[str, list[str]] = world["edges"]  # type: ignore[assignment]
    docs: list[list[str]] = world["docs"]  # type: ignore[assignment]
    audience_people: list[str] = world["audience"]  # type: ignore[assignment]

    async with session.begin():
        readers = {
            p: await principals_for_identity(session, iid, p) for p, iid in identity_ids.items()
        }
        for person, reader in readers.items():
            got = set(
                (
                    await session.execute(
                        select(Document.title).where(audience_of(reader).filter(Document.acl))
                    )
                ).scalars()
            )
            reach = reachable(person, edges)
            expected = {f"d{i}" for i, acl in enumerate(docs) if reach & set(acl)}
            assert got == expected, f"{person} sees {sorted(got)}, model says {sorted(expected)}"

        audience = audience_of(*(readers[p] for p in audience_people))
        got = set(
            (
                await session.execute(select(Document.title).where(audience.filter(Document.acl)))
            ).scalars()
        )
        expected = {
            f"d{i}"
            for i, acl in enumerate(docs)
            if all(reachable(p, edges) & set(acl) for p in audience_people)
        }
        assert got == expected


def test_principal_sets_cannot_be_forged() -> None:
    import pytest

    from muse_api.retrieval.acl import Audience, PrincipalSet

    with pytest.raises(TypeError):
        PrincipalSet(label="x", ids=frozenset({uuid.uuid4()}))
    with pytest.raises(TypeError):
        Audience(readers=())
