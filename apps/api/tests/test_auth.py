import json
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
import respx
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.auth.tokens import hash_token
from muse_api.config import ConfigurationError, Settings
from muse_api.main import create_app
from muse_api.models import AuthSession, User
from tests.conftest import build_app
from tests.factories import sign_in

# ── Configuration ────────────────────────────────────────────────────────────


def test_dev_auth_is_refused_in_production() -> None:
    with pytest.raises(ConfigurationError, match="refused"):
        Settings(env="production", auth_mode="dev")


def test_app_refuses_to_start_with_dev_auth_in_production() -> None:
    with pytest.raises(ConfigurationError):
        create_app(Settings(env="production", auth_mode="dev"))


def test_workos_mode_needs_credentials() -> None:
    with pytest.raises(ConfigurationError, match="MUSE_WORKOS_CLIENT_ID"):
        Settings(auth_mode="workos")


# ── Dev sign-in and sessions ─────────────────────────────────────────────────


async def test_dev_sign_in_returns_a_session_that_opens_me(client: AsyncClient) -> None:
    who = await sign_in(client, "Priya@Halcyon.io", "Priya Raman")

    assert who.token.startswith("luno_st_")
    me = await client.get("/v1/me", headers=who.headers)
    assert me.status_code == 200
    assert me.json()["user"] == {
        "id": who.user_id,
        "name": "Priya Raman",
        "email": "priya@halcyon.io",
        "avatar_url": None,
    }
    assert me.json()["workspaces"] == []


async def test_signing_in_again_is_the_same_user(client: AsyncClient) -> None:
    first = await sign_in(client, "dana@halcyon.io", "Dana")
    second = await sign_in(client, "DANA@halcyon.io", "Dana Whitfield")
    assert first.user_id == second.user_id
    assert first.token != second.token


async def test_token_is_stored_only_as_a_hash(client: AsyncClient, session: AsyncSession) -> None:
    who = await sign_in(client, "leo@halcyon.io")
    async with session.begin():
        stored = (await session.execute(select(AuthSession.token_hash))).scalars().all()
    assert stored == [hash_token(who.token)]
    assert who.token.encode() not in stored


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer"},
        {"Authorization": "Bearer not-a-token"},
        {"Authorization": "Bearer luno_st_" + "x" * 43},
        {"Authorization": "Basic dXNlcjpwYXNz"},
    ],
    ids=["missing", "empty", "malformed", "unknown", "wrong-scheme"],
)
async def test_me_without_a_valid_token_is_401_problem(
    client: AsyncClient, headers: dict[str, str]
) -> None:
    response = await client.get("/v1/me", headers=headers)
    assert response.status_code == 401
    assert response.headers["content-type"] == "application/problem+json"
    assert response.headers["www-authenticate"] == "Bearer"


async def test_expired_session_is_401(client: AsyncClient, session: AsyncSession) -> None:
    who = await sign_in(client, "kenji@halcyon.io")
    async with session.begin():
        await session.execute(
            update(AuthSession).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
        )
    response = await client.get("/v1/me", headers=who.headers)
    assert response.status_code == 401


async def test_use_slides_expiry_but_never_past_the_absolute_limit(
    client: AsyncClient, session: AsyncSession, settings: Settings
) -> None:
    who = await sign_in(client, "ravi@halcyon.io")
    soon = datetime.now(UTC) + timedelta(days=1)
    async with session.begin():
        await session.execute(
            update(AuthSession).values(
                last_used_at=datetime.now(UTC) - timedelta(hours=1),
                expires_at=soon,
                absolute_expires_at=soon + timedelta(hours=2),
            )
        )
    assert (await client.get("/v1/me", headers=who.headers)).status_code == 200
    async with session.begin():
        row = (await session.execute(select(AuthSession))).scalar_one()
        await session.refresh(row)
    # Slid forward, but capped by the absolute expiry.
    assert row.expires_at == row.absolute_expires_at


