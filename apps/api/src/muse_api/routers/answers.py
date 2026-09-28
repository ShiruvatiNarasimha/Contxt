import uuid
from typing import Literal

from fastapi import APIRouter, Request, Response, status
from fastapi.responses import StreamingResponse

from muse_api import sse
from muse_api.answers import engine
from muse_api.answers.readers import reader_view
from muse_api.auth.deps import CurrentUser, CurrentWorkspace
from muse_api.deps import SessionDep
from muse_api.models import FeedbackRating
from muse_api.schemas.answers import (
    AnswerViewOut,
    AskIn,
    AudienceList,
    AudienceOut,
    ConversationList,
    ConversationOut,
    ConversationSummaryOut,
    FeedbackIn,
    FeedbackOut,
    PersonOut,
    ShareCheckIn,
    ShareCheckOut,
    TurnOut,
)
from muse_api.services import conversations

router = APIRouter(prefix="/v1/workspaces/{slug}", tags=["answers"])


def surface_of(provider: str, source: str | None) -> Literal["web", "slack", "teams"]:
    """Where a channel lives. The sample company says so in the channel's source."""
    hint = f"{provider} {source or ''}".lower()
    if "teams" in hint or "microsoft" in hint:
        return "teams"
    return "slack" if "slack" in hint or provider == "sample" else "web"


@router.post(
    "/ask",
    response_class=StreamingResponse,
    responses={
        200: {
            "description": (
                "text/event-stream of answer events: meta, step, stage, sources, block, "
                "delta, done, error (see AnswerViewOut for their shapes)."
            ),
            "content": {"text/event-stream": {"schema": {"type": "string"}}},
        }
    },
)
async def ask(
    data: AskIn,
    access: CurrentWorkspace,
    auth: CurrentUser,
    request: Request,
    session: SessionDep,
) -> StreamingResponse:
    """Ask Luno. The answer streams as server-sent events, drawn only from what every
    reader can open, with citations. Validation problems are ordinary JSON errors,
    before the stream starts; problems while answering are `error` events."""
    prepared = await engine.prepare(
        session,
        access,
        user_id=auth.user_id,
        user_name=auth.name,
        question=data.question,
        conversation_id=data.conversation_id,
        audience=data.audience,
        preview_as=data.preview_as,
    )
    events = engine.run(session, request.app.state.runtime, access, prepared)
    return StreamingResponse(
        sse.stream(events),
        media_type="text/event-stream",
        headers={"cache-control": "no-cache, no-transform", "x-accel-buffering": "no"},
    )


@router.get("/conversations")
async def list_conversations(
    access: CurrentWorkspace, auth: CurrentUser, session: SessionDep
) -> ConversationList:
    rows = await conversations.list_for_user(session, auth.user_id)
    return ConversationList(
        conversations=[
            ConversationSummaryOut(
                id=c.id,
                title=c.title,
                created_at=c.created_at,
                updated_at=c.updated_at,
                questions=n,
            )
            for c, n in rows
        ]
    )


@router.get("/conversations/{conversation_id}", response_model_exclude_none=True)
async def get_conversation(
    conversation_id: uuid.UUID, access: CurrentWorkspace, auth: CurrentUser, session: SessionDep
) -> ConversationOut:
    conversation, turns = await conversations.get(session, auth.user_id, conversation_id)
    return ConversationOut(
        id=conversation.id,
        title=conversation.title,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        turns=[
            TurnOut(
                id=t.answer.id,
                question=t.answer.question,
                created_at=t.answer.created_at,
                status=t.answer.status.value,
                view=None if t.hidden else AnswerViewOut.model_validate(t.answer.view),
                hidden=t.hidden,
                feedback=t.feedback.value if t.feedback else None,
            )
            for t in turns
        ],
    )


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    conversation_id: uuid.UUID, access: CurrentWorkspace, auth: CurrentUser, session: SessionDep
) -> Response:
    await conversations.remove(session, auth.user_id, conversation_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/answers/{answer_id}/feedback")
async def rate_answer(
    answer_id: uuid.UUID,
    data: FeedbackIn,
    access: CurrentWorkspace,
    auth: CurrentUser,
    session: SessionDep,
) -> FeedbackOut:
    await conversations.rate(
        session,
        workspace_id=access.workspace.id,
        user_id=auth.user_id,
        answer_id=answer_id,
        rating=FeedbackRating(data.rating),
        note=data.note,
    )
    return FeedbackOut(rating=data.rating, note=data.note)


@router.post("/answers/{answer_id}/share-check")
async def share_check(
    answer_id: uuid.UUID,
    data: ShareCheckIn,
    access: CurrentWorkspace,
    auth: CurrentUser,
    session: SessionDep,
) -> ShareCheckOut:
    """Before an answer is shown somewhere new: is every source open to everyone
    there? Counts only."""
    check = await conversations.share_check(
        session,
        user_id=auth.user_id,
        user_name=auth.name,
        answer_id=answer_id,
        audience=data.audience,
        is_admin=access.is_admin,
    )
    return ShareCheckOut(ok=check.ok, blocked=check.blocked, readers=check.readers)


@router.get("/audiences")
async def list_audiences(
    access: CurrentWorkspace, auth: CurrentUser, session: SessionDep
) -> AudienceList:
    """Who an answer can be for: just you, or a channel you're in (every source must
    then be open to all of its members). Admins also get people to preview as."""
    channels = await conversations.channels_for(session, auth.user_id)
    people = (
        await conversations.people_for_preview(session, auth.user_id) if access.is_admin else []
    )
    return AudienceList(
        audiences=[
            AudienceOut(id="dm", kind="dm", surface="web", label="Just you", members=1, external=0),
            *[
                AudienceOut(
                    id=f"channel:{c.principal.id}",
                    kind="channel",
                    surface=surface_of(c.principal.provider, c.principal.source),
                    label=c.principal.display_name,
                    members=c.members,
                    external=c.external,
                )
                for c in channels
            ],
        ],
        people=[
            PersonOut(
                id=p.id,
                name=p.display_name,
                title=p.title,
                company=p.company,
                initials=reader_view(str(p.id), p.display_name)["initials"],
                tone=reader_view(str(p.id), p.display_name)["tone"],
            )
            for p in people
        ],
    )
