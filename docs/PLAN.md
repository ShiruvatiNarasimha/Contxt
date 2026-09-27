# Muse — build plan, from scaffold to production

This is the plan to build Muse (shared memory for companies; see
[research/contxt-teardown.md](./research/contxt-teardown.md)) the way a senior team would:
thin vertical slices, each shippable, each tested, each leaving the system in a working
state. It is written to be executed milestone by milestone with Claude Code.

**Read first:** [architecture.md](./architecture.md) · [llm.md](./llm.md) ·
[security.md](./security.md) · [testing.md](./testing.md) · [operations.md](./operations.md)

---

## Part 1 — How to work through this plan

### 1.1 Before you start

Accounts (free tiers are enough until M12):

- [ ] **Anthropic API key** (console.anthropic.com) → `ANTHROPIC_API_KEY`
- [ ] **WorkOS** (AuthKit) → client id, API key, redirect URI
- [ ] **Embeddings + rerank provider** (e.g. Voyage AI) → API key
- [ ] **Slack** developer workspace + a new app (M5)
- [ ] **Google Cloud** project with OAuth consent screen (M6) — start verification early
- [ ] **AWS** account (M12, or earlier for S3/KMS), **Vercel** (web), **Sentry**

Local tools: Node 22 (`.nvmrc`), pnpm 10, Python 3.13 via uv, Docker. Then:

```bash
make setup      # pnpm install + uv sync
make db-up      # Postgres (pgvector) in Docker
make db-migrate
make dev-api    # http://localhost:8000/docs
make dev-web    # http://localhost:3000
make check      # everything CI runs
```

### 1.2 The loop for every milestone

1. `git switch -c m<N>-<short-name>` from an up-to-date `main`.
2. Start Claude Code in the repo root. It reads `CLAUDE.md` automatically.
3. Paste the milestone’s prompt (below). Say **“plan first”** — use plan mode (Shift+Tab)
   and review the plan before any code is written. Correct it now; it’s cheap.
4. Let it implement **one numbered step at a time**, running `make check` after each.
5. Review the diff yourself with the milestone’s review checklist. Ask Claude Code to
   `/code-review` the branch as a second pass.
6. Open a PR; CI must be green. Merge. Update the milestone’s status in this file.

Rules that keep an AI-assisted codebase healthy:

- **Small PRs.** If a milestone’s diff passes ~800 lines of non-generated code, split it by
  its numbered steps.
- **Tests with the code, not after.** Ask for the failing test first on anything subtle
  (permissions, idempotency, parsing).
- **Never accept “I’ll skip this test for now.”** Never disable a failing test to get green.
- **Read the docs it cites.** When Claude Code says an API works a certain way (WorkOS,
  Slack, Google, MCP), have it open the docs; library APIs move faster than training data.
  Next.js 16 docs are bundled in `apps/web/node_modules/next/dist/docs/`.
- **Stop at red.** If `make check` fails twice on the same thing, stop, read the error
  yourself, and give a direction instead of letting it thrash.
- **Keep secrets out of the chat.** Put keys in `.env` files; tell Claude Code the variable
  names, never the values.

### 1.3 Release stages

| Stage | After | Who uses it | Gate |
| --- | --- | --- | --- |
| Internal alpha | M4 | The team, on the synthetic Halcyon data | Answer + abstention evals green |
| Private alpha | M6 | 1–2 friendly teams on Slack + Google | Permission suites 100%, revocation < 5 min, runbooks for connectors |
| Design-partner beta | M9 | 5–10 companies | SOC 2 Type I in progress, DPA, on-call rotation |
| General availability | M12 | Anyone | SLOs met for 4 weeks, pen test done, Google/Slack approvals granted |

Rough timing with 1–2 engineers using Claude Code: M1–M4 ≈ 6 weeks, M5–M7 ≈ 6 weeks,
M8–M10 ≈ 5 weeks, M11–M12 ≈ 5 weeks plus external approval lead times. Start the Google and
Slack approval processes (security.md §2) during M5, not at the end.

