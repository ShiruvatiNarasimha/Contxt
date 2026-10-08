"""Conversations with Luno: listing, reading back, deleting, feedback, and who an
answer can be addressed to. Conversations are private to the person who asked (row-
level security enforces it too). An answer stays readable only while its reader can
still open every source it used (CLAUDE.md non-negotiable 2).
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.answers.readers import resolve as resolve_readers
from muse_api.models import (
    Answer,
    AnswerFeedback,
    AnswerSource,
    AnswerStatus,
    Conversation,
    Document,
    FeedbackRating,
    Identity,
    Principal,
    PrincipalClosure,
    PrincipalKind,
)
from muse_api.retrieval.acl import audience_of, principals_for_user

# An answer still "streaming" this long after it started lost its stream.
STALE_AFTER = timedelta(minutes=10)


@dataclass(frozen=True)
class Turn:
    answer: Answer
    hidden: bool
    feedback: FeedbackRating | None


async def list_for_user(
    session: AsyncSession, user_id: uuid.UUID, limit: int = 50
) -> list[tuple[Conversation, int]]:
    async with session.begin():
        rows = await session.execute(
            select(Conversation, func.count(Answer.id))
            .outerjoin(Answer, Answer.conversation_id == Conversation.id)
            .where(Conversation.user_id == user_id)
            .group_by(Conversation.id)
            .order_by(Conversation.updated_at.desc())
            .limit(limit)
        )
        return [(c, int(n)) for c, n in rows.all()]


async def get(
    session: AsyncSession, user_id: uuid.UUID, conversation_id: uuid.UUID
) -> tuple[Conversation, list[Turn]]:
    async with session.begin():
        conversation = await session.get(Conversation, conversation_id)
        if conversation is None or conversation.user_id != user_id:
            raise HTTPException(404, "That conversation doesn’t exist.")
        answers = list(
            (
                await session.execute(
                    select(Answer)
                    .where(Answer.conversation_id == conversation.id)
                    .order_by(Answer.ordinal)
                )
            ).scalars()
        )
        me = audience_of(await principals_for_user(session, user_id))
        ids = [a.id for a in answers]
        hidden = (
            set(
                (
                    await session.execute(
                        select(AnswerSource.answer_id)
                        .outerjoin(Document, Document.id == AnswerSource.document_id)
                        .where(
                            AnswerSource.answer_id.in_(ids),
                            Document.id.is_(None)
                            | Document.deleted_at.is_not(None)
                            | ~me.filter(Document.acl),
                        )
                    )
                ).scalars()
            )
            if ids
            else set()
        )
        feedback = dict(
            (
                await session.execute(
                    select(AnswerFeedback.answer_id, AnswerFeedback.rating).where(
                        AnswerFeedback.answer_id.in_(ids), AnswerFeedback.user_id == user_id
                    )
                )
            ).all()
        )
    stale = datetime.now(UTC) - STALE_AFTER
    for a in answers:
        if a.status == AnswerStatus.streaming and a.created_at < stale:
            a.status = AnswerStatus.stopped
    return conversation, [Turn(a, a.id in hidden, feedback.get(a.id)) for a in answers]


async def remove(session: AsyncSession, user_id: uuid.UUID, conversation_id: uuid.UUID) -> None:
    """Delete a conversation and everything derived in it (answers, their sources and
    feedback go with it)."""
    async with session.begin():
        removed = (
            await session.execute(
                delete(Conversation)
                .where(Conversation.id == conversation_id, Conversation.user_id == user_id)
                .returning(Conversation.id)
            )
        ).scalar_one_or_none()
    if removed is None:
        raise HTTPException(404, "That conversation doesn’t exist.")


async def rate(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    user_id: uuid.UUID,
    answer_id: uuid.UUID,
    rating: FeedbackRating,
    note: str | None,
) -> None:
    async with session.begin():
        answer = await session.get(Answer, answer_id)
        if answer is None or answer.user_id != user_id:
            raise HTTPException(404, "That answer doesn’t exist.")
        stmt = insert(AnswerFeedback).values(
            workspace_id=workspace_id,
            answer_id=answer_id,
            user_id=user_id,
            rating=rating,
            note=note,
        )
        await session.execute(
            stmt.on_conflict_do_update(
                constraint="uq_answer_feedback_answer_user",
                set_={"rating": stmt.excluded.rating, "note": stmt.excluded.note},
            )
        )


@dataclass(frozen=True)
class ChannelChoice:
    principal: Principal
    members: int
    external: int


async def channels_for(session: AsyncSession, user_id: uuid.UUID) -> list[ChannelChoice]:
    """Channels the person belongs to (where Luno can answer for everyone in them)."""
    async with session.begin():
        me = await principals_for_user(session, user_id)
        if not me.ids:
            return []
        member = Principal.__table__.alias("member")
        rows = await session.execute(
            select(
                Principal,
                func.count(Identity.id),
                func.count(Identity.id).filter(Identity.is_external.is_(True)),
            )
            .join(PrincipalClosure, PrincipalClosure.group_id == Principal.id)
            .join(member, member.c.id == PrincipalClosure.member_id)
            .join(Identity, Identity.id == member.c.identity_id)
            .where(
                Principal.kind == PrincipalKind.channel,
                Principal.id.in_(sorted(me.ids)),
                member.c.kind == PrincipalKind.identity,
                Identity.is_bot.is_(False),
            )
            .group_by(Principal.id)
            .order_by(Principal.display_name)
        )
        return [ChannelChoice(p, int(n), int(ext)) for p, n, ext in rows.all()]


async def people_for_preview(session: AsyncSession, user_id: uuid.UUID) -> list[Identity]:
    """Directory people an admin can preview answers as (not bots, not themselves)."""
    async with session.begin():
        return list(
            (
                await session.execute(
                    select(Identity)
                    .where(
                        Identity.is_bot.is_(False),
                        Identity.user_id.is_distinct_from(user_id),
                    )
                    .order_by(Identity.is_external, Identity.display_name)
                    .limit(200)
                )
            ).scalars()
        )


@dataclass(frozen=True)
class ShareCheck:
    ok: bool
    # How many of the answer's sources some reader there can't open (never which).
    blocked: int
    readers: int


async def share_check(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    user_name: str,
    answer_id: uuid.UUID,
    audience: str,
    is_admin: bool,
) -> ShareCheck:
    """Could this answer be shown to everyone in `audience`? Only if every source it
    drew on is open to all of them (the audience rule applies to new readers too).
    Counts only: nothing about which source or which person is the obstacle."""
    async with session.begin():
        answer = await session.get(Answer, answer_id)
        if answer is None or answer.user_id != user_id:
            raise HTTPException(404, "That answer doesn’t exist.")
        readers = await resolve_readers(
            session,
            user_id=user_id,
            user_name=user_name,
            audience=audience,
            preview_as=None,
            is_admin=is_admin,
        )
        blocked = (
            await session.execute(
                select(func.count())
                .select_from(AnswerSource)
                .outerjoin(Document, Document.id == AnswerSource.document_id)
                .where(
                    AnswerSource.answer_id == answer_id,
                    Document.id.is_(None)
                    | Document.deleted_at.is_not(None)
                    | ~readers.audience.filter(Document.acl),
                )
            )
        ).scalar_one()
    return ShareCheck(ok=blocked == 0, blocked=int(blocked), readers=len(readers.views))
