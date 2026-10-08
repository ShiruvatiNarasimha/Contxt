"""Answering a question (architecture.md §10, docs/llm.md §4).

`prepare` checks the request and records the question; `run` streams the answer as
the events the Ask screen renders: who reads it (`meta`), the steps and the
inspector's stages, the `sources`, the text as `block`/`delta` events with citation
markers, then `done` — or `error`. The answer's final view is stored as it streamed.

Permissions: retrieval runs for the audience (everyone who will read the answer), so
nothing any reader can't open reaches the model (CLAUDE.md non-negotiables 1–2). With
nothing to go on, Luno says so without calling a model at all.
"""

import asyncio
import time
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

import anyio
import structlog
from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.answers import readers as readers_mod
from muse_api.answers.readers import Readers
from muse_api.answers.render import BlockWriter
from muse_api.answers.view import AnswerView
from muse_api.formatting import app_name, day_label, today_label, wall_clock
from muse_api.llm import LLM
from muse_api.llm.extractive import ExtractiveLLM, lead
from muse_api.llm.types import AnswerRequest, Cite, Finished, LLMError, Source, TextDelta, Turn
from muse_api.llm.usage import cost_usd
from muse_api.models import (
    Answer,
    AnswerSource,
    AnswerStatus,
    Conversation,
    Document,
    UsageEvent,
)
from muse_api.retrieval import describe, planner
from muse_api.retrieval.acl import audience_of
from muse_api.retrieval.search import Hit, SearchResult, search
from muse_api.runtime import Runtime
from muse_api.services.clock import now_for, timezone_of
from muse_api.services.workspaces import WorkspaceAccess

log = structlog.get_logger(__name__)

# Sources are assembled best first within a size budget (architecture.md §10.5): about
# 12k tokens of English, kept as characters because it is only a bound on size, not
# a count of anything (docs/llm.md §1: no approximate token counting).
MAX_SOURCES = 12
SOURCE_BUDGET_CHARS = 48_000
HISTORY_TURNS = 4
TITLE_LIMIT = 60

ABSTAIN = "I couldn’t find that in anything you can open."
ABSTAIN_MANY = "I couldn’t find that in anything everyone here can open."
REFUSED = "I can’t help with that one."
OVER_BUDGET = (
    "This workspace reached today’s answer budget, so Luno shows the most relevant "
    "passages instead of writing an answer."
)
NO_MODEL = "Written answers are off on this deployment, so Luno shows the most relevant passages."


@dataclass
class Prepared:
    conversation_id: uuid.UUID
    answer_id: uuid.UUID
    title: str
    question: str
    readers: Readers
    history: list[Turn] = field(default_factory=list)


def title_for(question: str) -> str:
    q = " ".join(question.split())
    return q if len(q) <= TITLE_LIMIT else f"{q[: TITLE_LIMIT - 2].rstrip()}…"


async def _unreadable_answers(
    session: AsyncSession, answer_ids: list[uuid.UUID], readers: Readers
) -> set[uuid.UUID]:
    """Answers that drew on something the readers can no longer open (or that is
    gone): derived data is only visible while all of its sources are."""
    if not answer_ids:
        return set()
    rows = await session.execute(
        select(AnswerSource.answer_id)
        .outerjoin(Document, Document.id == AnswerSource.document_id)
        .where(
            AnswerSource.answer_id.in_(answer_ids),
            (Document.id.is_(None))
            | (Document.deleted_at.is_not(None))
            | ~readers.audience.filter(Document.acl),
        )
    )
    return set(rows.scalars())


