"""Asking a question the way POST /ask does (prepare, then run the engine), and reading
back what was stored: the answer as written, its statements with their citations,
the sources it drew on, and its timing and cost."""

import uuid
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any

from sqlalchemy import select

from evals.world import SLUG, Person, World
from muse_api.answers import engine
from muse_api.models import Answer, AnswerSource, Chunk
from muse_api.retrieval import planner
from muse_api.retrieval.acl import audience_of, principals_for_user
from muse_api.retrieval.search import search
from muse_api.services import workspaces
from muse_api.services.clock import now_for, timezone_of

# A source whose document no longer exists.
GONE = "(deleted)"


@dataclass(frozen=True)
class Source:
    n: int
    # Sample document id.
    doc: str
    cited: bool
    # The passage the model read.
    text: str
    title: str


@dataclass(frozen=True)
class Statement:
    """A stretch of the answer and the sources cited right after it."""

    text: str
    cites: tuple[int, ...]


@dataclass
class Asked:
    question: str
    status: str
    abstained: bool
    # The answer as a reader sees it, with [n] for each citation.
    text: str
    statements: list[Statement]
    sources: list[Source]
    model: str | None
    ttft_ms: int | None
    total_ms: int | None
    cost_usd: Decimal
    error: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)

    @property
    def cited(self) -> set[str]:
        return {s.doc for s in self.sources if s.cited}


def render(view: dict[str, Any]) -> tuple[str, list[Statement]]:
    """The stored view's blocks as text with [n] markers, and as statements: each run
    of text followed by the citations that close it."""
    lines: list[str] = []
    statements: list[Statement] = []
    for block in view.get("blocks", []):
        line = ""
        pending = ""
        cites: list[int] = []
        for run in block.get("runs", []):
            if "cite" in run:
                n = int(run["cite"])
                line += f"[{n}]"
                cites.append(n)
                continue
            if cites:
                if pending.strip():
                    statements.append(Statement(pending.strip(), tuple(cites)))
                pending, cites = "", []
            piece = run.get("t") if "t" in run else f"**{run.get('strong', '')}**"
            line += piece
            pending += piece
        if pending.strip():
            statements.append(Statement(pending.strip(), tuple(cites)))
        lines.append(f"- {line}" if block.get("kind") == "li" else line)
    return "\n".join(lines), statements


async def ask(
    world: World,
    person: Person,
    question: str,
    *,
    audience: str = "dm",
    preview_as: uuid.UUID | None = None,
) -> Asked:
    async with world.sessionmaker() as session:
        access = await workspaces.access(session, slug=SLUG, user_id=person.user_id)
        if access is None:
            raise RuntimeError(f"{person.name} isn't a member of the eval workspace")
        prepared = await engine.prepare(
            session,
            access,
            user_id=person.user_id,
            user_name=person.name,
            question=question,
            conversation_id=None,
            audience=audience,
            preview_as=preview_as,
        )
        async for _ in engine.run(session, world.runtime, access, prepared):
            pass
        async with session.begin():
            answer = await session.get(Answer, prepared.answer_id)
            if answer is None:
                raise RuntimeError("the answer wasn't stored")
            rows = (
                await session.execute(
                    select(AnswerSource.n, AnswerSource.document_id, AnswerSource.cited, Chunk.text)
                    .outerjoin(Chunk, Chunk.id == AnswerSource.chunk_id)
                    .where(AnswerSource.answer_id == answer.id)
                    .order_by(AnswerSource.n)
                )
            ).all()
    view: dict[str, Any] = answer.view or {}
    titles = {int(card["n"]): str(card["title"]) for card in view.get("sources", [])}
    text, statements = render(view)
    return Asked(
        question=question,
        status=answer.status.value,
        abstained=answer.abstained,
        text=text,
        statements=statements,
        sources=[
            Source(
                n,
                world.documents.get(doc_id, GONE) if doc_id else GONE,
                cited,
                chunk_text or "",
                titles.get(n, ""),
            )
            for n, doc_id, cited, chunk_text in rows
        ],
        model=answer.model,
        ttft_ms=answer.ttft_ms,
        total_ms=answer.total_ms,
        cost_usd=answer.cost_usd or Decimal(0),
        error=answer.error,
    )


async def retrieve(world: World, person: Person, question: str, k: int = 10) -> list[str]:
    """What search returns for this person — the same search the answers use — as
    sample document ids, best first, one passage per document."""
    async with world.sessionmaker() as session:
        access = await workspaces.access(session, slug=SLUG, user_id=person.user_id)
        if access is None:
            raise RuntimeError(f"{person.name} isn't a member of the eval workspace")
        async with session.begin():
            me = await principals_for_user(session, person.user_id, label=person.name)
        workspace = access.workspace
        plan = planner.plan(question, now=now_for(workspace), tz=timezone_of(workspace))
        result = await search(
            session,
            audience_of(me),
            plan,
            embedder=world.runtime.embedder,
            reranker=world.runtime.reranker,
            limit=k,
            per_document=1,
            follow_references=True,
        )
    return [world.documents[h.passage.document_id] for h in result.hits]
