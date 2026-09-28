from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI

from muse_api.config import Settings, get_settings
from muse_api.db import create_engine, create_sessionmaker
from muse_api.errors import install_error_handlers
from muse_api.log import configure_logging
from muse_api.middleware import RequestContextMiddleware
from muse_api.routers import auth, health, members, waitlist, workspaces


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    engine = create_engine(app.state.settings)
    app.state.sessionmaker = create_sessionmaker(engine)
    # One client per process for outbound calls (WorkOS, providers): pooled
    # connections, and tests intercept it with respx.
    app.state.http = httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=5.0))
    try:
        yield
    finally:
        await app.state.http.aclose()
        await engine.dispose()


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
    return app