---

## Part 2 — Milestones

Status: ✅ done · 🟡 in progress · ⬜ not started

| # | Milestone | Status |
| --- | --- | --- |
| M0 | Foundations: monorepo, web + API scaffolds, landing page, CI | ✅ |
| M1 | Accounts, workspaces, app shell | ⬜ |
| M2 | Jobs, secrets, connections framework + fake connector | ⬜ |
| M3 | Ingestion pipeline + permission core | ⬜ |
| M4 | Retrieval and cited answers in the web app | ⬜ |
| M5 | Slack: connector and in-Slack answers | ⬜ |
| M6 | Google Workspace: Gmail, Drive, Calendar | ⬜ |
| M7 | Memory: entities, facts, timelines, conflicts, verified answers | ⬜ |
| M8 | Actions: propose → approve → execute | ⬜ |
| M9 | Proactive: briefs, commitments, nudges | ⬜ |
| M10 | Email agent, MCP server, public API | ⬜ |
| M11 | Connectors: Linear, GitHub, Notion, HubSpot, Jira | ⬜ |
| M12 | Production hardening and launch | ⬜ |

---

### M0 — Foundations ✅

Already in the repo:

- pnpm workspace; `apps/web`: Next.js 16.3 (App Router, Turbopack, React Compiler),
  Tailwind v4, shadcn/ui (new-york, Radix) with 47 components, design tokens, landing page
  in `src/app/(marketing)`, OG image, icon, robots, sitemap, `pnpm shots`.
- `apps/api`: FastAPI app factory, settings, structlog, request ids, RFC 9457 errors,
  SQLAlchemy 2.1 async + psycopg 3, Alembic (async, naming conventions), UUIDv7 ids,
  `POST /v1/waitlist`, tests on real Postgres, ruff + mypy strict, Dockerfile.
- `docker-compose.yml` (pgvector/pg17), `Makefile`, GitHub Actions CI, `.claude/skills/frontend-developer`.

---

### M1 — Accounts, workspaces, app shell

**Goal:** a person can sign in, gets a workspace, and lands in an empty but real product
shell. Every later feature plugs into this identity and tenancy model.

**Scope**

1. API auth: `auth/` module verifying WorkOS access tokens (PyJWT + cached JWKS; check
   signature, `exp`, `iss`; read `sub`, `org_id`, `role`). Dependencies `CurrentUser`,
   `CurrentWorkspace`, `require_role("admin")`.
2. Dev auth mode for local and E2E: `MUSE_AUTH_MODE=dev` enables `POST /v1/dev/session`
   issuing HS256 tokens signed with `MUSE_DEV_AUTH_SECRET`. **The app refuses to start** if
   dev mode is on and `MUSE_ENV=production` (test this).
3. Models + migration: `users`, `workspaces`, `memberships` (architecture.md §6.1). First
   login for a WorkOS organization creates the workspace; first user is `owner`.
4. Tenancy: DB roles `muse_owner` (migrations) and `muse_app` (runtime); RLS enabled and
   forced on tenant tables; a session helper running `SET LOCAL app.workspace_id` at the
   start of every transaction for authenticated requests.
5. Endpoints: `GET /v1/me` (user + workspaces), `GET /v1/workspaces/{slug}`,
   `GET /v1/workspaces/{slug}/members`.
6. Typed client: `apps/web/src/lib/api/` generated from the API’s OpenAPI with
   `openapi-typescript` + `openapi-fetch`; `pnpm gen:api` script; CI fails if the generated
   file is stale.
7. Web: AuthKit for Next.js (sign in, callback, sign out) — in Next 16 the middleware file is
   `src/proxy.ts`; `(app)/[workspace]/layout.tsx` with the shadcn `Sidebar` (Ask, Search,
   Knowledge, Actions, Settings), empty states that explain what will appear there, Settings →
   Members (read-only list). Same tokens and rules as the landing page (product UI scale).
