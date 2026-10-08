from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select, text, update
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api import tenancy
from muse_api.config import Settings
from muse_api.models import Invitation, User
from tests.factories import SignedIn, create_workspace, sign_in


@pytest.fixture
async def owner(client: AsyncClient) -> SignedIn:
    tom = await sign_in(client, "tom@halcyon.io", "Tom Becker")
    await create_workspace(client, tom, "Halcyon", title="COO")
    return tom


async def invite(
    client: AsyncClient, who: SignedIn, emails: list[str], role: str = "member"
) -> Any:
    response = await client.post(
        "/v1/workspaces/halcyon/invitations",
        json={"emails": emails, "role": role},
        headers=who.headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def outbox(settings: Settings) -> set[Path]:
    return set(Path(settings.mail_outbox_dir).glob("*.eml"))


async def slugs(client: AsyncClient, who: SignedIn) -> dict[str, str]:
    me = (await client.get("/v1/me", headers=who.headers)).json()
    return {w["slug"]: w["role"] for w in me["workspaces"]}


async def test_an_invited_person_joins_when_they_sign_in(
    client: AsyncClient, owner: SignedIn, settings: Settings
) -> None:
    before = outbox(settings)
    result = await invite(client, owner, ["Priya@Halcyon.io"], role="admin")

    assert [i["email"] for i in result["invited"]] == ["priya@halcyon.io"]
    assert result["emails_sent"] == 1
    written = outbox(settings) - before
    assert len(written) == 1
    message = next(iter(written)).read_text()
    assert "Tom Becker invited you to Halcyon on Luno" in message
    assert "http://web.test/signup" in message

    priya = await sign_in(client, "priya@halcyon.io", "Priya Raman")
    assert await slugs(client, priya) == {"halcyon": "admin"}
    # Accepted once: it no longer shows as pending.
    pending = await client.get("/v1/workspaces/halcyon/invitations", headers=owner.headers)
    assert pending.json()["invitations"] == []


async def test_inviting_is_idempotent_and_reports_why(client: AsyncClient, owner: SignedIn) -> None:
    await invite(client, owner, ["dana@halcyon.io"])
    again = await invite(client, owner, ["dana@halcyon.io", "tom@halcyon.io", "leo@halcyon.io"])
    assert [i["email"] for i in again["invited"]] == ["leo@halcyon.io"]
    assert again["already_invited"] == ["dana@halcyon.io"]
    assert again["already_members"] == ["tom@halcyon.io"]


async def test_revoked_invitations_are_never_accepted(client: AsyncClient, owner: SignedIn) -> None:
    result = await invite(client, owner, ["sam@halcyon.io"])
    invitation_id = result["invited"][0]["id"]
    revoked = await client.delete(
        f"/v1/workspaces/halcyon/invitations/{invitation_id}", headers=owner.headers
    )
    assert revoked.status_code == 204
    sam = await sign_in(client, "sam@halcyon.io")
    assert await slugs(client, sam) == {}


async def test_unverified_addresses_cannot_accept(
    client: AsyncClient, owner: SignedIn, session: AsyncSession
) -> None:
    await invite(client, owner, ["kenji@halcyon.io"])
    kenji = await sign_in(client, "kenji@halcyon.io")
    # Pretend the identity provider didn't verify it (dev sign-in always does).
    async with session.begin():
        await session.execute(
            update(User).where(User.email == "kenji@halcyon.io").values(email_verified=False)
        )
    # Signing in doesn't accept anything by itself; /v1/me does, and only for verified addresses.
    assert await slugs(client, kenji) == {}


async def test_people_only_see_invitations_addressed_to_them(
    client: AsyncClient, owner: SignedIn, session: AsyncSession
) -> None:
    await invite(client, owner, ["ravi@halcyon.io", "nadia@halcyon.io"])
    tenancy.bind(session, workspace_id=None, user_id=None)
    tenancy.bind_verified_email(session, "ravi@halcyon.io")
    async with session.begin():
        visible = (await session.execute(select(Invitation.email))).scalars().all()
    assert visible == ["ravi@halcyon.io"]


async def test_invitees_cannot_change_their_invited_role(
    client: AsyncClient, owner: SignedIn, session: AsyncSession
) -> None:
    await invite(client, owner, ["elena@halcyon.io"])
    tenancy.bind(session, workspace_id=None, user_id=None)
    tenancy.bind_verified_email(session, "elena@halcyon.io")
    with pytest.raises(DBAPIError, match="permission denied"):
        async with session.begin():
            await session.execute(text("UPDATE invitations SET role = 'admin'"))


async def test_only_admins_invite_or_change_roles(client: AsyncClient, owner: SignedIn) -> None:
    await invite(client, owner, ["marcus@halcyon.io"])
    marcus = await sign_in(client, "marcus@halcyon.io")
    assert await slugs(client, marcus) == {"halcyon": "member"}

    tried = await client.post(
        "/v1/workspaces/halcyon/invitations",
        json={"emails": ["friend@else.io"]},
        headers=marcus.headers,
    )
    promoted = await client.patch(
        f"/v1/workspaces/halcyon/members/{marcus.user_id}",
        json={"role": "admin"},
        headers=marcus.headers,
    )
    assert tried.status_code == promoted.status_code == 403


async def test_admins_change_roles_but_never_the_owners(
    client: AsyncClient, owner: SignedIn
) -> None:
    await invite(client, owner, ["grace@halcyon.io"])
    grace = await sign_in(client, "grace@halcyon.io", "Grace Liu")
    await slugs(client, grace)

    promoted = await client.patch(
        f"/v1/workspaces/halcyon/members/{grace.user_id}",
        json={"role": "admin"},
        headers=owner.headers,
    )
    assert promoted.status_code == 200
    assert promoted.json()["role"] == "admin"

    demote_owner = await client.patch(
        f"/v1/workspaces/halcyon/members/{owner.user_id}",
        json={"role": "member"},
        headers=grace.headers,
    )
    assert demote_owner.status_code == 400
    make_owner = await client.patch(
        f"/v1/workspaces/halcyon/members/{grace.user_id}",
        json={"role": "owner"},
        headers=owner.headers,
    )
    assert make_owner.status_code == 422