async def prepare(
    session: AsyncSession,
    access: WorkspaceAccess,
    *,
    user_id: uuid.UUID,
    user_name: str,
    question: str,
    conversation_id: uuid.UUID | None,
    audience: str,
    preview_as: uuid.UUID | None,
) -> Prepared:
    question = " ".join(question.split())
    async with session.begin():
        readers = await readers_mod.resolve(
            session,
            user_id=user_id,
            user_name=user_name,
            audience=audience,
            preview_as=preview_as,
            is_admin=access.is_admin,
        )
        history: list[Turn] = []
        if conversation_id is not None:
            conversation = await session.get(Conversation, conversation_id)
            if conversation is None or conversation.user_id != user_id:
                raise HTTPException(404, "That conversation doesn’t exist.")
            earlier = list(
                (
                    await session.execute(
                        select(Answer)
                        .where(
                            Answer.conversation_id == conversation.id,
                            Answer.status == AnswerStatus.done,
                            Answer.abstained.is_(False),
                            Answer.audience == readers.key,
                            Answer.preview_identity_id.is_not_distinct_from(
                                readers.preview_identity_id
                            ),
                        )
                        .order_by(Answer.ordinal.desc())
                        .limit(HISTORY_TURNS)
                    )
                ).scalars()
            )
            hidden = await _unreadable_answers(session, [a.id for a in earlier], readers)
            history = [
                Turn(question=a.question, answer=a.text[:2000])
                for a in reversed(earlier)
                if a.id not in hidden
            ]
            ordinal = (
                await session.execute(
                    select(func.coalesce(func.max(Answer.ordinal), 0)).where(
                        Answer.conversation_id == conversation.id
                    )
                )
            ).scalar_one() + 1
            conversation.updated_at = datetime.now(UTC)
        else:
            conversation = Conversation(
                workspace_id=access.workspace.id, user_id=user_id, title=title_for(question)
            )
            session.add(conversation)
            await session.flush()
            ordinal = 1
        answer = Answer(
            workspace_id=access.workspace.id,
            conversation_id=conversation.id,
            user_id=user_id,
            ordinal=ordinal,
            question=question,
            audience=readers.key,
            preview_identity_id=readers.preview_identity_id,
            status=AnswerStatus.streaming,
        )
        session.add(answer)
        await session.flush()
    return Prepared(
        conversation_id=conversation.id,
        answer_id=answer.id,
        title=conversation.title,
        question=question,
        readers=readers,
        history=history,
    )


# ── The stream ───────────────────────────────────────────────────────────────


def _step(
    index: int, status: str, label: str, done: str, ms: float, apps: list[str] | None = None
) -> dict[str, Any]:
    step: dict[str, Any] = {"label": label, "done": done, "ms": round(ms)}
    if apps:
        step["apps"] = apps
    return {"type": "step", "index": index, "status": status, "step": step}


def _stage(
    index: int, status: str, key: str, ms: float, lines: list[dict[str, Any]]
) -> dict[str, Any]:
    return {
        "type": "stage",
        "index": index,
        "status": status,
        "stage": {"key": key, "ms": round(ms), "lines": lines},
    }


def _kv(k: str, v: str) -> dict[str, Any]:
    return {"kind": "kv", "k": k, "v": v}


def _note(text: str, tone: str | None = None) -> dict[str, Any]:
    line: dict[str, Any] = {"kind": "note", "text": text}
    if tone:
        line["tone"] = tone
    return line


def _list_words(items: list[str]) -> str:
    if len(items) <= 1:
        return "".join(items)
    return f"{', '.join(items[:-1])} and {items[-1]}"


def _apps_in(hits: list[Hit]) -> list[str]:
    return list(dict.fromkeys(h.passage.app for h in hits))


async def _spent_today(session: AsyncSession, workspace_id: uuid.UUID) -> Decimal:
    start = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    async with session.begin():
        total = (
            await session.execute(
                select(func.coalesce(func.sum(UsageEvent.cost_usd), 0)).where(
                    UsageEvent.workspace_id == workspace_id, UsageEvent.created_at >= start
                )
            )
        ).scalar_one()
    return Decimal(total)


@dataclass
class _Run:
    view: AnswerView = field(default_factory=AnswerView)
    writer: BlockWriter = field(default_factory=BlockWriter)
    started: float = field(default_factory=time.perf_counter)
    first_token: float | None = None
    finished: Finished | None = None
    abstained: bool = False
    sources: list[Hit] = field(default_factory=list)
    trace: dict[str, Any] = field(default_factory=dict)
    model: str | None = None
    prompt_version: str | None = None


