"""Turns a question into a search plan with rules, no model call (architecture.md §10):
the time it's about ("since Monday", "last week", "on Sep 10"), the tools it names
("in Slack"), and the words that only frame it ("what did we agree on …"), which keyword
search leaves out. Everything is relative to the workspace's clock — a sample
workspace lives at its snapshot's "now", a real one at the real time — in its timezone.
"""

import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
MONTHS = {
    name: i + 1
    for i, names in enumerate(
        [
            ("january", "jan"),
            ("february", "feb"),
            ("march", "mar"),
            ("april", "apr"),
            ("may",),
            ("june", "jun"),
            ("july", "jul"),
            ("august", "aug"),
            ("september", "sept", "sep"),
            ("october", "oct"),
            ("november", "nov"),
            ("december", "dec"),
        ]
    )
    for name in names
}

# "in Slack", "on Linear", "from email": the tool a question is scoped to. Only these
# phrasings count, so "slack" as an ordinary word never filters anything.
APP_WORDS: dict[str, tuple[str, ...]] = {
    "slack": ("slack",),
    "teams": ("microsoft teams", "teams"),
    "gmail": ("gmail", "email", "emails", "mail", "inbox"),
    "drive": ("google drive", "drive"),
    "docs": ("google docs", "docs"),
    "sheets": ("google sheets", "spreadsheets", "sheets"),
    "slides": ("google slides", "slides"),
    "calendar": ("the calendar", "calendar"),
    "meet": ("google meet", "meeting transcripts", "transcripts", "meetings", "meet"),
    "notion": ("notion",),
    "linear": ("linear",),
    "github": ("github",),
    "hubspot": ("hubspot", "the crm", "crm"),
}
_WORD_APP = {w: app for app, words in APP_WORDS.items() for w in words}
_APP_RE = re.compile(
    r"\b(?:in|on|from|across)\s+("
    + "|".join(re.escape(w) for w in sorted(_WORD_APP, key=len, reverse=True))
    + r")\b",
    re.IGNORECASE,
)
# Verbs that say how a question asks, not what it's about: "what did we agree on",
# "what did Priya say about". Rare in a small workspace, they would outweigh the
# topic in keyword ranking. Not inside names ("settle-daily").
_FRAMING = re.compile(
    r"(?<![\w-])(?:agree|agreed|decide|decided|say|says|said|mention|mentioned|discuss|"
    r"discussed|conclude|concluded|settle|settled|tell|told|talk|talked|believe|believed|"
    r"think|thought|know|knew)(?![\w-])(?:\s+(?:on|about|regarding|to|with|for)\b)?",
    re.IGNORECASE,
)
# Words that carry no topic, to tell whether anything is left once framing is gone.
_NO_TOPIC = {
    "a",
    "about",
    "an",
    "are",
    "did",
    "do",
    "does",
    "for",
    "has",
    "have",
    "how",
    "i",
    "is",
    "it",
    "on",
    "the",
    "they",
    "to",
    "was",
    "we",
    "were",
    "what",
    "when",
    "where",
    "which",
    "who",
    "why",
    "with",
    "you",
}
_MONTH = "|".join(sorted(MONTHS, key=len, reverse=True))
_AS_OF = re.compile(r"\b(believe|believed|think|thought|know|knew)\b", re.IGNORECASE)


@dataclass(frozen=True)
class QueryPlan:
    question: str
    # The question without its time and tool phrases, for keyword search.
    text: str
    since: datetime | None = None
    until: datetime | None = None
    apps: frozenset[str] = frozenset()
    # How the time scope reads to people ("since Monday"), for the inspector.
    time_label: str | None = None


@dataclass(frozen=True)
class _Scope:
    since: datetime | None
    until: datetime | None
    label: str


def _day(d: date, tz: ZoneInfo, plus: int = 0) -> datetime:
    return datetime.combine(d + timedelta(days=plus), time.min, tzinfo=tz)


def _recent(month: int, day: int, today: date) -> date:
    """A month and day without a year means the most recent one, never the future."""
    candidate = date(today.year, month, day)
    return candidate if candidate <= today else date(today.year - 1, month, day)


Rule = tuple[re.Pattern[str], Callable[[re.Match[str], datetime, ZoneInfo, str], _Scope]]


