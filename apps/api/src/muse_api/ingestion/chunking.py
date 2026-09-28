"""Chunking by content kind, not by character count (architecture.md §9.3).

| Kind                | Unit                                                          |
| ------------------- | ------------------------------------------------------------- |
| Chat thread         | The thread; long ones in ~400-token windows of whole messages, |
|                     | each repeating the first message as a header                  |
| Email thread        | One chunk per message                                         |
| Doc / page          | Sections by heading, with the heading path as a prefix;       |
|                     | long sections split with 15% overlap                          |
| Ticket / PR / run   | Title + description; comments grouped like a thread           |
| Meeting             | Speaker-turn windows of ~400 tokens                           |
| Everything else     | Whole, split only when long                                   |

Every chunk's `text` starts with a context header (where, what, who, when). `body`
is the passage alone — what a citation quotes.
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime

from muse_api.connectors.base import NormalizedDocument, Part
from muse_api.models import DocumentKind

WINDOW_TOKENS = 400
DOC_TOKENS = 500
OVERLAP = 0.15


def estimate_tokens(text: str) -> int:
    """Close enough for sizing chunks (~4 characters a token for English prose).
    LLM request budgets use the API's own token counter, never this."""
    return max(1, (len(text) + 3) // 4)


@dataclass(frozen=True)
class ChunkDraft:
    ordinal: int
    header: str
    body: str
    occurred_at: datetime
    anchor: str | None = None

    @property
    def text(self) -> str:
        return f"{self.header}\n\n{self.body}"

    @property
    def tokens(self) -> int:
        return estimate_tokens(self.text)


def _header(doc: NormalizedDocument, author_names: dict[str, str], extra: str = "") -> str:
    where = doc.location or doc.app
    who = author_names.get(doc.author.external_id, "") if doc.author else ""
    when = doc.updated_at.strftime("%a, %b %d, %Y")
    parts = [f"[{where}] {doc.title}", " · ".join(p for p in (who, when, doc.status or "") if p)]
    if extra:
        parts.append(extra)
    return "\n".join(parts)


def _message(part: Part, author_names: dict[str, str]) -> str:
    name = author_names.get(part.author.external_id) if part.author else None
    return f"{name}: {part.text}" if name else part.text


def _split_long(text: str, limit: int) -> list[str]:
    """Split on paragraph, then sentence, then word boundaries, with overlap."""
    if estimate_tokens(text) <= limit:
        return [text]
    pieces = [p for p in re.split(r"\n\s*\n", text) if p.strip()]
    if len(pieces) == 1:
        pieces = re.split(r"(?<=[.!?])\s+", text)
    if len(pieces) == 1:
        words = text.split()
        size = limit * 3  # words per window, roughly
        step = max(1, int(size * (1 - OVERLAP)))
        return [" ".join(words[i : i + size]) for i in range(0, len(words), step)]
    out: list[str] = []
    current: list[str] = []
    for piece in pieces:
        candidate = " ".join([*current, piece])
        if current and estimate_tokens(candidate) > limit:
            out.append(" ".join(current))
            # Carry the tail over, so a fact split across the boundary survives.
            carry = current[-1] if estimate_tokens(current[-1]) < limit * OVERLAP * 2 else ""
            current = [carry, piece] if carry else [piece]
        else:
            current.append(piece)
    if current:
        out.append(" ".join(current))
    return [chunk for p in out for chunk in _split_long(p, limit)] if len(out) > 1 else out


def _windows(
    doc: NormalizedDocument,
    parts: Sequence[Part],
    author_names: dict[str, str],
    *,
    repeat_first: bool,
) -> list[ChunkDraft]:
    """Consecutive whole messages, up to ~400 tokens per chunk. With `repeat_first`,
    every window after the first starts with the thread's opening message, so each
    chunk still says what the thread is about."""
    header = _header(doc, author_names)
    pieces = [
        (piece, part.occurred_at, part.anchor)
        for part in parts
        for piece in _split_long(_message(part, author_names), WINDOW_TOKENS)
    ]
    if not pieces:
        return []
    first = pieces[0][0]
    drafts: list[ChunkDraft] = []
    current: list[str] = []
    started, anchor = pieces[0][1], pieces[0][2]
    for text, at, part_anchor in pieces:
        if current and estimate_tokens("\n".join([*current, text])) > WINDOW_TOKENS:
            drafts.append(ChunkDraft(len(drafts), header, "\n".join(current), started, anchor))
            current = [first] if repeat_first else []
            started, anchor = at, part_anchor
        current.append(text)
    drafts.append(ChunkDraft(len(drafts), header, "\n".join(current), started, anchor))
    return drafts


_HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*$")


def split_sections(text: str) -> list[tuple[str, str]]:
    """(heading path, body) pairs, splitting on markdown headings."""
    sections: list[tuple[str, str]] = []
    path: list[str] = []
    buffer: list[str] = []
    for line in [*text.splitlines(), "# end"]:
        match = _HEADING.match(line)
        if not match:
            buffer.append(line)
            continue
        body = "\n".join(buffer).strip()
        if body:
            sections.append((" › ".join(path), body))
        buffer = []
        level = len(match.group(1))
        path = [*path[: level - 1], match.group(2)]
    return sections


def _sections(doc: NormalizedDocument, author_names: dict[str, str]) -> list[ChunkDraft]:
    """Sections by heading, each keeping its heading path ("Pricing › Trials")."""
    drafts: list[ChunkDraft] = []
    for part in doc.parts:
        for heading_path, body in split_sections(part.text):
            for piece in _split_long(body, DOC_TOKENS):
                header = _header(doc, author_names, heading_path)
                drafts.append(ChunkDraft(len(drafts), header, piece, part.occurred_at))
    return drafts


def chunk_document(doc: NormalizedDocument, author_names: dict[str, str]) -> list[ChunkDraft]:
    """Chunks for one document. `author_names` maps identity external ids to names."""
    parts = [p for p in doc.parts if p.text.strip()]
    if not parts:
        # Keep something findable by title, even for an empty thread or file.
        return [ChunkDraft(0, _header(doc, author_names), doc.title, doc.updated_at)]
    match doc.kind:
        case DocumentKind.message_thread:
            return _windows(doc, parts, author_names, repeat_first=True)
        case DocumentKind.meeting:
            return _windows(doc, parts, author_names, repeat_first=False)
        case DocumentKind.email_thread:
            drafts: list[ChunkDraft] = []
            for part in parts:
                for piece in _split_long(_message(part, author_names), WINDOW_TOKENS):
                    drafts.append(
                        ChunkDraft(
                            len(drafts),
                            _header(doc, author_names),
                            piece,
                            part.occurred_at,
                            part.anchor,
                        )
                    )
            return drafts
        case DocumentKind.ticket | DocumentKind.pull_request | DocumentKind.ci_run:
            head, *comments = parts
            drafts = [
                ChunkDraft(i, _header(doc, author_names), piece, head.occurred_at)
                for i, piece in enumerate(_split_long(head.text, DOC_TOKENS))
            ]
            if comments:
                for d in _windows(doc, comments, author_names, repeat_first=False):
                    drafts.append(
                        ChunkDraft(len(drafts), d.header, d.body, d.occurred_at, d.anchor)
                    )
            return drafts
        case DocumentKind.doc | DocumentKind.page | DocumentKind.sheet | DocumentKind.slides:
            return _sections(doc, author_names) or [
                ChunkDraft(0, _header(doc, author_names), doc.title, doc.updated_at)
            ]
        case _:
            text = "\n".join(_message(p, author_names) for p in parts)
            return [
                ChunkDraft(i, _header(doc, author_names), piece, parts[0].occurred_at)
                for i, piece in enumerate(_split_long(text, DOC_TOKENS))
            ]
