"""Hybrid search over passages (architecture.md §10), always for an `Audience`.

Vector and keyword search run under the same audience predicate and filters, then
reciprocal rank fusion merges them, a reranker (when configured) orders the top
candidates, and each document contributes at most a few passages. Nothing is fetched
and filtered afterwards: a passage the audience can't open never leaves the database
(CLAUDE.md non-negotiable 1). Deleted and hidden documents (`deleted_at`) never match,
even before their passages are purged.
"""

import math
import operator
import re
import time
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import datetime
from functools import reduce
from typing import Any

from sqlalchemy import ColumnElement, String, case, cast, func, literal, select, text
from sqlalchemy.dialects.postgresql import TSQUERY
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.ingestion.embeddings import Embedder, EmbeddingError
from muse_api.models import Chunk, Document, Identity
from muse_api.retrieval.acl import Audience
from muse_api.retrieval.planner import QueryPlan
from muse_api.retrieval.rerank import Reranker

# Reciprocal rank fusion constant (Cormack et al.): dampens the weight of top ranks.
RRF_K = 60
# How many matching passages to count when weighing the query's words.
DF_SAMPLE = 5000
# Density of the match, only to order passages that matched the same words.
TIE_WEIGHT = 0.01
# Tickets, incidents and pull requests a passage names: "ATL-212", "INC-77", "PR #2231".
_REFERENCE = re.compile(r"\b([A-Z][A-Z0-9]{1,9}-\d{1,6})\b|\b(?:PR|[Pp]ull request) ?#(\d{1,6})\b")
# Things written like tickets that aren't ("UTF-8", "ISO-27001").
_NOT_REFERENCES = {"AES", "COVID", "GPT", "ISO", "RFC", "SHA", "SOC", "TLS", "UTF"}
# How many of the best passages are read for references, how many are followed, and
# how many passages each may bring.
REFERENCE_SOURCES = 8
MAX_REFERENCES = 6
PER_REFERENCE = 2
# A passage found through a reference ranks just below the passage that named it.
REFERENCE_DISCOUNT = 0.99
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
    # Found because another passage names it: the reference, and that passage's title.
    reference: str | None = None
    referenced_by: str | None = None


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


def query_terms(tsquery_text: str, *, prefix: bool) -> list[str]:
    """`plainto_tsquery` output ('atla' & 'slip') as one tsquery term per distinct word,
    optionally prefix-matching the last one (search as you type)."""
    terms = [f"'{lexeme}'" for lexeme in dict.fromkeys(_LEXEME.findall(tsquery_text))]
    if prefix and terms:
        terms[-1] += ":*"
    return terms


def or_query(tsquery_text: str, *, prefix: bool) -> str | None:
    """The words as an OR query, so a question matches passages that share some of
    them. None when nothing is left to search."""
    terms = query_terms(tsquery_text, prefix=prefix)
    return " | ".join(terms) if terms else None


def references(passages: Sequence[tuple[str, str]], question: str) -> list[tuple[str, int]]:
    """The tickets and pull requests the passages ((title, text), best first) name and
    the question doesn't, with the index of the first passage naming each. A passage's
    own title doesn't count: that is what it is, not what it points to."""
    asked = {r for r, _ in _references_in(question)}
    found: dict[str, int] = {}
    for i, (title, body) in enumerate(passages):
        own = {r for r, _ in _references_in(title)}
        for ref, _ in _references_in(body):
            if ref not in asked and ref not in own and ref not in found:
                found[ref] = i
    return list(found.items())[:MAX_REFERENCES]


def _references_in(text: str) -> list[tuple[str, int]]:
    out: list[tuple[str, int]] = []
    for m in _REFERENCE.finditer(text):
        if m.group(1):
            if m.group(1).split("-")[0] not in _NOT_REFERENCES:
                out.append((m.group(1), m.start()))
        else:
            out.append((f"PR #{m.group(2)}", m.start()))
    return out