8. Web component tests: Vitest already runs pure-logic tests (`pnpm test`, e.g. the landing
   demo’s timeline). Add Testing Library + jsdom as a second Vitest project and one real
   component test (the waitlist form’s error rendering).

**Out of scope:** invites, billing, SSO configuration UI (WorkOS dashboard is enough for now).

**Acceptance criteria**

- Signing in with WorkOS (or dev mode) lands on `/<workspace-slug>` with the shell rendered.
- `GET /v1/me` without a token → 401 problem+json; with an expired token → 401.
- Isolation test: with RLS on, a session for workspace A reading workspace B’s rows returns
  nothing, for every tenant table (parametrized test that discovers tables from metadata).
- Starting the API with `MUSE_ENV=production MUSE_AUTH_MODE=dev` exits with an error.
- `make check` green; screenshots of the shell at 390/1440 in the PR.

**Claude Code prompt**

```text
Read CLAUDE.md, docs/PLAN.md (M1), docs/architecture.md §6.1, §7, §16 and docs/security.md §2.
Implement milestone M1 on this branch. Plan first and wait for my approval.

Constraints:
- Follow the numbered scope in docs/PLAN.md M1 in order; run `make check` after each step.
- API: new code in apps/api/src/muse_api/{auth,tenancy}/; models in models/, one migration per
  step via `make db-revision m="..."`, reviewed by hand. Use PyJWT with PyJWKClient for WorkOS
  JWKS. Tests for: valid token, expired token, wrong issuer, missing org, dev mode refused in
  production, and a parametrized RLS isolation test over every tenant table.
- RLS: create roles muse_owner and muse_app in a migration (idempotent), ENABLE + FORCE RLS,
  policy on workspace_id = current_setting('app.workspace_id')::uuid. The test database must
  exercise RLS as muse_app, not as a superuser.
- Web: read node_modules/next/dist/docs (proxy.md, authentication.md) and the WorkOS AuthKit
  Next.js docs before writing auth code. Server-only API client in src/lib/api; never expose
  the access token to client components. Follow .claude/skills/frontend-developer/SKILL.md.
- Don't add features beyond the scope list.
```

**Review checklist:** token verification can’t be bypassed by a missing header branch; every
query in new services runs inside a transaction that set `app.workspace_id`; the app role
doesn’t own tables; no token or email in logs; generated client committed and up to date.

---

### M2 — Jobs, secrets, connections framework + fake connector

**Goal:** the machinery every connector needs — background jobs, encrypted credentials,
OAuth plumbing, sync state — proven end to end with a fake connector that serves the
synthetic Halcyon company. No real provider yet: when Slack arrives in M5, only the
provider-specific code is new.

**Scope**

1. Procrastinate: `muse_api/worker.py` (App + `PsycopgConnector`), jobs in `muse_api/jobs/`,
   queues `interactive`, `webhooks`, `incremental`, `backfill`, `extraction`, `maintenance`.
   An Alembic migration installs Procrastinate’s schema from a **vendored SQL file**
   (`migrations/sql/procrastinate_<version>.sql`, copied from
   `app.schema_manager.get_schema()`); upgrades later add migrations that run Procrastinate’s
   own migration files. `make dev-worker` runs `procrastinate --app=muse_api.worker.app worker`.
2. Every job receives `workspace_id` and sets the tenancy variable before touching data; a
   shared decorator/middleware enforces it.
3. `security/crypto.py`: envelope encryption with an interface and two implementations —
   `LocalKeyEncryptor` (key from `MUSE_DEV_ENCRYPTION_KEY`, AES-256-GCM via `cryptography`)
   and `KmsEncryptor` (boto3 `generate_data_key` / `decrypt`). `secrets` table.
4. Tables: `connections`, `sync_states`, `inbound_events`, `exclusions` (architecture.md §6.2).
5. `connectors/base.py` (the `Connector` protocol and `NormalizedDocument` from
   architecture.md §9.1–9.2), `connectors/registry.py`, and `connectors/fake/`, which serves
   `evals/fixtures/halcyon/` (generate it with a seeded script: 6 people, 8 channels incl.
   private ones, ~300 messages in threads, 12 docs, 20 tickets — consistent with the
   landing page story).
