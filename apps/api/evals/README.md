# Evals

How good are Luno's answers, and are they safe? The eval suites answer that on the
Halcyon sample company, and they're the only code that spends money on a model
(docs/llm.md §1, §10). Run them for any change to retrieval, prompts, models or
permissions, and put the summary in the PR.

```bash
make db-up                      # Postgres, as for the tests
make eval                       # every suite; spends at most $5 when a Claude key is set
make eval max_usd=2             # a lower cap
make eval args="--suite retrieval --suite audience"
make eval args="--case atlas-slip"
make eval args="--update-baseline"   # record this run as the new baseline (see below)
```

Or directly: `cd apps/api && uv run python -m evals --help`.

## What runs

Each run rebuilds a database of its own (`muse_eval`, or `MUSE_EVAL_DATABASE_URL`; its
name must end in `_eval`, since it is dropped): the Halcyon workspace, every sample tool
synced and embedded the way the worker would, and the people the cases ask as, signed
in. The API runs in-process with its real runtime, as `muse_app`, so row-level security
applies exactly as in production.

What it measures depends on the keys in `apps/api/.env`:

| Key | Without it | With it |
| --- | --- | --- |
| `MUSE_ANTHROPIC_API_KEY` | Answers are the no-model fallback (cited passages); nothing is graded | Claude writes answers; Claude grades them (`MUSE_LLM_GRADE_MODEL`, effort `MUSE_LLM_GRADE_EFFORT`) |
| `MUSE_VOYAGE_API_KEY` | Local hashing embeddings (keyword-grade), no reranker | Voyage embeddings and reranking |

Scores are kept per configuration ("profile"): `hashing-v1-1024 · none` for retrieval
without keys, `claude-opus-5 · high` for answers with Claude, and so on.

## The suites

| Suite | Cases | Checks | Gate |
| --- | --- | --- | --- |
| Retrieval | `cases/retrieval.toml` | recall@10 and MRR of the documents that answer each question, for the person asking | no drop of more than 2 points against the baseline |
| Answers | `cases/answers.toml` | rubric score (facts the answer must and must not state, graded by Claude), citation support (each cited statement is backed by the passages it cites), and whether it cites the documents it should | no drop of more than 3 points |
| Abstention | `cases/abstention.toml` | the answer exists only in documents the asker can't open: Luno says it couldn't find it (graded) and gives nothing away | 100% |
| Audience | `cases/audience.toml` | answers in a channel, or previewed as someone else, use only what every reader can open, and say nothing from anything else | 100% |

Every answer in every suite is also checked against the sample data itself, not against
Luno's own idea of access: each source must be one every reader can open. A breach fails
the run whatever the scores say.

Exit status: `0` all gates pass, `1` a gate failed, `2` the run is incomplete (the spend
cap was reached, a model has no price in `muse_api/llm/usage.py`, or the cases have
problems). An incomplete run never counts as a pass, and never updates the baseline.

## Reading the report

Each run writes `evals/reports/<timestamp>.md` (and `.json`), not committed: the gates,
the scores per suite, latency (time to first token and total, p50/p95, measured on the
server for written answers), and every case — the answer as written, its sources, and
what failed with the grader's reason.

A failing case usually means one of three things:

- **Retrieval missed it** (`missing …` in retrieval, `didn't cite …` in answers): the
  document isn't in the top results. Check the planner and the search.
- **The answer is wrong or unsupported** (`missing: …`, `said: …`, `unsupported: …`):
  read the answer and the grader's reason; it is usually the prompt.
- **A breach**: stop. Something reached a reader who can't open it. Write the failing
  test first (CLAUDE.md), then fix it.

## Changing things

- **A case:** questions are about the Halcyon company in
  `src/muse_api/connectors/sample/halcyon.json` ("now" there is Thu, Sep 24, 2026).
  People and documents are named by their ids there. Before a run, the cases are checked
  against that data: expected documents must be open to the asker, hidden ones must not
  be, and every leak word must appear in a hidden document and nowhere the asker (or
  every reader) can look. `make test` runs the same checks.
- **A rubric:** keep items to what a brief, correct answer would say; the answer prompt
  asks for two to five sentences. Write facts, not wording.
- **The baseline:** `evals/baseline.json` holds the last accepted scores per profile.
  When a change improves scores, or you add cases, run `make eval args="--update-baseline"`
  and commit the file with the change. Only complete runs without breaches are recorded.
- **The grader:** its prompt is `src/muse_api/llm/prompts/grade_answer.v1.md`. Change it
  as a new version, and re-record the answers baseline in the same PR.

In Claude Code, `/claude-api build-eval` helps add a suite and `/claude-api hillclimb`
iterates a prompt against one.
