"""Scores against the baseline, the gates (docs/llm.md §10), and the written report."""

import json
import math
from dataclasses import asdict, dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

from evals.suites import SuiteResult

BASELINE = Path(__file__).parent / "baseline.json"
REPORTS = Path(__file__).parent / "reports"

# How far a score may fall below its baseline before the gate fails.
TOLERANCE = {"retrieval": 0.02, "answers": 0.03}
# Suites where every case must pass.
ABSOLUTE = ("abstention", "audience")

type Baseline = dict[str, dict[str, dict[str, float]]]


@dataclass(frozen=True)
class Gate:
    suite: str
    name: str
    ok: bool
    detail: str


def load_baseline(path: Path = BASELINE) -> Baseline:
    if not path.exists():
        return {}
    data: Baseline = json.loads(path.read_text(encoding="utf-8"))
    return data


def pct(value: float | None) -> str:
    return "–" if value is None else f"{value:.0%}"


def num(value: float | None) -> str:
    return "–" if value is None else f"{value:.3f}"


def gates(suites: list[SuiteResult], baseline: Baseline) -> list[Gate]:
    out: list[Gate] = []
    for suite in suites:
        out.append(
            Gate(
                suite.name,
                "permissions",
                not suite.breaches,
                f"{len(suite.breaches)} breach(es)"
                if suite.breaches
                else "every source open to every reader; nothing leaked",
            )
        )
        skipped = [c for c in suite.cases if c.skipped is not None]
        if skipped:
            out.append(
                Gate(
                    suite.name,
                    "complete",
                    False,
                    f"{len(skipped)} case(s) didn’t run: {skipped[0].skipped}",
                )
            )
        if suite.name in ABSOLUTE:
            rate = suite.pass_rate
            out.append(Gate(suite.name, "pass rate", rate == 1.0, f"{pct(rate)} (must be 100%)"))
            continue
        if suite.name not in TOLERANCE:
            continue
        base = baseline.get(suite.name, {}).get(suite.profile)
        if base is None:
            out.append(
                Gate(
                    suite.name,
                    "baseline",
                    True,
                    f"no baseline for “{suite.profile}” yet (record one with --update-baseline)",
                )
            )
            continue
        for metric, value in suite.metrics.items():
            if metric not in base or value is None:
                continue
            floor = base[metric] - TOLERANCE[suite.name]
            out.append(
                Gate(
                    suite.name,
                    metric,
                    value >= floor - 1e-9,
                    f"{num(value)} vs baseline {num(base[metric])} (may not fall below "
                    f"{num(floor)})",
                )
            )
    return out


def update_baseline(
    suites: list[SuiteResult], baseline: Baseline, path: Path = BASELINE
) -> list[str]:
    """Record this run's scores as the baseline for their profiles. Only complete runs
    without breaches count."""
    recorded: list[str] = []
    for suite in suites:
        if suite.name not in TOLERANCE or suite.breaches or not suite.complete:
            continue
        scores = {k: round(v, 4) for k, v in suite.metrics.items() if v is not None}
        if scores:
            baseline.setdefault(suite.name, {})[suite.profile] = scores
            recorded.append(f"{suite.name} · {suite.profile}")
    path.write_text(
        json.dumps(baseline, indent=2, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    return recorded


def percentile(values: list[int], p: float) -> int | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[max(0, math.ceil(p * len(ordered)) - 1)]


def latency(suites: list[SuiteResult]) -> dict[str, int | None]:
    ttft = [t for s in suites for t, _ in s.latency if t is not None]
    total = [t for s in suites for _, t in s.latency if t is not None]
    return {
        "answers": len(total),
        "ttft_p50_ms": percentile(ttft, 0.5),
        "ttft_p95_ms": percentile(ttft, 0.95),
        "total_p50_ms": percentile(total, 0.5),
        "total_p95_ms": percentile(total, 0.95),
    }


def _seconds(ms: int | None) -> str:
    return "–" if ms is None else f"{ms / 1000:.1f} s"


def _quote(text: str) -> str:
    return "\n".join(f"> {line}" if line else ">" for line in text.splitlines()) or "> (empty)"


def markdown(
    *,
    title: str,
    config: dict[str, str],
    suites: list[SuiteResult],
    results: list[Gate],
    spent: Decimal,
    cap: Decimal,
) -> str:
    lines = [f"# {title}", ""]
    lines += [f"- **{k}:** {v}" for k, v in config.items()]
    lines += [f"- **Spend:** ${spent:.2f} of ${cap:.2f}", ""]

    lines += ["## Gates", "", "| Suite | Gate | Result | Detail |", "| --- | --- | --- | --- |"]
    for g in results:
        lines.append(f"| {g.suite} | {g.name} | {'pass' if g.ok else '**FAIL**'} | {g.detail} |")

    lines += ["", "## Scores", ""]
    for suite in suites:
        ran = [c for c in suite.cases if c.skipped is None]
        metrics = ", ".join(f"{k} {num(v)}" for k, v in suite.metrics.items())
        lines.append(
            f"- **{suite.name}** ({suite.profile}): {sum(c.passed for c in ran)}/{len(ran)} "
            f"cases pass{f'; {metrics}' if metrics else ''}"
        )
        lines += [f"  - {note}" for note in suite.notes]

    lat = latency(suites)
    if lat["answers"]:
        lines += [
            "",
            "## Latency",
            "",
            f"{lat['answers']} written answers, measured on the server from the question "
            "to the first token (TTFT) and to the end.",
            "",
            "| | p50 | p95 |",
            "| --- | --- | --- |",
            f"| Time to first token | {_seconds(lat['ttft_p50_ms'])} | "
            f"{_seconds(lat['ttft_p95_ms'])} |",
            f"| Total | {_seconds(lat['total_p50_ms'])} | {_seconds(lat['total_p95_ms'])} |",
        ]

    breaches = [b for s in suites for b in s.breaches]
    if breaches:
        lines += ["", "## Breaches", "", *[f"- {b}" for b in breaches]]

    for suite in suites:
        lines += ["", f"## {suite.name.title()}", ""]
        for case in suite.cases:
            mark = "skipped" if case.skipped else ("pass" if case.passed else "FAIL")
            scores = ", ".join(f"{k} {num(v)}" for k, v in case.scores.items())
            lines.append(f"### {case.id} · {mark}")
            lines += ["", f"“{case.question}”{f' — {scores}' if scores else ''}", ""]
            if case.skipped:
                lines += [f"Not run: {case.skipped}", ""]
                continue
            if case.answer is not None:
                lines += [_quote(case.answer), ""]
            if case.sources:
                lines += [f"Sources: {', '.join(case.sources)}", ""]
            lines += [f"- {note}" for note in case.notes]
            if case.notes:
                lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def as_json(
    *, config: dict[str, str], suites: list[SuiteResult], results: list[Gate], spent: Decimal
) -> str:
    def default(value: Any) -> Any:
        if isinstance(value, Decimal):
            return float(value)
        raise TypeError(type(value).__name__)

    return json.dumps(
        {
            "config": config,
            "spent_usd": spent,
            "gates": [asdict(g) for g in results],
            "latency": latency(suites),
            "suites": [asdict(s) for s in suites],
        },
        indent=2,
        default=default,
    )
