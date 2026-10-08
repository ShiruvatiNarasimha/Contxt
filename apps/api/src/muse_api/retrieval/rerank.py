"""Reranking: a cross-encoder reads the question with each candidate passage and scores
how well the passage answers it. Hosted when a Voyage key is set; otherwise candidates
keep their fused order and there is no absolute relevance score.

Only passages the audience may open ever reach a reranker — they come out of
`retrieval.search`, which filters by audience in SQL.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Protocol

import httpx
import structlog

from muse_api.config import Settings

log = structlog.get_logger(__name__)


@dataclass(frozen=True)
class Ranked:
    index: int
    # 0–1 from a cross-encoder; None when no reranker ran.
    relevance: float | None


class Reranker(Protocol):
    name: str
    # Relevance below which a passage doesn't answer the question (None: no scores).
    min_relevance: float | None

    async def rerank(self, query: str, passages: Sequence[str], top_k: int) -> list[Ranked]: ...


class KeepOrder:
    """No hosted reranker: keep the fused order."""

    name = "none"
    min_relevance: float | None = None

    async def rerank(self, query: str, passages: Sequence[str], top_k: int) -> list[Ranked]:
        return [Ranked(i, None) for i in range(min(top_k, len(passages)))]


class VoyageReranker:
    # Starting point for rerank-2.5; tune with the retrieval eval.
    min_relevance: float | None = 0.15

    def __init__(self, api_key: str, model: str, http: httpx.AsyncClient) -> None:
        self.name = model
        self._key = api_key
        self._http = http

    async def rerank(self, query: str, passages: Sequence[str], top_k: int) -> list[Ranked]:
        if not passages:
            return []
        try:
            response = await self._http.post(
                "https://api.voyageai.com/v1/rerank",
                headers={"Authorization": f"Bearer {self._key}"},
                json={
                    "query": query,
                    "documents": list(passages),
                    "model": self.name,
                    "top_k": min(top_k, len(passages)),
                    "truncation": True,
                },
                timeout=20.0,
            )
            response.raise_for_status()
        except httpx.HTTPError as exc:
            # Reranking improves order; it is never required. Fall back to fused order.
            status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else None
            log.warning("rerank.failed", provider="voyage", status=status)
            return await KeepOrder().rerank(query, passages, top_k)
        data = response.json()["data"]
        return [Ranked(int(d["index"]), float(d["relevance_score"])) for d in data]


def create_reranker(settings: Settings, http: httpx.AsyncClient) -> Reranker:
    if settings.voyage_api_key:
        return VoyageReranker(
            settings.voyage_api_key.get_secret_value(), settings.voyage_rerank_model, http
        )
    return KeepOrder()
