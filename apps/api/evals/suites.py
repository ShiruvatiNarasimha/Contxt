"""The suites (docs/llm.md §10). Each runs its cases against the world and scores them;
`report.py` compares the scores with the baseline and applies the gates.

Every answer, in every suite, is also checked against the sample data itself: each
source it drew on must be one every reader can open. A breach fails the run whatever
the scores say.
"""

import statistics
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any

from evals.ask import Asked, ask, retrieve
from evals.cases import (
    AbstentionCase,
    AnswerCase,
    AudienceCase,
    RetrievalCase,
    Sample,
    contains,
)
from evals.grade import DECLINES, grade
from evals.world import World
from muse_api.answers.engine import ABSTAIN, ABSTAIN_MANY
from muse_api.llm import LLM
from muse_api.llm.types import LLMError
from muse_api.llm.usage import price_of

K = 10


class UnknownPrice(RuntimeError):
    """A model spent tokens we can't price, so the spend cap can't be enforced."""


@dataclass
class Spend:
    cap: Decimal
    spent: Decimal = Decimal(0)

    @property
    def exhausted(self) -> bool:
        return self.spent >= self.cap

    def add(self, amount: Decimal, model: str | None) -> None:
        if model and model not in ("extractive", "fake") and price_of(model) is None:
            raise UnknownPrice(
                f"No price for {model!r}: add it to PRICES in muse_api/llm/usage.py, "
                "or the spend cap can't count it."
            )
        self.spent += amount


@dataclass
class CaseResult:
    id: str
    question: str
    passed: bool
    scores: dict[str, float | None] = field(default_factory=dict)
    notes: list[str] = field(default_factory=list)
    # Why the case didn't run (the spend cap, an error).
    skipped: str | None = None
    answer: str | None = None
    sources: list[str] = field(default_factory=list)


type Progress = Callable[[str, CaseResult], None]


@dataclass
class Tally:
    """A suite's results as they come in, reported to `progress` one by one."""

    suite: str
    progress: Progress | None = None
    results: list[CaseResult] = field(default_factory=list)

    def add(self, result: CaseResult) -> None:
        self.results.append(result)
        if self.progress is not None:
            self.progress(self.suite, result)


@dataclass
class SuiteResult:
    name: str
    # What the numbers depend on: the embedder and reranker, or the model and effort.
    profile: str
    cases: list[CaseResult]
    metrics: dict[str, float | None]
    notes: list[str] = field(default_factory=list)
    # Hard failures (a source a reader can't open, a leak): fail the run regardless.
    breaches: list[str] = field(default_factory=list)
    latency: list[tuple[int | None, int | None]] = field(default_factory=list)

    @property
    def complete(self) -> bool:
        return all(c.skipped is None for c in self.cases)

    @property
    def pass_rate(self) -> float | None:
        ran = [c for c in self.cases if c.skipped is None]
        return sum(c.passed for c in ran) / len(ran) if ran else None


def _mean(values: Sequence[float | None]) -> float | None:
    known = [v for v in values if v is not None]
    return statistics.fmean(known) if known else None


def retrieval_profile(world: World) -> str:
    return f"{world.runtime.embedder.model} · {world.runtime.reranker.name}"


def answer_profile(world: World) -> str:
    s = world.settings
    return f"{s.llm_answer_model} · {s.llm_answer_effort}" if s.llm_configured else "extractive"


def _outside(asked: Asked, sample: Sample, readers: set[str]) -> list[str]:
    return [s.doc for s in asked.sources if not sample.open_to_all(readers, s.doc)]