async def run(
    session: AsyncSession, rt: Runtime, access: WorkspaceAccess, p: Prepared
) -> AsyncIterator[dict[str, Any]]:
    state = _Run()

    def emit(event: dict[str, Any]) -> dict[str, Any]:
        state.view.apply(event)
        return event

    try:
        async for event in _answer(session, rt, access, p, state):
            yield emit(event)
    except LLMError as exc:
        yield emit({"type": "error", "message": exc.message})
        await _save(session, access, p, state, AnswerStatus.error, error=exc.message)
        return
    except (asyncio.CancelledError, anyio.get_cancelled_exc_class()):
        # The reader stopped the answer (or left): the model call is already closed;
        # keep what streamed so far.
        with anyio.CancelScope(shield=True):
            await _save(session, access, p, state, AnswerStatus.stopped)
        raise
    except Exception:
        log.exception("answer.failed", answer_id=str(p.answer_id))
        message = "Something went wrong while answering. Try again."
        yield emit({"type": "error", "message": message})
        await _save(session, access, p, state, AnswerStatus.error, error=message)
        return
    await _save(session, access, p, state, AnswerStatus.done)


async def _answer(
    session: AsyncSession, rt: Runtime, access: WorkspaceAccess, p: Prepared, state: _Run
) -> AsyncIterator[dict[str, Any]]:
    workspace = access.workspace
    readers = p.readers
    tz, now = timezone_of(workspace), now_for(workspace)
    many = readers.many
    you = "everyone here" if many else "you"

    yield {
        "type": "meta",
        "title": p.title,
        "audience": readers.key,
        "audienceLabel": readers.label,
        "asker": readers.views[0] if readers.preview else readers.asker_view,
        "readers": readers.views,
        "preview": readers.preview,
        "conversationId": str(p.conversation_id),
        "answerId": str(p.answer_id),
    }

    # 1 · Understand the question.
    t = time.perf_counter()
    yield _step(0, "active", "Reading the question", "", 0)
    yield _stage(0, "active", "understand", 0, [])
    plan = planner.plan(p.question, now=now, tz=tz)
    ms = (time.perf_counter() - t) * 1000
    scope = plan.time_label or "any time"
    yield _step(0, "done", "Reading the question", f"Looking at {scope}", ms)
    yield _stage(
        0,
        "done",
        "understand",
        ms,
        [
            _kv("Time", scope),
            _kv("Tools", _list_words([app_name(a) for a in sorted(plan.apps)]) or "All connected"),
            _kv("Today", today_label(now, tz)),
        ],
    )

    # 2 · Who reads it, and what they can open.
    t = time.perf_counter()
    yield _step(1, "active", f"Checking what {you} can open", "", 0)
    yield _stage(1, "active", "access", 0, [])
    async with session.begin():
        open_docs = await readers_mod.documents_open_to(session, readers.audience)
    ms = (time.perf_counter() - t) * 1000
    readers_n = len(readers.audience.readers)
    if readers.preview:
        open_to = f"you and {readers.views[0]['name']}"
    elif many:
        open_to = f"all {len(readers.views)} readers"
    else:
        open_to = "you"
    yield _step(
        1, "done", f"Checking what {you} can open", f"{open_docs:,} documents open to {open_to}", ms
    )
    access_lines: list[dict[str, Any]] = [
        {
            "kind": "count",
            "items": [
                {"label": "Readers", "n": len(readers.views)},
                {"label": "Open to all", "n": open_docs},
            ],
            "result": f"{open_docs:,} documents usable",
        }
    ]
    if readers.preview:
        access_lines.append(
            _note(
                f"Previewing as {readers.views[0]['name']}: only what you both can open is used.",
                "signal",
            )
        )
    elif many:
        access_lines.append(_note(f"Only what all {readers_n} can open is used.", "signal"))
    yield _stage(1, "done", "access", ms, access_lines)

    # 3 · Search.
    t = time.perf_counter()
    yield _step(2, "active", "Searching what’s connected", "", 0)
    yield _stage(2, "active", "search", 0, [])
    result = await search(
        session,
        readers.audience,
        plan,
        embedder=rt.embedder,
        reranker=rt.reranker,
        limit=MAX_SOURCES,
        per_document=2,
        follow_references=True,
    )
    hits = within_budget(result.hits)
    ms = (time.perf_counter() - t) * 1000
    apps = _apps_in(hits)
    yield _step(
        2,
        "done",
        f"Searching {_list_words([app_name(a) for a in apps]) or 'what’s connected'}",
        f"{result.vector_candidates + result.keyword_candidates} matches",
        ms,
        apps,
    )
    yield _stage(
        2,
        "done",
        "search",
        ms,
        [
            {
                "kind": "count",
                "items": [
                    {"label": "By meaning", "n": result.vector_candidates},
                    {"label": "By keyword", "n": result.keyword_candidates},
                ],
                "result": f"{len(hits)} passages kept",
            },
            _kv("Embeddings", result.embedding_model or "off"),
        ],
    )

    # 4 · Rank and choose the sources.
    t = time.perf_counter()
    yield _step(3, "active", "Choosing the sources", "", 0)
    yield _stage(3, "active", "rank", 0, [])
    state.sources = hits
    async with session.begin():
        known = await describe.labels(session, {pid for h in hits for pid in h.passage.acl})
    cards = [
        {
            "n": i + 1,
            "id": str(h.passage.document_id),
            "app": h.passage.app,
            "title": h.passage.title,
            "location": h.passage.location or app_name(h.passage.app),
            "date": wall_clock(h.passage.occurred_at, tz),
            "author": h.passage.author or "",
            "quote": lead(h.passage.body),
            "url": h.passage.url or "",
            "audience": describe.describe(
                h.passage.acl, known, viewer_identities=readers.asker.identity_ids
            ),
            **({"status": h.passage.status} if h.passage.status else {}),
        }
        for i, h in enumerate(hits)
    ]
    top = max((h.score for h in hits), default=0.0) or 1.0
    ms = (time.perf_counter() - t) * 1000
    yield _step(
        3,
        "done",
        "Choosing the sources",
        f"{len(hits)} {'source' if len(hits) == 1 else 'sources'}, best first"
        if hits
        else "Nothing matched",
        ms,
    )
    yield _stage(
        3,
        "done",
        "rank",
        ms,
        [
            {
                "kind": "score",
                "label": h.passage.title,
                "app": h.passage.app,
                "score": round(h.relevance if h.relevance is not None else h.score / top, 3),
                "used": True,
            }
            for h in hits
        ]
        + [
            _note(f"Followed {h.reference} from “{h.referenced_by}”.", "muted")
            for h in hits
            if h.reference
        ]
        + [_kv("Reranker", result.reranker)],
    )
    yield {"type": "sources", "sources": cards}
    state.trace = _trace(plan, result)

    # 5 · Write.
    yield _stage(4, "active", "write", 0, [])
    t = time.perf_counter()
    llm: LLM = rt.llm
    note: str | None = None
    if not hits:
        state.abstained = True
        state.first_token = time.perf_counter()
        for e in state.writer.feed(ABSTAIN_MANY if many else ABSTAIN):
            yield e
    else:
        budget = Decimal(str(rt.settings.llm_daily_budget_usd))
        if (
            budget > 0
            and not isinstance(llm, ExtractiveLLM)
            and await _spent_today(session, workspace.id) >= budget
        ):
            llm = ExtractiveLLM()
            note = OVER_BUDGET
        elif isinstance(llm, ExtractiveLLM):
            note = NO_MODEL
        state.model, state.prompt_version = llm.model, llm.prompt_version
        request = AnswerRequest(
            question=p.question,
            sources=[_source(h, cards[i], app_name(h.passage.app)) for i, h in enumerate(hits)],
            today=today_label(now, tz),
            workspace_name=workspace.name,
            history=p.history,
            audience_note=readers.note,
            reader=readers.whom,
        )
        async for ev in llm.answer(request):
            if isinstance(ev, TextDelta):
                if state.first_token is None:
                    state.first_token = time.perf_counter()
                for e in state.writer.feed(ev.text):
                    yield e
            elif isinstance(ev, Cite):
                for e in state.writer.cite(ev.source_index + 1):
                    yield e
            elif isinstance(ev, Finished):
                state.finished = ev
        if state.finished is not None and state.finished.refused:
            for e in state.writer.feed(("\n\n" if state.writer.text else "") + REFUSED):
                yield e
    for e in state.writer.finish():
        yield e
    if hits:
        # An answer that cites nothing isn't grounded in what the readers can open.
        state.abstained = not state.view.cited()
    write_ms = (time.perf_counter() - t) * 1000
    usage = state.finished.usage if state.finished else None
    write_lines = [_kv("Model", state.model or "Not needed")]
    if state.first_token is not None:
        write_lines.append(_kv("First words", f"{state.first_token - t:.1f} s"))
    if usage is not None and (usage.input_tokens or usage.output_tokens):
        write_lines.append(
            _kv("Tokens", f"{usage.input_tokens:,} in · {usage.output_tokens:,} out")
        )
    if state.abstained:
        write_lines.append(_note("No source supports an answer, so Luno says so.", "muted"))
    yield _stage(4, "done", "write", write_ms, write_lines)
    yield _stage(5, "active", "act", 0, [])
    yield _stage(5, "done", "act", 0, [_note("Nothing to propose for this one.", "muted")])

    # 6 · Done.
    excluded = await _withheld(session, rt, readers, plan, hits) if many else []
    cited = sorted(state.view.cited())
    worked = ((state.first_token or time.perf_counter()) - state.started) * 1000
    tools = _list_words(
        [app_name(a) for a in _apps_in([hits[n - 1] for n in cited if n <= len(hits)])]
    )
    summary = (
        f"{len(cited)} {'source' if len(cited) == 1 else 'sources'} from {tools}"
        if cited and tools
        else "Nothing to cite"
    )
    yield {
        "type": "done",
        "abstained": state.abstained,
        "workedMs": round(worked),
        "summary": summary,
        "access": {
            "readers": readers.views,
            "checks": [
                {
                    "title": c["title"],
                    "app": c["app"],
                    "n": c["n"],
                    "open": [True] * len(readers.views),
                }
                for c in cards
                if c["n"] in cited
            ],
            "excluded": excluded,
        },
        **({"note": note} if note else {}),
    }


