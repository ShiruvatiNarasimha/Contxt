"""Conversations with Luno: questions, the answers written for them, the passages each
answer drew on, feedback, and what every model call cost (architecture.md §6.5).

An answer is derived data: it stays readable only while its reader can still open
every source it used (CLAUDE.md non-negotiable 2) — `answer_sources` records them,
and reads re-check them. Conversations, answers, sources and feedback are private to
the person who asked (a RESTRICTIVE row-level policy on `app.user_id`).
"""

import uuid
from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any

import sqlalchemy as sa
from sqlalchemy import ForeignKey, Index, Numeric, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from muse_api.ids import uuid7
from muse_api.models.base import Base, TimestampMixin, pg_enum, tenant_table


class AnswerStatus(StrEnum):
    streaming = "streaming"
    done = "done"
    stopped = "stopped"
    error = "error"


class FeedbackRating(StrEnum):
    up = "up"
    down = "down"


class Conversation(TimestampMixin, Base):
    __tablename__ = tenant_table("conversations")
    __table_args__ = (
        Index("ix_conversations_workspace_user_updated", "workspace_id", "user_id", "updated_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(200))


class Answer(TimestampMixin, Base):
    """One question and what Luno answered, as the reader saw it."""

    __tablename__ = tenant_table("answers")
    __table_args__ = (
        UniqueConstraint("conversation_id", "ordinal", name="uq_answers_conversation_ordinal"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    ordinal: Mapped[int]
    question: Mapped[str] = mapped_column(Text)
    # Who it was written for: "dm" (the asker) or "channel:<principal id>", and the
    # directory identity an admin previewed as, if any.
    audience: Mapped[str] = mapped_column(String(80))
    preview_identity_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("identities.id", ondelete="SET NULL")
    )
    status: Mapped[AnswerStatus] = mapped_column(pg_enum(AnswerStatus, "answer_status"))
    abstained: Mapped[bool] = mapped_column(server_default=sa.false())
    # The answer as text (for follow-up context), and as the screen shows it.
    text: Mapped[str] = mapped_column(Text, server_default="")
    view: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=sa.text("'{}'::jsonb"))
    # Candidate passages and scores (ids only, never text), for debugging and evals.
    trace: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=sa.text("'{}'::jsonb"))
    model: Mapped[str | None] = mapped_column(String(80))
    prompt_version: Mapped[str | None] = mapped_column(String(40))
    stop_reason: Mapped[str | None] = mapped_column(String(40))
    error: Mapped[str | None] = mapped_column(String(500))
    ttft_ms: Mapped[int | None]
    total_ms: Mapped[int | None]
    input_tokens: Mapped[int] = mapped_column(server_default=sa.text("0"))
    output_tokens: Mapped[int] = mapped_column(server_default=sa.text("0"))
    cost_usd: Mapped[Decimal] = mapped_column(Numeric(12, 6), server_default=sa.text("0"))


class AnswerSource(Base):
    """A passage an answer drew on. `document_id` goes NULL when the document is
    purged — and an answer with a missing source is no longer shown."""

    __tablename__ = tenant_table("answer_sources")
    __table_args__ = (UniqueConstraint("answer_id", "n", name="uq_answer_sources_answer_n"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    answer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("answers.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # The number the answer's markers use (1-based).
    n: Mapped[int]
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("documents.id", ondelete="SET NULL"), index=True
    )
    # Passages are rebuilt when a document changes, so this is informational.
    chunk_id: Mapped[uuid.UUID | None]
    cited: Mapped[bool] = mapped_column(server_default=sa.false())
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class AnswerFeedback(TimestampMixin, Base):
    __tablename__ = tenant_table("answer_feedback")
    __table_args__ = (
        UniqueConstraint("answer_id", "user_id", name="uq_answer_feedback_answer_user"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    answer_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("answers.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    rating: Mapped[FeedbackRating] = mapped_column(pg_enum(FeedbackRating, "feedback_rating"))
    note: Mapped[str | None] = mapped_column(String(1000))


class UsageEvent(Base):
    """One model call: tokens and cost (docs/llm.md §3). Never prompt text."""

    __tablename__ = tenant_table("usage_events")
    __table_args__ = (Index("ix_usage_events_workspace_created", "workspace_id", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    route: Mapped[str] = mapped_column(String(40))
    model: Mapped[str] = mapped_column(String(80))
    input_tokens: Mapped[int] = mapped_column(server_default=sa.text("0"))
    output_tokens: Mapped[int] = mapped_column(server_default=sa.text("0"))
    cache_creation_input_tokens: Mapped[int] = mapped_column(server_default=sa.text("0"))
    cache_read_input_tokens: Mapped[int] = mapped_column(server_default=sa.text("0"))
    cost_usd: Mapped[Decimal] = mapped_column(Numeric(12, 6), server_default=sa.text("0"))
    request_id: Mapped[str | None] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
