"""Embeddings behind one interface (architecture.md §5): swapping providers never
touches retrieval. Every chunk stores the model that embedded it, so changing model
is a re-embedding job, not a migration.

- `voyage`: Voyage AI (Anthropic's recommended embedding partner), `/v1/embeddings`
  with `input_type` and `output_dimension=1024` (verified against the voyageai SDK).
- `openai`: `/v1/embeddings` with `dimensions=1024` (verified against the openai SDK).
- `hashing`: deterministic feature hashing of words and word pairs, no network. The
  fallback when no key is set, and the embedder tests use. It captures vocabulary,
  not meaning: keyword search does most of the work until a hosted model is set.
"""

import hashlib
import math
import re
from itertools import pairwise
from typing import Literal, Protocol

import httpx
import structlog

from muse_api.config import Settings
from muse_api.models import EMBEDDING_DIMENSIONS

log = structlog.get_logger(__name__)

InputType = Literal["document", "query"]


class EmbeddingError(Exception):
    pass


class EmbeddingRateLimited(EmbeddingError):
    def __init__(self, retry_after: float) -> None:
        super().__init__(f"rate limited for {retry_after:.0f}s")
        self.retry_after = retry_after


class Embedder(Protocol):
    model: str
    # Cosine similarity below which a passage found by meaning alone isn't relevant.
    # None: similarity says nothing about relevance (the hashing embedder), so search
    # runs on keywords alone (measured: fusing it in blurred rare words; evals/README).
    min_similarity: float | None
    # How many texts one request may carry.
    batch_size: int

    async def embed(self, texts: list[str], input_type: InputType) -> list[list[float]]: ...


_WORD = re.compile(r"[a-z0-9]+(?:['’][a-z]+)?")


def _normalize(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vector))
    return [v / norm for v in vector] if norm else vector


class HashingEmbedder:
    model = f"hashing-v1-{EMBEDDING_DIMENSIONS}"
    min_similarity: float | None = None
    batch_size = 256

    async def embed(self, texts: list[str], input_type: InputType) -> list[list[float]]:
        return [self.vector(t) for t in texts]

    @staticmethod
    def vector(text: str) -> list[float]:
        words = _WORD.findall(text.lower())
        features = [*words, *(f"{a} {b}" for a, b in pairwise(words))]
        out = [0.0] * EMBEDDING_DIMENSIONS
        for feature in features:
            digest = hashlib.blake2b(feature.encode(), digest_size=8).digest()
            index = int.from_bytes(digest[:4], "little") % EMBEDDING_DIMENSIONS
            sign = 1.0 if digest[4] & 1 else -1.0
            # Pairs carry more meaning than single words.
            out[index] += sign * (1.5 if " " in feature else 1.0)
        return _normalize(out)


def _retry_after(response: httpx.Response) -> float:
    try:
        return max(1.0, float(response.headers.get("retry-after", "20")))
    except ValueError:
        return 20.0


class VoyageEmbedder:
    batch_size = 128
    # Starting point for voyage-3.5 at 1024 dimensions; tune with the retrieval eval.
    min_similarity: float | None = 0.35

    def __init__(self, api_key: str, model: str, http: httpx.AsyncClient) -> None:
        self.model = model
        self._key = api_key
        self._http = http

    async def embed(self, texts: list[str], input_type: InputType) -> list[list[float]]:
        try:
            response = await self._http.post(
                "https://api.voyageai.com/v1/embeddings",
                headers={"Authorization": f"Bearer {self._key}"},
                json={
                    "input": texts,
                    "model": self.model,
                    "input_type": input_type,
                    "output_dimension": EMBEDDING_DIMENSIONS,
                    "truncation": True,
                },
                timeout=60.0,
            )
        except httpx.HTTPError as exc:
            raise EmbeddingError("Couldn't reach Voyage AI.") from exc
        if response.status_code == 429:
            raise EmbeddingRateLimited(_retry_after(response))
        if response.status_code >= 400:
            log.warning("embeddings.failed", provider="voyage", status=response.status_code)
            raise EmbeddingError(f"Voyage AI returned {response.status_code}.")
        data = sorted(response.json()["data"], key=lambda d: d.get("index", 0))
        return [list(map(float, d["embedding"])) for d in data]


class OpenAIEmbedder:
    batch_size = 256
    # Starting point for text-embedding-3-small; tune with the retrieval eval.
    min_similarity: float | None = 0.3

    def __init__(self, api_key: str, model: str, http: httpx.AsyncClient) -> None:
        self.model = f"{model}@{EMBEDDING_DIMENSIONS}"
        self._api_model = model
        self._key = api_key
        self._http = http

    async def embed(self, texts: list[str], input_type: InputType) -> list[list[float]]:
        try:
            response = await self._http.post(
                "https://api.openai.com/v1/embeddings",
                headers={"Authorization": f"Bearer {self._key}"},
                json={
                    "input": texts,
                    "model": self._api_model,
                    "dimensions": EMBEDDING_DIMENSIONS,
                    "encoding_format": "float",
                },
                timeout=60.0,
            )
        except httpx.HTTPError as exc:
            raise EmbeddingError("Couldn't reach OpenAI.") from exc
        if response.status_code == 429:
            raise EmbeddingRateLimited(_retry_after(response))
        if response.status_code >= 400:
            log.warning("embeddings.failed", provider="openai", status=response.status_code)
            raise EmbeddingError(f"OpenAI returned {response.status_code}.")
        data = sorted(response.json()["data"], key=lambda d: d["index"])
        return [list(map(float, d["embedding"])) for d in data]


def create_embedder(settings: Settings, http: httpx.AsyncClient) -> Embedder:
    provider = settings.embedding_provider
    if provider == "auto":
        if settings.voyage_api_key:
            provider = "voyage"
        elif settings.openai_api_key:
            provider = "openai"
        else:
            provider = "hashing"
    if provider == "voyage":
        if not settings.voyage_api_key:
            raise EmbeddingError("MUSE_EMBEDDING_PROVIDER=voyage needs MUSE_VOYAGE_API_KEY.")
        return VoyageEmbedder(
            settings.voyage_api_key.get_secret_value(), settings.voyage_embed_model, http
        )
    if provider == "openai":
        if not settings.openai_api_key:
            raise EmbeddingError("MUSE_EMBEDDING_PROVIDER=openai needs MUSE_OPENAI_API_KEY.")
        return OpenAIEmbedder(
            settings.openai_api_key.get_secret_value(), settings.openai_embed_model, http
        )
    return HashingEmbedder()
