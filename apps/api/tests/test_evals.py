"""The eval suites' own machinery (apps/api/evals): the cases mean what they claim,
answers turn into gradable statements, grading and gates score the way the README says.
Running the suites themselves is `make eval`."""

import json
from decimal import Decimal
from pathlib import Path

import pytest

from evals.ask import Asked, Source, Statement, render
from evals.cases import (
    AbstentionCase,
    AudienceCase,
    Case,
    RetrievalCase,
    Sample,
    contains,
    load,
    load_all,
    problems,
)
from evals.grade import Grades, Verdict, grade
from evals.report import gates, percentile, update_baseline
from evals.suites import CaseResult, Spend, SuiteResult, UnknownPrice
from muse_api.llm.fake import FakeLLM


def test_the_committed_cases_are_valid() -> None:
    suites = load_all()
    assert all(suites.values())
    assert problems(Sample(), suites) == []


def test_cases_that_cannot_mean_what_they_claim_are_caught() -> None:
    bad: dict[str, list[Case]] = {
        "retrieval": [
            # Sam can't open the board deck, so it can't be an expected result for him.
            RetrievalCase("deck", "sam", "Q3 board update?", ("slides-q3-board",)),
            RetrievalCase("ghost", "nobody", "Anything?", ("notion-atlas-plan",)),
        ],
        "abstention": [
            # Tom can open the deck: nothing is hidden from him.
            AbstentionCase("open", "tom", "NRR?", hidden=("slides-q3-board",), leaks=("118%",)),
            # "Atlas" is everywhere Sam looks: finding it proves nothing.
            AbstentionCase("vague", "sam", "Board?", hidden=("slides-q3-board",), leaks=("Atlas",)),
        ],
        "audience": [
            # Oct 14 is open to everyone in #launch-atlas.
            AudienceCase("public", "tom", "When?", leaks=("Oct 14",), audience="#launch-atlas"),
            AudienceCase("alone", "tom", "Anything?", leaks=("118%",)),
        ],
    }
    found = "\n".join(problems(Sample(), bad))
    assert "retrieval/deck: sam can't open expected slides-q3-board" in found
    assert "retrieval/ghost: no person 'nobody'" in found
    assert "abstention/open: tom can open 'hidden' slides-q3-board" in found
    assert "abstention/vague: leak 'Atlas' is also in" in found
    assert "audience/public: leak 'Oct 14' is open to every reader" in found
    assert "audience/alone: a single reader isn't an audience case" in found


def test_unknown_keys_in_a_case_file_are_errors(tmp_path: Path) -> None:
    (tmp_path / "retrieval.toml").write_text(
        '[[case]]\nid = "x"\nasker = "tom"\nquestion = "q"\nexpect = ["a"]\n', encoding="utf-8"
    )
    with pytest.raises(ValueError, match="case 'x'"):
        load("retrieval", RetrievalCase, tmp_path)


def test_the_sample_says_who_can_open_what() -> None:
    sample = Sample()
    assert sample.can_open("tom", "slides-q3-board")
    assert not sample.can_open("sam", "slides-q3-board")
    # Marcus's mailbox is his alone.
    assert not sample.can_open("tom", "gmail-acme-invoices")
    assert sample.readers("tom", "#deal-acme", None) == {"tom", "marcus", "dana"}
    assert sample.readers("tom", None, "sam") == {"tom", "sam"}
    assert sample.readers("tom", None, None) == {"tom"}


def test_leak_matching_ignores_case_quotes_and_spacing() -> None:
    assert contains("We’re at 12%\u00a0off", "we're at 12% off")
    assert not contains("0.12–0.2% equity", "12%")


def test_statements_are_text_and_the_citations_that_close_it() -> None:
    view = {
        "blocks": [
            {
                "kind": "p",
                "runs": [
                    {"t": "Atlas moved to "},
                    {"strong": "Oct 14"},
                    {"t": "."},
                    {"cite": 1},
                    {"cite": 3},
                    {"t": " Load tests failed."},
                    {"cite": 2},
                    {"t": " Want a summary?"},
                ],
            },
            {"kind": "li", "runs": [{"t": "A list item"}, {"cite": 4}]},
        ]
    }
    text, statements = render(view)
    assert text == (
        "Atlas moved to **Oct 14**.[1][3] Load tests failed.[2] Want a summary?\n- A list item[4]"
    )
    assert statements == [
        Statement("Atlas moved to **Oct 14**.", (1, 3)),
        Statement("Load tests failed.", (2,)),
        Statement("Want a summary?", ()),
        Statement("A list item", (4,)),
    ]


def asked() -> Asked:
    return Asked(
        question="Why did Atlas slip?",
        status="done",
        abstained=False,
        text="A.[1] B.[2] Want more?",
        statements=[Statement("A.", (1,)), Statement("B.", (2,)), Statement("Want more?", ())],
        sources=[
            Source(1, "linear-atl-212", True, "Load test at 2,000 rps failed.", "ATL-212"),
            Source(2, "meet-launch-sync", True, "Okay — Oct 14.", "Launch sync"),
        ],
        model="fake",
        ttft_ms=900,
        total_ms=4000,
        cost_usd=Decimal(0),
    )


