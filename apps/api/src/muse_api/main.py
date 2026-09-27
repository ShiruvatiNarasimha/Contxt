from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from muse_api.config import Settings, get_settings
from muse_api.db import create_engine, create_sessionmaker
from muse_api.errors import install_error_handlers
from muse_api.log import configure_logging
from muse_api.middleware import RequestContextMiddleware
from muse_api.routers import health, waitlist


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    engine = create_engine(app.state.settings)
    app.state.sessionmaker = create_sessionmaker(engine)
    try:
        yield
    finally:
        await engine.dispose()


def create_app(settings: Settings | None = None) -> FastAPI:
    """App factory. Run with `uvicorn --factory muse_api.main:create_app`."""
    settings = settings or get_settings()
    configure_logging(settings)

    app = FastAPI(
        title="Muse API",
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
    return app
