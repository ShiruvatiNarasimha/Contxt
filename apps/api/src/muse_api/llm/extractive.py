"""Answers without a language model (no API key configured): the most relevant
passages, each cited, in place of written prose. Honest, and useful enough to try
Luno before adding a key."""

import re
from collections.abc import AsyncIterator

from pydantic import BaseModel

from muse_api.llm.types import (
    AnswerEvent,
    AnswerRequest,
    Cite,
    Extracted,
    ExtractRequest,
    Finished,
    LLMError,
    TextDelta,
    Usage,
)

_SENTENCE = re.compile(r"(?<=[.!?…])\s+")
MAX_PASSAGES = 4
MAX_CHARS = 320


def lead(text: str) -> str:
    """The first sentences of a passage, up to about `MAX_CHARS`, verbatim."""
    text = " ".join(text.split())
    out = ""
    for sentence in _SENTENCE.split(text):
        if out and len(out) + len(sentence) + 1 > MAX_CHARS:
            break
        out = f"{out} {sentence}".strip()
    if len(out) > MAX_CHARS:
        cut = out[:MAX_CHARS].rsplit(" ", 1)[0]
        out = f"{cut}…"
    return out


class ExtractiveLLM:
    model = "extractive"
    prompt_version = "extractive.v1"

    async def aclose(self) -> None:
        return None

    async def answer(self, req: AnswerRequest) -> AsyncIterator[AnswerEvent]:
        yield TextDelta(f"Here are the most relevant passages from what {req.reader} can open:\n\n")
        for i, source in enumerate(req.sources[:MAX_PASSAGES]):
            quote = lead(source.text)
            yield TextDelta(f"- **{source.title}**: {quote}")
            yield Cite(i, quote)
            yield TextDelta("\n")
        yield Finished(model=self.model, usage=Usage(), stop_reason="end_turn")

    async def extract[T: BaseModel](self, req: ExtractRequest[T]) -> Extracted[T]:
        raise LLMError(
            "No language model is configured (set MUSE_ANTHROPIC_API_KEY).", retryable=False
        )
