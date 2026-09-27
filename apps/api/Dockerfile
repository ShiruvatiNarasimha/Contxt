# syntax=docker/dockerfile:1.7

# ---- build: resolve the locked environment into /app/.venv -----------------
FROM python:3.13-slim-bookworm AS build

COPY --from=ghcr.io/astral-sh/uv:0.8.17 /uv /uvx /bin/

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app

# Dependencies first, in their own layer, so code changes don't reinstall them.
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-install-project

COPY README.md alembic.ini ./
COPY src ./src
COPY migrations ./migrations
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-editable

# ---- runtime: no compiler, no uv, non-root ----------------------------------
FROM python:3.13-slim-bookworm AS runtime

RUN groupadd --system --gid 10001 app \
 && useradd --system --uid 10001 --gid app --home-dir /app --shell /usr/sbin/nologin app

WORKDIR /app
COPY --from=build --chown=app:app /app /app

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    MUSE_ENV=production

USER app
EXPOSE 8000

# Behind a load balancer, also set FORWARDED_ALLOW_IPS to the proxy's address
# range so client IPs (used for rate limiting) are trusted only from it.
CMD ["uvicorn", "--factory", "muse_api.main:create_app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
