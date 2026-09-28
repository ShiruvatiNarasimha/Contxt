"""What calls to a language model send and get back: streamed, cited answers and
structured outputs (docs/llm.md §3–5).

Sources are untrusted data: each becomes its own document block, never part of the
system prompt (CLAUDE.md non-negotiable 4).
"""

from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel


@dataclass(frozen=True)
class Source:
    """One retrieved passage, sent as one document block."""

    # Maps a citation's document index back to the passage (a chunk id).
    key: str
    # "#eng-atlas · Priya Raman · Sep 10" — shown to the model, not citable.
    title: str
    # Provenance: tool, place, author, date, who can open it. Not citable.
    context: str
    # The passage itself: what citations quote.
    text: str


@dataclass(frozen=True)
class Turn:
    """An earlier question and answer in the same conversation, as plain text."""

    question: str
    answer: str


@dataclass(frozen=True)
class AnswerRequest:
    question: str
    sources: list[Source]
    # The workspace's "today", in words ("Thursday, September 24, 2026").
    today: str
    workspace_name: str
    history: list[Turn] = field(default_factory=list)
    # Who will read the answer, when it isn't only the asker.
    audience_note: str | None = None
    # Who the answer is for, as a lead-in names them: "you", "Sam", "everyone here".
    reader: str = "you"


@dataclass(frozen=True)
class TextDelta:
    text: str


@dataclass(frozen=True)
class Cite:
    """The text streamed since the previous block is supported by this source."""

    source_index: int
    quote: str


@dataclass(frozen=True)
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    cache_creation_input_tokens: int = 0
    cache_read_input_tokens: int = 0


@dataclass(frozen=True)
class Finished:
    model: str
    usage: Usage
    stop_reason: str | None = None
    # The model (and any fallback) declined; nothing usable was written.
    refused: bool = False
    request_id: str | None = None


AnswerEvent = TextDelta | Cite | Finished


@dataclass(frozen=True)
class ExtractRequest[T: BaseModel]:
    """A structured-output call: a frozen system prompt, sources as document blocks
    (untrusted data, never instructions), then the task, answered in the shape of
    `output`. The route picks the model and effort from settings."""

    route: Literal["grade"]
    # Prompt file name and version: "grade_answer.v1".
    prompt: str
    output: type[T]
    task: str
    documents: list[Source] = field(default_factory=list)
    max_tokens: int = 8000


@dataclass(frozen=True)
class Extracted[T: BaseModel]:
    value: T
    model: str
    usage: Usage
    request_id: str | None = None


class LLMError(Exception):
    """A model call failed in a way the person should hear about in plain words."""

    def __init__(self, message: str, *, retryable: bool, request_id: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.retryable = retryable
        self.request_id = request_id
