"""The Claude client against a stand-in for the Messages API (tests never call the real
one): the request is shaped as docs/llm.md §4 says, and the SDK's stream becomes text,
citations mapped to our sources, usage and refusals."""

import json
from typing import Any

import httpx2
import pytest
from anthropic import AsyncAnthropic, DefaultAsyncHttpxClient
from pydantic import BaseModel

from muse_api.config import Settings
from muse_api.llm import prompts
from muse_api.llm.claude import ClaudeLLM
from muse_api.llm.types import (
    AnswerRequest,
    Cite,
    ExtractRequest,
    Finished,
    LLMError,
    Source,
    TextDelta,
    Turn,
)


def sse(*events: dict[str, Any]) -> bytes:
    return b"".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n".encode() for e in events)


def answer_stream(stop_reason: str = "end_turn") -> bytes:
    citation = {
        "type": "char_location",
        "cited_text": "Atlas launches Oct 14.",
        "document_index": 1,
        "document_title": "#launch-atlas",
        "start_char_index": 0,
        "end_char_index": 22,
    }
    return sse(
        {
            "type": "message_start",
            "message": {
                "id": "msg_1",
                "type": "message",
                "role": "assistant",
                "model": "claude-opus-5",
                "content": [],
                "stop_reason": None,
                "stop_sequence": None,
                "usage": {
                    "input_tokens": 1200,
                    "output_tokens": 1,
                    "cache_read_input_tokens": 900,
                    "cache_creation_input_tokens": 0,
                },
            },
        },
        {
            "type": "content_block_start",
            "index": 0,
            "content_block": {"type": "thinking", "thinking": "", "signature": ""},
        },
        {
            "type": "content_block_delta",
            "index": 0,
            "delta": {"type": "signature_delta", "signature": "sig"},
        },
        {"type": "content_block_stop", "index": 0},
        {
            "type": "content_block_start",
            "index": 1,
            "content_block": {"type": "text", "text": "", "citations": []},
        },
        {
            "type": "content_block_delta",
            "index": 1,
            "delta": {"type": "text_delta", "text": "Atlas launches "},
        },
        {
            "type": "content_block_delta",
            "index": 1,
            "delta": {"type": "citations_delta", "citation": citation},
        },
        {
            "type": "content_block_delta",
            "index": 1,
            "delta": {"type": "text_delta", "text": "on Oct 14"},
        },
        {"type": "content_block_stop", "index": 1},
        {
            "type": "content_block_start",
            "index": 2,
            "content_block": {"type": "text", "text": "", "citations": None},
        },
        {"type": "content_block_delta", "index": 2, "delta": {"type": "text_delta", "text": "."}},
        {"type": "content_block_stop", "index": 2},
        {
            "type": "message_delta",
            "delta": {"stop_reason": stop_reason, "stop_sequence": None},
            "usage": {"output_tokens": 42},
        },
        {"type": "message_stop"},
    )


REQUEST = AnswerRequest(
    question="When does Atlas launch?",
    sources=[
        Source(
            key="c1",
            title="#eng-atlas · Priya Raman · Sep 10",
            context="Slack",
            text="Retries failed.",
        ),
        Source(
            key="c2",
            title="#launch-atlas · Sofia Alvarez · Sep 11",
            context="Slack",
            text="Atlas launches Oct 14. Priya owns it.",
        ),
    ],
    today="Thursday, September 24, 2026",
    workspace_name="Halcyon",
    history=[Turn(question="Who owns Atlas?", answer="Priya Raman.")],
    audience_note="This answer will be read by 18 people in #launch-atlas.",
)


def claude(handler: Any, **settings: Any) -> ClaudeLLM:
    client = AsyncAnthropic(
        api_key="sk-test",
        max_retries=0,
        http_client=DefaultAsyncHttpxClient(transport=httpx2.MockTransport(handler)),
    )
    return ClaudeLLM(Settings(env="test", _env_file=None, **settings), client=client)


async def collect(llm: ClaudeLLM) -> list[Any]:
    return [e async for e in llm.answer(REQUEST)]


async def test_the_request_follows_the_answer_contract() -> None:
    seen: dict[str, Any] = {}

    def handler(request: httpx2.Request) -> httpx2.Response:
        seen["headers"] = dict(request.headers)
        seen["body"] = json.loads(request.content)
        return httpx2.Response(
            200, headers={"content-type": "text/event-stream"}, content=answer_stream()
        )

    await collect(claude(handler, llm_answer_effort="medium"))
    body, headers = seen["body"], seen["headers"]
    assert body["model"] == "claude-opus-5"
    assert body["thinking"] == {"type": "adaptive"}
    assert body["output_config"] == {"effort": "medium"}
    assert body["stream"] is True
    assert body["fallbacks"] == "default"
    assert "server-side-fallback-2026-07-01" in headers["anthropic-beta"]
    # The system prompt is frozen and cached; no dates, names or documents in it.
    assert body["system"] == [
        {"type": "text", "text": prompts.load("answer.v1"), "cache_control": {"type": "ephemeral"}}
    ]
    # Earlier turns first, then every source as its own citable document, then the
    # question with the date and who will read the answer.
    messages = body["messages"]
    assert [m["role"] for m in messages] == ["user", "assistant", "user"]
    documents = [c for c in messages[-1]["content"] if c["type"] == "document"]
    assert [d["source"]["data"] for d in documents] == [s.text for s in REQUEST.sources]
    assert all(d["citations"] == {"enabled": True} for d in documents)
    question = messages[-1]["content"][-1]["text"]
    assert "Thursday, September 24, 2026" in question
    assert "18 people in #launch-atlas" in question
    assert question.endswith("Question: When does Atlas launch?")


