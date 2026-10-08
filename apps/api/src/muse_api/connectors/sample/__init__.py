"""The Halcyon sample company, served through the real connector contract.

Sample workspaces connect "Slack", "Google Workspace" and the rest to this instead
of the providers: every document still goes through normalization, permission
mapping, chunking, embedding and retrieval exactly as real content does. The data is
exported from the web app's demo modules (apps/web/scripts/export-sample.ts).

The company is a snapshot of Thursday, Sep 24, 2026, 09:12 in New York. Sample
workspaces answer "as of" that morning (see `reference_now`).
"""

import json
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime
from functools import cache
from pathlib import Path
from typing import Any, ClassVar
from zoneinfo import ZoneInfo

from muse_api.connectors.base import (
    ConnectorContext,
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
from muse_api.models import DocumentKind, ExclusionKind, PrincipalKind

PROVIDER = "sample"
PAGE_SIZE = 20
EVERYONE = "all"

_DATA = Path(__file__).with_name("halcyon.json")

_KINDS = {
    "thread": DocumentKind.message_thread,
    "email": DocumentKind.email_thread,
    "doc": DocumentKind.doc,
    "sheet": DocumentKind.sheet,
    "slides": DocumentKind.slides,
    "ticket": DocumentKind.ticket,
    "pull_request": DocumentKind.pull_request,
    "meeting": DocumentKind.meeting,
    "event": DocumentKind.calendar_event,
    "deal": DocumentKind.crm_record,
    "page": DocumentKind.page,
    "run": DocumentKind.ci_run,
}

# What people call each kind of sample document: (one, many).
_NOUNS = {
    "thread": ("thread", "threads"),
    "email": ("email thread", "email threads"),
    "doc": ("doc", "docs"),
    "sheet": ("sheet", "sheets"),
    "slides": ("deck", "decks"),
    "ticket": ("issue", "issues"),
    "pull_request": ("pull request", "pull requests"),
    "meeting": ("meeting", "meetings"),
    "event": ("event", "events"),
    "deal": ("deal", "deals"),
    "page": ("page", "pages"),
    "run": ("workflow run", "workflow runs"),
}


def _count(n: int, kind: str) -> str:
    one, many = _NOUNS.get(kind, ("item", "items"))
    return f"{n} {one if n == 1 else many}"


# Sample groups that are channels in their tool (members see them as a conversation).
_CHANNEL_GROUPS = {"deal-acme", "people-ops", "pellam-shared", "orbit-shared"}
# Sample channels that are the same conversation as a channel group above.
_CHANNEL_ALIASES = {"pellam-teams": "pellam-shared"}


@cache
def _slack_channels() -> frozenset[str]:
    """Channel ids that are Slack channels: a Slack message is shared with its channel,
    even where a group of the same name also exists (#leadership, Drive › Leadership)."""
    return frozenset(ch["id"] for ch in company().raw["channels"] if ch["surface"] == "slack")


@dataclass(frozen=True)
class SampleCompany:
    raw: dict[str, Any]

    @property
    def timezone(self) -> ZoneInfo:
        return ZoneInfo(self.raw["timezone"])

    @property
    def me(self) -> str:
        me: str = self.raw["me"]
        return me

    def when(self, wall_clock: str) -> datetime:
        """Demo dates are wall-clock strings in the company's timezone."""
        value = wall_clock if "T" in wall_clock else f"{wall_clock}T09:00"
        return datetime.fromisoformat(value).replace(tzinfo=self.timezone)

    @property
    def reference_now(self) -> datetime:
        return self.when(self.raw["now"])

    @property
    def people(self) -> list[dict[str, Any]]:
        people: list[dict[str, Any]] = self.raw["people"]
        return people

    @property
    def documents(self) -> list[dict[str, Any]]:
        docs: list[dict[str, Any]] = self.raw["documents"]
        return docs

    def provider_of(self, app: str) -> str:
        provider: str = self.raw["app_connector"][app]
        return provider


@cache
def company() -> SampleCompany:
    return SampleCompany(json.loads(_DATA.read_text(encoding="utf-8")))


def _fill(text: str, ctx: ConnectorContext) -> str:
    return text.replace("{me}", ctx.owner_name or "Tom Becker")


def _principal(entry: str, *, app: str | None = None) -> PrincipalRef:
    if entry.startswith("user:"):
        return PrincipalRef(PrincipalKind.identity, PROVIDER, entry.removeprefix("user:"))
    if entry == EVERYONE:
        return PrincipalRef(PrincipalKind.workspace, PROVIDER, EVERYONE)
    channel = entry in _CHANNEL_GROUPS or (app == "slack" and entry in _slack_channels())
    return PrincipalRef(PrincipalKind.channel if channel else PrincipalKind.group, PROVIDER, entry)


def sample_directory(
    *, workspace_name: str, owner_name: str | None, owner_email: str | None
) -> Directory:
    """The whole company: people, groups and channels. Seeded when a sample workspace
    is created, like a directory sync; the owner takes Tom Becker's seat."""
    c = company()
    owner_email = (owner_email or "").lower()
    identities: list[IdentitySpec] = []
    for p in c.people:
        me = p["id"] == c.me
        email: str | None = p["email"]
        if me:
            email = owner_email or email
        elif email and email.lower() == owner_email:
            # The owner already sits in Tom's seat; don't also make them this person.
            email = None
        identities.append(
            IdentitySpec(
                ref=IdentityRef(PROVIDER, p["id"]),
                display_name=(owner_name or p["name"]) if me else p["name"],
                email=email.lower() if email else None,
                title=p["title"],
                team=p["team"],
                company=p["company"],
                is_external=p["company"] is not None,
                attributes={
                    "access": p["access"],
                    "joined": p["joined"],
                    "last_active": p["last_active"],
                    "expertise": p["expertise"],
                    "sample_id": p["id"],
                },
            )
        )
    person = {p["id"]: PrincipalRef(PrincipalKind.identity, PROVIDER, p["id"]) for p in c.people}

    principals = [
        PrincipalSpec(
            ref=PrincipalRef(PrincipalKind.workspace, PROVIDER, EVERYONE),
            display_name=f"Everyone at {workspace_name}",
            source="Workspace",
        )
    ]
    memberships: list[tuple[PrincipalRef, PrincipalRef]] = []
    for g in c.raw["groups"]:
        if g["id"] == EVERYONE:
            everyone = principals[0].ref
            memberships += [(everyone, person[m]) for m in g["members"]]
            continue
        ref = _principal(g["id"])
        principals.append(
            PrincipalSpec(
                ref=ref,
                display_name=g["label"],
                source=g["source"],
                is_shared=g["kind"] == "shared",
            )
        )
        memberships += [(ref, person[m]) for m in g["members"]]
    # Channels people answer in. A channel group (#deal-acme) is already one; #leadership
    # is a Slack channel of its own beside the Drive group of the same people.
    for ch in c.raw["channels"]:
        if ch["id"] in _CHANNEL_GROUPS or ch["id"] in _CHANNEL_ALIASES:
            continue
        ref = PrincipalRef(PrincipalKind.channel, PROVIDER, ch["id"])
        principals.append(PrincipalSpec(ref=ref, display_name=ch["label"], source=ch["detail"]))
        memberships += [(ref, person[m]) for m in ch["members"]]
    return Directory(identities=identities, principals=principals, memberships=memberships)


_STREAM_RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"^(Slack) › (#[\w-]+)"), r"\2"),
    (re.compile(r"^Teams › (.+?)(?: · .*)?$"), r"\1"),
    (re.compile(r"^(Drive › [^›]+)"), r"\1"),
    (re.compile(r"^Notion › ([^›]+)"), r"Notion › \1"),
    (re.compile(r"^Linear › (.+)$"), r"\1"),
    (re.compile(r"^GitHub(?: Actions)? › (.+)$"), r"\1"),
    (re.compile(r"^HubSpot › (.+)$"), r"Deals · \1"),
]