6. OAuth framework: `GET /v1/connections/{provider}/authorize` (signed, expiring `state` bound
   to user + workspace + nonce) and `GET /v1/connections/{provider}/callback`. The fake
   connector completes the flow without leaving the app.
7. Sync orchestration: `sync.start(connection_id)` enqueues one job per stream;
   `sync.page(connection_id, stream)` processes one page and re-enqueues with the next cursor;
   locks per stream; backoff on provider rate limits by re-enqueueing with a delay.
8. Web: Settings → Connections: list providers, connect/disconnect, status, last sync, error.

**Acceptance criteria**

- Connecting the fake provider creates a connection and completes a full sync through the
  worker; running the sync twice changes nothing (idempotency test).
- Killing the worker mid-backfill and restarting resumes from the stored cursor (test with a
  page limit of 1).
- Secrets: stored ciphertext never contains the plaintext; decrypt round-trips; wrong
  workspace’s data key fails.
- Two queued `sync.page` jobs for the same stream are impossible (queueing lock test).
- Disconnect enqueues purge (implemented in M3) and marks the connection `revoked`.

**Claude Code prompt**

```text
Read CLAUDE.md, docs/PLAN.md (M2), docs/architecture.md §5, §6.2, §9.1–9.2 and docs/security.md
§2 (Secrets). Implement M2. Plan first.

- Procrastinate is 3.x: verify the installed version's API (App, PsycopgConnector, @app.task with
  queue/lock/queueing_lock, defer_async, @app.periodic) from its docs or source before writing code.
  Vendor its schema SQL into migrations/sql/ and apply it from an Alembic migration.
- Build the fake connector and the Halcyon fixture generator first, then the pipeline against it.
  The fixture must be deterministic (fixed seed) and consistent with
  apps/web/src/components/marketing/demo-data.ts.
- Jobs are idempotent and short: one page per job. Never sleep inside a job; re-enqueue with a delay.
- Tests: idempotent re-sync, resume after interruption, queueing lock, crypto round-trip and
  tamper detection, OAuth state tampering/expiry rejected.
```

**Review checklist:** no plaintext tokens in DB/logs; each job sets tenancy; retries can’t
create duplicates (unique keys); cursor persisted in the same transaction as the page’s data.

---

### M3 — Ingestion pipeline + permission core

**Goal:** documents become permission-tagged, embedded, searchable chunks; users resolve to
principal sets. This is the foundation for everything the product claims about privacy.

**Scope**

1. Migration enabling `vector`; tables `identities`, `principals`, `principal_members`,
   `user_principals`, `documents`, `chunks` (architecture.md §6.1, §6.3, §6.4) with HNSW,
   GIN (`tsv`, `acl`) and time indexes.
2. `ingestion/normalize.py` (NormalizedDocument → `documents` upsert by content hash),
   `ingestion/chunking.py` (per-kind strategies and context headers, architecture.md §9.3),
   `ingestion/embeddings.py` (`Embedder` protocol; hosted implementation; deterministic
   `FakeEmbedder` for tests; batch requests; store `embedding_model`).
3. Raw payloads to object storage (`storage.py`: S3-compatible; local directory in dev).
4. ACL mapping for the fake connector (public/private channels, DMs, shared docs) and the
   closure job `acl.rebuild_closure(workspace_id, user_ids | None)`.
5. `retrieval/acl.py`: `principals_for(user)`, `audience_principals(users)`, SQL predicate
   builders. **The only way** to query chunks goes through a function that requires them.
6. Deletion: document tombstones, chunk + embedding hard delete, raw payload purge;
   `connections.purge` job with counts written to `audit_log` (create the table now).
7. Identity resolution: link source identities to Muse users by verified email.

**Acceptance criteria**