async def test_the_stream_becomes_text_citations_and_usage() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(
            200, headers={"content-type": "text/event-stream"}, content=answer_stream()
        )

    events = await collect(claude(handler))
    assert events[:4] == [
        TextDelta("Atlas launches "),
        TextDelta("on Oct 14"),
        Cite(1, "Atlas launches Oct 14."),
        TextDelta("."),
    ]
    finished = events[-1]
    assert isinstance(finished, Finished)
    assert finished.model == "claude-opus-5"
    assert finished.refused is False
    assert finished.usage.output_tokens == 42
    assert finished.usage.cache_read_input_tokens == 900


async def test_a_refusal_is_reported() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(
            200, headers={"content-type": "text/event-stream"}, content=answer_stream("refusal")
        )

    finished = (await collect(claude(handler)))[-1]
    assert finished.refused is True


@pytest.mark.parametrize(
    ("status", "retryable", "words"),
    [
        (429, True, "a lot of questions"),
        (401, False, "key was rejected"),
        (529, True, "had a problem"),
    ],
)
async def test_api_errors_become_plain_words(status: int, retryable: bool, words: str) -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(
            status,
            headers={"request-id": "req_123"},
            json={"type": "error", "error": {"type": "api_error", "message": "nope"}},
        )

    with pytest.raises(LLMError) as caught:
        await collect(claude(handler))
    assert words in caught.value.message
    assert caught.value.retryable is retryable
    assert caught.value.request_id == "req_123"


class Verdicts(BaseModel):
    ok: bool
    reason: str


EXTRACT = ExtractRequest(
    route="grade",
    prompt="grade_answer.v1",
    output=Verdicts,
    task="Judge M1.",
    documents=[Source(key="1", title="[1] Atlas plan", context="", text="Launch: Oct 14.")],
)


def message(text: str, stop_reason: str = "end_turn") -> dict[str, Any]:
    return {
        "id": "msg_2",
        "type": "message",
        "role": "assistant",
        "model": "claude-opus-5",
        "content": [{"type": "text", "text": text}],
        "stop_reason": stop_reason,
        "stop_sequence": None,
        "usage": {"input_tokens": 800, "output_tokens": 60},
    }


async def test_structured_outputs_follow_the_contract() -> None:
    seen: dict[str, Any] = {}

    def handler(request: httpx2.Request) -> httpx2.Response:
        seen["body"] = json.loads(request.content)
        return httpx2.Response(
            200,
            headers={"request-id": "req_456"},
            json=message('{"ok": true, "reason": "Stated in [1]."}'),
        )

    result = await claude(handler, llm_grade_effort="medium").extract(EXTRACT)
    body = seen["body"]
    # The route's model and effort come from settings; thinking stays adaptive.
    assert body["model"] == "claude-opus-5"
    assert body["thinking"] == {"type": "adaptive"}
    assert body["output_config"]["effort"] == "medium"
    assert body["output_config"]["format"]["type"] == "json_schema"
    assert set(body["output_config"]["format"]["schema"]["properties"]) == {"ok", "reason"}
    assert body["system"] == [
        {
            "type": "text",
            "text": prompts.load("grade_answer.v1"),
            "cache_control": {"type": "ephemeral"},
        }
    ]
    # Sources are document blocks (data), not citable: citations can't be combined
    # with structured outputs. The task comes after them.
    content = body["messages"][0]["content"]
    assert content[0]["type"] == "document"
    assert content[0]["source"]["data"] == "Launch: Oct 14."
    assert "citations" not in content[0]
    assert content[-1] == {"type": "text", "text": "Judge M1."}
    assert result.value == Verdicts(ok=True, reason="Stated in [1].")
    assert result.model == "claude-opus-5"
    assert result.usage.input_tokens == 800
    assert result.request_id == "req_456"


async def test_a_structured_output_refusal_is_an_error() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(200, json=message("", stop_reason="refusal"))

    with pytest.raises(LLMError) as caught:
        await claude(handler).extract(EXTRACT)
    assert caught.value.retryable is False


async def test_structured_output_errors_become_plain_words() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(
            429,
            headers={"request-id": "req_789"},
            json={"type": "error", "error": {"type": "rate_limit_error", "message": "slow down"}},
        )

    with pytest.raises(LLMError) as caught:
        await claude(handler).extract(EXTRACT)
    assert caught.value.retryable is True
    assert caught.value.request_id == "req_789"