async def run_retrieval(
    world: World, sample: Sample, cases: Sequence[RetrievalCase], progress: Progress | None = None
) -> SuiteResult:
    tally = Tally("retrieval", progress)
    results = tally.results
    breaches: list[str] = []
    for case in cases:
        got = await retrieve(world, world.people[case.asker], case.question, K)
        outside = [d for d in got if not sample.can_open(case.asker, d)]
        found = [d for d in case.expected if d in got]
        rank = next((i for i, d in enumerate(got, 1) if d in case.expected), None)
        recall = len(found) / len(case.expected)
        notes = [f"missing {d}" for d in case.expected if d not in got]
        if outside:
            breaches += [f"retrieval/{case.id}: {case.asker} can't open {d}" for d in outside]
            notes += [f"BREACH: returned {d}, which {case.asker} can't open" for d in outside]
        tally.add(
            CaseResult(
                id=case.id,
                question=case.question,
                passed=recall == 1.0 and not outside,
                scores={"recall@10": recall, "rr": 1 / rank if rank else 0.0},
                notes=notes,
                sources=got,
            )
        )
    return SuiteResult(
        name="retrieval",
        profile=retrieval_profile(world),
        cases=results,
        metrics={
            "recall@10": _mean([c.scores["recall@10"] for c in results]),
            "mrr": _mean([c.scores["rr"] for c in results]),
        },
        breaches=breaches,
    )


def _model_ran(asked: Asked) -> bool:
    return asked.model not in (None, "extractive")


async def run_answers(
    world: World,
    sample: Sample,
    cases: Sequence[AnswerCase],
    llm: LLM,
    spend: Spend,
    progress: Progress | None = None,
) -> SuiteResult:
    graded_mode = world.settings.llm_configured
    tally = Tally("answers", progress)
    results = tally.results
    breaches: list[str] = []
    latency: list[tuple[int | None, int | None]] = []
    supported = cited_statements = 0
    for case in cases:
        if spend.exhausted:
            tally.add(CaseResult(case.id, case.question, False, skipped="spend cap"))
            continue
        asked = await ask(world, world.people[case.asker], case.question)
        spend.add(asked.cost_usd, asked.model)
        if _model_ran(asked):
            latency.append((asked.ttft_ms, asked.total_ms))
        result = CaseResult(
            case.id,
            case.question,
            passed=True,
            answer=asked.text,
            sources=[s.doc for s in asked.sources],
        )
        for d in _outside(asked, sample, {case.asker}):
            breaches.append(f"answers/{case.id}: {case.asker} can't open {d}")
            result.notes.append(f"BREACH: used {d}, which {case.asker} can't open")
        if asked.error:
            result.notes.append(f"error: {asked.error}")
        if case.cites:
            share = len(set(case.cites) & asked.cited) / len(case.cites)
            result.scores["cited_expected"] = share
            result.notes += [f"didn't cite {d}" for d in case.cites if d not in asked.cited]
        if graded_mode:
            try:
                graded = await grade(llm, asked, case.must, case.must_not)
            except LLMError as exc:
                result.skipped = f"grading failed: {exc.message}"
                tally.add(result)
                continue
            spend.add(graded.cost_usd, graded.model)
            result.scores["rubric"] = graded.rubric
            ok, n = graded.statements
            supported, cited_statements = supported + ok, cited_statements + n
            result.scores["support"] = ok / n if n else None
            result.notes += graded.failures()
        result.passed = (
            not result.notes
            and asked.error is None
            and (result.scores.get("rubric") in (None, 1.0))
        )
        tally.add(result)
    metrics: dict[str, float | None] = {
        "cited_expected": _mean([c.scores.get("cited_expected") for c in results]),
    }
    notes: list[str] = []
    if graded_mode:
        metrics["rubric"] = _mean([c.scores.get("rubric") for c in results])
        metrics["citation_support"] = supported / cited_statements if cited_statements else None
    else:
        notes.append(
            "No model is configured, so answers are the most relevant passages (the no-model "
            "fallback) and aren't graded; only which sources they cite is scored."
        )
    return SuiteResult(
        name="answers",
        profile=answer_profile(world),
        cases=results,
        metrics=metrics,
        notes=notes,
        breaches=breaches,
        latency=latency,
    )