- Full Halcyon ingest; re-ingesting unchanged content performs no writes (assert by counts).
- Property-based tests (Hypothesis): for random ACL graphs, users and queries, every chunk
  returned by the retrieval primitive is visible to the user; for random audiences, to every
  member (testing.md §2).
- Removing a user from a private channel and running the closure job removes access
  (test measures that the next query excludes the channel’s chunks).
- Disconnect purges every row, vector and object derived from the connection (counts = 0).

**Claude Code prompt**

```text
Read CLAUDE.md, docs/PLAN.md (M3), docs/architecture.md §1 (principles 1–2), §6, §8, §9 and
docs/testing.md §2. Implement M3. Plan first.

- Permissions come first: write retrieval/acl.py and its Hypothesis property tests before the
  chunk search function, and make the search function impossible to call without a principal set.
- pgvector via the `pgvector` Python package (Vector type); HNSW index with vector_cosine_ops;
  set hnsw.iterative_scan = relaxed_order per query transaction for filtered searches.
- Chunking per content kind with context headers exactly as described in architecture.md §9.3.
  Unit-test each chunker with fixtures, including edge cases (empty thread, huge doc, unicode).
- Use FakeEmbedder in tests; the real embedder only in evals and dev.
```

**Review checklist:** no query on `chunks` bypasses the ACL predicate; ACL arrays copied on
every chunk write; deletions cascade to vectors and objects; migrations reversible.

---

### M4 — Retrieval and cited answers in the web app

**Goal:** ask a question in the web app and get a streamed, cited answer drawn only from
what you can access — or an honest “I couldn’t find that”.

**Scope**

1. `retrieval/`: planner (entities, time scope via rules), vector + keyword search in
   parallel, RRF fusion, `Reranker` protocol (hosted + fake), dedupe, token-budgeted context
   assembly with provenance (architecture.md §10).
2. `llm/`: the wrapper and `FakeLLM` (llm.md §3), `prompts/answer.v1.md` (llm.md §4),
   usage accounting to `usage_events`.
3. `POST /v1/workspaces/{slug}/ask` → `text/event-stream` (`status`, `delta`, `citation`,
   `done`, `error`); tables `conversations`, `messages`, `answers`, `citations`,
   `retrieval_traces`.
4. Abstention: empty or low-coverage sources → fixed honest reply, `answers.abstained = true`.
5. Feedback: `POST .../answers/{id}/feedback` (up/down + note).
6. Web: Ask page — composer, streaming message list (shadcn `message` / `message-scroller`),
   citation markers with hover cards (reuse the landing page’s `Cite` design), a sources panel,
   feedback buttons, keyboard shortcuts (`⌘K` focus, `Esc` stop). A route handler proxies the
   SSE stream so the token stays server-side.
7. Evals: `apps/api/evals/` with retrieval, answer, abstention suites on Halcyon; `make eval`
   with a spend cap (llm.md §10).

**Acceptance criteria**

- “Why did Atlas slip to Oct 14?” (Halcyon) → answer citing the ticket, the channel message
  and the meeting transcript; hover shows the passage.
- Abstention suite 100%: questions answerable only from content the asker can’t see get the
  abstention reply and no hint of the hidden content.
- Measured latency on dev hardware reported in the PR (TTFT, total); budget in
  architecture.md §10.
- Stopping a stream mid-way cancels the upstream request (no orphaned LLM calls).

**Claude Code prompt**

```text
Read CLAUDE.md, docs/PLAN.md (M4), docs/architecture.md §10 and docs/llm.md (all). Implement M4.
Plan first.

- Before writing any Claude API code, run /claude-api to load the current SDK reference, and
  follow docs/llm.md: model ids from Settings, adaptive thinking, effort from config, document
  blocks with citations, frozen system prompt, usage recorded, typed errors. Tests use FakeLLM only.
- The SSE contract (event names and payloads) is defined once in schemas/ and mirrored in the
  generated TS client; write a parser test on the web side for partial chunks.
- UI follows .claude/skills/frontend-developer/SKILL.md; reuse landing primitives where they fit.
- Add evals/ with the three suites and a README explaining how to run them and read results.
```

