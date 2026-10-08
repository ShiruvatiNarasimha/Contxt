"""Streamed answer text → the blocks and runs the Ask screen renders.

The model writes plain paragraphs, "- " lists and **bold** (answer.v1.md); citations
arrive separately, after the text they support. `BlockWriter` turns that stream into
`block` events (a paragraph or a list item starts) and `delta` events (runs of plain
text, bold text and citation markers), whatever the chunk boundaries — a marker or a
"**" split across two deltas renders the same as one delivered whole. Anything else
markdown can express (headings, emphasis) degrades to bold or plain text.
"""

import re
from typing import Any

Event = dict[str, Any]

_LIST = re.compile(r"[ \t]{0,3}(?:[-*•]|\d{1,3}[.)])[ \t]+")
_HEADING = re.compile(r"[ \t]{0,3}#{1,6}[ \t]+")
# A line start that could still turn into a list marker or a heading once more
# text arrives ("-", "12.", "##", spaces).
_MAYBE_MARKER = re.compile(r"[ \t]{0,3}(?:[-*•]|\d{1,3}[.)]?|#{1,6})?")


class BlockWriter:
    def __init__(self) -> None:
        # Everything fed, verbatim (stored as the answer's text).
        self.text = ""
        self._pending = ""
        self._line_start = True
        self._newlines = 0
        self._strong = False
        self._heading = False
        self._block: str | None = None
        self._last_cite: int | None = None
        self._buf = ""
        self._runs: list[dict[str, Any]] = []
        self._events: list[Event] = []

    # ── Output ────────────────────────────────────────────────────────────────

    def _flush_text(self) -> None:
        if self._buf:
            key = "strong" if self._strong or self._heading else "t"
            self._runs.append({key: self._buf})
            self._buf = ""
            self._last_cite = None

    def _flush_runs(self) -> None:
        self._flush_text()
        if self._runs:
            self._events.append({"type": "delta", "runs": self._runs})
            self._runs = []

    def _open(self, kind: str) -> None:
        self._flush_runs()
        self._events.append({"type": "block", "kind": kind})
        self._block = kind
        self._last_cite = None

    def _take(self) -> list[Event]:
        self._flush_runs()
        events, self._events = self._events, []
        return events

    # ── Input ─────────────────────────────────────────────────────────────────

    def _start_line(self, text: str) -> int:
        """Start a line that isn't a marker; returns how many leading blanks to skip."""
        if self._block in (None, "li") or self._newlines >= 2:
            self._open("p")
        elif self._newlines == 1:
            self._buf += " "  # one newline inside a paragraph reads as a space
        self._line_start = False
        self._newlines = 0
        return len(text) - len(text.lstrip(" \t"))

    def _resolve_pending(self) -> None:
        """Text held back for more context that isn't coming: a lone "*" is an
        emphasis marker (not rendered); a line start that never became a marker is
        plain text."""
        pending, self._pending = self._pending, ""
        if not pending or (pending == "*" and not self._line_start):
            return
        if self._line_start:
            skip = self._start_line(pending)
            pending = pending[skip:]
        if pending and pending != "*":
            self._buf += pending

    def feed(self, text: str) -> list[Event]:
        self.text += text
        buf = (self._pending + text).replace("\r", "")
        self._pending = ""
        i, n = 0, len(buf)
        while i < n:
            ch = buf[i]
            if ch == "\n":
                self._flush_text()
                if self._heading:
                    self._heading = False
                    self._newlines = 2  # a heading stands on its own
                else:
                    self._newlines += 1
                self._line_start = True
                i += 1
                continue
            if self._line_start:
                rest = buf[i:]
                if _MAYBE_MARKER.fullmatch(rest):
                    self._pending = rest
                    break
                if m := _LIST.match(rest):
                    self._open("li")
                    self._line_start, self._newlines = False, 0
                    i += m.end()
                elif m := _HEADING.match(rest):
                    self._open("p")
                    self._heading = True
                    self._line_start, self._newlines = False, 0
                    i += m.end()
                else:
                    i += self._start_line(rest)
                continue
            if ch == "*":
                if i + 1 >= n:
                    self._pending = "*"
                    break
                if buf[i + 1] == "*":
                    self._flush_text()
                    self._strong = not self._strong
                    i += 2
                    continue
                i += 1  # single "*": emphasis, not rendered
                continue
            if self._block is None:
                self._open("p")
            self._buf += ch
            i += 1
        return self._take()

    def cite(self, n: int) -> list[Event]:
        """Mark the text so far as supported by source `n` (1-based)."""
        self._resolve_pending()
        self._flush_text()
        if self._block is None:
            self._open("p")
        if self._last_cite != n:
            self._runs.append({"cite": n})
            self._last_cite = n
        return self._take()

    def finish(self) -> list[Event]:
        self._resolve_pending()
        return self._take()
