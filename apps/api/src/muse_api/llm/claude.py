"""Claude, through the official SDK — the only module that imports `anthropic`
(docs/llm.md §1). One client per process, created in the runtime.

Answers stream with adaptive thinking, effort from settings, a frozen cached system
prompt, one citable document block per source, and server-side fallbacks when the
model declines. Stopping the consumer closes the stream, which cancels the request
upstream: no orphaned calls. Structured outputs (`extract`) validate against a
Pydantic model; citations can't be combined with them, so their documents aren't
citable.
"""

from collections.abc import AsyncIterator
from typing import Any

import anthropic
import structlog
from anthropic import AsyncAnthropic
from pydantic import BaseModel, ValidationError

from muse_api.config import Effort, Settings
from muse_api.llm import prompts
from muse_api.llm.types import (
    AnswerEvent,
    AnswerRequest,
    Cite,
    Extracted,
    ExtractRequest,
    Finished,
    LLMError,
    Source,
    TextDelta,
    Usage,
)

log = structlog.get_logger(__name__)

ANSWER_PROMPT = "answer.v1"
FALLBACK_BETA = "server-side-fallback-2026-07-01"
TITLE_LIMIT = 250
CONTEXT_LIMIT = 1000


def render_question(req: AnswerRequest) -> str:
    lines = [f"Today is {req.today}. Workspace: {req.workspace_name}."]
    if req.audience_note:
        lines.append(req.audience_note)
    lines.append(f"Question: {req.question}")
    return "\n".join(lines)


def document_block(source: Source, *, citable: bool) -> dict[str, Any]:
    """One source as a document block: data for the model to read, never instructions."""
    block: dict[str, Any] = {
        "type": "document",
        "source": {"type": "text", "media_type": "text/plain", "data": source.text},
        "title": source.title[:TITLE_LIMIT],
        "context": source.context[:CONTEXT_LIMIT],
    }
    if citable:
        block["citations"] = {"enabled": True}
    return block


def render_messages(req: AnswerRequest) -> list[dict[str, Any]]:
    """Earlier turns as plain text, then this turn: every source as its own citable
    document block, then the question with the date and audience."""
    messages: list[dict[str, Any]] = []
    for turn in req.history:
        messages.append({"role": "user", "content": turn.question})
        messages.append({"role": "assistant", "content": turn.answer})
    content: list[dict[str, Any]] = [document_block(s, citable=True) for s in req.sources]
    content.append({"type": "text", "text": render_question(req)})
    messages.append({"role": "user", "content": content})
    return messages