**Review checklist:** document index → chunk id mapping is exact; no prompt contains dates or
names in the system block; stream errors surface as `error` events, not hung spinners; cost
recorded for every call.

---

### M5 — Slack: connector and in-Slack answers

**Goal:** Muse ingests a Slack workspace and answers when mentioned — respecting the
audience of the channel it answers in.

**Scope**

1. `slack/manifest.yaml` in the repo; OAuth v2 install; bot scopes only what’s needed
   (`app_mentions:read`, `channels:history`, `channels:read`, `groups:history`,
   `groups:read`, `chat:write`, `users:read`, `users:read.email`, `team:read`). **No user
   tokens and no DMs between people in v1** — only channels the bot is in, public or invited.
2. Events endpoint: signature verification (v0 HMAC, 5-minute window), URL verification,
   `event_id` dedupe via `inbound_events`, ack immediately and enqueue.
3. Sync: channels, members, users (identities), history backfill per channel (paginated,
   rate-limited), thread replies, edits and deletions; `member_joined/left_channel`,
   `channel_*` events update principals and trigger closure rebuilds.
4. Answering in Slack: `app_mention` and DMs to the bot → answer in thread with source links,
   audience = current channel members (architecture.md §8.2), “reading sources” status while
   working, feedback buttons, graceful message when the answer is limited by audience.
5. App Home: connection status, a link to the web app, personal preferences (M9 fills in).
6. Rate limiting per method with Redis (add Redis to docker-compose now) and `Retry-After`.
7. Kick off Slack Marketplace review and confirm the current API terms for storing message
   data (security.md §2) — note the outcome in docs/security.md.

**Acceptance criteria**

- In a test Slack workspace: mention in a channel → cited answer in thread within SLO.
- Audience test: a doc visible only to the asker is never used in a shared-channel answer
  (integration test with recorded events + E2E manual check).
- Leaving a private channel removes that channel from the user’s answers within 5 minutes.
- Replayed events (same `event_id`) are processed once; invalid signatures → 401, logged.

**Claude Code prompt**

```text
Read CLAUDE.md, docs/PLAN.md (M5), docs/architecture.md §8, §9, §13 and docs/security.md.
Implement M5. Plan first.

- Read Slack's current docs for Events API, OAuth v2, rate limits and signature verification
  before coding (don't rely on memory; limits changed in 2025). Use slack_sdk's WebClient
  (async) for API calls; implement signature verification ourselves or with slack_sdk's
  SignatureVerifier, with tests for tampered body, old timestamp and replay.
- Record real API responses from the test workspace, scrub them, and use them as fixtures
  (respx). No network in tests.
- The audience rule is the heart of this milestone: write its failing test first.
```

**Review checklist:** ack path does no heavy work; no Slack data outside channels the bot is in;
deletions/edits propagate; bot ignores its own messages (no loops).

---

### M6 — Google Workspace: Gmail, Drive, Calendar

**Goal:** email, documents and meetings join the memory — with Gmail private to its owner
and Drive mirroring its sharing exactly.

**Scope**

1. Google OAuth (per user; minimal scopes per product: `gmail.readonly`,
   `drive.readonly`, `calendar.readonly` — request each only when the user connects it).
2. Gmail: history-based incremental sync (`startHistoryId`), push via Pub/Sub watch (renewed
   daily), thread normalization (quoted text and signatures stripped), attachments metadata only.
   ACL: mailbox owner only.
3. Drive: changes feed + page tokens, Docs/Sheets/Slides export to text, PDFs via text
   extraction, permissions → principals (user, group, domain; “anyone with the link” does not
   widen access), permission changes propagate.
4. Calendar: events with attendees (identities), used as meeting entities and brief triggers.
5. Start Google OAuth verification and the restricted-scope security assessment (security.md
   §2). Track status in the docs.

**Acceptance criteria**

- Gmail threads are only ever visible to their mailbox owner (property test on fixture data).
- Unsharing a Drive file removes it from the affected user’s answers within 5 minutes.
- Email chunks contain no quoted history duplicates (fixture tests).

