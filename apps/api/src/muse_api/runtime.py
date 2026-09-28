"""Process-wide resources, created once in the API's lifespan or a worker's first
job: the database engine, the outbound HTTP client, the secrets encryptor, the
embedder, reranker and language model. Nothing here is created at import time."""

from dataclasses import dataclass

import httpx
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from muse_api.config import Settings
from muse_api.db import create_engine, create_sessionmaker
from muse_api.ingestion.embeddings import Embedder, create_embedder
from muse_api.llm import LLM, create_llm
from muse_api.retrieval.rerank import Reranker, create_reranker
from muse_api.security.crypto import Encryptor, create_encryptor


@dataclass
class Runtime:
    settings: Settings
    engine: AsyncEngine
    sessionmaker: async_sessionmaker[AsyncSession]
    http: httpx.AsyncClient
    encryptor: Encryptor
    embedder: Embedder
    reranker: Reranker
    llm: LLM

    async def close(self) -> None:
        await self.llm.aclose()
        await self.http.aclose()
        await self.engine.dispose()


def create_runtime(settings: Settings, *, engine: AsyncEngine | None = None) -> Runtime:
    engine = engine or create_engine(settings)
    http = httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=5.0))
    return Runtime(
        settings=settings,
        engine=engine,
        sessionmaker=create_sessionmaker(engine),
        http=http,
        encryptor=create_encryptor(settings),
        embedder=create_embedder(settings, http),
        reranker=create_reranker(settings, http),
        llm=create_llm(settings),
    )
