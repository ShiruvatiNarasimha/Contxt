"""What every job needs: the process runtime and a session bound to its workspace."""

import functools
import uuid
from collections.abc import Awaitable, Callable
from typing import Any

import structlog
from procrastinate import exceptions as procrastinate_errors
from procrastinate.tasks import Task

from muse_api import tenancy
from muse_api.config import get_settings
from muse_api.log import configure_logging
from muse_api.runtime import Runtime, create_runtime

log = structlog.get_logger(__name__)

_runtime: Runtime | None = None


def set_runtime(runtime: Runtime | None) -> None:
    """The API (and tests) install their runtime; a worker creates one lazily."""
    global _runtime
    _runtime = runtime


def runtime() -> Runtime:
    global _runtime
    if _runtime is None:
        settings = get_settings()
        configure_logging(settings)
        _runtime = create_runtime(settings)
    return _runtime


def tenant_job(body: Callable[..., Awaitable[Any]]) -> Callable[..., Awaitable[Any]]:
    """Run `body(session, rt, workspace_id, **kwargs)` with a session bound to the
    job's workspace — the one way a job touches tenant data."""

    @functools.wraps(body)
    async def run(workspace_id: str, **kwargs: Any) -> Any:
        rt = runtime()
        ws = uuid.UUID(workspace_id)
        structlog.contextvars.bind_contextvars(workspace_id=workspace_id, job=body.__name__)
        try:
            async with rt.sessionmaker() as session:
                tenancy.bind(session, workspace_id=ws, user_id=None)
                return await body(session, rt, ws, **kwargs)
        finally:
            structlog.contextvars.unbind_contextvars("workspace_id", "job")

    return run


async def defer(
    task: Task[Any, Any, Any],
    *,
    lock: str | None = None,
    queueing_lock: str | None = None,
    delay_seconds: float | None = None,
    queue: str | None = None,
    priority: int | None = None,
    **kwargs: Any,
) -> int | None:
    """Enqueue a job (on its task's queue and priority unless given). Returns None
    when an identical job is already waiting (same queueing lock) — that job will do
    the work."""
    options: dict[str, Any] = {}
    if lock:
        options["lock"] = lock
    if queueing_lock:
        options["queueing_lock"] = queueing_lock
    if queue:
        options["queue"] = queue
    if priority is not None:
        options["priority"] = priority
    if delay_seconds:
        options["schedule_in"] = {"seconds": int(delay_seconds)}
    try:
        job_id: int = await task.configure(**options).defer_async(**kwargs)
    except procrastinate_errors.AlreadyEnqueued:
        return None
    return job_id
