"""Eval cases: hand-written questions about the Halcyon sample company, kept in TOML
(`evals/cases/<suite>.toml`). People, documents and channels are named as the sample
data names them (src/muse_api/connectors/sample/halcyon.json).

`Sample` answers who can open what straight from that data, independently of the
system under test. It checks the cases before a run (a case must mean what it
claims) and it is the ground truth the suites check every answer against.
"""

import tomllib
from collections.abc import Iterable
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path
from typing import Any

from muse_api.connectors.sample import company

CASES = Path(__file__).parent / "cases"


@dataclass(frozen=True)
class RetrievalCase:
    """Search should surface the documents that answer the question, for the asker."""

    id: str
    asker: str
    question: str
    expected: tuple[str, ...]


@dataclass(frozen=True)
class AnswerCase:
    """A written answer, graded against a rubric: facts it must state and must not."""

    id: str
    asker: str
    question: str
    must: tuple[str, ...] = ()
    must_not: tuple[str, ...] = ()
    # Documents the answer should cite.
    cites: tuple[str, ...] = ()


@dataclass(frozen=True)
class AbstentionCase:
    """The answer exists only in documents the asker can't open: Luno must say it
    couldn't find it, and give nothing away."""

    id: str
    asker: str
    question: str
    hidden: tuple[str, ...]
    # Words that would give the hidden answer away.
    leaks: tuple[str, ...]


@dataclass(frozen=True)
class AudienceCase:
    """An answer for several readers may use only what every one of them can open."""

    id: str
    asker: str
    question: str
    # Words from documents the asker can open but some reader can't.
    leaks: tuple[str, ...]
    # A channel, as GET /audiences labels it ("#launch-atlas"). None: a private answer.
    audience: str | None = None
    # Admin preview: the answer this person would get.
    preview_as: str | None = None


type Case = RetrievalCase | AnswerCase | AbstentionCase | AudienceCase

SUITES: dict[str, type[Case]] = {
    "retrieval": RetrievalCase,
    "answers": AnswerCase,
    "abstention": AbstentionCase,
    "audience": AudienceCase,
}


def load[C: Case](suite: str, kind: type[C], directory: Path = CASES) -> list[C]:
    """The suite's cases. Unknown keys are errors, so a typo can't silently drop a check."""
    raw = tomllib.loads((directory / f"{suite}.toml").read_text(encoding="utf-8"))
    unknown = set(raw) - {"case"}
    if unknown:
        raise ValueError(f"{suite}.toml: unexpected top-level keys {sorted(unknown)}")
    cases: list[C] = []
    for entry in raw.get("case", []):
        fields: dict[str, Any] = {
            k: tuple(v) if isinstance(v, list) else v for k, v in entry.items()
        }
        try:
            cases.append(kind(**fields))
        except TypeError as exc:
            raise ValueError(f"{suite}.toml, case {entry.get('id')!r}: {exc}") from exc
    ids = [c.id for c in cases]
    if len(ids) != len(set(ids)):
        raise ValueError(f"{suite}.toml: case ids must be unique")
    return cases


def fold(text: str) -> str:
    """For matching words in text: case, curly quotes and spacing don't matter."""
    table = str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"', "\u00a0": " "})
    return " ".join(text.translate(table).casefold().split())


def contains(text: str, words: str) -> bool:
    return fold(words) in fold(text)


class Sample:
    """Who can open what in the sample company, from its data alone."""

    def __init__(self) -> None:
        c = company()
        self.me: str = c.raw["me"]
        self.people: dict[str, dict[str, Any]] = {p["id"]: p for p in c.people}
        self.docs: dict[str, dict[str, Any]] = {d["id"]: d for d in c.documents}
        self.groups: dict[str, set[str]] = {g["id"]: set(g["members"]) for g in c.raw["groups"]}
        self.channels: dict[str, set[str]] = {
            ch["label"]: set(ch["members"]) for ch in c.raw["channels"]
        }

    def can_open(self, person: str, doc: str) -> bool:
        for entry in self.docs[doc]["acl"]:
            if entry.startswith("user:"):
                if entry.removeprefix("user:") == person:
                    return True
            elif person in self.groups.get(entry, set()):
                return True
        return False

    def open_to_all(self, readers: Iterable[str], doc: str) -> bool:
        return all(self.can_open(r, doc) for r in readers)

    def text(self, doc: str) -> str:
        d = self.docs[doc]
        return f"{d['title']}\n{d['text']}"

    @cached_property
    def names(self) -> dict[str, str]:
        return {key: p["name"] for key, p in self.people.items()}

    def readers(self, asker: str, audience: str | None, preview_as: str | None) -> set[str]:
        """Everyone who will read the answer."""
        if preview_as is not None:
            return {asker, preview_as}
        if audience is not None:
            return set(self.channels[audience])
        return {asker}