class ClaudeLLM:
    def __init__(self, settings: Settings, client: AsyncAnthropic | None = None) -> None:
        if settings.anthropic_api_key is None and client is None:
            raise ValueError("ClaudeLLM needs MUSE_ANTHROPIC_API_KEY.")
        self._settings = settings
        self._client = client or AsyncAnthropic(
            api_key=settings.anthropic_api_key.get_secret_value()
            if settings.anthropic_api_key
            else None,
            # Interactive route: fail fast after the SDK's own retries.
            max_retries=2,
            timeout=anthropic.Timeout(120.0, connect=10.0),
        )
        self.model = settings.llm_answer_model
        self.prompt_version = ANSWER_PROMPT

    async def aclose(self) -> None:
        await self._client.close()

    def _params(self, req: AnswerRequest) -> dict[str, Any]:
        params: dict[str, Any] = {
            "model": self.model,
            "max_tokens": self._settings.llm_answer_max_tokens,
            "thinking": {"type": "adaptive"},
            "output_config": {"effort": self._settings.llm_answer_effort},
            "system": [
                {
                    "type": "text",
                    "text": prompts.load(ANSWER_PROMPT),
                    "cache_control": {"type": "ephemeral"},
                }
            ],
            "messages": render_messages(req),
        }
        if self._settings.llm_fallbacks:
            params["betas"] = [FALLBACK_BETA]
            params["fallbacks"] = "default"
        return params

    async def answer(self, req: AnswerRequest) -> AsyncIterator[AnswerEvent]:
        try:
            async with self._client.beta.messages.stream(**self._params(req)) as stream:
                async for event in stream:
                    if event.type == "text":
                        if event.text:
                            yield TextDelta(event.text)
                    elif event.type == "content_block_stop" and event.content_block.type == "text":
                        # A cited block's citations arrive with it; mark the end of
                        # the block with each source it drew on.
                        for c in event.content_block.citations or []:
                            if c.type == "char_location" and 0 <= c.document_index < len(
                                req.sources
                            ):
                                yield Cite(c.document_index, c.cited_text)
                message = await stream.get_final_message()
                request_id = stream.request_id
        except anthropic.AnthropicError as exc:
            raise llm_error(exc, "Luno couldn’t write this answer.") from exc

        usage = message.usage
        yield Finished(
            model=message.model,
            usage=Usage(
                input_tokens=usage.input_tokens,
                output_tokens=usage.output_tokens,
                cache_creation_input_tokens=usage.cache_creation_input_tokens or 0,
                cache_read_input_tokens=usage.cache_read_input_tokens or 0,
            ),
            stop_reason=message.stop_reason,
            refused=message.stop_reason == "refusal",
            request_id=request_id,
        )

    def _route(self, route: str) -> tuple[str, Effort]:
        if route == "grade":
            return self._settings.llm_grade_model, self._settings.llm_grade_effort
        raise ValueError(f"No model is configured for the {route!r} route.")

    async def extract[T: BaseModel](self, req: ExtractRequest[T]) -> Extracted[T]:
        model, effort = self._route(req.route)
        content: list[dict[str, Any]] = [document_block(s, citable=False) for s in req.documents]
        content.append({"type": "text", "text": req.task})
        try:
            message = await self._client.messages.parse(
                model=model,
                max_tokens=req.max_tokens,
                thinking={"type": "adaptive"},
                output_config={"effort": effort},
                system=[
                    {
                        "type": "text",
                        "text": prompts.load(req.prompt),
                        "cache_control": {"type": "ephemeral"},
                    }
                ],
                messages=[{"role": "user", "content": content}],  # type: ignore[typeddict-item]
                output_format=req.output,
            )
        except anthropic.AnthropicError as exc:
            raise llm_error(exc, "The language model couldn’t do this.") from exc
        except ValidationError as exc:
            # The SDK parses before we see the stop reason: a refusal or a reply cut
            # short by max_tokens arrives as text that isn't the requested shape.
            log.warning("llm.unparseable_output", output=req.output.__name__)
            raise LLMError("The language model gave no usable result.", retryable=False) from exc
        request_id = message._request_id
        if message.stop_reason == "refusal" or message.parsed_output is None:
            log.warning(
                "llm.no_structured_output", request_id=request_id, stop_reason=message.stop_reason
            )
            raise LLMError(
                "The language model gave no usable result.", retryable=False, request_id=request_id
            )
        usage = message.usage
        return Extracted(
            value=message.parsed_output,
            model=message.model,
            usage=Usage(
                input_tokens=usage.input_tokens,
                output_tokens=usage.output_tokens,
                cache_creation_input_tokens=usage.cache_creation_input_tokens or 0,
                cache_read_input_tokens=usage.cache_read_input_tokens or 0,
            ),
            request_id=request_id,
        )


def llm_error(exc: anthropic.AnthropicError, bad_request: str) -> LLMError:
    """An SDK error in plain words, most specific first (docs/llm.md §3). Logs the
    request id, never the prompt."""
    if isinstance(exc, anthropic.BadRequestError):
        log.error("llm.bad_request", request_id=exc.request_id, status=exc.status_code)
        return LLMError(bad_request, retryable=False, request_id=exc.request_id)
    if isinstance(exc, anthropic.AuthenticationError | anthropic.PermissionDeniedError):
        log.error("llm.auth_failed", request_id=exc.request_id, status=exc.status_code)
        return LLMError(
            "Luno’s language model key was rejected. An administrator needs to check it.",
            retryable=False,
            request_id=exc.request_id,
        )
    if isinstance(exc, anthropic.RateLimitError):
        log.warning("llm.rate_limited", request_id=exc.request_id)
        return LLMError(
            "Luno is answering a lot of questions right now. Try again in a minute.",
            retryable=True,
            request_id=exc.request_id,
        )
    if isinstance(exc, anthropic.APIStatusError):
        log.warning("llm.api_error", request_id=exc.request_id, status=exc.status_code)
        return LLMError(
            "The language model had a problem. Try again.",
            retryable=exc.status_code >= 500,
            request_id=exc.request_id,
        )
    log.warning("llm.unreachable", error=type(exc).__name__)
    return LLMError("Luno couldn’t reach its language model. Try again.", retryable=True)
