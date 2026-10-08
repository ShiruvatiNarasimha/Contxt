"""A small client for Slack's Web API over the process's shared HTTP client (so tests
intercept it with respx, like every other outbound call).

Checked against the official SDK (slack_sdk 3.44): methods are POSTed to
https://slack.com/api/<method>; the response always carries `ok`; `ratelimited` comes
with HTTP 429 and a `Retry-After` header; lists page with `response_metadata.next_cursor`.
Tokens are never logged — only the method and Slack's error code.
"""

from collections.abc import AsyncIterator, Mapping
from typing import Any

import httpx
import structlog

from muse_api.connectors.base import CredentialsRevoked, ProviderError, RateLimited

log = structlog.get_logger(__name__)

API = "https://slack.com/api"
# Slack's error codes for a token that no longer works: the admin must reconnect.
REVOKED = frozenset(
    {
        "invalid_auth",
        "not_authed",
        "account_inactive",
        "token_revoked",
        "token_expired",
        "team_access_not_granted",
        "no_permission",
        "ekm_access_denied",
    }
)
# When Slack gives no Retry-After (or is down), try again after this long.
DEFAULT_RETRY_AFTER = 30.0


class SlackError(ProviderError):
    """Slack answered `ok: false` with an error Luno doesn't treat specially."""

    def __init__(self, method: str, error: str) -> None:
        super().__init__(f"Slack refused to share this ({error}).")
        self.method = method
        self.error = error


def _retry_after(response: httpx.Response) -> float:
    try:
        return max(1.0, float(response.headers.get("Retry-After", DEFAULT_RETRY_AFTER)))
    except ValueError:
        return DEFAULT_RETRY_AFTER


class SlackClient:
    def __init__(self, http: httpx.AsyncClient, token: str | None = None) -> None:
        self._http = http
        self._token = token

    async def call(
        self,
        method: str,
        *,
        form: Mapping[str, Any] | None = None,
        json: Mapping[str, Any] | None = None,
        basic_auth: tuple[str, str] | None = None,
    ) -> dict[str, Any]:
        """Call `method`. Reads send form fields; writes send JSON. Raises
        `RateLimited` (try again later), `CredentialsRevoked` (reconnect) or
        `SlackError`."""
        headers: dict[str, str] = {}
        if self._token:
            headers["Authorization"] = f"Bearer {self._token}"
        body_args: dict[str, Any] = (
            {"json": dict(json)}
            if json is not None
            else {"data": {k: _form_value(v) for k, v in (form or {}).items() if v is not None}}
        )
        if basic_auth is not None:
            body_args["auth"] = basic_auth
        try:
            response = await self._http.post(
                f"{API}/{method}",
                headers=headers,
                timeout=20.0,
                **body_args,
            )
        except httpx.HTTPError as exc:
            log.warning("slack.unreachable", method=method, error=type(exc).__name__)
            raise RateLimited(DEFAULT_RETRY_AFTER) from exc
        if response.status_code == 429:
            log.info("slack.rate_limited", method=method)
            raise RateLimited(_retry_after(response))
        if response.status_code >= 500:
            log.warning("slack.unavailable", method=method, status=response.status_code)
            raise RateLimited(_retry_after(response))
        try:
            body: dict[str, Any] = response.json()
        except ValueError as exc:
            raise SlackError(method, f"http_{response.status_code}") from exc
        if body.get("ok"):
            return body
        error = str(body.get("error") or "unknown_error")
        if error == "ratelimited":
            raise RateLimited(_retry_after(response))
        if error in REVOKED:
            log.warning("slack.revoked", method=method, error=error)
            raise CredentialsRevoked(error)
        log.warning("slack.error", method=method, error=error)
        raise SlackError(method, error)

    async def pages(
        self, method: str, key: str, form: Mapping[str, Any] | None = None
    ) -> AsyncIterator[list[dict[str, Any]]]:
        """Every page of a cursor-paginated list, `key` being the list's field."""
        cursor: str | None = None
        while True:
            body = await self.call(method, form={**(form or {}), "cursor": cursor})
            yield list(body.get(key) or [])
            cursor = (body.get("response_metadata") or {}).get("next_cursor") or None
            if not cursor:
                return


def _form_value(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, list | tuple):
        return ",".join(str(v) for v in value)
    return str(value)