async def test_logout_revokes_the_session(client: AsyncClient) -> None:
    who = await sign_in(client, "sam@halcyon.io")
    out = await client.post("/v1/auth/logout", headers=who.headers)
    assert out.status_code == 204
    assert (await client.get("/v1/me", headers=who.headers)).status_code == 401


async def test_people_can_change_their_name(client: AsyncClient) -> None:
    who = await sign_in(client, "tom@halcyon.io", "tom")
    response = await client.patch("/v1/me", json={"name": "Tom Becker"}, headers=who.headers)
    assert response.status_code == 200
    assert response.json()["name"] == "Tom Becker"
    me = await client.get("/v1/me", headers=who.headers)
    assert me.json()["user"]["name"] == "Tom Becker"


async def test_dev_sign_in_rejects_bad_input_without_echoing_it(client: AsyncClient) -> None:
    response = await client.post("/v1/auth/dev", json={"email": "nope", "name": "X"})
    assert response.status_code == 422
    assert "nope" not in response.text


async def test_auth_config_describes_dev_mode(client: AsyncClient) -> None:
    response = await client.get("/v1/auth/config")
    assert response.json() == {"mode": "dev", "providers": ["google", "microsoft", "email", "sso"]}


# ── WorkOS ───────────────────────────────────────────────────────────────────

WORKOS = "https://api.workos.test"


@pytest.fixture
def workos_settings(settings: Settings) -> Settings:
    return settings.model_copy(
        update={
            "auth_mode": "workos",
            "workos_client_id": "client_123",
            "workos_api_key": SecretStr("sk_test_abc"),
            "workos_api_base": WORKOS,
        }
    )


@pytest.fixture
async def workos_client(
    workos_settings: Settings, session: AsyncSession
) -> AsyncIterator[AsyncClient]:
    app = build_app(workos_settings, session)
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
    ):
        yield client


def _authorize_body(**overrides: object) -> dict[str, object]:
    return {
        "provider": "google",
        "redirect_uri": "http://web.test/auth/callback",
        "state": "s" * 32,
        "code_challenge": "c" * 43,
        **overrides,
    }


async def test_dev_sign_in_is_404_in_workos_mode(workos_client: AsyncClient) -> None:
    response = await workos_client.post("/v1/auth/dev", json={"email": "a@b.co", "name": "A"})
    assert response.status_code == 404


async def test_authorize_builds_a_pkce_url_for_the_provider(workos_client: AsyncClient) -> None:
    response = await workos_client.post("/v1/auth/workos/authorize", json=_authorize_body())
    assert response.status_code == 200
    url = urlparse(response.json()["url"])
    query = {k: v[0] for k, v in parse_qs(url.query).items()}
    assert f"{url.scheme}://{url.netloc}{url.path}" == f"{WORKOS}/user_management/authorize"
    assert query == {
        "client_id": "client_123",
        "redirect_uri": "http://web.test/auth/callback",
        "response_type": "code",
        "provider": "GoogleOAuth",
        "state": "s" * 32,
        "code_challenge": "c" * 43,
        "code_challenge_method": "S256",
    }


async def test_email_goes_through_authkit_with_hints(workos_client: AsyncClient) -> None:
    response = await workos_client.post(
        "/v1/auth/workos/authorize",
        json=_authorize_body(provider="email", login_hint="tom@halcyon.io", screen_hint="sign-up"),
    )
    query = parse_qs(urlparse(response.json()["url"]).query)
    assert query["provider"] == ["authkit"]
    assert query["login_hint"] == ["tom@halcyon.io"]
    assert query["screen_hint"] == ["sign-up"]


