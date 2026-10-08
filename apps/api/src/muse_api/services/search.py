"""Search everything the signed-in person can open (the Search page and ⌘K)."""

import re
import uuid
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.retrieval import describe, planner
from muse_api.retrieval.acl import audience_of, principals_for_user
from muse_api.retrieval.search import Hit, SearchResult, search
from muse_api.runtime import Runtime
from muse_api.services.clock import now_for, timezone_of
from muse_api.services.workspaces import WorkspaceAccess


@dataclass(frozen=True)
class Found:
    hit: Hit
    audience: str
    matched: list[str]


@dataclass(frozen=True)
class Results:
    found: list[Found]
    result: SearchResult
    plan: planner.QueryPlan


def matched_words(query: str, text: str) -> list[str]:
    """Query words that occur in the passage (whole-word prefix), for highlighting."""
    words = dict.fromkeys(w.lower() for w in re.findall(r"[\w’'-]{3,}", query))
    lowered = text.lower()
    return [w for w in words if re.search(rf"\b{re.escape(w)}", lowered)]


async def search_workspace(
    session: AsyncSession,
    rt: Runtime,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    query: str,
    apps: list[str],
    limit: int,
) -> Results:
    workspace = access.workspace
    plan = planner.plan(query, now=now_for(workspace), tz=timezone_of(workspace))
    if apps:
        plan = planner.QueryPlan(
            question=plan.question,
            text=plan.text,
            since=plan.since,
            until=plan.until,
            apps=plan.apps | frozenset(apps),
            time_label=plan.time_label,
        )
    async with session.begin():
        me = await principals_for_user(session, user_id)
    result = await search(
        session,
        audience_of(me),
        plan,
        embedder=rt.embedder,
        reranker=rt.reranker,
        limit=limit,
        prefix=True,
    )
    async with session.begin():
        known = await describe.labels(session, {p for h in result.hits for p in h.passage.acl})
    return Results(
        found=[
            Found(
                hit=h,
                audience=describe.describe(h.passage.acl, known, viewer_identities=me.identity_ids),
                matched=matched_words(query, h.passage.body),
            )
            for h in result.hits
        ],
        result=result,
        plan=plan,
    )
