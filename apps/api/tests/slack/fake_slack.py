"""A Slack workspace in memory, answering the Web API the way Slack does (response
shapes as in Slack's method reference and slack_sdk 3.44), served through respx. Tests
change it as they go: post a message, remove the bot from a channel, rate-limit a
method once, revoke the token.

Acme's workspace: Alice (who installs Luno), Bob and Cara; Victor from a partner
company (Slack Connect); Luno's bot. Channels: #general (public, everyone), #leads
(private: Alice and the bot) and #random (the bot was never invited).
"""

import base64
import json
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import parse_qsl

import httpx
import respx

from muse_api.connectors.slack.oauth import BOT_SCOPES

API = "https://slack.com/api"
TEAM = "T0ACME"
BOT_USER = "U0LUNO"
BOT_ID = "B0LUNO"
TOKEN = "xoxb-acme-bot-token"
CODE = "code-from-slack"
CLIENT_ID = "123.456"
CLIENT_SECRET = "slack-client-secret"
SIGNING_SECRET = "slack-signing-secret"

ROOT = "1790000000.000100"


def _users() -> list[dict[str, Any]]:
    def user(uid: str, name: str, email: str | None, **extra: Any) -> dict[str, Any]:
        profile = {"real_name": name, "display_name": name.split()[0]}
        if email:
            profile["email"] = email
        return {"id": uid, "team_id": TEAM, "name": name.lower(), "profile": profile, **extra}

    return [
        user("U0ALICE", "Alice Adams", "alice@acmecorp.io"),
        user("U0BOB", "Bob Brown", "bob@acmecorp.io"),
        user("U0CARA", "Cara Chen", "cara@acmecorp.io"),
        user(
            "U0VIC", "Victor Vendor", "victor@partnerco.io", team_id="T0PARTNER", is_stranger=True
        ),
        user(BOT_USER, "Luno", None, is_bot=True),
    ]


def _channels() -> dict[str, dict[str, Any]]:
    return {
        "C0GENERAL": {
            "id": "C0GENERAL",
            "name": "general",
            "is_private": False,
            "is_member": True,
            "members": ["U0ALICE", "U0BOB", "U0CARA", BOT_USER],
        },
        "C0LEADS": {
            "id": "C0LEADS",
            "name": "leads",
            "is_private": True,
            "is_member": True,
            "members": ["U0ALICE", BOT_USER],
        },
        "C0RANDOM": {
            "id": "C0RANDOM",
            "name": "random",
            "is_private": False,
            "is_member": False,
            "members": ["U0ALICE", "U0BOB"],
        },
    }


def _messages() -> dict[str, list[dict[str, Any]]]:
    return {
        "C0GENERAL": [
            {
                "ts": ROOT,
                "thread_ts": ROOT,
                "user": "U0ALICE",
                "text": "Should we move the Atlas launch to Oct 14?",
            },
            {
                "ts": "1790000100.000200",
                "thread_ts": ROOT,
                "user": "U0BOB",
                "text": "Yes &amp; soon: the load test failed at 2k rps.",
            },
            {
                "ts": "1790000200.000300",
                "thread_ts": ROOT,
                "user": BOT_USER,
                "bot_id": BOT_ID,
                "text": "Here is what I found.",
            },
            {
                "ts": "1790000300.000400",
                "user": "U0CARA",
                "text": "<@U0ALICE> the customer note is ready: <https://docs.acme.test/note|draft>",
            },
            {
                "ts": "1790000400.000500",
                "user": "U0CARA",
                "subtype": "channel_join",
                "text": "<@U0CARA> has joined the channel",
            },
            {
                "ts": "1790000500.000600",
                "bot_id": "B0GITHUB",
                "subtype": "bot_message",
                "text": "PR #12 merged",
            },
        ],
        "C0LEADS": [
            {
                "ts": "1790000600.000700",
                "user": "U0ALICE",
                "text": "The Q4 budget is 2.1M: keep it in this channel.",
            },
        ],
        "C0RANDOM": [{"ts": "1790000700.000800", "user": "U0BOB", "text": "Lunch?"}],
    }


