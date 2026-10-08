"""Slack (docs/PLAN.md M5, architecture.md §8.1, §9).

What Luno reads: the workspace's people (to link them to Luno accounts by email), the
channels its bot is a member of — public or private, only where it was invited — who
is in each, and their history. Each thread is one document (a message without replies
is a thread of one), readable by exactly that channel's members: narrow, never widen.
Never DMs between people. Luno's own messages, and other bots', are never read.

Streams: `people` (the directory, a page at a time) and `channel:<id>` for each channel,
which first replaces the channel's member list, then reads history newest first back to
the backfill horizon, then resumes from the newest message it saw. Replies to older
threads, edits, deletions and membership changes arrive as events
(services/slack_events.py), which re-read what they point at with `channel`, `members`
and `thread`. Archived channels stay: their history and members are frozen, and their
members can still read them in Slack.

Checked against slack_sdk 3.44 (method names and parameters): conversations.list,
conversations.members, conversations.history, conversations.replies, conversations.info,
users.list. The 2025 limits for non-Marketplace apps (1 request a minute, 15 messages a
page on history and replies) don't apply to apps a company creates in its own workspace
from slack/manifest.yaml; pages here are sized for internal apps and slow down with
Slack's Retry-After either way.
"""

import html
import re
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime, timedelta
from typing import Any, ClassVar

from muse_api.connectors.base import (
    ConnectorContext,
    CredentialsRevoked,
    Directory,
    IdentityRef,
    IdentitySpec,
    NormalizedDocument,
    Part,
    PrincipalRef,
    PrincipalSpec,
    StreamInfo,
    SyncPage,
)
from muse_api.connectors.slack.client import SlackClient, SlackError
from muse_api.models import DocumentKind, ExclusionKind, PrincipalKind

PROVIDER = "slack"
PEOPLE = "people"
# How far back a new channel is read, unless the connection says otherwise.
BACKFILL_DAYS = 365
# Messages per history page. Each thread in the page brings its replies with it, so
# the page stays small enough for one job.
HISTORY_PAGE = 100
PEOPLE_PAGE = 200
MEMBERS_PAGE = 500
TITLE_WORDS = 9

# Messages that aren't what someone said.
_NOT_SPEECH = frozenset(
    {
        "channel_join",
        "channel_leave",
        "channel_topic",
        "channel_purpose",
        "channel_name",
        "channel_archive",
        "channel_unarchive",
        "channel_convert_to_private",
        "channel_convert_to_public",
        "group_join",
        "group_leave",
        "group_topic",
        "group_purpose",
        "group_name",
        "group_archive",
        "group_unarchive",
        "bot_add",
        "bot_remove",
        "bot_message",
        "pinned_item",
        "unpinned_item",
        "reminder_add",
        "tombstone",
        "joiner_notification",
        "huddle_thread",
    }
)


def channel_ref(channel_id: str) -> PrincipalRef:
    return PrincipalRef(PrincipalKind.channel, PROVIDER, channel_id)


def channel_stream(channel_id: str) -> str:
    return f"channel:{channel_id}"


def channel_label(channel: dict[str, Any]) -> str:
    return f"#{channel.get('name') or channel['id']}"


def channel_location(label: str) -> str:
    """Where a channel's threads say they are ("Slack › #general")."""
    return f"Slack › {label}"


def thread_title(label: str, topic: str) -> str:
    return f"{label} · {topic}"


def thread_id(channel_id: str, thread_ts: str) -> str:
    """A thread's document id: its channel and its root message."""
    return f"{channel_id}:{thread_ts}"


def person_ref(user_id: str) -> PrincipalRef:
    return PrincipalRef(PrincipalKind.identity, PROVIDER, user_id)


def when(ts: str) -> datetime:
    return datetime.fromtimestamp(float(ts), UTC)


def permalink(team_url: str, channel_id: str, ts: str, thread_ts: str | None = None) -> str:
    """Slack's message link, built the way Slack builds it (no API call needed)."""
    base = team_url.rstrip("/") or "https://slack.com"
    link = f"{base}/archives/{channel_id}/p{ts.replace('.', '')}"
    if thread_ts and thread_ts != ts:
        link += f"?thread_ts={thread_ts}&cid={channel_id}"
    return link