def idf(matched: int, df: int) -> float:
    """BM25's inverse document frequency among the passages that match any query word:
    a word most of them share says little about which one answers the question."""
    return math.log(1 + (matched - df + 0.5) / (df + 0.5))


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
    terms: list[str],
    limit: int,
) -> list[tuple[uuid.UUID, float]]:
    """Passages matching any of the words, scored by the words they contain, each
    weighted by how rare it is among the passages this audience can open that match
    any of them (counted under the same filters: what a reader can't open never
    weighs on their ranking)."""
    any_word = cast(literal(" | ".join(terms)), TSQUERY)
    words = [cast(literal(term), TSQUERY) for term in terms]
    matching = (
        select(Chunk.tsv)
        .join(Document, Document.id == Chunk.document_id)
        .where(*filters, Chunk.tsv.op("@@")(any_word))
        .limit(DF_SAMPLE)
        .subquery()
    )
    counts = (
        await session.execute(
            select(
                func.count(), *[func.count().filter(matching.c.tsv.op("@@")(w)) for w in words]
            ).select_from(matching)
        )
    ).one()
    matched = int(counts[0])
    if not matched:
        return []
    weights = [idf(matched, int(df)) for df in counts[1:]]
    score = reduce(
        operator.add,
        [
            case((Chunk.tsv.op("@@")(w), weight), else_=0.0)
            for w, weight in zip(words, weights, strict=True)
        ],
    ) + TIE_WEIGHT * func.ts_rank_cd(Chunk.tsv, any_word, 32)
    rows = await session.execute(
        select(Chunk.id, score.label("score"))
        .join(Document, Document.id == Chunk.document_id)
        .where(*filters, Chunk.tsv.op("@@")(any_word))
        .order_by(score.desc(), Chunk.occurred_at.desc())
        .limit(limit)
    )
    return [(cid, float(r)) for cid, r in rows]


async def _named(
    session: AsyncSession,
    filters: list[ColumnElement[bool]],
    reference: str,
    exclude: set[uuid.UUID],
) -> list[uuid.UUID]:
    """Passages this audience can open that name `reference`, the one titled with it
    (the ticket itself) first."""
    q = func.plainto_tsquery("english", reference)
    rows = await session.execute(
        select(Chunk.id)
        .join(Document, Document.id == Chunk.document_id)
        .where(*filters, Chunk.tsv.op("@@")(q), Chunk.id.not_in(exclude))
        .order_by(
            Document.title.icontains(reference, autoescape=True).desc(),
            Chunk.occurred_at.desc(),
        )
        .limit(PER_REFERENCE)
    )
    return list(rows.scalars())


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
    follow_references: bool = False,
) -> SearchResult:
    """The passages that best answer `plan` and that every reader in `audience` can
    open, best first. Runs its own transaction."""
    timings: dict[str, float] = {}
    started = time.perf_counter()
    vector: list[float] | None = None
    # An embedder whose similarity can't tell relevant from not (the local hashing one)
    # would only repeat the keyword match without weighing words: it sits search out.
    if embedder.min_similarity is not None:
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
        terms = query_terms(tsquery_text or "", prefix=prefix)
        vector_hits = (
            await _vector(session, filters, vector, embedder.model, candidates)
            if vector is not None
            else []
        )
        timings["vector_ms"] = (time.perf_counter() - t) * 1000
        t = time.perf_counter()
        keyword_hits = await _keyword(session, filters, terms, candidates) if terms else []
        timings["keyword_ms"] = (time.perf_counter() - t) * 1000

        if embedder.min_similarity is not None:
            vector_hits = [(cid, sim) for cid, sim in vector_hits if sim >= embedder.min_similarity]
        fused = rrf([cid for cid, _ in vector_hits], [cid for cid, _ in keyword_hits])
        order = sorted(fused, key=lambda cid: -fused[cid])[:candidates]
        passages = await _passages(session, order)

        # Follow the tickets and pull requests the best passages name: the passage that
        # explains a question often shares no words with it.
        via: dict[uuid.UUID, tuple[str, str]] = {}
        if follow_references and order:
            best = [cid for cid in order[:REFERENCE_SOURCES] if cid in passages]
            named = references(
                [(passages[cid].title, passages[cid].body) for cid in best], plan.question
            )
            for ref, i in named:
                source = best[i]
                for cid in await _named(session, filters, ref, set(fused)):
                    fused[cid] = fused[source] * REFERENCE_DISCOUNT
                    via[cid] = (ref, passages[source].title)
            if via:
                passages |= await _passages(session, list(via))
                order = sorted(fused, key=lambda cid: -fused[cid])[: candidates + len(via)]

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
            reference=via[cid][0] if cid in via else None,
            referenced_by=via[cid][1] if cid in via else None,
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
