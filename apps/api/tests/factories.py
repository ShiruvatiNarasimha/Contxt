"""Small, explicit builders for tests (testing.md §3). No magic, no hidden defaults
that matter: every test says what it needs."""

from dataclasses import dataclass

from httpx import AsyncClient


@dataclass(frozen=True)
class SignedIn:
    token: str
    user_id: str
    email: str

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token}"}


async def sign_in(client: AsyncClient, email: str, name: str | None = None) -> SignedIn:
    response = await client.post(
        "/v1/auth/dev", json={"email": email, "name": name or email.split("@")[0].title()}
    )
    assert response.status_code == 201, response.text
    body = response.json()
    return SignedIn(token=body["token"], user_id=body["user"]["id"], email=body["user"]["email"])


async def create_workspace(
    client: AsyncClient, who: SignedIn, name: str = "Halcyon", **extra: object
) -> dict[str, object]:
    response = await client.post(
        "/v1/workspaces", json={"name": name, **extra}, headers=who.headers
    )
    assert response.status_code == 201, response.text
    body: dict[str, object] = response.json()
    return body