_MARKUP = re.compile(r"<([^<>]+)>")


def plain_text(text: str, names: Mapping[str, str]) -> str:
    """Slack's message markup as text a person (and the model) reads: mentions as
    names, links with their labels, entities decoded."""

    def replace(match: re.Match[str]) -> str:
        inner = match.group(1)
        target, _, label = inner.partition("|")
        if target.startswith("@"):
            user = target[1:]
            return f"@{names.get(user) or label or 'someone'}"
        if target.startswith("#"):
            return f"#{label}" if label else "#channel"
        if target.startswith("!subteam"):
            return label or "@team"
        if target.startswith("!date"):
            return label or ""
        if target.startswith("!"):
            return f"@{target[1:]}"
        if target.startswith("mailto:"):
            return label or target.removeprefix("mailto:")
        return f"{label} ({target})" if label and label != target else target

    return html.unescape(_MARKUP.sub(replace, text)).strip()


def speaks(message: dict[str, Any], bot_user_id: str) -> bool:
    """A person's message: not a join, a topic change, a bot, or Luno itself."""
    if message.get("subtype") in _NOT_SPEECH or message.get("bot_id"):
        return False
    user = message.get("user")
    return bool(user) and user != bot_user_id


def _files(message: dict[str, Any]) -> str:
    titles = [str(f.get("title") or f.get("name") or "") for f in message.get("files") or []]
    titles = [t for t in titles if t]
    return f"[shared {', '.join(titles)}]" if titles else ""


def _topic(text: str) -> str:
    words = text.split()
    topic = " ".join(words[:TITLE_WORDS])
    return f"{topic}…" if len(words) > TITLE_WORDS else topic


def thread_document(
    ctx: ConnectorContext, channel: dict[str, Any], messages: Sequence[dict[str, Any]]
) -> NormalizedDocument | None:
    """One thread (its root first) as a document, or None when nobody said anything
    in it (only bots, joins, deleted messages)."""
    bot_user_id = str(ctx.settings.get("bot_user_id") or "")
    team_url = str(ctx.settings.get("team_url") or "")
    channel_id = str(channel["id"])
    label = channel_label(channel)
    root = messages[0]
    thread_ts = str(root.get("thread_ts") or root["ts"])
    parts: list[Part] = []
    for m in messages:
        if not speaks(m, bot_user_id):
            continue
        said = plain_text(str(m.get("text") or ""), ctx.names)
        text = " ".join(t for t in (said, _files(m)) if t)
        if not text:
            continue
        parts.append(
            Part(
                text=text,
                occurred_at=when(str(m["ts"])),
                author=IdentityRef(PROVIDER, str(m["user"])),
                anchor=permalink(team_url, channel_id, str(m["ts"]), thread_ts),
            )
        )
    if not parts:
        return None
    first = parts[0]
    latest = max(
        [when(str(m["ts"])) for m in messages]
        + [when(str(m["edited"]["ts"])) for m in messages if (m.get("edited") or {}).get("ts")]
    )
    return NormalizedDocument(
        external_id=thread_id(channel_id, thread_ts),
        app="slack",
        kind=DocumentKind.message_thread,
        title=thread_title(label, _topic(first.text)),
        parts=parts,
        acl=[channel_ref(channel_id)],
        created_at=first.occurred_at,
        updated_at=latest,
        url=permalink(team_url, channel_id, thread_ts),
        location=channel_location(label),
        author=first.author,
        attributes={"channel": channel_id, "thread_ts": thread_ts, "replies": len(parts) - 1},
    )


def person(user: dict[str, Any], team_id: str) -> IdentitySpec:
    profile = user.get("profile") or {}
    name = (
        profile.get("real_name")
        or profile.get("display_name")
        or user.get("real_name")
        or user.get("name")
        or user["id"]
    )
    return IdentitySpec(
        ref=IdentityRef(PROVIDER, str(user["id"])),
        display_name=str(name)[:200],
        email=profile.get("email") or None,
        title=(profile.get("title") or None),
        # Slack Connect: people from another company's workspace.
        is_external=bool(user.get("is_stranger"))
        or bool(team_id and user.get("team_id") and user["team_id"] != team_id),
        is_bot=bool(user.get("is_bot")) or user["id"] == "USLACKBOT",
        attributes={
            "deleted": bool(user.get("deleted")),
            "guest": bool(user.get("is_restricted") or user.get("is_ultra_restricted")),
        },
    )


