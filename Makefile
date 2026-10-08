# Common tasks. `make` or `make help` lists them.
.DEFAULT_GOAL := help
API := cd apps/api &&

.PHONY: help setup db-up db-down db-migrate db-revision dev-api dev-worker dev-web gen-api test lint typecheck fmt check eval

help: ## List targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "} {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

setup: ## Install web and api dependencies
	pnpm install
	$(API) uv sync

db-up: ## Start Postgres and wait until it is healthy
	docker compose up -d --wait postgres

db-down: ## Stop Postgres (data is kept in a volume)
	docker compose down

db-migrate: ## Apply database migrations
	$(API) uv run alembic upgrade head

db-revision: ## New migration from model changes: make db-revision m="add documents"
	@test -n "$(m)" || (echo 'usage: make db-revision m="describe the change"' && exit 1)
	$(API) uv run alembic revision --autogenerate -m "$(m)"

dev-api: ## API on http://localhost:8000 with reload
	$(API) uv run uvicorn --factory muse_api.main:create_app --reload --port 8000

dev-worker: ## Background worker (sync, ingestion, embeddings…)
	$(API) uv run procrastinate --app=muse_api.worker.app worker

dev-web: ## Web on http://localhost:3000
	pnpm dev

gen-api: ## Regenerate the web's typed API client from the API's OpenAPI schema
	$(API) uv run python -m muse_api.openapi > ../web/src/lib/api/openapi.json
	pnpm --filter @luno/web gen:api

test: ## Run the test suites
	pnpm test
	$(API) uv run pytest

lint: ## Lint and format-check everything
	pnpm lint
	pnpm format:check
	$(API) uv run ruff check . && uv run ruff format --check .

typecheck: ## Type-check everything
	pnpm typecheck
	$(API) uv run mypy

eval: ## Eval suites on the Halcyon sample (spends up to $$5 on Claude if a key is set; max_usd=… to change)
	$(API) uv run python -m evals --max-usd $(or $(max_usd),5) $(args)

fmt: ## Auto-format everything
	pnpm format
	$(API) uv run ruff check --fix . && uv run ruff format .

check: lint typecheck test ## Everything CI runs (plus migration drift and a stale API client)
	$(API) uv run alembic upgrade head && uv run alembic check
	@rm -rf .data/api-client && mkdir -p .data && cp -r apps/web/src/lib/api .data/api-client
	$(MAKE) gen-api
	@diff -r .data/api-client apps/web/src/lib/api >/dev/null || (echo "The API changed but its generated client was stale; it is regenerated now — review and commit it." && exit 1)