async def test_grading_scores_the_rubric_and_citation_support() -> None:
    llm = FakeLLM()
    llm.extracted = [
        Grades(
            verdicts=[
                Verdict(id="M1", holds=True, reason="Stated."),
                Verdict(id="M2", holds=False, reason="Not mentioned."),
                Verdict(id="N1", holds=False, reason="Not said."),
                Verdict(id="S1", holds=True, reason="In [1]."),
                Verdict(id="S2", holds=False, reason="[2] doesn't say that."),
            ]
        )
    ]
    graded = await grade(llm, asked(), ["It moved.", "Load tests failed."], ["It's on time."])
    assert graded.rubric == pytest.approx(2 / 3)
    # Only statements with citations are judged for support.
    assert graded.statements == (1, 2)
    assert graded.failures() == [
        "missing: Load tests failed. — Not mentioned.",
        "unsupported: “B.” — cites [2] — [2] doesn't say that.",
    ]
    request = llm.extract_requests[0]
    assert (request.route, request.prompt) == ("grade", "grade_answer.v1")
    # The passages are documents, never part of the task text.
    assert [d.text for d in request.documents] == [s.text for s in asked().sources]
    assert "Load test at 2,000 rps" not in request.task
    assert "M2. Load tests failed." in request.task
    assert "N1. It's on time." in request.task
    assert "S2. “B.” — cites [2]" in request.task


async def test_a_missing_verdict_counts_against_the_answer() -> None:
    llm = FakeLLM()
    llm.extracted = [Grades(verdicts=[Verdict(id="M1", holds=True, reason="Stated.")])]
    graded = await grade(llm, asked(), ["It moved."], ["It's on time."], support=False)
    assert graded.rubric == 0.5
    assert graded.failures() == ["said: It's on time. — no verdict"]
    assert llm.extract_requests[0].documents == []


def suite(
    name: str,
    *,
    passed: bool = True,
    metrics: dict[str, float | None] | None = None,
    breaches: list[str] | None = None,
    skipped: str | None = None,
) -> SuiteResult:
    return SuiteResult(
        name=name,
        profile="p",
        cases=[CaseResult("c", "q", passed, skipped=skipped)],
        metrics=metrics or {},
        breaches=breaches or [],
    )


def test_gates_allow_small_drops_and_fail_larger_ones() -> None:
    baseline = {"retrieval": {"p": {"recall@10": 0.90, "mrr": 0.80}}}
    ok = gates([suite("retrieval", metrics={"recall@10": 0.885, "mrr": 0.80})], baseline)
    assert all(g.ok for g in ok)
    worse = gates([suite("retrieval", metrics={"recall@10": 0.87, "mrr": 0.80})], baseline)
    assert [g.name for g in worse if not g.ok] == ["recall@10"]
    # No baseline for this profile yet: nothing to regress against.
    fresh = gates([suite("retrieval", metrics={"recall@10": 0.1})], {})
    assert all(g.ok for g in fresh)


def test_breaches_incomplete_runs_and_absolute_suites_fail() -> None:
    results = gates(
        [
            suite("audience", breaches=["audience/x: not every reader can open d"]),
            suite("abstention", passed=False),
            suite("answers", skipped="spend cap"),
        ],
        {},
    )
    failed = {(g.suite, g.name) for g in results if not g.ok}
    assert failed == {
        ("audience", "permissions"),
        ("abstention", "pass rate"),
        ("answers", "complete"),
    }


def test_the_baseline_records_only_complete_clean_runs(tmp_path: Path) -> None:
    path = tmp_path / "baseline.json"
    recorded = update_baseline(
        [
            suite("retrieval", metrics={"recall@10": 0.91234, "mrr": None}),
            suite("answers", metrics={"rubric": 0.5}, skipped="spend cap"),
        ],
        {},
        path,
    )
    assert recorded == ["retrieval · p"]
    assert json.loads(path.read_text()) == {"retrieval": {"p": {"recall@10": 0.9123}}}


def test_spend_stops_at_the_cap_and_refuses_unpriced_models() -> None:
    spend = Spend(cap=Decimal("1"))
    spend.add(Decimal("0.6"), "claude-opus-5")
    assert not spend.exhausted
    spend.add(Decimal("0.4"), "claude-opus-5-20260915")
    assert spend.exhausted
    spend.add(Decimal(0), "extractive")
    with pytest.raises(UnknownPrice):
        spend.add(Decimal(0), "a-model-without-a-price")


def test_percentiles() -> None:
    assert percentile([], 0.5) is None
    assert percentile([400, 100, 300, 200], 0.5) == 200
    assert percentile([400, 100, 300, 200], 0.95) == 400
