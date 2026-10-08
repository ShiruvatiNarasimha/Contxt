from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from muse_api.config import Settings, get_settings
from muse_api.errors import install_error_handlers
from muse_api.jobs import context as job_context
from muse_api.log import configure_logging
from muse_api.middleware import RequestContextMiddleware
from muse_api.routers import (
    answers,
    auth,
    connections,
    health,
    members,
    oauth,
    search,
    slack,
    waitlist,
    workspaces,
)
from muse_api.runtime import create_runtime
from muse_api.worker import app as job_app


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    runtime = create_runtime(app.state.settings)
    app.state.runtime = runtime
    app.state.sessionmaker = runtime.sessionmaker
    # One client per process for outbound calls (WorkOS, providers): pooled
    # connections, and tests intercept it with respx.
    app.state.http = runtime.http
    job_context.set_runtime(runtime)
    try:
        # The API enqueues jobs; workers run them (`make dev-worker`).
        async with job_app.open_async():
            yield
    finally:
        job_context.set_runtime(None)
        await runtime.close()


def create_app(settings: Settings | None = None) -> FastAPI:
    """App factory. Run with `uvicorn --factory muse_api.main:create_app`.

    Refuses to build (and so the process refuses to start) when the configuration
    is unsafe — for example dev sign-in in production (see `Settings`).
    """
    settings = settings or get_settings()
    configure_logging(settings)

    app = FastAPI(
        title="Luno API",
        version="0.1.0",
        lifespan=lifespan,
        # The schema drives the generated TypeScript client; the UI is dev-only.
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
    )
    app.state.settings = settings

    install_error_handlers(app)
    app.add_middleware(RequestContextMiddleware)

    app.include_router(health.router)
    app.include_router(waitlist.router)
    app.include_router(auth.router)
    app.include_router(workspaces.router)
    app.include_router(members.router)
    app.include_router(connections.router)
    app.include_router(oauth.router)
    app.include_router(slack.router)
    app.include_router(search.router)
    app.include_router(answers.router)
    return app
