"""Installing a real tool over OAuth: where to send the admin, and what to keep from
the provider's answer. One implementation per provider; services/oauth.py runs the
flow (state, secrets, the connection) the same way for all of them."""

from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from muse_api.config import Settings


@dataclass(frozen=True)
class Installation:
    """What a provider granted."""

    # The provider's account the tool was installed into (a Slack team), and its name.
    external_account_id: str
    external_account_name: str
    # Tokens: encrypted at rest, decrypted only inside the worker that uses them.
    credentials: dict[str, Any]
    # Non-secret ids the connector needs (the team's URL, the bot's user id).
    settings: dict[str, Any]
    scopes: list[str]


class InstallFailed(Exception):
    """The provider refused, or answered something Luno can't use. The message is for
    the admin who tried."""


class OAuthProvider(Protocol):
    provider: str

    def configured(self, settings: Settings) -> bool: ...

    def authorize_url(self, settings: Settings, state: str) -> str: ...

    async def exchange(
        self, http: httpx.AsyncClient, settings: Settings, code: str
    ) -> Installation: ...


def redirect_uri(settings: Settings, provider: str) -> str:
    """Where the provider sends the admin back: the web app, which hands the code to
    the API with the admin's session. Register it in the provider's app settings."""
    return f"{settings.web_url.rstrip('/')}/connect/{provider}/callback"
