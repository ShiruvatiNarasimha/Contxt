"""Search over what people can open: hybrid retrieval under the audience filter, time
and tool scopes read from the query, and the pieces that fuse the rankings."""

import uuid

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.retrieval.search import or_query, rrf
from muse_api.runtime import Runtime
from tests.halcyon import Halcyon, connect, join, run_sync


async def synced(
    client: AsyncClient, session: AsyncSession, runtime: Runtime, h: Halcyon, *tools: str
) -> None:
    for tool in tools:
        await run_sync(session, runtime, h, await connect(client, h, tool))


async def titles(client: AsyncClient, h: Halcyon, headers: dict[str, str], q: str) -> list[str]:
    response = await client.get(f"/v1/workspaces/{h.slug}/search", params={"q": q}, headers=headers)
    assert response.status_code == 200, response.text
    return [r["title"] for r in response.json()["results"]]


async def test_finds_passages_with_their_source_and_who_can_open_them(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    response = await client.get(
        f"/v1/workspaces/{halcyon.slug}/search",
        params={"q": "SSO pricing for Acme"},
        headers=halcyon.owner.headers,
    )
    body = response.json()
    top = body["results"][0]
    assert top["title"] == "#deal-acme · SSO pricing"
    assert top["app"] == "slack"
    assert top["audience"] == "#deal-acme · 3 people"
    assert "sso" in top["matched"]
    assert top["text"]
    assert body["time_scope"] is None


async def test_nobody_finds_what_they_cannot_open(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    await synced(client, session, runtime, halcyon, "slack", "google")
    sam = await join(client, halcyon, "sam@halcyon.io", "Sam Ortiz")

    # #deal-acme is private to three people; Sam (a support intern) isn't one of them.
    assert "#deal-acme · SSO pricing" in await titles(
        client, halcyon, halcyon.owner.headers, "SSO pricing"
    )
    assert "#deal-acme · SSO pricing" not in await titles(
        client, halcyon, sam.headers, "SSO pricing"
    )
    # The Q3 board deck is for leadership only.
    assert "Q3 board update" not in await titles(client, halcyon, sam.headers, "Q3 board update")
    # Everyone at Halcyon can read #general.
    assert "#general · all-hands" in await titles(client, halcyon, sam.headers, "all-hands")


async def test_excluded_places_are_never_searchable(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    # #people-ops is excluded by default in sample workspaces: never fetched.
    await synced(client, session, runtime, halcyon, "slack")
    assert "#people-ops · comp review cycle" not in await titles(
        client, halcyon, halcyon.owner.headers, "comp review cycle"
    )


async def test_time_and_tool_scopes_come_from_the_query(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    await synced(client, session, runtime, halcyon, "slack", "google")
    response = await client.get(
        f"/v1/workspaces/{halcyon.slug}/search",
        params={"q": "Atlas in Slack since Monday"},
        headers=halcyon.owner.headers,
    )
    body = response.json()
    assert body["time_scope"] == "since Monday"
    assert body["results"]
    for r in body["results"]:
        assert r["app"] == "slack"
        # Monday Sep 21 in New York, the sample's timezone.
        assert r["date"] >= "2026-09-21T04:00:00Z"


async def test_the_app_filter_narrows_results(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    await synced(client, session, runtime, halcyon, "slack", "google")
    response = await client.get(
        f"/v1/workspaces/{halcyon.slug}/search",
        params=[("q", "Acme renewal"), ("app", "gmail")],
        headers=halcyon.owner.headers,
    )
    results = response.json()["results"]
    assert results
    assert {r["app"] for r in results} == {"gmail"}


async def test_search_needs_membership(halcyon: Halcyon, client: AsyncClient) -> None:
    from tests.factories import sign_in

    stranger = await sign_in(client, "stranger@example.com")
    response = await client.get(
        f"/v1/workspaces/{halcyon.slug}/search", params={"q": "atlas"}, headers=stranger.headers
    )
    assert response.status_code == 404


def test_reciprocal_rank_fusion_rewards_agreement() -> None:
    a, b, c = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    scores = rrf([a, b], [b, c])
    assert max(scores, key=lambda k: scores[k]) == b
    assert scores[a] > scores[c]


def test_keyword_queries_match_any_word_and_can_prefix_the_last() -> None:
    assert or_query("'atla' & 'slip'", prefix=False) == "'atla' | 'slip'"
    assert or_query("'settl' & 'dai'", prefix=True) == "'settl' | 'dai':*"
    assert or_query("", prefix=True) is None
    assert or_query("'o''brien'", prefix=False) == "'o''brien'"