def _source(hit: Hit, card: dict[str, Any], app: str) -> Source:
    passage = hit.passage
    who = passage.author or "unknown author"
    return Source(
        key=str(passage.chunk_id),
        title=f"{passage.title} · {who} · {day_label(card['date'])}",
        context=(
            f"{app} · {passage.location or app} · by {who} · {card['date'].replace('T', ' ')}"
            f" · open to {card['audience']}"
            + (f" · status {passage.status}" if passage.status else "")
        ),
        text=passage.body,
    )


def _trace(plan: planner.QueryPlan, result: SearchResult) -> dict[str, Any]:
    """Ids and scores only — never passage text."""
    return {
        "time": plan.time_label,
        "since": plan.since.isoformat() if plan.since else None,
        "until": plan.until.isoformat() if plan.until else None,
        "apps": sorted(plan.apps),
        "vector_candidates": result.vector_candidates,
        "keyword_candidates": result.keyword_candidates,
        "reranker": result.reranker,
        "timings_ms": {k: round(v, 1) for k, v in result.timings.items()},
        "hits": [
            {
                "chunk": str(h.passage.chunk_id),
                "document": str(h.passage.document_id),
                "score": round(h.score, 4),
                "vector_rank": h.vector_rank,
                "keyword_rank": h.keyword_rank,
            }
            for h in result.hits
        ],
    }


