# Muse

Shared memory for your company. Muse reads across Slack, email, docs, tickets and meetings,
remembers who decided what and why, and answers — or does the follow-up — wherever your team
already works. Every answer cites its sources and respects the permissions of the tools they
came from.

## Repository

```
apps/web    Next.js 16 + Tailwind v4 + shadcn/ui — landing page now, product app next
apps/api    FastAPI + SQLAlchemy + Alembic (Python 3.13, uv)
docs/       plan, architecture, LLM, security, testing, operations, research
.claude/    Claude Code skills (frontend-developer)
```

## Quick start

Requirements: Node 22, pnpm 10, [uv](https://docs.astral.sh/uv/), Docker.

```bash
make setup        # install web and api dependencies
make db-up        # Postgres with pgvector
make db-migrate   # apply migrations
make dev-api      # API on http://localhost:8000 (OpenAPI UI at /docs)
make dev-web      # web on http://localhost:3000
make check        # lint, types, tests, migration drift — what CI runs
```

Copy `apps/api/.env.example` → `apps/api/.env` and `apps/web/.env.example` →
`apps/web/.env.local` if you need to change defaults.

## Documentation

| Doc | What’s in it |
| --- | --- |
| [docs/PLAN.md](docs/PLAN.md) | Milestones M0–M12 with scope, acceptance criteria and Claude Code prompts |
| [docs/architecture.md](docs/architecture.md) | System design, data model, permission model, pipelines, decisions |
| [docs/llm.md](docs/llm.md) | Model routing, request shapes, citations, extraction, agent, cost, evals |
| [docs/security.md](docs/security.md) | Threat model, controls, provider approvals, compliance path |
| [docs/testing.md](docs/testing.md) | Test layers, rules, fixtures, definition of done |
| [docs/operations.md](docs/operations.md) | Environments, delivery, infrastructure, observability, runbooks |
| [docs/research/contxt-teardown.md](docs/research/contxt-teardown.md) | Product teardown and the ranked feature list |

Working with Claude Code: start at [docs/PLAN.md § How to work through this plan](docs/PLAN.md#part-1--how-to-work-through-this-plan).
