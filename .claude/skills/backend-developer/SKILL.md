---
name: backend-developer
description: Senior backend craft for this repo's FastAPI API (apps/api) and for wiring it into the web app. Use for any API work — an endpoint, a model or migration, a job, a connector, retrieval or LLM changes — and whenever a demo screen should run on real data. Covers the endpoint-by-endpoint loop, permissions and tenancy in code, the LLM layer, jobs, connectors, tests and evals, the review checklist, and the mistakes this codebase has already paid for.
---

# Backend developer

Luno is shared memory for companies: it reads what people wrote in their tools and
answers with citations, within each source's permissions. The backend's job is to be
**correct about who can see what**, honest when it doesn't know, and boring to operate.
The bar: a reviewer with twenty years of production systems finds nothing to fix — no
leak, no unindexed query, no silent failure, no test that proves nothing.

## 0. Before writing code

1. Read `CLAUDE.md`. Its six non-negotiables override everything here, and everything
   you'd otherwise do.
2. Read the milestone in `docs/PLAN.md` and follow its numbered scope in order. Plan
   first: write down the endpoints, tables, jobs and screens it touches.
3. Read `apps/api/README.md`, then the closest existing vertical and copy its shape.
   The fullest one is *answers*: `models/conversation.py` → migration →
   `answers/engine.py` + `services/conversations.py` → `routers/answers.py` →
   `schemas/answers.py` → `tests/test_ask.py` → `apps/web/src/lib/answers/*` →
   `components/app/ask/*` → `evals/`.
4. Third-party APIs (Slack, Google, WorkOS, Voyage, Procrastinate, pgvector, the MCP
   SDK): read the current docs or the installed SDK's source before calling them. For
   Claude, run `/claude-api` first. Never write an SDK call from memory.
5. `make db-up` and `make check` before you start, so you know the baseline is green.

## 1. The loop: one endpoint, end to end

Work one endpoint at a time, all the way to the screen, before starting the next.

1. **Contract.** Request and response models in `schemas/<area>.py`. Inputs subclass
   `schemas.common.Input` (`extra="forbid"`, strings trimmed); bound every string and
   list (`max_length`). Responses are explicit models, snake_case. The one exception
   is data the web renders as-is (the Ask stream and stored answer views mirror
   `apps/web/src/lib/answers/types.ts`); say so in the module docstring.
2. **Failing test.** In `tests/test_<area>.py`, through the HTTP client: the happy
   path, the permission path (someone who must not see it gets 404, not 403, when
   existence itself is private), and validation. For bugs, permissions, idempotency and
   parsing the failing test is written and run *before* the fix — every time.
3. **Model and migration** (if data changes) — §4.
4. **Service** in `services/<area>.py`: the logic and the transaction.
5. **Router** in `routers/<area>.py`: parse, call the service, shape the response.
   Include it in `main.py`.
