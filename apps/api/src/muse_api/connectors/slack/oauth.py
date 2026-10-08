"""Installing Luno's Slack app into a Slack workspace (OAuth v2, bot token only).

Scopes are the least Luno needs (docs/PLAN.md M5): read the channels the bot is in and
their history, people and their emails (to link them to Luno accounts), mentions and
DMs to the bot, and posting its answers. No user tokens, and never DMs between people.
Checked against slack_sdk 3.44: `oauth.v2.access` takes the code and redirect URI as
form fields with the client id and secret as HTTP basic auth.
"""

from urllib.parse import urlencode

import httpx

from muse_api.config import Settings
from muse_api.connectors.base import CredentialsRevoked, RateLimited
from muse_api.connectors.oauth import Installation, InstallFailed, redirect_uri
from muse_api.connectors.slack.client import SlackClient, SlackError

PROVIDER = "slack"
AUTHORIZE = "https://slack.com/oauth/v2/authorize"
BOT_SCOPES = (
    "app_mentions:read",
    "channels:history",
    "channels:read",
    "chat:write",
    "groups:history",
    "groups:read",
    "im:history",
    "team:read",
    "users:read",
    "users:read.email",
)

# oauth.v2.access errors, in words for the admin who was installing.
_REFUSALS = {
    "invalid_code": "Slack didn’t accept the sign-in code (it may have expired). Try again.",
    "code_already_used": "That Slack approval was already used. Start connecting again.",
    "bad_redirect_uri": (
        "Slack rejected the return address. The Slack app’s redirect URL must be "
        "<web address>/connect/slack/callback."
    ),
    "invalid_client_id": "This deployment’s Slack client id is wrong (MUSE_SLACK_CLIENT_ID).",
    "bad_client_secret": (
        "This deployment’s Slack client secret is wrong (MUSE_SLACK_CLIENT_SECRET)."
    ),
}


class SlackOAuth:
    provider = PROVIDER

    def configured(self, settings: Settings) -> bool:
        return settings.slack_configured

    def authorize_url(self, settings: Settings, state: str) -> str:
        return f"{AUTHORIZE}?" + urlencode(
            {
                "client_id": settings.slack_client_id or "",
                "scope": ",".join(BOT_SCOPES),
                "redirect_uri": redirect_uri(settings, PROVIDER),
                "state": state,
            }
        )

    async def exchange(
        self, http: httpx.AsyncClient, settings: Settings, code: str
    ) -> Installation:
        secret = settings.slack_client_secret
        if not settings.slack_client_id or secret is None:
            raise InstallFailed("Slack isn’t set up on this deployment.")
        try:
            granted = await SlackClient(http).call(
                "oauth.v2.access",
                form={"code": code, "redirect_uri": redirect_uri(settings, PROVIDER)},
                basic_auth=(settings.slack_client_id, secret.get_secret_value()),
            )
            if granted.get("is_enterprise_install"):
                raise InstallFailed(
                    "Luno installs into one Slack workspace at a time, not a whole "
                    "Enterprise Grid organization. Install it from the workspace instead."
                )
            if granted.get("token_type") != "bot" or not granted.get("access_token"):
                raise InstallFailed("Slack didn’t grant a bot token. Try again.")
            if granted.get("refresh_token"):
                raise InstallFailed(
                    "The Slack app has token rotation turned on. Turn it off (as in "
                    "slack/manifest.yaml) and connect again."
                )
            token = str(granted["access_token"])
            # Who the token is: the team's URL (for links) and the bot's own ids (so
            # Luno never reads or answers its own messages).
            me = await SlackClient(http, token).call("auth.test")
        except SlackError as exc:
            raise InstallFailed(
                _REFUSALS.get(exc.error, f"Slack refused the connection ({exc.error}).")
            ) from exc
        except (RateLimited, CredentialsRevoked) as exc:
            raise InstallFailed("Slack didn’t answer in time. Try again in a minute.") from exc
        team = granted.get("team") or {}
        granted_scopes = [s for s in str(granted.get("scope") or "").split(",") if s]
        missing = sorted(set(BOT_SCOPES) - set(granted_scopes))
        if missing:
            raise InstallFailed(
                "The Slack app is missing permissions Luno needs "
                f"({', '.join(missing)}). Update it from slack/manifest.yaml and reinstall."
            )
        return Installation(
            external_account_id=str(team.get("id") or me["team_id"]),
            external_account_name=str(team.get("name") or me.get("team") or "Slack"),
            credentials={"bot_token": token},
            settings={
                "team_id": str(team.get("id") or me["team_id"]),
                "team_url": str(me.get("url") or ""),
                "bot_user_id": str(granted.get("bot_user_id") or me.get("user_id") or ""),
                "bot_id": str(me.get("bot_id") or ""),
                "app_id": str(granted.get("app_id") or ""),
            },
            scopes=granted_scopes,
        )
