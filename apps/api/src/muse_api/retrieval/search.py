"""Hybrid search over passages (architecture.md §10), always for an `Audience`.

Vector and keyword search run under the same audience predicate and filters, then
reciprocal rank fusion merges them, a reranker (when configured) orders the top
candidates, and each document contributes at most a few passages. Nothing is fetched
and filtered afterwards: a passage the audience can't open never leaves the database
(CLAUDE.md non-negotiable 1). Deleted and hidden documents (`deleted_at`) never match,
even before their passages are purged.
"""

import re
import time
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from sqlalchemy import ColumnElement, String, cast, func, literal, select, text
from sqlalchemy.dialects.postgresql import TSQUERY
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.ingestion.embeddings import Embedder, EmbeddingError
from muse_api.models import Chunk, Document, Identity
from muse_api.retrieval.acl import Audience
from muse_api.retrieval.planner import QueryPlan
from muse_api.retrieval.rerank import Reranker

# Reciprocal rank fusion constant (Cormack et al.): dampens the weight of top ranks.
RRF_K = 60
_LEXEME = re.compile(r"'((?:[^']|'')+)'")


@dataclass(frozen=True)
class Passage:
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    ordinal: int
    # The passage alone (what a citation quotes) and with its context header.
    body: str
    text: str
    occurred_at: datetime
    app: str
    kind: str
    provider: str
    title: str
    location: str | None
    url: str | None
    status: str | None
    author: str | None
    acl: list[uuid.UUID]
    anchor: str | None


@dataclass
class Hit:
    passage: Passage
    # Fused score, replaced by the reranker's relevance when one ran.
    score: float
    vector_rank: int | None = None
    keyword_rank: int | None = None
    similarity: float | None = None
    keyword_score: float | None = None
    relevance: float | None = None


@dataclass
class SearchResult:
    hits: list[Hit]
    vector_candidates: int = 0
    keyword_candidates: int = 0
    # Stemmed query terms, for highlighting and the inspector.
    terms: list[str] = field(default_factory=list)
    timings: dict[str, float] = field(default_factory=dict)
    reranker: str = "none"
    embedding_model: str | None = None


def rrf(*rankings: Sequence[uuid.UUID], k: int = RRF_K) -> dict[uuid.UUID, float]:
    """Reciprocal rank fusion: each list adds 1 / (k + rank) for every id it ranks."""
    scores: dict[uuid.UUID, float] = {}
    for ranking in rankings:
        for rank, key in enumerate(ranking, start=1):
            scores[key] = scores.get(key, 0.0) + 1.0 / (k + rank)
    return scores


def or_query(tsquery_text: str, *, prefix: bool) -> str | None:
    """Rewrite `plainto_tsquery` output ('atla' & 'slip') as an OR query, so a question
    matches passages that share some of its words; optionally prefix-match the last
    word (search as you type). Returns None when nothing is left to search."""
    lexemes = _LEXEME.findall(tsquery_text)
    if not lexemes:
        return None
    parts = [f"'{lexeme}'" for lexeme in dict.fromkeys(lexemes)]
    if prefix:
        parts[-1] += ":*"
    return " | ".join(parts)


def _filters(audience: Audience, plan: QueryPlan) -> list[ColumnElement[bool]]:
    clauses = [audience.filter(Chunk.acl), Document.deleted_at.is_(None)]
    if plan.since is not None:
        clauses.append(Chunk.occurred_at >= plan.since)
    if plan.until is not None:
        clauses.append(Chunk.occurred_at < plan.until)
    if plan.apps:
        clauses.append(Document.app.in_(sorted(plan.apps)))
    return clauses


async def _vector(
    session: AsyncSession,
    filters: list[ColumnElement[bool]],
    vector: list[float],
    model: str,
    limit: int,
) -> list[tuple[uuid.UUID, float]]:
    # Filtered HNSW scans keep searching until enough rows pass the filters
    # (pgvector ≥ 0.8), instead of returning a short list.
    await session.execute(text("SET LOCAL hnsw.iterative_scan = relaxed_order"))
    await session.execute(text("SET LOCAL hnsw.ef_search = 100"))
    distance = Chunk.embedding.cosine_distance(vector)
    rows = await session.execute(
        select(Chunk.id, (1 - distance).label("similarity"))
        .join(Document, Document.id == Chunk.document_id)
        .where(*filters, Chunk.embedding_model == model)
        .order_by(distance)
        .limit(limit)
    )
    # relaxed_order can return near-ties slightly out of order.
    return sorted(((cid, float(sim)) for cid, sim in rows), key=lambda r: -r[1])


async def _keyword(
    session: AsyncSession,
    filters: list[ColumnElement[bool]],
    query: str,
    limit: int,
) -> list[tuple[uuid.UUID, float]]:
    q = cast(literal(query), TSQUERY)
    rank = func.ts_rank_cd(Chunk.tsv, q)
    rows = await session.execute(
        select(Chunk.id, rank.label("rank"))
        .join(Document, Document.id == Chunk.document_id)
        .where(*filters, Chunk.tsv.op("@@")(q))
        .order_by(rank.desc(), Chunk.occurred_at.desc())
        .limit(limit)
    )
    return [(cid, float(r)) for cid, r in rows]


