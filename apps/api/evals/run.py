"""`python -m evals` (or `make eval`): build the world, run the suites, apply the gates,
write the report. Exit status: 0 when every gate passes, 1 when a gate fails, 2 when
the run is incomplete (spend cap, unpriced model, bad cases) — incomplete never counts
as a pass.
"""

import argparse
import asyncio
import subprocess
import sys
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

from evals.cases import (
    AbstentionCase,
    AnswerCase,
    AudienceCase,
    Case,
    RetrievalCase,
    Sample,
    load_all,
    problems,
)
from evals.report import (
    REPORTS,
    as_json,
    gates,
    load_baseline,
    markdown,
    num,
    update_baseline,
)
from evals.suites import (
    CaseResult,
    Spend,
    SuiteResult,
    UnknownPrice,
    answer_profile,
    retrieval_profile,
    run_abstention,
    run_answers,
    run_audience,
    run_retrieval,
)
from evals.world import eval_settings, open_world, scratch_dir

ORDER = ("retrieval", "answers", "abstention", "audience")


def say(text: str = "") -> None:
    sys.stdout.write(f"{text}\n")
    sys.stdout.flush()


def progress(suite: str, case: CaseResult) -> None:
    mark = "·" if case.skipped else ("✓" if case.passed else "✗")
    scores = "  ".join(f"{k} {num(v)}" for k, v in case.scores.items())
    say(f"  {mark} {suite}/{case.id}  {scores}".rstrip())
    for note in case.notes[:4]:
        say(f"      {note}")


def git_sha() -> str:
    try:
        done = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],  # noqa: S607
            capture_output=True,
            text=True,
            check=True,
            timeout=5,
        )
    except (OSError, subprocess.SubprocessError):
        return "unknown"
    return done.stdout.strip()


def parse(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="python -m evals",
        description="Run Luno's eval suites on the Halcyon sample company.",
    )
    parser.add_argument(
        "--suite", action="append", choices=ORDER, help="Only this suite (repeatable)."
    )
    parser.add_argument("--case", action="append", help="Only cases with this id (repeatable).")
    parser.add_argument(
        "--max-usd",
        type=Decimal,
        default=Decimal("5"),
        help="Stop spending on model calls past this many US dollars (default 5).",
    )
    parser.add_argument(
        "--update-baseline",
        action="store_true",
        help="Record this run's scores as the baseline for its configuration.",
    )
    parser.add_argument("--report-dir", type=Path, default=REPORTS)
    return parser.parse_args(argv)


async def run(args: argparse.Namespace) -> int:
    sample = Sample()
    suites = load_all()
    found = problems(sample, suites)
    if found:
        say("The eval cases have problems:")
        for p in found:
            say(f"  - {p}")
        return 2
    chosen = [s for s in ORDER if not args.suite or s in args.suite]
    selected: dict[str, list[Case]] = {
        s: [c for c in suites[s] if not args.case or c.id in args.case] for s in chosen
    }
    askers = {c.asker for cases in selected.values() for c in cases}

    settings = eval_settings(scratch_dir())
    spend = Spend(cap=args.max_usd)
    started = datetime.now(UTC)
    say(f"Building the Halcyon world in {settings.database_url.rsplit('/', 1)[-1]}…")
    results: list[SuiteResult] = []
    incomplete: list[str] = []
    async with open_world(settings, askers) as world:
        llm = world.runtime.llm
        config = {
            "Commit": git_sha(),
            "Retrieval": retrieval_profile(world),
            "Answers": answer_profile(world),
            "Grader": f"{settings.llm_grade_model} · {settings.llm_grade_effort}"
            if settings.llm_configured
            else "none (no model configured)",
        }
        for k, v in config.items():
            say(f"{k}: {v}")
        say()
        try:
            for name in chosen:
                cases = selected[name]
                if not cases:
                    continue
                say(f"{name} ({len(cases)} cases)")
                match name:
                    case "retrieval":
                        suite = await run_retrieval(
                            world, sample, _only(cases, RetrievalCase), progress
                        )
                    case "answers":
                        suite = await run_answers(
                            world, sample, _only(cases, AnswerCase), llm, spend, progress
                        )
                    case "abstention":
                        suite = await run_abstention(
                            world, sample, _only(cases, AbstentionCase), llm, spend, progress
                        )
                    case _:
                        suite = await run_audience(
                            world, sample, _only(cases, AudienceCase), spend, progress
                        )
                results.append(suite)
                say()
        except UnknownPrice as exc:
            incomplete.append(str(exc))

    baseline = load_baseline()
    outcome = gates(results, baseline)
    title = f"Luno evals · {started:%Y-%m-%d %H:%M} UTC"
    args.report_dir.mkdir(parents=True, exist_ok=True)
    stem = args.report_dir / f"{started:%Y%m%d-%H%M%S}"
    stem.with_suffix(".md").write_text(
        markdown(
            title=title,
            config=config,
            suites=results,
            results=outcome,
            spent=spend.spent,
            cap=spend.cap,
        ),
        encoding="utf-8",
    )
    stem.with_suffix(".json").write_text(
        as_json(config=config, suites=results, results=outcome, spent=spend.spent),
        encoding="utf-8",
    )

    say("Gates")
    for g in outcome:
        say(f"  {'✓' if g.ok else '✗'} {g.suite} · {g.name}: {g.detail}")
    for reason in incomplete:
        say(f"  ✗ incomplete: {reason}")
    say(f"Spent ${spend.spent:.2f} of ${spend.cap:.2f}. Report: {stem.with_suffix('.md')}")

    if args.update_baseline:
        recorded = update_baseline(results, baseline)
        say(f"Baseline recorded for: {', '.join(recorded) or 'nothing (incomplete or breached)'}")

    if incomplete or any(not s.complete for s in results):
        return 2
    return 0 if all(g.ok for g in outcome) else 1


def _only[C](cases: list[Case], kind: type[C]) -> list[C]:
    return [c for c in cases if isinstance(c, kind)]


def main(argv: list[str] | None = None) -> int:
    return asyncio.run(run(parse(argv)))