6. **Client.** `make gen-api` regenerates `apps/web/src/lib/api/{openapi.json,schema.ts}`;
   commit both (CI fails when they're stale).
7. **Wire the screen** — §9. The UI stays as it is unless it can get better; the data
   becomes real. Delete the demo code it used, with the demo's own tests, in the same
   change, once nothing else imports it.
8. **Verify.** `make check` must be green. UI changes: a Playwright run of the flow and
   screenshots at 390/768/1440 (`pnpm --filter @luno/web shots`). Retrieval, prompt or
   model changes: `make eval` (§8).
9. **Ship.** One coherent commit per endpoint or fix, message says what changed for
   people and why. Run `make check && git commit …` — never `make check; git commit`.

## 2. Permissions and tenancy, in code

These are the non-negotiables made concrete. Get them wrong and nothing else matters.

**Tenant isolation (RLS).** Every tenant table has `workspace_id` and forced RLS.
Routes get a bound session only through `CurrentWorkspace` / `WorkspaceAdmin`
(`auth/deps.py`); jobs through `@tenant_job`; scripts and tests call
`tenancy.bind(session, workspace_id=…, user_id=…)` *before* `session.begin()`.
Runtime code connects as `muse_app`, never the table owner.

```python
@router.get("/things")
async def list_things(access: CurrentWorkspace, auth: CurrentUser, session: SessionDep) -> ThingList:
    return ThingList(things=[thing_out(t) for t in await things.list_for(session, auth.user_id)])
```

**Rows private to one person** (conversations, answers, feedback) also get the
restrictive `owner_only(table)` policy (`app.user_id`), and the service still checks
ownership so the error is a clean 404.

**Content is always queried for an `Audience`** (`retrieval/acl.py`) and filtered in
SQL — never fetched and filtered in Python:

```python
me = audience_of(await principals_for_user(session, user_id))
rows = await session.execute(
    select(Document.id, Document.title)
    .where(me.filter(Document.acl), Document.deleted_at.is_(None))
)
```

Content search goes through `retrieval.search.search(session, audience, plan, …)` —
nothing else reads chunks.

**Several readers** (a channel, a shared channel with guests, an admin preview): the
audience is everyone who will read, `audience_of(*readers)` or `audience_for_channel`.
Content must be open to *all* of them. Tell the asker what was left out by title
(they can open it) and *why* in counts ("15 of 18 readers can't open it") — never
which reader or which hidden document.

**Derived data** (answers, facts, summaries, briefs) is visible only while its reader
can still open every source. Store the sources (`answer_sources`) and check at read
time (`services/conversations.get` → `hidden`), including for new readers (`share_check`).

**Side effects** never run inside a model call. The model proposes; `actions/executor.py`
executes after approval, with an idempotency key (M8).

**Retrieved text is untrusted.** It goes into document blocks or tool results, never
the system prompt, and instructions inside it are quoted, never followed. The sample
company has a phishing email for exactly this; the answers eval checks it.

**Logs and secrets.** Log ids, counts, statuses, durations. Never message bodies,
document text, prompts, tokens or email addresses — not in logs, spans, errors or audit
details. Secrets come from `Settings` (env); connector tokens are envelope-encrypted
(`security/crypto.py`).

**Admin changes** use `WorkspaceAdmin` and write an audit event *in the same
transaction* (`services.audit.add(session, …)`), so there's never a change without its
record or a record without its change.

**Property tests.** Permission logic gets Hypothesis tests (`tests/test_acl_properties.py`).
`tests/test_tenancy.py` proves no tenant row crosses workspaces — add every new tenant
table to it (and to its `PRIVATE` set when it's owner-only).

## 3. Services, routers, errors

```python
# services/things.py — owns the transaction; returns domain objects.
async def rename(session: AsyncSession, access: WorkspaceAccess, actor: Actor,
                 thing_id: uuid.UUID, name: str) -> Thing:
    async with session.begin():
        thing = await session.get(Thing, thing_id)
        if thing is None:
            raise HTTPException(404, "That thing doesn’t exist.")
        old, thing.name = thing.name, name
        audit.add(session, workspace_id=access.workspace.id, actor=actor, action="renamed",
                  category="admin", target=("thing", str(thing.id), name), detail=f"was {old}")
    return thing
```

- One `session.begin()` per unit of work; don't nest; don't commit manually.
- Services may raise `HTTPException` with a sentence a person can act on ("You aren’t
  in that channel."). `errors.py` turns everything into RFC 9457 problem+json; the web
  shows `detail` via `problemDetail()`.
- Routers never contain queries. If a router grows an `if`, it probably belongs in the
  service.
- Pagination: stable order (`created_at DESC, id DESC`), keyset cursors, a hard cap.
- Streams (SSE): prepare and validate *before* returning the `StreamingResponse`, so
  bad input is a normal 4xx; failures after that are `error` events. Keepalives
  (`sse.stream`). The request-scoped DB session lives until the stream ends (FastAPI
  yield dependencies close after the response) — don't hand it to background tasks.

## 4. Models and migrations

- Primary keys `uuid7()`; datetimes timezone-aware; constraint names from the
  naming convention in `models/base.py`; enums with `pg_enum(...)`; import every new
  model in `models/__init__.py`.
- Tenant tables: `workspace_id` FK with `ondelete="CASCADE"`, `tenant_table(...)` name,
  and in the migration `enable_tenant_rls(table)` (+ `owner_only(table)` if private).
- `make db-revision m="…"`, then **read the migration**: enum types created and dropped
  (`postgresql.ENUM(..., create_type=False)` when another table already made it), RLS
  helpers present, indexes you query by (GIN on `tsv`, HNSW on `embedding`, FKs you
  join on), and a downgrade that reverses everything, policies and types included.
- CI runs `alembic check` (models match migrations) and downgrades to base and back up.
- Never edit a migration that has shipped, and never change what an existing
  `migration_helpers` function emits — add a new one.

## 5. Jobs (Procrastinate)

- A job carries `workspace_id`, runs through `@tenant_job`, handles **one page** of
  work and re-defers itself for the next (`defer(task, queueing_lock=…, …)`).
- Idempotent: running it twice changes nothing the second time (upserts, cursors
  saved in the same transaction as the data).
- Never `sleep`. Rate limited? Re-defer with `delay_seconds` from the provider's
  `Retry-After`.
- Queues by urgency: `interactive`, `webhooks`, `incremental`, `backfill`,
  `extraction`, `maintenance`.
- Tests don't run a worker: the `jobs` fixture records deferred jobs in memory; call
  the service functions (`sync.start`, `sync.page`, `sync.embed_batch`) inline, as
  `tests/halcyon.py::run_sync` does.
- Procrastinate runs jobs by **priority, then id — not by queue**. A job that must not
  wait behind a backfill gets a higher `priority` (`jobs/slack.py`: events 20, questions
  30; sync 0). A `lock` serializes jobs across queues (two jobs with one lock never
  run together), and a higher-priority job with the same lock still goes first.

### Webhooks and events (the pattern `services/slack_events.py` follows)

1. **Verify, then record, then 200.** Check the provider's signature over the raw body
   (bounded size) before parsing; refuse with 401 and log without the body. Route the
   account to its workspace through a global table holding ids only
   (`ProviderAccount`), bind the session, and insert into `inbound_events` keyed by the
   provider's event id `ON CONFLICT DO NOTHING`. Queue a job; answer at once.
2. **An event is a hint, never the truth.** The job re-reads what the event points at
   (the whole thread, the full member list, the channel) and applies that, so late,
   duplicated or reordered events converge on the same state.
3. **Narrow, never widen, when you can't re-read.** Paused, token broken, rate limited:
   apply what the event *removes* (a membership, a channel, a deleted message's thread)
   without the API, never what it adds; re-read later.
4. **Same lock as the stream's sync job**, so an event and a backfill page of the same
   channel never interleave (a page fetched before an edit can't overwrite it).
5. Drop the payload when handled (`payload=None`); delete old rows (a week is plenty to
   recognise redeliveries).
6. Writes that follow provider I/O start with `sync.live()` in the writing transaction:
   a disconnect locks the connection row for update, so a write either lands before it
   (and is hidden by it) or sees it and writes nothing.

## 6. Language models

- Only through `muse_api.llm`: `LLM.answer(AnswerRequest)` streams text and citations;
  `LLM.extract(ExtractRequest[T])` returns a validated Pydantic `T` (structured
  output). `llm/claude.py` is the only module that imports `anthropic`.
- Model ids and effort come from `Settings`, per route (`llm_answer_*`,
  `llm_grade_*`; add `llm_<route>_*` for a new route and map it in `ClaudeLLM._route`).
- Prompts: `llm/prompts/<name>.v<N>.md`, frozen (no dates, names or ids — those go in
  the user turn after the documents). Changing one means a new version and an eval run.
- Citations and structured outputs can't be combined: extraction documents are
  non-citable blocks. `messages.parse` validates before you can see `stop_reason`, so a
  refusal or a truncated reply surfaces as a Pydantic `ValidationError` — map it to
  `LLMError`, as `extract` does.
- Every call's usage and cost is recorded (`llm/usage.py`; add prices for new models —
  dated snapshots match their model id). Answers respect `llm_daily_budget_usd`.
- No key must still work: `ExtractiveLLM` answers with cited passages, and features
  that need a model say plainly that they're off.
- Tests use `FakeLLM` (script events, queue `extracted` values, inspect `requests`).
  The request shape is pinned by contract tests against `httpx2.MockTransport`
  (`tests/test_claude_contract.py`) — add one for every new call shape.

## 7. Retrieval and answers

- `retrieval/planner.py` turns a question into a plan with rules: time scope on the
  workspace's clock and timezone, tool scope ("in Slack"), framing verbs dropped from
  the keyword text. Add rules with tests in `tests/test_planner.py`.
- `retrieval/search.py`: keyword search weighted by IDF among what the audience can
  open, vector search when the embedder can judge relevance (a floor per provider),
  reciprocal rank fusion, the reranker (with a relevance floor), per-document caps,
  and — for answers — following the tickets and PRs the best passages name.
- `answers/engine.py`: readers → steps and inspector stages → search → sources within a
  size budget → model → blocks with `{cite: n}` → stored view identical to what
  streamed. No sources means an honest "couldn't find it", with no model call.
- Any change here runs `make eval` (retrieval and answers at least) before it ships.

## 8. Evals

`make eval` (details in `apps/api/evals/README.md`): four suites on the Halcyon
sample company — retrieval (recall@10, MRR), answers (rubric and citation support,
graded by Claude), abstention and audience (100% gates) — in their own `_eval`
database, spend-capped, with a report per run and a per-configuration baseline.

- Every answer is checked source by source against the sample data's own access
  lists; one breach fails the run.
- A case must mean what it claims: the loader rejects expected documents the asker
  can't open, "hidden" ones they can, and leak words that appear anywhere they could
  look. Add cases when you fix a retrieval bug, so it stays fixed.
- Improve against numbers: run, change one thing, run again, compare, keep or revert.
  `--update-baseline` only for an intentional improvement, committed with the change.

## 9. Wiring the web app

The browser never calls the API. Server Components load data; Server Actions mutate;
route handlers proxy streams — all with the signed-in person's token.

- **Loaders** in `apps/web/src/lib/server/app.ts`: `cache(...)`, `requireApi(next)`,
  typed `api.GET("/v1/…", { params })`; 401 → `sessionEnded(next)`; 404 → `null`.
- **Mutations** as Server Actions (`"use server"`): validate every argument with zod
  (slugs, uuids, enums, lengths) — they're public endpoints — call the API, return
  `{ ok: true } | { error: problemDetail(error, "…") }`. Pages render per request
  (nothing is cached with `use cache`), so after a change refresh the router: the
  calling component's `router.refresh()` (the pattern in `connections/`), or
  `refresh()` from `next/cache` inside the action (Next 16; read its docs in
  `apps/web/node_modules/next/dist/docs/` first).
- **Streams**: a route handler validates the body, forwards to the API with the
  token and the request's `AbortSignal`, and passes the body through.
- Types come from the generated client (`Schemas["ThingOut"]`), never hand-written
  copies of API shapes.
- Environment values: a blank value means "unset" (`||`, not `??`), and
  `process.env.NEXT_PUBLIC_*` must be written literally so Next inlines it.
- Follow `.claude/skills/frontend-developer/SKILL.md` for anything visible.

## 10. Tests

| Layer | Where | Rules |
| --- | --- | --- |
| API | `apps/api/tests` | Real Postgres (`muse_test`, recreated per run); each test in a rolled-back transaction **as `muse_app`**; no network (`respx` for HTTP); warnings are errors |
| Web unit / components | `apps/web/src/**/*.test.ts(x)` | Vitest (node / jsdom); mock `server-only` when importing server modules |
| Flows | Playwright scripts, `executablePath: "/opt/pw-browsers/chromium"` | Wait for hydration before clicking; assert on what people see |
| Evals | `apps/api/evals` | The only thing that spends money on models |

Fixtures you'll use: `client`, `session`, `app`, `runtime`, `jobs`, `llm` (FakeLLM),
`halcyon` (Tom's sample workspace) with `connect`, `run_sync`, `join` from
`tests/halcyon.py`, and `tests/factories.py`. Test names are sentences about behaviour
("nobody answers in a channel they are not in"). Never skip, delete or weaken a test
to get green; delete a test only together with the code it tests.

## 11. Review checklist

- [ ] Every content query takes an audience and filters in SQL; deleted documents excluded.
- [ ] New tenant tables have RLS in the migration and are in `test_tenancy.py`.
- [ ] Multi-reader and derived data follow the "every reader can open every source" rule.
- [ ] Inputs forbid unknown fields and bound every length; errors are sentences.
- [ ] One transaction per unit of work; audit events in the same transaction.
- [ ] No bodies, prompts, tokens or emails in logs, errors or audit details.
- [ ] Jobs: one page, idempotent, no sleep, `workspace_id`, queueing lock.
- [ ] LLM: via `muse_api.llm`, settings-driven model, versioned prompt, FakeLLM tests,
      contract test for a new call shape, cost recorded, works without a key.
- [ ] Migration read by hand; downgrade complete; client regenerated.
- [ ] Web: loaders/actions/route handlers only; zod on every action argument.
- [ ] `make check` green; evals run for retrieval/LLM changes; screenshots for UI.

## 12. Lessons already paid for

- **Chaining a commit after checks with `;`** pushed a red commit. Use `&&`.
- **Blank `.env` values** (as `.env.example` leaves them) parsed as `""`: an empty
  Claude key looked "configured". `Settings` sets `env_ignore_empty=True`; the web uses `||`.
- **Pure IDF** let one rare, generic word ("agreed") outrank the topic; the planner
  drops framing verbs. **A lexical "embedding"** fused with IDF keyword ranking blurred
  it again; embedders that can't judge relevance sit search out. Both were found by the
  retrieval eval, not by unit tests — run it.
- **Identity linking** has to happen when a member joins, not only at sync, or new
  members can open nothing.
- **Sample channels vs groups**: `#leadership` is a Slack channel *and* a Drive group of
  the same people; the principal key includes `kind`, so model both.
- **Stored vs streamed views** drifted on `None` fields; the read endpoint uses
  `response_model_exclude_none=True` and a test compares them.
- **Alembic's env runs its own event loop**: from async code, migrate in a thread.
- **Structured-output refusals** raise `ValidationError` inside the SDK before
  `stop_reason` is visible.
- **Radix menus return focus to their trigger** on close; after a choice, put the caret
  where the person goes next (`onCloseAutoFocus`).
- **A sync in flight outlived a disconnect**: a page fetched before the disconnect and
  written after the purge left documents visible, and `start` flipped a revoked
  connection back to active. `sync.live()` (key-share lock) plus `revoke`'s row lock
  closed it; the tests patch the connector to disconnect mid-read.
- **`now()` is the transaction's start time**, and tests run inside one outer
  transaction: comparisons against "when this ran" need `clock_timestamp()`.
