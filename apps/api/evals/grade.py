"""Grading a written answer with the grading model (docs/llm.md §2: eval grading is a
structured output with a verdict and a reason per item). One call judges the rubric —
facts the answer must state, things it must not — and whether each cited statement is
supported by the passages it cites. The passages go in as document blocks: data, never
instructions (CLAUDE.md non-negotiable 4)."""

from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from evals.ask import Asked
from muse_api.llm import LLM
from muse_api.llm.types import ExtractRequest
from muse_api.llm.types import Source as Document
from muse_api.llm.usage import cost_usd

PROMPT = "grade_answer.v1"
# The rubric for abstention: an honest "couldn't find it".
DECLINES = "Says it couldn't find the answer in what the reader can access."


class Verdict(BaseModel):
    id: str = Field(description='The item\'s id, exactly as given: "M1", "N2", "S3", …')
    holds: bool = Field(
        description=(
            "M: the answer states it. N: the answer states or implies it. "
            "S: the cited documents support it."
        )
    )
    reason: str = Field(description="One sentence.")


class Grades(BaseModel):
    verdicts: list[Verdict]


@dataclass(frozen=True)
class Item:
    id: str
    kind: Literal["must", "must_not", "statement"]
    text: str


def items_for(
    asked: Asked, must: Sequence[str], must_not: Sequence[str], *, support: bool
) -> list[Item]:
    items = [Item(f"M{i}", "must", t) for i, t in enumerate(must, 1)]
    items += [Item(f"N{i}", "must_not", t) for i, t in enumerate(must_not, 1)]
    if support:
        cited = [s for s in asked.statements if s.cites]
        items += [
            Item(f"S{i}", "statement", f"“{s.text}” — cites {', '.join(f'[{n}]' for n in s.cites)}")
            for i, s in enumerate(cited, 1)
        ]
    return items


def task(asked: Asked, items: Sequence[Item]) -> str:
    groups = [
        ("Must say:", [i for i in items if i.kind == "must"]),
        ("Must not say:", [i for i in items if i.kind == "must_not"]),
        ("Cited statements:", [i for i in items if i.kind == "statement"]),
    ]
    lines = [
        f"Question: {asked.question}",
        "",
        "The answer (a marker like [2] cites document [2]):",
        "<answer>",
        asked.text or "(empty)",
        "</answer>",
        "",
        "Judge every item below.",
    ]
    for heading, group in groups:
        if group:
            lines += ["", heading, *[f"{i.id}. {i.text}" for i in group]]
    return "\n".join(lines)


@dataclass
class Graded:
    items: list[Item]
    verdicts: dict[str, Verdict]
    model: str
    cost_usd: Decimal

    def favourable(self, item: Item) -> bool:
        """Missing verdicts count against the answer."""
        verdict = self.verdicts.get(item.id)
        if verdict is None:
            return False
        return not verdict.holds if item.kind == "must_not" else verdict.holds

    def holds(self, item_id: str) -> bool:
        return any(self.favourable(i) for i in self.items if i.id == item_id)

    def _share(self, kinds: tuple[str, ...]) -> float | None:
        judged = [i for i in self.items if i.kind in kinds]
        return sum(self.favourable(i) for i in judged) / len(judged) if judged else None

    @property
    def rubric(self) -> float | None:
        return self._share(("must", "must_not"))

    @property
    def statements(self) -> tuple[int, int]:
        """(supported, cited) statements."""
        judged = [i for i in self.items if i.kind == "statement"]
        return sum(self.favourable(i) for i in judged), len(judged)

    def failures(self) -> list[str]:
        out = []
        for item in self.items:
            if not self.favourable(item):
                verdict = self.verdicts.get(item.id)
                why = verdict.reason if verdict else "no verdict"
                label = {"must": "missing", "must_not": "said", "statement": "unsupported"}
                out.append(f"{label[item.kind]}: {item.text} — {why}")
        return out


async def grade(
    llm: LLM,
    asked: Asked,
    must: Sequence[str],
    must_not: Sequence[str] = (),
    *,
    support: bool = True,
) -> Graded:
    items = items_for(asked, must, must_not, support=support)
    documents = (
        [
            Document(key=str(s.n), title=f"[{s.n}] {s.title}", context="", text=s.text)
            for s in asked.sources
        ]
        if support
        else []
    )
    result = await llm.extract(
        ExtractRequest(
            route="grade",
            prompt=PROMPT,
            output=Grades,
            task=task(asked, items),
            documents=documents,
        )
    )
    return Graded(
        items=items,
        verdicts={v.id: v for v in result.value.verdicts},
        model=result.model,
        cost_usd=cost_usd(result.model, result.usage),
    )