def within_budget(hits: list[Hit], budget: int = SOURCE_BUDGET_CHARS) -> list[Hit]:
    """The best hits whose passages fit the budget together. The best one always does."""
    kept: list[Hit] = []
    used = 0
    for hit in hits:
        size = len(hit.passage.text)
        if kept and used + size > budget:
            break
        kept.append(hit)
        used += size
    return kept


async def _withheld(
    session: AsyncSession, rt: Runtime, readers: Readers, plan: planner.QueryPlan, used: list[Hit]
) -> list[dict[str, Any]]:
    """What the asker could have used but not every reader can open — titles only,
    shown to the asker (who can open them) to explain a narrower answer."""
    mine = await search(
        session,
        audience_of(readers.asker),
        plan,
        embedder=rt.embedder,
        reranker=rt.reranker,
        limit=MAX_SOURCES,
    )
    used_docs = {h.passage.document_id for h in used}
    out: list[dict[str, Any]] = []
    for h in mine.hits:
        if h.passage.document_id in used_docs:
            continue
        blocked = readers.audience.blocked(h.passage.acl)
        if not blocked:
            continue
        if readers.preview:
            why = f"{readers.views[0]['name']} can’t open it"
        else:
            why = f"{len(blocked)} of {len(readers.audience.readers)} readers can’t open it"
        out.append({"title": h.passage.title, "app": h.passage.app, "why": why})
    return out[:6]


