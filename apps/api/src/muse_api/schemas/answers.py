"""Asking Luno. The stream's events and the stored answer view use the Ask screen's
field names (camelCase, as `apps/web/src/lib/answers/types.ts` renders them); every
other request and response in the API is snake_case."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from muse_api.schemas.common import Input

Tone = Literal["sand", "sage", "rose", "slate", "wheat"]


class AskIn(Input):
    question: str = Field(min_length=1, max_length=500)
    # Continue this conversation (its earlier answers are context).
    conversation_id: uuid.UUID | None = None
    # "dm" (just the asker) or "channel:<id>" from GET /audiences.
    audience: str = Field(default="dm", max_length=80)
    # Admins: answer as this person from the directory would get it.
    preview_as: uuid.UUID | None = None


class _View(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")


class ReaderOut(_View):
    id: str
    name: str
    initials: str
    tone: Tone
    company: str | None = None


class StepOut(_View):
    label: str
    done: str
    apps: list[str] | None = None
    ms: int


class StepState(_View):
    step: StepOut
    status: Literal["active", "done"]


class KvLine(_View):
    kind: Literal["kv"]
    k: str
    v: str


class CountItem(_View):
    label: str
    n: int


class CountLine(_View):
    kind: Literal["count"]
    items: list[CountItem]
    result: str


class ScoreLine(_View):
    kind: Literal["score"]
    label: str
    app: str
    score: float
    used: bool


class NoteLine(_View):
    kind: Literal["note"]
    text: str
    tone: Literal["muted", "signal", "ok"] | None = None


InspectorLine = Annotated[KvLine | CountLine | ScoreLine | NoteLine, Field(discriminator="kind")]


class StageOut(_View):
    key: Literal["understand", "access", "search", "rank", "write", "act"]
    ms: int
    lines: list[InspectorLine]


class StageState(_View):
    stage: StageOut
    status: Literal["active", "done"]


class SourceCardOut(_View):
    n: int
    id: str
    app: str
    title: str
    location: str
    # Wall clock on the workspace's clock: "2026-09-23T16:02".
    date: str
    author: str
    quote: str
    url: str
    # Who can open it, in words.
    audience: str
    status: str | None = None


class TextRun(_View):
    t: str


class StrongRun(_View):
    strong: str


class CiteRun(_View):
    cite: int


class BlockOut(_View):
    kind: Literal["p", "li"]
    runs: list[TextRun | StrongRun | CiteRun]


class AccessCheckOut(_View):
    title: str
    app: str
    n: int | None = None
    open: list[bool]


class ExcludedOut(_View):
    title: str
    app: str
    why: str


class AccessOut(_View):
    readers: list[ReaderOut]
    checks: list[AccessCheckOut]
    excluded: list[ExcludedOut]


class AnswerMetaOut(_View):
    title: str
    audience: str
    audience_label: str = Field(alias="audienceLabel")
    asker: ReaderOut
    readers: list[ReaderOut]
    preview: bool
    conversation_id: str = Field(alias="conversationId")
    answer_id: str = Field(alias="answerId")


class AnswerDoneOut(_View):
    abstained: bool
    worked_ms: int = Field(alias="workedMs")
    summary: str
    access: AccessOut
    note: str | None = None
    missing: list[str] | None = None


class AnswerViewOut(_View):
    """An answer as the Ask screen shows it — what streamed, stored."""

    meta: AnswerMetaOut | None = None
    steps: list[StepState] = Field(default_factory=list)
    stages: list[StageState | None] = Field(default_factory=list)
    sources: list[SourceCardOut] = Field(default_factory=list)
    blocks: list[BlockOut] = Field(default_factory=list)
    followups: list[str] = Field(default_factory=list)
    done: AnswerDoneOut | None = None
    error: str | None = None


class TurnOut(BaseModel):
    id: uuid.UUID
    question: str
    created_at: datetime
    status: Literal["streaming", "done", "stopped", "error"]
    # None when the answer drew on something you can no longer open.
    view: AnswerViewOut | None
    hidden: bool
    feedback: Literal["up", "down"] | None = None


class ConversationOut(BaseModel):
    id: uuid.UUID
    title: str
    created_at: datetime
    updated_at: datetime
    turns: list[TurnOut]


class ConversationSummaryOut(BaseModel):
    id: uuid.UUID
    title: str
    created_at: datetime
    updated_at: datetime
    questions: int


class ConversationList(BaseModel):
    conversations: list[ConversationSummaryOut]


class FeedbackIn(Input):
    rating: Literal["up", "down"]
    note: str | None = Field(default=None, max_length=1000)


class FeedbackOut(BaseModel):
    rating: Literal["up", "down"]
    note: str | None


class AudienceOut(BaseModel):
    # "dm" or "channel:<id>"; pass as `audience` when asking.
    id: str
    kind: Literal["dm", "channel"]
    # Where the channel lives, for its icon.
    surface: Literal["web", "slack", "teams"]
    label: str
    members: int
    # People from outside the company (shared channels).
    external: int


class PersonOut(BaseModel):
    # A directory identity; pass as `preview_as` when asking (admins).
    id: uuid.UUID
    name: str
    title: str | None
    company: str | None
    initials: str
    tone: Tone


class AudienceList(BaseModel):
    audiences: list[AudienceOut]
    # People an admin can preview answers as (empty for everyone else).
    people: list[PersonOut]


class ShareCheckIn(Input):
    # "channel:<id>" from GET /audiences.
    audience: str = Field(max_length=80)


class ShareCheckOut(BaseModel):
    ok: bool
    # Sources some reader there can't open — a count, never which.
    blocked: int
    readers: int
