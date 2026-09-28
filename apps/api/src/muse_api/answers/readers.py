"""Who an answer is for (architecture.md §8.2).

- "dm": the person asking.
- "channel:<principal id>": everyone in a channel the asker belongs to; every source
  must be open to every member.
- A preview: an admin asking as a colleague, to see what that person would get. The
  admin is still a reader, so a preview never shows the admin anything they can't
  open themselves — it can only show less.
"""

import hashlib
import uuid
from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.models import Document, Identity, Principal, PrincipalKind
from muse_api.retrieval.acl import (
    Audience,
    PrincipalSet,
    audience_for_channel,
    audience_of,
    principals_for_identity,
    principals_for_user,
)

TONES = ["sand", "sage", "rose", "slate", "wheat"]


def initials(name: str) -> str:
    parts = [p for p in name.replace("-", " ").split() if p[:1].isalpha()]
    if not parts:
        return (name[:1] or "?").upper()
    return (parts[0][0] + (parts[-1][0] if len(parts) > 1 else "")).upper()


def reader_view(key: str, name: str, company: str | None = None) -> dict[str, Any]:
    tone = TONES[int(hashlib.sha256(key.encode()).hexdigest(), 16) % len(TONES)]
    view: dict[str, Any] = {"id": key, "name": name, "initials": initials(name), "tone": tone}
    if company:
        view["company"] = company
    return view


@dataclass(frozen=True)
class Readers:
    # "dm" or "channel:<principal id>" — stored with the answer.
    key: str
    audience: Audience
    # The signed-in person, whatever the audience.
    asker: PrincipalSet
    asker_view: dict[str, Any]
    views: list[dict[str, Any]]
    label: str
    preview_identity_id: uuid.UUID | None = None
    # What the model is told about who will read the answer.
    note: str | None = None
    # Who the answer is for, in a lead-in: "you", "Sam", "everyone here".
    whom: str = "you"

    @property
    def preview(self) -> bool:
        return self.preview_identity_id is not None

    @property
    def many(self) -> bool:
        return len(self.audience.readers) > 1


def _people(n: int) -> str:
    return "1 person" if n == 1 else f"{n} people"


async def resolve(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    user_name: str,
    audience: str,
    preview_as: uuid.UUID | None,
    is_admin: bool,
) -> Readers:
    """Resolve the readers in the caller's transaction. Refuses what the asker may
    not do: previewing without being an admin, or answering in a channel they
    aren't in."""
    me = await principals_for_user(session, user_id, label=user_name)
    me_view = reader_view(str(user_id), user_name)

    if preview_as is not None:
        if not is_admin:
            raise HTTPException(403, "Only workspace admins can preview answers as someone else.")
        if audience != "dm":
            raise HTTPException(400, "Previews answer privately; ask in a channel as yourself.")
        person = (
            await session.execute(select(Identity).where(Identity.id == preview_as))
        ).scalar_one_or_none()
        if person is None or person.is_bot:
            raise HTTPException(404, "That person isn’t in this workspace’s directory.")
        them = await principals_for_identity(session, person.id, person.display_name)
        view = reader_view(str(person.id), person.display_name, person.company)
        return Readers(
            key="dm",
            audience=audience_of(me, them),
            asker=me,
            asker_view=me_view,
            views=[view],
            label=f"As {person.display_name}",
            preview_identity_id=person.id,
            whom=person.display_name.split(" ")[0],
        )

    if audience == "dm":
        return Readers(
            key="dm",
            audience=audience_of(me),
            asker=me,
            asker_view=me_view,
            views=[me_view],
            label="Just you",
        )

    try:
        channel_id = uuid.UUID(audience.removeprefix("channel:"))
    except ValueError as exc:
        raise HTTPException(400, "That isn’t a channel Luno knows.") from exc
    channel = (
        await session.execute(
            select(Principal).where(
                Principal.id == channel_id, Principal.kind == PrincipalKind.channel
            )
        )
    ).scalar_one_or_none()
    # Only people in a channel can have Luno answer there.
    if channel is None or channel.id not in me.ids:
        raise HTTPException(404, "You aren’t in that channel.")
    group, members = await audience_for_channel(session, channel.id)
    external = sum(m.is_external for m in members)
    label = f"{channel.display_name} · {_people(len(members))}"
    note = (
        f"This answer will be read by {_people(len(members))} in {channel.display_name}"
        + (f", {external} of them from outside the company" if external else "")
        + ". Every document here is open to all of them."
    )
    return Readers(
        key=f"channel:{channel.id}",
        audience=group,
        asker=me,
        asker_view=me_view,
        views=[reader_view(str(m.id), m.display_name, m.company) for m in members],
        label=label,
        note=note,
        whom="everyone here",
    )


async def documents_open_to(session: AsyncSession, audience: Audience) -> int:
    """How many documents every reader can open."""
    return int(
        (
            await session.execute(
                select(func.count())
                .select_from(Document)
                .where(audience.filter(Document.acl), Document.deleted_at.is_(None))
            )
        ).scalar_one()
    )
