"""The slice of the WorkOS User Management API that Luno uses.

Shapes verified against the official Node SDK (@workos-inc/node 10.14):
`GET /user_management/authorize` (built as a URL), `POST /user_management/authenticate`
with `grant_type=authorization_code`, and `POST /user_management/sessions/revoke`.
Requests authenticate with `Authorization: Bearer <API key>`.
"""

import base64
import json
from dataclasses import dataclass
from typing import Any, Literal
from urllib.parse import urlencode

import httpx
import structlog

from muse_api.config import Settings

log = structlog.get_logger(__name__)

Provider = Literal["google", "microsoft", "email", "sso"]

_DIRECT = {"google": "GoogleOAuth", "microsoft": "MicrosoftOAuth"}


class WorkOSError(Exception):
    """WorkOS refused or failed. `code` is WorkOS's own error code when it sent one."""

    def __init__(self, message: str, *, status: int | None = None, code: str | None = None):
        super().__init__(message)
        self.status = status
        self.code = code


@dataclass(frozen=True)
class WorkOSUser:
    id: str
    email: str
    email_verified: bool
    first_name: str | None
    last_name: str | None
    avatar_url: str | None

    @property
    def name(self) -> str:
        full = " ".join(p for p in (self.first_name, self.last_name) if p).strip()
        return full or self.email.split("@", 1)[0]


@dataclass(frozen=True)
class Authentication:
    user: WorkOSUser
    session_id: str | None
    method: str | None


class WorkOSClient:
    def __init__(self, settings: Settings, http: httpx.AsyncClient) -> None:
        if not settings.workos_client_id or not settings.workos_api_key:
            raise WorkOSError("WorkOS is not configured.")
        self._client_id = settings.workos_client_id
        self._api_key = settings.workos_api_key.get_secret_value()
        self._base = settings.workos_api_base.rstrip("/")
        self._direct = set(settings.workos_direct_providers)
        self._http = http

    def authorization_url(
        self,
        *,
        provider: Provider,
        redirect_uri: str,
        state: str,
        code_challenge: str,
        login_hint: str | None = None,
        screen_hint: Literal["sign-in", "sign-up"] | None = None,
    ) -> str:
        wire_provider = _DIRECT[provider] if provider in self._direct else "authkit"
        params: dict[str, str] = {
            "client_id": self._client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "provider": wire_provider,
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
        }
        if login_hint:
            params["login_hint"] = login_hint
        # screen_hint is only accepted by the AuthKit page.
        if screen_hint and wire_provider == "authkit":
            params["screen_hint"] = screen_hint
        return f"{self._base}/user_management/authorize?{urlencode(params)}"

    async def authenticate_with_code(
        self, *, code: str, code_verifier: str, user_agent: str | None
    ) -> Authentication:
        body: dict[str, Any] = {
            "grant_type": "authorization_code",
            "client_id": self._client_id,
            "client_secret": self._api_key,
            "code": code,
            "code_verifier": code_verifier,
        }
        if user_agent:
            body["user_agent"] = user_agent[:300]
        data = await self._post("/user_management/authenticate", body)
        user = data.get("user") or {}
        try:
            parsed = WorkOSUser(
                id=str(user["id"]),
                email=str(user["email"]).lower(),
                email_verified=bool(user.get("email_verified")),
                first_name=user.get("first_name"),
                last_name=user.get("last_name"),
                avatar_url=user.get("profile_picture_url"),
            )
        except KeyError as exc:
            raise WorkOSError("WorkOS returned an incomplete user.") from exc
        return Authentication(
            user=parsed,
            session_id=_session_id(data.get("access_token")),
            method=data.get("authentication_method"),
        )

    async def revoke_session(self, session_id: str) -> None:
        try:
            await self._post("/user_management/sessions/revoke", {"session_id": session_id})
        except WorkOSError as exc:
            # Our own session is already gone; a stale WorkOS session only means the
            # next sign-in may skip the password prompt.
            log.warning("workos.revoke_failed", status=exc.status, code=exc.code)

    async def _post(self, path: str, body: dict[str, Any]) -> dict[str, Any]:
        try:
            response = await self._http.post(
                f"{self._base}{path}",
                json=body,
                headers={"Authorization": f"Bearer {self._api_key}"},
                timeout=15.0,
            )
        except httpx.HTTPError as exc:
            raise WorkOSError("Couldn't reach WorkOS.") from exc
        if response.status_code >= 400:
            try:
                payload = response.json()
            except ValueError:
                payload = {}
            code = payload.get("code") or payload.get("error")
            log.warning(
                "workos.request_failed",
                path=path,
                status=response.status_code,
                code=code,
                request_id=response.headers.get("x-request-id"),
            )
            raise WorkOSError(
                payload.get("message") or payload.get("error_description") or "WorkOS refused.",
                status=response.status_code,
                code=code,
            )
        result: dict[str, Any] = response.json()
        return result


def _session_id(access_token: object) -> str | None:
    """Read `sid` from a WorkOS access token we just received from WorkOS over TLS.

    Only used to end the WorkOS session at sign-out; never trusted for access.
    """
    if not isinstance(access_token, str) or access_token.count(".") != 2:
        return None
    payload = access_token.split(".")[1]
    try:
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    except (ValueError, json.JSONDecodeError):
        return None
    sid = claims.get("sid") if isinstance(claims, dict) else None
    return sid if isinstance(sid, str) else None