def stream_of(doc: dict[str, Any]) -> str:
    """Group sample documents the way their tool would page them."""
    app = doc["app"]
    if app == "gmail":
        return "Gmail"
    if app == "calendar":
        return "Calendar"
    if app == "meet":
        return "Meet transcripts"
    location: str = doc["location"]
    for pattern, replacement in _STREAM_RULES:
        match = pattern.match(location)
        if match:
            return match.expand(replacement).strip()
    return location.split(" · ")[0]


def _exclusion_for(stream: str) -> tuple[ExclusionKind, str] | None:
    if stream.startswith("#"):
        return (ExclusionKind.channel, stream)
    if stream.startswith("Drive › "):
        return (ExclusionKind.folder, stream)
    return None


class SampleConnector:
    """One instance per provider ("slack", "google", …), each serving its apps."""

    provider: ClassVar[str] = PROVIDER

    def __init__(self, provider: str) -> None:
        self.for_provider = provider

    def _docs(self) -> list[dict[str, Any]]:
        c = company()
        return [d for d in c.documents if c.provider_of(d["app"]) == self.for_provider]

    async def directory(self, ctx: ConnectorContext) -> Directory:
        # The sample directory is company-wide and seeded with the workspace.
        return Directory()

    async def streams(self, ctx: ConnectorContext) -> list[StreamInfo]:
        grouped: dict[str, Counter[str]] = defaultdict(Counter)
        for d in self._docs():
            grouped[stream_of(d)][d["kind"]] += 1
        return [
            StreamInfo(
                key=key,
                label=key,
                detail=", ".join(_count(n, kind) for kind, n in kinds.most_common()),
                exclusion=_exclusion_for(key),
            )
            for key, kinds in sorted(grouped.items())
        ]

    async def sync(
        self, ctx: ConnectorContext, stream: str, cursor: dict[str, Any] | None
    ) -> SyncPage:
        docs = sorted((d for d in self._docs() if stream_of(d) == stream), key=lambda d: d["id"])
        offset = int((cursor or {}).get("offset", 0))
        page = docs[offset : offset + PAGE_SIZE]
        more = offset + PAGE_SIZE < len(docs)
        return SyncPage(
            documents=[to_document(d, ctx) for d in page],
            next_cursor={"offset": offset + PAGE_SIZE} if more else None,
        )


def to_document(doc: dict[str, Any], ctx: ConnectorContext) -> NormalizedDocument:
    c = company()
    when = c.when(doc["date"])
    author = IdentityRef(PROVIDER, doc["author"])
    return NormalizedDocument(
        external_id=doc["id"],
        app=doc["app"],
        kind=_KINDS[doc["kind"]],
        title=_fill(doc["title"], ctx),
        location=_fill(doc["location"], ctx),
        url=doc["url"],
        status=doc["status"],
        author=author,
        created_at=when,
        updated_at=when,
        parts=[Part(text=_fill(doc["text"], ctx), occurred_at=when, author=author)],
        acl=[_principal(entry, app=doc["app"]) for entry in doc["acl"]],
        flags=["injection"] if doc["flagged"] == "injection" else [],
        attributes={
            "sample_id": doc["id"],
            "quote": _fill(doc["quote"], ctx),
            "entities": doc["entities"],
        },
    )