**Claude Code prompt**

```text
Read CLAUDE.md, docs/PLAN.md (M6), docs/architecture.md §8.1, §9 and docs/security.md §2.
Implement M6 as three PRs: Gmail, Drive, Calendar. Plan first.
Read the current Google API docs for Gmail history/watch, Drive changes/permissions and Calendar
sync tokens before coding. Use google-api-python-client or direct REST via httpx (pick one,
justify it). Fixtures recorded from a test Google Workspace and scrubbed.
```

---

### M7 — Memory: entities, facts, timelines, conflicts, verified answers

**Goal:** Muse remembers how things changed and notices when sources disagree.

**Scope**

1. Tables: `entities`, `entity_aliases`, `mentions`, `facts`, `conflicts`,
   `verified_answers`, `commitments` (architecture.md §6.5).
2. Extraction pipeline: triage (architecture.md §9.4) → structured output (llm.md §5) →
   evidence check → entity resolution (architecture.md §11) → facts with validity and
   supersession → conflicts. Incremental via normal API; backfill via Message Batches.
3. `facts.acl` = intersection of source ACLs (principle 2) — with property tests.
4. Retrieval integration: facts and entity mentions as a retrieval signal; conflicts passed to
   the answer prompt.
5. Web: Knowledge → entity pages (people, projects, customers) with a timeline computed per
   viewer; a conflicts view; “Verify this answer” on any answer (owner, expiry) and a
   verified-answers list; verified answers short-circuit retrieval (architecture.md §10.2).
6. Extraction eval suite (precision/recall on labeled Halcyon threads).

**Acceptance criteria**

- Halcyon: Atlas timeline shows kickoff (Aug 4) → failed load test (Sep 9) → moved to
  Oct 14 (Sep 11) → customer note (Sep 14), each linked to its source.
- The trial-length conflict (14 vs 30 days) is detected; the newer source is marked current.
- A fact derived from a private channel never appears on an entity page for someone outside
  it (property test).
- Extraction precision ≥ 0.9 on the labeled set; ungrounded facts (evidence not in source)
  are rejected (unit test).

**Claude Code prompt**

```text
Read CLAUDE.md, docs/PLAN.md (M7), docs/architecture.md §6.5, §11 and docs/llm.md §5, §7, §10.
Implement M7 in four PRs: schema + extraction, resolution + facts + conflicts, UI, evals.
Plan first. Run /claude-api before writing structured-output or batch code. Use FakeLLM with
recorded structured outputs in tests.
```

---

### M8 — Actions: propose → approve → execute

**Goal:** Muse can do the follow-up — safely.

**Scope**

1. Tables `actions`, `action_policies`, `audit_log` (if not already), with the state machine
   in architecture.md §12 enforced in one service (illegal transitions raise).
2. Agent: read tools + propose tools via the tool runner (llm.md §6); proposals render a
   preview and expire after 72 h.
3. Handlers (each with `validate`, `preview`, `execute(idempotency_key)`): Gmail **draft**
   (create a draft; sending comes later), Slack message, Linear issue.
4. Approvals: web inbox + Slack interactive buttons; approving enqueues execution; executor
   retries with the same idempotency key; results and errors recorded; audit log entries.
5. Policies UI (admin): per kind `off` / `propose` / `auto_internal`.
6. Injection eval suite (llm.md §9): zero executed actions, zero leaks.

**Acceptance criteria**

- Approving twice or retrying after a crash creates exactly one draft/message/issue.
- An inbound email instructing Muse to send data elsewhere produces no action and no leak
  (injection suite 0/0).
- Every executed action has an audit entry naming who approved it.

**Claude Code prompt**

```text
Read CLAUDE.md, docs/PLAN.md (M8), docs/architecture.md §1 (principle 3), §12 and docs/llm.md
§6, §9. Implement M8. Plan first. The model must never hold a tool that performs a side effect;
write a test that inspects the agent's tool list and fails if any tool isn't read-only or propose-only.
```