@dataclass
class FakeSlack:
    users: list[dict[str, Any]] = field(default_factory=_users)
    channels: dict[str, dict[str, Any]] = field(default_factory=_channels)
    messages: dict[str, list[dict[str, Any]]] = field(default_factory=_messages)
    # method → Retry-After seconds: the next call to it is rate limited, once.
    limited: dict[str, int] = field(default_factory=dict)
    # (method, channel or "") → Slack error code, every time until removed.
    failing: dict[tuple[str, str], str] = field(default_factory=dict)
    revoked: bool = False
    scopes: str = ",".join(BOT_SCOPES)
    oauth_error: str | None = None
    team_id: str = TEAM
    calls: list[tuple[str, dict[str, Any]]] = field(default_factory=list)
    posted: list[dict[str, Any]] = field(default_factory=list)

    def mock(self, router: respx.MockRouter) -> None:
        router.post(url__startswith=f"{API}/").mock(side_effect=self.handle)

    def calls_to(self, method: str) -> list[dict[str, Any]]:
        return [args for m, args in self.calls if m == method]

    # ── The API ───────────────────────────────────────────────────────────────

    def handle(self, request: httpx.Request) -> httpx.Response:
        method = request.url.path.rsplit("/", 1)[-1]
        if request.headers.get("content-type", "").startswith("application/json"):
            args: dict[str, Any] = json.loads(request.content or b"{}")
        else:
            args = dict(parse_qsl(request.content.decode()))
        self.calls.append((method, args))
        if method in self.limited:
            retry = self.limited.pop(method)
            return httpx.Response(
                429, headers={"Retry-After": str(retry)}, json={"ok": False, "error": "ratelimited"}
            )
        if method == "oauth.v2.access":
            return self._oauth(request, args)
        failure = self.failing.get((method, str(args.get("channel") or "")))
        if failure:
            return httpx.Response(200, json={"ok": False, "error": failure})
        if self.revoked or request.headers.get("authorization") != f"Bearer {TOKEN}":
            return httpx.Response(200, json={"ok": False, "error": "invalid_auth"})
        handler = getattr(self, "_" + method.replace(".", "_"), None)
        if handler is None:
            return httpx.Response(200, json={"ok": False, "error": "unknown_method"})
        body: dict[str, Any] = handler(args)
        return httpx.Response(200, json=body)

    def _oauth(self, request: httpx.Request, args: dict[str, Any]) -> httpx.Response:
        expected = base64.b64encode(f"{CLIENT_ID}:{CLIENT_SECRET}".encode()).decode()
        if request.headers.get("authorization") != f"Basic {expected}":
            return httpx.Response(200, json={"ok": False, "error": "invalid_client_id"})
        if self.oauth_error or args.get("code") != CODE:
            return httpx.Response(
                200, json={"ok": False, "error": self.oauth_error or "invalid_code"}
            )
        return httpx.Response(
            200,
            json={
                "ok": True,
                "access_token": TOKEN,
                "token_type": "bot",
                "scope": self.scopes,
                "bot_user_id": BOT_USER,
                "app_id": "A0LUNO",
                "team": {"name": "Acme", "id": self.team_id},
                "enterprise": None,
                "authed_user": {"id": "U0ALICE"},
                "is_enterprise_install": False,
            },
        )

    @staticmethod
    def _page(items: list[Any], args: dict[str, Any], default: int = 100) -> tuple[list[Any], str]:
        start = int(args.get("cursor") or 0)
        limit = int(args.get("limit") or default)
        end = start + limit
        return items[start:end], (str(end) if end < len(items) else "")

    def _auth_test(self, args: dict[str, Any]) -> dict[str, Any]:
        return {
            "ok": True,
            "url": "https://acme.slack.com/",
            "team": "Acme",
            "user": "luno",
            "team_id": self.team_id,
            "user_id": BOT_USER,
            "bot_id": BOT_ID,
        }

    def _users_list(self, args: dict[str, Any]) -> dict[str, Any]:
        page, cursor = self._page(self.users, args)
        return {"ok": True, "members": page, "response_metadata": {"next_cursor": cursor}}

    def _conversation(self, channel: dict[str, Any]) -> dict[str, Any]:
        visible = {k: v for k, v in channel.items() if k != "members"}
        return {**visible, "num_members": len(channel["members"])}

    def _conversations_list(self, args: dict[str, Any]) -> dict[str, Any]:
        types = str(args.get("types") or "public_channel").split(",")
        skip_archived = args.get("exclude_archived") == "true"
        chosen = [
            self._conversation(c)
            for c in self.channels.values()
            if ("private_channel" if c["is_private"] else "public_channel") in types
            # Private channels are listed only to their members.
            and (not c["is_private"] or c["is_member"])
            and not (skip_archived and c.get("is_archived"))
        ]
        page, cursor = self._page(chosen, args)
        return {"ok": True, "channels": page, "response_metadata": {"next_cursor": cursor}}

    def _channel(self, args: dict[str, Any]) -> dict[str, Any] | None:
        channel = self.channels.get(str(args.get("channel")))
        if channel is None or (channel["is_private"] and not channel["is_member"]):
            return None
        return channel

    def _conversations_info(self, args: dict[str, Any]) -> dict[str, Any]:
        channel = self._channel(args)
        if channel is None:
            return {"ok": False, "error": "channel_not_found"}
        return {"ok": True, "channel": self._conversation(channel)}

    def _conversations_members(self, args: dict[str, Any]) -> dict[str, Any]:
        channel = self._channel(args)
        if channel is None:
            return {"ok": False, "error": "channel_not_found"}
        page, cursor = self._page(channel["members"], args)
        return {"ok": True, "members": page, "response_metadata": {"next_cursor": cursor}}

    def _conversations_history(self, args: dict[str, Any]) -> dict[str, Any]:
        channel = self._channel(args)
        if channel is None:
            return {"ok": False, "error": "channel_not_found"}
        if not channel["is_member"]:
            return {"ok": False, "error": "not_in_channel"}
        oldest = float(args.get("oldest") or 0)
        roots = []
        for m in self.messages.get(channel["id"], []):
            thread = m.get("thread_ts")
            if thread and thread != m["ts"] and m.get("subtype") != "thread_broadcast":
                continue  # replies live in their thread
            if float(m["ts"]) <= oldest:
                continue
            replies = [
                r
                for r in self.messages[channel["id"]]
                if r.get("thread_ts") == m["ts"] and r["ts"] != m["ts"]
            ]
            root = dict(m)
            if replies:
                root["reply_count"] = len(replies)
                root["latest_reply"] = replies[-1]["ts"]
            roots.append(root)
        roots.sort(key=lambda m: -float(m["ts"]))
        page, cursor = self._page(roots, args)
        return {
            "ok": True,
            "messages": page,
            "has_more": bool(cursor),
            "response_metadata": {"next_cursor": cursor},
        }

    def _conversations_replies(self, args: dict[str, Any]) -> dict[str, Any]:
        channel = self._channel(args)
        if channel is None:
            return {"ok": False, "error": "channel_not_found"}
        ts = str(args["ts"])
        thread = [
            m
            for m in self.messages.get(channel["id"], [])
            if m["ts"] == ts or m.get("thread_ts") == ts
        ]
        if not thread:
            return {"ok": False, "error": "thread_not_found"}
        thread.sort(key=lambda m: float(m["ts"]))
        page, cursor = self._page(thread, args)
        return {"ok": True, "messages": page, "response_metadata": {"next_cursor": cursor}}

    def _chat_postMessage(self, args: dict[str, Any]) -> dict[str, Any]:
        ts = f"{1790009000 + len(self.posted)}.000100"
        self.posted.append({**args, "ts": ts})
        return {"ok": True, "channel": args.get("channel"), "ts": ts}

    def _chat_update(self, args: dict[str, Any]) -> dict[str, Any]:
        for post in self.posted:
            if post["ts"] == args.get("ts"):
                post.update(args)
        return {"ok": True, "channel": args.get("channel"), "ts": args.get("ts")}

    def _views_publish(self, args: dict[str, Any]) -> dict[str, Any]:
        return {"ok": True, "view": {"id": "V0HOME"}}
