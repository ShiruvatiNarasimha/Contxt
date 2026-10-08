"""Who can open a document, in words ("#launch-atlas · 18 people", "Only you"), from
its ACL. Names and counts only — this never widens what anyone can see; it labels
rows the caller already got through an `Audience`."""

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.models import Principal, PrincipalClosure, PrincipalKind

_BREADTH = {
    PrincipalKind.workspace: 0,
    PrincipalKind.domain: 1,
    PrincipalKind.channel: 2,
    PrincipalKind.group: 2,
    PrincipalKind.identity: 3,
}


@dataclass(frozen=True)
class Label:
    kind: PrincipalKind
    name: str
    members: int
    identity_id: uuid.UUID | None


async def labels(session: AsyncSession, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, Label]:
    """Principal names and member counts, in the caller's transaction."""
    wanted = set(ids)
    if not wanted:
        return {}
    member = Principal.__table__.alias("member")
    counts = dict(
        (
            await session.execute(
                select(PrincipalClosure.group_id, func.count())
                .join(member, member.c.id == PrincipalClosure.member_id)
                .where(
                    PrincipalClosure.group_id.in_(wanted),
                    member.c.kind == PrincipalKind.identity,
                )
                .group_by(PrincipalClosure.group_id)
            )
        ).all()
    )
    rows = await session.execute(
        select(Principal.id, Principal.kind, Principal.display_name, Principal.identity_id).where(
            Principal.id.in_(wanted)
        )
    )
    return {
        pid: Label(kind=kind, name=name, members=int(counts.get(pid, 0)), identity_id=identity)
        for pid, kind, name, identity in rows
    }


def _people(n: int) -> str:
    return "1 person" if n == 1 else f"{n} people"


def describe(
    acl: Sequence[uuid.UUID],
    known: dict[uuid.UUID, Label],
    *,
    viewer_identities: frozenset[uuid.UUID] = frozenset(),
) -> str:
    """The broadest ways in first: "Everyone at Halcyon", "#deal-acme · 3 people",
    "Only you", "Priya Raman and 2 others"."""
    parts = sorted(
        (known[p] for p in acl if p in known), key=lambda lb: (_BREADTH[lb.kind], -lb.members)
    )
    groups = [lb for lb in parts if lb.kind != PrincipalKind.identity]
    people = [lb for lb in parts if lb.kind == PrincipalKind.identity]
    words: list[str] = []
    for lb in groups:
        if lb.kind in (PrincipalKind.workspace, PrincipalKind.domain):
            words.append(lb.name)
        else:
            words.append(f"{lb.name} · {_people(lb.members)}")
    if people:
        if not groups and all(p.identity_id in viewer_identities for p in people):
            words.append("Only you")
        elif len(people) <= 2:
            words.append(" and ".join(p.name for p in people))
        else:
            words.append(f"{people[0].name} and {len(people) - 1} others")
    if not words:
        return "Restricted"
    if len(words) > 2:
        return f"{words[0]}, {words[1]} and {len(words) - 2} more"
    return ", ".join(words)
