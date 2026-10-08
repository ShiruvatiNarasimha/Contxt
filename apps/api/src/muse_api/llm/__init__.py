"""Every language-model call goes through here (docs/llm.md). `create_llm` picks
Claude when a key is configured, else the extractive fallback."""

from collections.abc import AsyncIterator
from typing import Protocol

from pydantic import BaseModel

from muse_api.config import Settings
from muse_api.llm.types import AnswerEvent, AnswerRequest, Extracted, ExtractRequest


class LLM(Protocol):
    model: str
    prompt_version: str

    def answer(self, req: AnswerRequest) -> AsyncIterator[AnswerEvent]: ...

    async def extract[T: BaseModel](self, req: ExtractRequest[T]) -> Extracted[T]: ...

    async def aclose(self) -> None: ...


def create_llm(settings: Settings) -> LLM:
    if settings.llm_configured:
        from muse_api.llm.claude import ClaudeLLM

        return ClaudeLLM(settings)
    from muse_api.llm.extractive import ExtractiveLLM

    return ExtractiveLLM()