@pytest.mark.parametrize(
    "redirect_uri",
    [
        "https://evil.example/auth/callback",
        "http://web.test/auth/callback/../../steal",
        "http://web.test.evil.example/auth/callback",
    ],
)
async def test_authorize_refuses_foreign_redirects(
    workos_client: AsyncClient, redirect_uri: str
) -> None:
    response = await workos_client.post(
        "/v1/auth/workos/authorize", json=_authorize_body(redirect_uri=redirect_uri)
    )
    assert response.status_code == 400


def _access_token(claims: dict[str, object]) -> str:
    import base64

    def seg(obj: dict[str, object]) -> str:
        return base64.urlsafe_b64encode(json.dumps(obj).encode()).rstrip(b"=").decode()

    return f"{seg({'alg': 'RS256'})}.{seg(claims)}.signature"


@respx.mock
async def test_callback_exchanges_the_code_and_creates_a_session(
    workos_client: AsyncClient, session: AsyncSession
) -> None:
    route = respx.post(f"{WORKOS}/user_management/authenticate").mock(
        return_value=httpx.Response(
            200,
            json={
                "user": {
                    "object": "user",
                    "id": "user_01ABC",
                    "email": "Tom@Halcyon.io",
                    "email_verified": True,
                    "first_name": "Tom",
                    "last_name": "Becker",
                    "profile_picture_url": "https://img.example/tom.png",
                },
                "organization_id": None,
                "access_token": _access_token({"sid": "session_01XYZ", "sub": "user_01ABC"}),
                "refresh_token": "rt_unused",
                "authentication_method": "GoogleOAuth",
            },
        )
    )
    response = await workos_client.post(
        "/v1/auth/workos/callback", json={"code": "code_123", "code_verifier": "v" * 43}
    )

    assert response.status_code == 201, response.text
    sent = json.loads(route.calls.last.request.content)
    assert sent == {
        "grant_type": "authorization_code",
        "client_id": "client_123",
        "client_secret": "sk_test_abc",
        "code": "code_123",
        "code_verifier": "v" * 43,
        "user_agent": "python-httpx/" + httpx.__version__,
    }
    assert route.calls.last.request.headers["authorization"] == "Bearer sk_test_abc"
    body = response.json()
    assert body["user"]["email"] == "tom@halcyon.io"
    assert body["user"]["name"] == "Tom Becker"
    async with session.begin():
        user = (await session.execute(select(User))).scalar_one()
        stored = (await session.execute(select(AuthSession))).scalar_one()
    assert user.auth_subject == "workos:user_01ABC"
    assert stored.provider_session_id == "session_01XYZ"
    me = await workos_client.get("/v1/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.status_code == 200


@respx.mock
async def test_callback_turns_workos_errors_into_a_clear_400(workos_client: AsyncClient) -> None:
    respx.post(f"{WORKOS}/user_management/authenticate").mock(
        return_value=httpx.Response(
            403, json={"code": "email_verification_required", "message": "verify"}
        )
    )
    response = await workos_client.post(
        "/v1/auth/workos/callback", json={"code": "code_123", "code_verifier": "v" * 43}
    )
    assert response.status_code == 400
    assert response.json()["detail"] == "Verify your email address, then sign in again."


@respx.mock
async def test_logout_also_ends_the_workos_session(workos_client: AsyncClient) -> None:
    respx.post(f"{WORKOS}/user_management/authenticate").mock(
        return_value=httpx.Response(
            200,
            json={
                "user": {"id": "user_01", "email": "a@halcyon.io", "email_verified": True},
                "access_token": _access_token({"sid": "session_42"}),
                "authentication_method": "Password",
            },
        )
    )
    revoke = respx.post(f"{WORKOS}/user_management/sessions/revoke").mock(
        return_value=httpx.Response(200, json={})
    )
    signed = await workos_client.post(
        "/v1/auth/workos/callback", json={"code": "c", "code_verifier": "v" * 43}
    )
    token = signed.json()["token"]
    out = await workos_client.post("/v1/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert out.status_code == 204
    assert json.loads(revoke.calls.last.request.content) == {"session_id": "session_42"}
