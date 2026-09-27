# muse-api

Python 3.13 · FastAPI · SQLAlchemy 2.1 (async, psycopg 3) · Alembic · structlog · uv.

```bash
cp .env.example .env
uv sync                                   # create .venv from uv.lock
uv run alembic upgrade head               # migrate (needs Postgres: `make db-up` from the repo root)
uv run uvicorn --factory muse_api.main:create_app --reload --port 8000
uv run pytest                             # real Postgres; creates and drops muse_test
uv run ruff check . && uv run ruff format --check . && uv run mypy
```

## Layout

```
src/muse_api/
  main.py         app factory (create_app) + lifespan; no import-time side effects
  config.py       Settings — every field is a MUSE_* env var
  log.py          structlog: JSON in production, console in development
  middleware.py   request id + one access-log line per request (pure ASGI)
  errors.py       RFC 9457 problem+json for every error
  db.py           engine/sessionmaker; get_session dependency
  deps.py         Annotated dependency aliases (SessionDep, …)
  ids.py          uuid7() for time-ordered primary keys
  models/         SQLAlchemy models (import new ones in models/__init__.py)
  schemas/        Pydantic request/response models (extra="forbid" on inputs)
  services/       business logic; owns transactions
  routers/        HTTP only: parse, call a service, shape the response
migrations/       Alembic (async). File names are date-prefixed.
tests/            pytest; each test runs in a rolled-back transaction
```

## Conventions

- Routers stay thin. Anything worth testing lives in `services/`.
- Services own transactions: `async with session.begin(): ...`.
- Every model change ships with a migration in the same commit. CI runs
  `alembic check` and fails if models and migrations drift.
- Never log secrets, tokens, message bodies or email addresses.
- Timestamps are timezone-aware (`DateTime(timezone=True)` is the default mapping).