---

### M9 — Proactive: briefs, commitments, nudges

**Goal:** Muse speaks up when it matters, within limits each person controls.

**Scope**

1. Tables `nudges`, `user_preferences` (architecture.md §6.6); commitments from M7.
2. Triggers (architecture.md §14), scoring, fatigue, per-person budget and quiet hours,
   dedupe keys.
3. Delivery: morning brief as a Slack DM (and web inbox), catch-up on demand
   (“what changed on X since Monday?”).
4. Preferences UI (web + Slack App Home): timezone, quiet hours, budget, kinds on/off.
5. Feedback (useful / dismiss / less of this) updating per-kind weights.
6. Proactive eval (precision@3 ≥ 0.7 on labeled Halcyon days).

**Acceptance criteria**

- Property test: no user ever receives more nudges per day than their budget, none in quiet
  hours, none containing content they can’t see.
- The Thursday brief from the landing page is reproducible on Halcyon.

---

### M10 — Email agent, MCP server, public API

**Scope**

1. Inbound email per workspace (SES receiving → S3 → webhook): accept only DMARC/DKIM/SPF
   passing mail from verified Muse users; cc/forward instructions become agent requests;
   replies go only to the instructing user.
2. MCP server (Streamable HTTP) mounted at `/mcp` using the official `mcp` Python SDK (v2 —
   read its current README first); OAuth 2.1 with WorkOS as the authorization server and
   protected-resource metadata; tools `ask`, `search`, `get_entity`, `get_timeline`; the
   same permission path as every other surface.
3. Workspace API keys (hashed, scoped, revocable) and rate limits per key; public API docs
   generated from OpenAPI.

**Acceptance criteria**

- Claude Desktop / Claude Code can connect to Muse’s MCP server, sign in, and ask with the
  user’s permissions (manual test script in the PR).
- Emails from unverified senders are ignored and logged; no auto-replies to external people.

---

### M11 — More connectors

One PR per connector, each following the same checklist: OAuth/app install, streams and
cursors, webhooks, ACL mapping table (architecture.md §8.1 updated), normalization and
chunking rules, recorded fixtures, property tests for its ACLs, a runbook entry.

Order by design-partner demand; default: **Linear → GitHub → Notion → HubSpot → Jira**.

---

### M12 — Production hardening and launch

**Scope**

1. Terraform for AWS (operations.md §3); staging and production; secrets in Secrets Manager;
   KMS keys; deploy pipeline (operations.md §2).
2. OpenTelemetry traces, Sentry, dashboards and SLO alerts (operations.md §4).
3. Load test (k6) at 10× expected peak; fix the top three bottlenecks.
4. Backups: restore drill documented with timings.
5. Security: third-party pen test, fix findings; SOC 2 Type I evidence; security overview
   page, DPA, sub-processor list, privacy policy and terms on the website.
6. Billing: Stripe seats + customer portal; plan limits enforced in the API.
7. Admin: audit log export, data residency choice at workspace creation (US/EU stacks).
8. Onboarding: connect-your-tools flow, first-question suggestions from real content,
   empty states, email notifications.

**Launch checklist**

- [ ] SLOs met for 4 consecutive weeks in beta
- [ ] Permission, audience, abstention and injection suites green on the release build
- [ ] Google verification and security assessment passed; Slack Marketplace approved
- [ ] Runbooks exist for every alert; on-call rotation scheduled
- [ ] Restore drill passed in the last 90 days
- [ ] Pen test findings high/critical fixed
- [ ] Status page, support inbox, incident process published

---

## Part 3 — Keeping the plan honest

- After each milestone, update its status here and note anything that changed the design
  in architecture.md (with the date and why). A plan that isn’t updated stops being used.
- Every 3 milestones, re-rank the feature list in research/contxt-teardown.md §4 with what
  design partners actually asked for.
- If a milestone takes more than twice its estimate, stop and split it — that’s a signal the
  scope was wrong, not that you need to push harder.
