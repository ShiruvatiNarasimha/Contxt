"""Claude, through the official SDK — the only module that imports `anthropic`
(docs/llm.md §1). One client per process, created in the runtime.

Answers stream with adaptive thinking, effort from settings, a frozen cached system
prompt, one citable document block per source, and server-side fallbacks when the
model declines. Stopping the consumer closes the stream, which cancels the request
upstream: no orphaned calls.
"""

from collections.abc import AsyncIterator
from typing import Any

import anthropic
import structlog
from anthropic import AsyncAnthropic

from muse_api.config import Settings
from muse_api.llm import prompts
from muse_api.llm.types import (
    AnswerEvent,
    AnswerRequest,
    Cite,
    Finished,
    LLMError,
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


def render_messages(req: AnswerRequest) -> list[dict[str, Any]]:
    """Earlier turns as plain text, then this turn: every source as its own citable
    document block, then the question with the date and audience."""
    messages: list[dict[str, Any]] = []
    for turn in req.history:
        messages.append({"role": "user", "content": turn.question})
        messages.append({"role": "assistant", "content": turn.answer})
    content: list[dict[str, Any]] = [
        {
            "type": "document",
            "source": {"type": "text", "media_type": "text/plain", "data": s.text},
            "title": s.title[:TITLE_LIMIT],
            "context": s.context[:CONTEXT_LIMIT],
            "citations": {"enabled": True},
        }
        for s in req.sources
    ]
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
        except anthropic.BadRequestError as exc:
            log.error("llm.bad_request", request_id=exc.request_id, status=exc.status_code)
            raise LLMError(
                "Luno couldn’t write this answer.", retryable=False, request_id=exc.request_id
            ) from exc
        except (anthropic.AuthenticationError, anthropic.PermissionDeniedError) as exc:
            log.error("llm.auth_failed", request_id=exc.request_id, status=exc.status_code)
            raise LLMError(
                "Luno’s language model key was rejected. An administrator needs to check it.",
                retryable=False,
                request_id=exc.request_id,
            ) from exc
        except anthropic.RateLimitError as exc:
            log.warning("llm.rate_limited", request_id=exc.request_id)
            raise LLMError(
                "Luno is answering a lot of questions right now. Try again in a minute.",
                retryable=True,
                request_id=exc.request_id,
            ) from exc
        except anthropic.APIStatusError as exc:
            log.warning("llm.api_error", request_id=exc.request_id, status=exc.status_code)
            raise LLMError(
                "The language model had a problem. Try again.",
                retryable=exc.status_code >= 500,
                request_id=exc.request_id,
            ) from exc
        except anthropic.APIConnectionError as exc:
            log.warning("llm.unreachable", error=type(exc).__name__)
            raise LLMError(
                "Luno couldn’t reach its language model. Try again.", retryable=True
            ) from exc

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
