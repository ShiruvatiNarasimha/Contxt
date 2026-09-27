from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.models import WaitlistEntry


async def count_entries(session: AsyncSession) -> int:
    return (await session.execute(select(func.count()).select_from(WaitlistEntry))).scalar_one()


async def test_join_stores_normalised_email(client: AsyncClient, session: AsyncSession) -> None:
    response = await client.post(
        "/v1/waitlist",
        json={"email": "  Priya@Example.COM ", "company": "Halcyon", "source": "hero"},
    )

    assert response.status_code == 202
    assert response.json() == {"status": "accepted"}
    entry = (await session.execute(select(WaitlistEntry))).scalar_one()
    assert entry.email == "priya@example.com"
    assert entry.company == "Halcyon"
    assert entry.id.version == 7


async def test_join_is_idempotent_and_does_not_reveal_duplicates(
    client: AsyncClient, session: AsyncSession
) -> None:
    first = await client.post("/v1/waitlist", json={"email": "dana@example.com"})
    second = await client.post("/v1/waitlist", json={"email": "DANA@example.com"})

    assert first.status_code == second.status_code == 202
    assert first.json() == second.json()
    assert await count_entries(session) == 1


async def test_rejects_invalid_email_without_echoing_input(client: AsyncClient) -> None:
    response = await client.post("/v1/waitlist", json={"email": "not-an-email"})

    assert response.status_code == 422
    body = response.json()
    assert body["status"] == 422
    assert body["errors"][0]["loc"] == ["body", "email"]
    assert "not-an-email" not in response.text


async def test_rejects_unknown_fields(client: AsyncClient) -> None:
    response = await client.post("/v1/waitlist", json={"email": "a@example.com", "admin": True})
    assert response.status_code == 422


async def test_rejects_overlong_company(client: AsyncClient) -> None:
    response = await client.post(
        "/v1/waitlist", json={"email": "a@example.com", "company": "x" * 201}
    )
    assert response.status_code == 422