def _relative(m: re.Match[str], now: datetime, tz: ZoneInfo, _: str) -> _Scope:
    which, unit = m.group(1).lower(), m.group(2).lower()
    today = now.date()
    if unit == "week":
        monday = today - timedelta(days=today.weekday())
        if which == "this":
            return _Scope(_day(monday, tz), None, "this week")
        if which == "last":
            return _Scope(_day(monday, tz, -7), _day(monday, tz), "last week")
        return _Scope(now - timedelta(days=7), None, "past week")
    first = today.replace(day=1)
    if which == "this":
        return _Scope(_day(first, tz), None, "this month")
    if which == "last":
        previous = (first - timedelta(days=1)).replace(day=1)
        return _Scope(_day(previous, tz), _day(first, tz), "last month")
    return _Scope(now - timedelta(days=30), None, "past month")


def _last_n(m: re.Match[str], now: datetime, tz: ZoneInfo, _: str) -> _Scope:
    n, unit = int(m.group(1)), m.group(2).lower()
    days = n * 7 if unit.startswith("week") else n
    return _Scope(now - timedelta(days=days), None, f"last {n} {unit}")


def _since_weekday(m: re.Match[str], now: datetime, tz: ZoneInfo, _: str) -> _Scope:
    today = now.date()
    back = (today.weekday() - WEEKDAYS.index(m.group(1).lower())) % 7 or 7
    return _Scope(_day(today - timedelta(days=back), tz), None, f"since {m.group(1).title()}")


def _dated(m: re.Match[str], now: datetime, tz: ZoneInfo, question: str) -> _Scope:
    prep = m.group(1).lower()
    d = _recent(MONTHS[m.group(2).lower()], int(m.group(3)), now.date())
    pretty = f"{d.strftime('%b')} {d.day}"
    match prep:
        case "since":
            return _Scope(_day(d, tz), None, f"since {pretty}")
        case "after":
            return _Scope(_day(d, tz, 1), None, f"after {pretty}")
        case "before":
            return _Scope(None, _day(d, tz), f"before {pretty}")
        case "by" | "as of":
            return _Scope(None, _day(d, tz, 1), f"as of {pretty}")
    if _AS_OF.search(question):
        # "What did we believe about Atlas on Sep 10?" — what was known by then.
        return _Scope(None, _day(d, tz, 1), f"as of {pretty}")
    return _Scope(_day(d, tz), _day(d, tz, 1), pretty)


RULES: list[Rule] = [
    (
        re.compile(r"\btoday\b", re.IGNORECASE),
        lambda m, now, tz, q: _Scope(_day(now.date(), tz), None, "today"),
    ),
    (
        re.compile(r"\byesterday\b", re.IGNORECASE),
        lambda m, now, tz, q: _Scope(_day(now.date(), tz, -1), _day(now.date(), tz), "yesterday"),
    ),
    (re.compile(r"\b(this|last|past)\s+(week|month)\b", re.IGNORECASE), _relative),
    (
        re.compile(
            r"\b(?:in|over|during)?\s*(?:the\s+)?(?:last|past)\s+(\d{1,3})\s+(days?|weeks?)\b",
            re.IGNORECASE,
        ),
        _last_n,
    ),
    (re.compile(rf"\bsince\s+({'|'.join(WEEKDAYS)})\b", re.IGNORECASE), _since_weekday),
    (
        re.compile(
            rf"\b(on|since|before|after|as of|by)\s+({_MONTH})\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?\b",
            re.IGNORECASE,
        ),
        _dated,
    ),
]


def plan(question: str, *, now: datetime, tz: ZoneInfo) -> QueryPlan:
    local_now = now.astimezone(tz)
    text = question
    scope: _Scope | None = None
    for pattern, build in RULES:
        if m := pattern.search(question):
            try:
                scope = build(m, local_now, tz, question)
            except ValueError:  # "Feb 30"
                continue
            text = text.replace(m.group(0), " ")
            break

    apps: set[str] = set()
    for m in _APP_RE.finditer(question):
        apps.add(_WORD_APP[m.group(1).lower()])
        text = text.replace(m.group(0), " ")

    unframed = _FRAMING.sub(" ", text)
    if any(w.lower() not in _NO_TOPIC for w in re.findall(r"[\w-]+", unframed)):
        text = unframed

    cleaned = re.sub(r"\s+", " ", text).strip(" ?.!,;:")
    return QueryPlan(
        question=question,
        text=cleaned or question,
        since=scope.since if scope else None,
        until=scope.until if scope else None,
        apps=frozenset(apps),
        time_label=scope.label if scope else None,
    )
