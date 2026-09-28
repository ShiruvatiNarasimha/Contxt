# Testing

What “tested” means in this repo. Every milestone’s acceptance criteria assume this.

## 1. The pyramid we actually use

| Layer | Tooling | What it covers | Runs |
| --- | --- | --- | --- |
| Unit | pytest | Pure logic: chunkers, ACL expansion, scoring, RRF, parsers, policies | Every commit |
| Integration (API) | pytest + real Postgres (pgvector) | Services + DB: queries, RLS, migrations, jobs, permission filters | Every commit (CI service container) |
| Connector contract | pytest + recorded fixtures (`respx`) | Normalization and ACL mapping against real, sanitized provider payloads | Every commit |
| Web unit/component | Vitest + Testing Library (add in M1) | Non-trivial client components (ask box stream parser, approval cards) | Every commit |
| End-to-end | Playwright | Sign in (test IdP), connect the fake connector, ask, see citations, approve an action | On PRs touching web/API contracts; nightly |
| Evals | `apps/api/evals` (real Claude API, budget-capped) | Retrieval, answers, abstention, audience, extraction, injection, proactive | Nightly + PRs changing prompts/models/retrieval |
| Load | k6 | Ask path and webhook ingestion at 10× expected peak | Before launch, then monthly |

## 2. Rules

- **Real Postgres, never SQLite.** Already set up: `tests/conftest.py` creates `muse_test`,
  migrates to head, and wraps each test in a rolled-back transaction.
- **No network in unit/integration tests.** HTTP to providers is mocked with `respx` using
  recorded fixtures; the LLM is `llm/fake.py`. A test that needs the internet is an eval or
  an E2E test.
- **Warnings are errors** (`filterwarnings = ["error"]`) — deprecations get fixed when they
  appear, not in a painful upgrade later.
- **Every bug fix starts with a failing test.**
- **Permission tests are property-based.** Use Hypothesis to generate workspaces (users,
  groups, channels, documents with random ACLs) and assert for random users and queries:
  every returned chunk is visible to the asker; in group contexts, to every audience member;
  no fact, timeline entry or citation escapes those rules. This suite is required to pass
  for any change under `retrieval/`, `memory/`, `connectors/*/acl.py` or `auth/`.
- **Tenant isolation test** runs every query-bearing service against two workspaces and
  asserts zero cross-reads with RLS on.
- **Migrations:** CI applies all migrations to an empty DB, runs `alembic check`, downgrades to
  base and upgrades again.
- **Coverage** is a signal, not a target: aim for > 85% on `services/`, `retrieval/`,
  `memory/`, `actions/`; don’t write tests for getters to hit a number.

## 3. Fixtures and synthetic data

- `tests/factories.py`: small builders (`make_workspace`, `make_user`, `make_channel`,
  `make_document(acl=...)`) — explicit, no magic.
- Halcyon, a deterministic synthetic company (people, groups, channels, threads, docs,
  tickets, with who can open what) consistent with the landing page story:
  `apps/api/src/muse_api/connectors/sample/halcyon.json`, exported from the web demo by
  `apps/web/scripts/export-sample.ts`. The sample connector serves it; `tests/halcyon.py`
  syncs it for tests, and the evals build their world from it.
- Recorded provider fixtures live in `tests/fixtures/<provider>/` and are scrubbed of real
  names, emails and tokens before commit (a scrub script, reviewed).

## 4. Definition of done (every PR)

- [ ] `make check` passes locally (lint, format, types, tests, migration drift).
- [ ] New behaviour has tests at the lowest layer that can prove it.
- [ ] Permission-sensitive changes include property-based tests.
- [ ] Prompt/model/retrieval changes include an eval run summary in the PR description.
- [ ] UI changes include screenshots at 390px and 1440px (`pnpm --filter @luno/web shots`).
- [ ] Docs updated if behaviour, config or architecture changed.