async def _passages(session: AsyncSession, ids: list[uuid.UUID]) -> dict[uuid.UUID, Passage]:
    if not ids:
        return {}
    rows = await session.execute(
        select(Chunk, Document, Identity.display_name)
        .join(Document, Document.id == Chunk.document_id)
        .outerjoin(Identity, Identity.id == Document.author_identity_id)
        .where(Chunk.id.in_(ids))
    )
    out: dict[uuid.UUID, Passage] = {}
    for chunk, doc, author in rows:
        attrs: dict[str, Any] = chunk.attributes or {}
        out[chunk.id] = Passage(
            chunk_id=chunk.id,
            document_id=doc.id,
            ordinal=chunk.ordinal,
            body=chunk.body,
            text=chunk.text,
            occurred_at=chunk.occurred_at,
            app=doc.app,
            kind=doc.kind.value,
            provider=doc.provider,
            title=doc.title,
            location=doc.location,
            url=doc.url,
            status=doc.status,
            author=author,
            acl=list(chunk.acl),
            anchor=attrs.get("anchor"),
        )
    return out


async def search(
    session: AsyncSession,
    audience: Audience,
    plan: QueryPlan,
    *,
    embedder: Embedder,
    reranker: Reranker,
    limit: int = 10,
    candidates: int = 40,
    per_document: int = 1,
    prefix: bool = False,
) -> SearchResult:
    """The passages that best answer `plan` and that every reader in `audience` can
    open, best first. Runs its own transaction."""
    timings: dict[str, float] = {}
    started = time.perf_counter()
    vector: list[float] | None = None
    try:
        vector = (await embedder.embed([plan.question], "query"))[0]
    except EmbeddingError:
        # Keyword search still works; vector search sits this one out.
        vector = None
    timings["embed_ms"] = (time.perf_counter() - started) * 1000

    filters = _filters(audience, plan)
    async with session.begin():
        t = time.perf_counter()
        tsquery_text = (
            await session.execute(select(cast(func.plainto_tsquery("english", plan.text), String)))
        ).scalar_one()
        keyword_query = or_query(tsquery_text or "", prefix=prefix)
        vector_hits = (
            await _vector(session, filters, vector, embedder.model, candidates)
            if vector is not None
            else []
        )
        timings["vector_ms"] = (time.perf_counter() - t) * 1000
        t = time.perf_counter()
        keyword_hits = (
            await _keyword(session, filters, keyword_query, candidates) if keyword_query else []
        )
        timings["keyword_ms"] = (time.perf_counter() - t) * 1000

        if embedder.min_similarity is None:
            # Similarity can't tell relevant from not: meaning only reorders passages
            # that also match by keyword.
            matched = {cid for cid, _ in keyword_hits}
            vector_hits = [(cid, sim) for cid, sim in vector_hits if cid in matched]
        else:
            vector_hits = [(cid, sim) for cid, sim in vector_hits if sim >= embedder.min_similarity]
        fused = rrf([cid for cid, _ in vector_hits], [cid for cid, _ in keyword_hits])
        order = sorted(fused, key=lambda cid: -fused[cid])[:candidates]
        passages = await _passages(session, order)

    similarity = dict(vector_hits)
    keyword_score = dict(keyword_hits)
    vector_rank = {cid: i for i, (cid, _) in enumerate(vector_hits, start=1)}
    keyword_rank = {cid: i for i, (cid, _) in enumerate(keyword_hits, start=1)}
    hits = [
        Hit(
            passage=passages[cid],
            score=fused[cid],
            vector_rank=vector_rank.get(cid),
            keyword_rank=keyword_rank.get(cid),
            similarity=similarity.get(cid),
            keyword_score=keyword_score.get(cid),
        )
        for cid in order
        if cid in passages
    ]

    t = time.perf_counter()
    if hits:
        ranked = await reranker.rerank(
            plan.question, [h.passage.text for h in hits], top_k=len(hits)
        )
        reordered: list[Hit] = []
        for r in ranked:
            hit = hits[r.index]
            if r.relevance is not None:
                if reranker.min_relevance is not None and r.relevance < reranker.min_relevance:
                    continue
                hit.relevance = r.relevance
                hit.score = r.relevance
            reordered.append(hit)
        hits = reordered
    timings["rerank_ms"] = (time.perf_counter() - t) * 1000

    kept: list[Hit] = []
    per_doc: dict[uuid.UUID, int] = {}
    for hit in hits:
        n = per_doc.get(hit.passage.document_id, 0)
        if n >= per_document:
            continue
        per_doc[hit.passage.document_id] = n + 1
        kept.append(hit)
        if len(kept) >= limit:
            break
    timings["total_ms"] = (time.perf_counter() - started) * 1000
    return SearchResult(
        hits=kept,
        vector_candidates=len(vector_hits),
        keyword_candidates=len(keyword_hits),
        terms=[lexeme.replace("''", "'") for lexeme in _LEXEME.findall(tsquery_text or "")],
        timings=timings,
        reranker=reranker.name,
        embedding_model=embedder.model if vector is not None else None,
    )
