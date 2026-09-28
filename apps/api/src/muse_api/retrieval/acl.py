"""Who may see what, at query time (architecture.md §8.2; CLAUDE.md non-negotiable 1).

The only way to read content (chunks, documents, and everything derived from them)
is with an `Audience`: the readers an answer, a search or a page is for. Each reader
is a `PrincipalSet`; content is usable only if **every** reader can open it:

    visible(row, reader)  = row.acl && reader.principals      (array overlap, GIN-indexed)
    permitted(row)        = for every reader r: visible(row, r)

`PrincipalSet` and `Audience` can only be built by the functions here, which load
principals from the materialized closure. Query functions take an `Audience`
parameter, so a query without permissions doesn't type-check.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field

from sqlalchemy import ColumnElement, and_, false, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from muse_api.models import Identity, Principal, PrincipalClosure, PrincipalKind

# Guards the constructors: only this module holds it.
_SEAL = object()


@dataclass(frozen=True)
class PrincipalSet:
    """Everything one reader "is": their identities, and every group, channel, domain
    and workspace those belong to, transitively."""

    label: str
    ids: frozenset[uuid.UUID]
    user_id: uuid.UUID | None = None
    identity_ids: frozenset[uuid.UUID] = frozenset()
    _seal: object = field(default=None, repr=False, compare=False)

    def __post_init__(self) -> None:
        if self._seal is not _SEAL:
            raise TypeError("Build principal sets with retrieval.acl, never by hand.")

    def can_open(self, acl: Sequence[uuid.UUID]) -> bool:
        return not self.ids.isdisjoint(acl)


@dataclass(frozen=True)
class Audience:
    """The people who will read what a query returns. Content must be open to all."""

    readers: tuple[PrincipalSet, ...]
    _seal: object = field(default=None, repr=False, compare=False)

    def __post_init__(self) -> None:
        if self._seal is not _SEAL:
            raise TypeError("Build audiences with retrieval.acl, never by hand.")
        if not self.readers:
            raise ValueError("An audience has at least one reader.")

    def filter(
        self,
        acl_column: ColumnElement[list[uuid.UUID]] | InstrumentedAttribute[list[uuid.UUID]],
    ) -> ColumnElement[bool]:
        """SQL predicate: every reader can open the row. A reader with no principals
        can open nothing, so the whole audience can open nothing."""
        clauses = []
        for reader in self.readers:
            if not reader.ids:
                return false()
            clauses.append(acl_column.overlap(sorted(reader.ids)))
        return and_(*clauses)

    def permits(self, acl: Sequence[uuid.UUID]) -> bool:
        return all(r.can_open(acl) for r in self.readers)

    def blocked(self, acl: Sequence[uuid.UUID]) -> list[PrincipalSet]:
        return [r for r in self.readers if not r.can_open(acl)]


async def _closure_of(session: AsyncSession, identity_ids: set[uuid.UUID]) -> frozenset[uuid.UUID]:
    if not identity_ids:
        return frozenset()
    rows = await session.execute(
        select(PrincipalClosure.group_id)
        .join(Principal, Principal.id == PrincipalClosure.member_id)
        .where(
            Principal.kind == PrincipalKind.identity,
            Principal.identity_id.in_(identity_ids),
        )
    )
    return frozenset(rows.scalars())


async def principals_for_user(
    session: AsyncSession, user_id: uuid.UUID, label: str = "you"
) -> PrincipalSet:
    """The principals of a Luno user: the closure of every source identity linked
    to them. Someone with no linked identity can open nothing (narrow, never widen)."""
    identity_ids = set(
        (await session.execute(select(Identity.id).where(Identity.user_id == user_id))).scalars()
    )
    return PrincipalSet(
        label=label,
        ids=await _closure_of(session, identity_ids),
        user_id=user_id,
        identity_ids=frozenset(identity_ids),
        _seal=_SEAL,
    )


async def principals_for_identity(
    session: AsyncSession, identity_id: uuid.UUID, label: str
) -> PrincipalSet:
    """The principals of someone in a source system — used for readers who aren't
    Luno users, like a customer in a shared channel. If the identity is linked to a
    user, the user's other identities count too."""
    user_id = (
        await session.execute(select(Identity.user_id).where(Identity.id == identity_id))
    ).scalar_one_or_none()
    if user_id is not None:
        return await principals_for_user(session, user_id, label)
    return PrincipalSet(
        label=label,
        ids=await _closure_of(session, {identity_id}),
        identity_ids=frozenset({identity_id}),
        _seal=_SEAL,
    )


def audience_of(*readers: PrincipalSet) -> Audience:
    """An audience from readers already loaded (deduplicated, order kept)."""
    seen: dict[frozenset[uuid.UUID], PrincipalSet] = {}
    for reader in readers:
        seen.setdefault(reader.ids | reader.identity_ids, reader)
    return Audience(readers=tuple(seen.values()), _seal=_SEAL)


async def audience_for_user(session: AsyncSession, user_id: uuid.UUID) -> Audience:
    """One person reading on their own (web, DM, their MCP client)."""
    return audience_of(await principals_for_user(session, user_id))


async def audience_for_channel(
    session: AsyncSession, channel_principal_id: uuid.UUID
) -> tuple[Audience, list[Identity]]:
    """Everyone in a channel reads the answer, so every one of them must be able to
    open every source (architecture.md §8.2). Returns the audience and its members."""
    members = list(
        (
            await session.execute(
                select(Identity)
                .join(Principal, Principal.identity_id == Identity.id)
                .join(PrincipalClosure, PrincipalClosure.member_id == Principal.id)
                .where(
                    PrincipalClosure.group_id == channel_principal_id,
                    Principal.kind == PrincipalKind.identity,
                    Identity.is_bot.is_(False),
                )
                .order_by(Identity.display_name)
            )
        ).scalars()
    )
    readers = [await principals_for_identity(session, m.id, m.display_name) for m in members]
    if not readers:
        raise ValueError("That channel has no members Luno knows about.")
    return audience_of(*readers), members
