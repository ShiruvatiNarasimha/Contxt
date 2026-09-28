from typing import Annotated

from fastapi import APIRouter, Query, Request

from muse_api.auth.deps import CurrentUser, CurrentWorkspace
from muse_api.deps import SessionDep
from muse_api.schemas.search import SearchHitOut, SearchOut
from muse_api.services.search import search_workspace

router = APIRouter(prefix="/v1/workspaces/{slug}", tags=["search"])


@router.get("/search")
async def search(
    access: CurrentWorkspace,
    auth: CurrentUser,
    request: Request,
    session: SessionDep,
    q: Annotated[str, Query(min_length=1, max_length=300)],
    app: Annotated[list[str] | None, Query(max_length=13)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 24,
) -> SearchOut:
    """Everything the signed-in person can open that matches `q`, best first. Time
    phrases ("since Monday") and tools ("in Slack") in the query narrow it."""
    results = await search_workspace(
        session,
        request.app.state.runtime,
        access,
        user_id=auth.user_id,
        query=q,
        apps=app or [],
        limit=limit,
    )
    return SearchOut(
        query=q,
        took_ms=round(results.result.timings.get("total_ms", 0.0)),
        time_scope=results.plan.time_label,
        results=[
            SearchHitOut(
                id=f.hit.passage.chunk_id,
                document_id=f.hit.passage.document_id,
                app=f.hit.passage.app,
                kind=f.hit.passage.kind,
                title=f.hit.passage.title,
                location=f.hit.passage.location,
                date=f.hit.passage.occurred_at,
                author=f.hit.passage.author,
                text=f.hit.passage.body,
                url=f.hit.passage.url,
                status=f.hit.passage.status,
                audience=f.audience,
                score=round(f.hit.score, 4),
                matched=f.matched,
            )
            for f in results.found
        ],
    )