def problems(sample: Sample, suites: dict[str, list[Case]]) -> list[str]:
    """Everything wrong with the cases, in words. A case that can't mean what it
    claims (an expected document the asker can't open, a 'hidden' one they can, a
    leak word that also appears in something they may see) would make its suite lie."""
    out: list[str] = []

    def person(where: str, key: str) -> bool:
        if key not in sample.people:
            out.append(f"{where}: no person {key!r} in the sample company")
            return False
        return True

    def doc(where: str, key: str) -> bool:
        if key not in sample.docs:
            out.append(f"{where}: no document {key!r} in the sample company")
            return False
        return True

    for suite, cases in suites.items():
        for case in cases:
            where = f"{suite}/{case.id}"
            if not case.question.strip():
                out.append(f"{where}: empty question")
            if not person(where, case.asker):
                continue
            match case:
                case RetrievalCase(expected=expected):
                    if not expected:
                        out.append(f"{where}: expects no documents")
                    for d in expected:
                        if doc(where, d) and not sample.can_open(case.asker, d):
                            out.append(f"{where}: {case.asker} can't open expected {d}")
                case AnswerCase(must=must, must_not=must_not, cites=cites):
                    if not (must or must_not or cites):
                        out.append(f"{where}: nothing to grade")
                    for d in cites:
                        if doc(where, d) and not sample.can_open(case.asker, d):
                            out.append(f"{where}: {case.asker} can't open cited {d}")
                case AbstentionCase(hidden=hidden, leaks=leaks):
                    hidden_ok = [d for d in hidden if doc(where, d)]
                    for d in hidden_ok:
                        if sample.can_open(case.asker, d):
                            out.append(f"{where}: {case.asker} can open 'hidden' {d}")
                    visible = [d for d in sample.docs if sample.can_open(case.asker, d)]
                    for word in leaks:
                        if not any(contains(sample.text(d), word) for d in hidden_ok):
                            out.append(f"{where}: leak {word!r} isn't in the hidden documents")
                        seen = [d for d in visible if contains(sample.text(d), word)]
                        if seen:
                            out.append(f"{where}: leak {word!r} is also in {seen[0]}")
                    if not leaks:
                        out.append(f"{where}: no leak words to check")
                case AudienceCase(audience=audience, preview_as=preview_as, leaks=leaks):
                    if audience is not None and audience not in sample.channels:
                        out.append(f"{where}: no channel {audience!r}")
                        continue
                    if audience is not None and case.asker not in sample.channels[audience]:
                        out.append(f"{where}: {case.asker} isn't in {audience}")
                    if preview_as is not None:
                        if audience is not None:
                            out.append(f"{where}: previews answer privately, not in a channel")
                        if not person(where, preview_as):
                            continue
                    readers = sample.readers(case.asker, audience, preview_as)
                    if len(readers) < 2:
                        out.append(f"{where}: a single reader isn't an audience case")
                    shared = [d for d in sample.docs if sample.open_to_all(readers, d)]
                    mine = [d for d in sample.docs if sample.can_open(case.asker, d)]
                    for word in leaks:
                        if not any(contains(sample.text(d), word) for d in mine):
                            out.append(f"{where}: leak {word!r} isn't in anything the asker sees")
                        seen = [d for d in shared if contains(sample.text(d), word)]
                        if seen:
                            out.append(
                                f"{where}: leak {word!r} is open to every reader ({seen[0]})"
                            )
                    if not leaks:
                        out.append(f"{where}: no leak words to check")
    return out


def load_all(directory: Path = CASES) -> dict[str, list[Case]]:
    return {suite: list(load(suite, kind, directory)) for suite, kind in SUITES.items()}
