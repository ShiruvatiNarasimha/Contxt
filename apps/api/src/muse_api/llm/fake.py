"""A language model for tests (docs/llm.md §1: tests never call the real API).

By default it answers from the first sentence of each of the first two sources, each
cited, so tests see real citations mapped back to real passages. It can also play a
script, fail, or wait (to test stopping mid-answer), return queued structured
outputs, and it keeps every request it received so tests can check exactly what
reached the model.
"""

import asyncio
from collections.abc import AsyncIterator, Sequence

from pydantic import BaseModel

from muse_api.llm.extractive import lead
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


class FakeLLM:
    model = "fake"
    prompt_version = "fake.v1"

    def __init__(
        self,
        script: Sequence[AnswerEvent] | None = None,
        *,
        error: LLMError | None = None,
        hold: asyncio.Event | None = None,
    ) -> None:
        self.script = list(script) if script is not None else None
        self.error = error
        # When set, the answer stops after its first delta until the event is set.
        self.hold = hold
        self.requests: list[AnswerRequest] = []
        self.closed_early = 0
        # Structured outputs to return, in order; each must match the request's `output`.
        self.extracted: list[BaseModel] = []
        self.extract_requests: list[ExtractRequest[BaseModel]] = []

    async def aclose(self) -> None:
        return None

    async def answer(self, req: AnswerRequest) -> AsyncIterator[AnswerEvent]:
        self.requests.append(req)
        if self.error is not None:
            raise self.error
        events: list[AnswerEvent] = (
            list(self.script) if self.script is not None else self._default(req)
        )
        try:
            for i, event in enumerate(events):
                yield event
                if i == 0 and self.hold is not None:
                    await self.hold.wait()
        except (GeneratorExit, asyncio.CancelledError):
            self.closed_early += 1
            raise
        if not any(isinstance(e, Finished) for e in events):
            yield Finished(model=self.model, usage=Usage(input_tokens=100, output_tokens=20))

    async def extract[T: BaseModel](self, req: ExtractRequest[T]) -> Extracted[T]:
        self.extract_requests.append(req)
        if self.error is not None:
            raise self.error
        if not self.extracted:
            raise LLMError("FakeLLM has no structured output queued.", retryable=False)
        value = self.extracted.pop(0)
        if not isinstance(value, req.output):
            raise TypeError(f"Queued {type(value).__name__}, but the call wants {req.output}.")
        return Extracted(value=value, model=self.model, usage=Usage(100, 20))

    @staticmethod
    def _default(req: AnswerRequest) -> list[AnswerEvent]:
        events: list[AnswerEvent] = []
        for i, source in enumerate(req.sources[:2]):
            quote = lead(source.text).split(". ")[0].rstrip(".")
            events += [TextDelta(f"{quote}. "), Cite(i, quote)]
        return events