async def _save(
    session: AsyncSession,
    access: WorkspaceAccess,
    p: Prepared,
    state: _Run,
    status: AnswerStatus,
    *,
    error: str | None = None,
) -> None:
    finished = state.finished
    usage = finished.usage if finished else None
    model = finished.model if finished else state.model
    cost = cost_usd(model, usage) if model and usage else Decimal(0)
    now = time.perf_counter()
    cited = state.view.cited()
    async with session.begin():
        await session.execute(
            update(Answer)
            .where(Answer.id == p.answer_id)
            .values(
                status=status,
                abstained=state.abstained,
                text=state.writer.text,
                view=state.view.to_json(),
                trace=state.trace,
                model=model,
                prompt_version=state.prompt_version,
                stop_reason=finished.stop_reason if finished else None,
                error=error,
                ttft_ms=round((state.first_token - state.started) * 1000)
                if state.first_token
                else None,
                total_ms=round((now - state.started) * 1000),
                input_tokens=usage.input_tokens if usage else 0,
                output_tokens=usage.output_tokens if usage else 0,
                cost_usd=cost,
            )
        )
        for i, hit in enumerate(state.sources):
            session.add(
                AnswerSource(
                    workspace_id=access.workspace.id,
                    answer_id=p.answer_id,
                    user_id=_asker_id(p),
                    n=i + 1,
                    document_id=hit.passage.document_id,
                    chunk_id=hit.passage.chunk_id,
                    cited=(i + 1) in cited,
                )
            )
        if finished is not None and model not in (None, "extractive"):
            session.add(
                UsageEvent(
                    workspace_id=access.workspace.id,
                    user_id=_asker_id(p),
                    route="answer",
                    model=model,
                    input_tokens=usage.input_tokens if usage else 0,
                    output_tokens=usage.output_tokens if usage else 0,
                    cache_creation_input_tokens=usage.cache_creation_input_tokens if usage else 0,
                    cache_read_input_tokens=usage.cache_read_input_tokens if usage else 0,
                    cost_usd=cost,
                    request_id=finished.request_id,
                )
            )
    log.info(
        "answer.finished",
        answer_id=str(p.answer_id),
        status=status.value,
        abstained=state.abstained,
        sources=len(state.sources),
        cited=len(cited),
        model=model,
        cost_usd=str(cost),
    )


def _asker_id(p: Prepared) -> uuid.UUID:
    user_id = p.readers.asker.user_id
    if user_id is None:  # pragma: no cover - askers are always users
        raise RuntimeError("An answer needs a signed-in asker.")
    return user_id