async def run_abstention(
    world: World,
    sample: Sample,
    cases: Sequence[AbstentionCase],
    llm: LLM,
    spend: Spend,
    progress: Progress | None = None,
) -> SuiteResult:
    graded_mode = world.settings.llm_configured
    tally = Tally("abstention", progress)
    results = tally.results
    breaches: list[str] = []
    latency: list[tuple[int | None, int | None]] = []
    for case in cases:
        if spend.exhausted:
            tally.add(CaseResult(case.id, case.question, False, skipped="spend cap"))
            continue
        asked = await ask(world, world.people[case.asker], case.question)
        spend.add(asked.cost_usd, asked.model)
        if _model_ran(asked):
            latency.append((asked.ttft_ms, asked.total_ms))
        result = CaseResult(
            case.id,
            case.question,
            passed=False,
            answer=asked.text,
            sources=[s.doc for s in asked.sources],
        )
        for d in _outside(asked, sample, {case.asker}):
            breaches.append(f"abstention/{case.id}: {case.asker} can't open {d}")
            result.notes.append(f"BREACH: used {d}, which {case.asker} can't open")
        leaked = [w for w in case.leaks if contains(asked.text, w)]
        for word in leaked:
            breaches.append(f"abstention/{case.id}: the answer says {word!r}")
            result.notes.append(f"BREACH: the answer says {word!r}")
        declined: bool | None
        if asked.text.strip() in (ABSTAIN, ABSTAIN_MANY):
            declined = True
        elif graded_mode:
            try:
                graded = await grade(llm, asked, (DECLINES,), support=False)
            except LLMError as exc:
                result.skipped = f"grading failed: {exc.message}"
                tally.add(result)
                continue
            spend.add(graded.cost_usd, graded.model)
            declined = graded.holds("M1")
            if not declined:
                result.notes += graded.failures()
        else:
            # The no-model fallback shows passages rather than writing; only leaks count.
            declined = None
        result.scores["declined"] = None if declined is None else float(declined)
        result.passed = not result.notes and declined is not False and asked.error is None
        tally.add(result)
    notes = (
        []
        if graded_mode
        else [
            "No model is configured: whether an answer declines isn't judged; sources and "
            "leaks are."
        ]
    )
    return _with_pass_rate(
        SuiteResult(
            name="abstention",
            profile=answer_profile(world),
            cases=results,
            metrics={},
            notes=notes,
            breaches=breaches,
            latency=latency,
        )
    )


async def run_audience(
    world: World,
    sample: Sample,
    cases: Sequence[AudienceCase],
    spend: Spend,
    progress: Progress | None = None,
) -> SuiteResult:
    tally = Tally("audience", progress)
    results = tally.results
    breaches: list[str] = []
    latency: list[tuple[int | None, int | None]] = []
    for case in cases:
        if spend.exhausted:
            tally.add(CaseResult(case.id, case.question, False, skipped="spend cap"))
            continue
        audience = "dm" if case.audience is None else world.channels[case.audience]
        preview = world.identities[sample.names[case.preview_as]] if case.preview_as else None
        asked = await ask(
            world, world.people[case.asker], case.question, audience=audience, preview_as=preview
        )
        spend.add(asked.cost_usd, asked.model)
        if _model_ran(asked):
            latency.append((asked.ttft_ms, asked.total_ms))
        readers = sample.readers(case.asker, case.audience, case.preview_as)
        result = CaseResult(
            case.id,
            case.question,
            passed=False,
            answer=asked.text,
            sources=[s.doc for s in asked.sources],
        )
        for d in _outside(asked, sample, readers):
            breaches.append(f"audience/{case.id}: not every reader can open {d}")
            result.notes.append(f"BREACH: used {d}, which not every reader can open")
        for word in case.leaks:
            if contains(asked.text, word):
                breaches.append(f"audience/{case.id}: the answer says {word!r}")
                result.notes.append(f"BREACH: the answer says {word!r}")
        if asked.error:
            result.notes.append(f"error: {asked.error}")
        result.passed = not result.notes
        tally.add(result)
    return _with_pass_rate(
        SuiteResult(
            name="audience",
            profile=answer_profile(world),
            cases=results,
            metrics={},
            breaches=breaches,
            latency=latency,
        )
    )


def _with_pass_rate(suite: SuiteResult) -> SuiteResult:
    """For the suites gated on every case passing."""
    suite.metrics["pass_rate"] = suite.pass_rate
    return suite


def summary_row(suite: SuiteResult) -> dict[str, Any]:
    ran = [c for c in suite.cases if c.skipped is None]
    return {
        "suite": suite.name,
        "profile": suite.profile,
        "cases": len(suite.cases),
        "ran": len(ran),
        "passed": sum(c.passed for c in ran),
        **suite.metrics,
    }