def channel_principal(channel: dict[str, Any]) -> PrincipalSpec:
    return PrincipalSpec(
        ref=channel_ref(str(channel["id"])),
        display_name=channel_label(channel),
        source=_describe(channel),
        is_shared=bool(channel.get("is_ext_shared") or channel.get("is_shared")),
    )


def channel_info(channel: dict[str, Any]) -> StreamInfo:
    return StreamInfo(
        key=channel_stream(str(channel["id"])),
        label=channel_label(channel),
        detail=_describe(channel),
        exclusion=(ExclusionKind.channel, str(channel["id"])),
    )


# Slack's answers for a channel Luno can't read (any more).
CHANNEL_GONE = frozenset({"channel_not_found", "not_in_channel", "is_archived"})


class SlackConnector:
    provider: ClassVar[str] = PROVIDER

    def __init__(self) -> None:
        self._channels: list[dict[str, Any]] | None = None

    def _client(self, ctx: ConnectorContext) -> SlackClient:
        token = (ctx.credentials or {}).get("bot_token")
        if not token:
            raise CredentialsRevoked("no bot token")
        return SlackClient(ctx.http, str(token))

    async def _member_channels(self, ctx: ConnectorContext) -> list[dict[str, Any]]:
        """Channels the bot is in: the only ones Luno reads."""
        if self._channels is None:
            found: list[dict[str, Any]] = []
            async for page in self._client(ctx).pages(
                "conversations.list",
                "channels",
                {
                    "types": "public_channel,private_channel",
                    # Archived channels too: what was decided there still counts.
                    "exclude_archived": False,
                    "limit": 1000,
                },
            ):
                found += [c for c in page if c.get("is_member")]
            self._channels = found
        return self._channels

    async def directory(self, ctx: ConnectorContext) -> Directory:
        # Channels as principals now; people and memberships arrive with the streams.
        return Directory(
            principals=[channel_principal(c) for c in await self._member_channels(ctx)]
        )

    async def streams(self, ctx: ConnectorContext) -> list[StreamInfo]:
        channels = await self._member_channels(ctx)
        return [StreamInfo(PEOPLE, "People", "Names and emails, to link people to Luno")] + [
            channel_info(c) for c in channels
        ]

    async def sync(
        self, ctx: ConnectorContext, stream: str, cursor: dict[str, Any] | None
    ) -> SyncPage:
        if stream == PEOPLE:
            return await self._people(ctx, cursor or {})
        channel_id = stream.removeprefix("channel:")
        state = cursor or {}
        try:
            if state.get("phase", "members") == "members":
                return await self._members(ctx, channel_id, state)
            return await self._history(ctx, channel_id, state)
        except SlackError as exc:
            if exc.error in CHANNEL_GONE:
                # Gone or left: the next start stops offering it, and forgets it.
                return SyncPage(documents=[])
            raise

    async def _people(self, ctx: ConnectorContext, state: dict[str, Any]) -> SyncPage:
        body = await self._client(ctx).call(
            "users.list", form={"limit": PEOPLE_PAGE, "cursor": state.get("cursor")}
        )
        team_id = str(ctx.settings.get("team_id") or "")
        people = [person(u, team_id) for u in body.get("members") or []]
        next_cursor = (body.get("response_metadata") or {}).get("next_cursor") or None
        return SyncPage(
            documents=[],
            directory=Directory(identities=people),
            next_cursor={"cursor": next_cursor} if next_cursor else None,
        )

    async def _members(
        self, ctx: ConnectorContext, channel_id: str, state: dict[str, Any]
    ) -> SyncPage:
        """The channel's whole member list, replacing the last one (partial lists would
        drop members), then on to history."""
        return SyncPage(
            documents=[],
            directory=await self.members(ctx, channel_id),
            next_cursor={"phase": "history", "since": state.get("since")},
        )

    # ── Re-reading one thing (for events) ─────────────────────────────────────

    async def channel(self, ctx: ConnectorContext, channel_id: str) -> dict[str, Any] | None:
        """The channel as Slack describes it now, or None when the bot can't read it
        (it was deleted, or the bot isn't a member)."""
        try:
            body = await self._client(ctx).call("conversations.info", form={"channel": channel_id})
        except SlackError as exc:
            if exc.error in CHANNEL_GONE:
                return None
            raise
        channel: dict[str, Any] = body["channel"]
        return channel if channel.get("is_member") else None

    async def members(self, ctx: ConnectorContext, channel_id: str) -> Directory:
        """Everyone in the channel, as a directory that replaces its member list.
        People are placeholders until the people stream (or an event) names them."""
        members: list[str] = []
        async for page in self._client(ctx).pages(
            "conversations.members", "members", {"channel": channel_id, "limit": MEMBERS_PAGE}
        ):
            members += [str(m) for m in page]
        return Directory(
            identities=[
                IdentitySpec(ref=IdentityRef(PROVIDER, m), display_name=m, stub=True)
                for m in members
            ],
            memberships=[(channel_ref(channel_id), person_ref(m)) for m in members],
        )

    async def thread(
        self, ctx: ConnectorContext, channel: dict[str, Any], thread_ts: str
    ) -> NormalizedDocument | None:
        """One thread as it is now, or None when it's gone or nobody said anything in
        it any more. Raises SlackError (CHANNEL_GONE) when the channel can't be read."""
        try:
            messages = await self.replies(self._client(ctx), str(channel["id"]), thread_ts)
        except SlackError as exc:
            if exc.error == "thread_not_found":
                return None
            raise
        return thread_document(ctx, channel, messages) if messages else None

    async def _history(
        self, ctx: ConnectorContext, channel_id: str, state: dict[str, Any]
    ) -> SyncPage:
        client = self._client(ctx)
        channel = (await client.call("conversations.info", form={"channel": channel_id}))["channel"]
        days = int(ctx.settings.get("backfill_days") or BACKFILL_DAYS)
        horizon = datetime.now(UTC) - timedelta(days=days)
        since = str(state.get("since") or f"{horizon.timestamp():.6f}")
        body = await client.call(
            "conversations.history",
            form={
                "channel": channel_id,
                "limit": HISTORY_PAGE,
                "oldest": since,
                "cursor": state.get("cursor"),
            },
        )
        messages: list[dict[str, Any]] = body.get("messages") or []
        newest = max(
            [str(m["ts"]) for m in messages] + [str(state.get("newest") or since)], key=float
        )
        documents: list[NormalizedDocument] = []
        for message in messages:
            if message.get("subtype") == "thread_broadcast":
                continue  # a reply also shown in the channel; it's read with its thread
            thread = [message]
            if message.get("reply_count") and message.get("thread_ts") == message.get("ts"):
                thread = await self.replies(client, channel_id, str(message["ts"]))
            document = thread_document(ctx, channel, thread)
            if document is not None:
                documents.append(document)
        next_cursor = (body.get("response_metadata") or {}).get("next_cursor") or None
        if next_cursor:
            return SyncPage(
                documents=documents,
                next_cursor={
                    "phase": "history",
                    "cursor": next_cursor,
                    "since": since,
                    "newest": newest,
                },
            )
        # Caught up. Next time: refresh the members, then read what's new since here.
        return SyncPage(documents=documents, resume={"phase": "members", "since": newest})

    @staticmethod
    async def replies(client: SlackClient, channel_id: str, ts: str) -> list[dict[str, Any]]:
        """A whole thread, its root first."""
        messages: list[dict[str, Any]] = []
        async for page in client.pages(
            "conversations.replies", "messages", {"channel": channel_id, "ts": ts, "limit": 200}
        ):
            messages += page
        return messages


def _describe(channel: dict[str, Any]) -> str:
    kind = "private channel" if channel.get("is_private") else "public channel"
    members = channel.get("num_members")
    shared = " · shared with another company" if channel.get("is_ext_shared") else ""
    archived = " · archived" if channel.get("is_archived") else ""
    return f"Slack · {kind}" + (f" · {members} members" if members else "") + shared + archived
