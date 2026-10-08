"""Server-sent events for streamed answers.

Events are written as `event: <type>` + `data: <json>`. While the producer is quiet
(the model thinking before its first words), a comment line goes out every few
seconds so proxies keep the connection open. If the reader disconnects, the producer
is cancelled — which closes the model call upstream.
"""

import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import suppress
from typing import Any

KEEPALIVE = b": keep-alive\n\n"
_DONE = object()


def encode(event: dict[str, Any]) -> bytes:
    data = json.dumps(event, ensure_ascii=False, separators=(",", ":"))
    return f"event: {event['type']}\ndata: {data}\n\n".encode()


async def stream(
    events: AsyncIterator[dict[str, Any]], *, keepalive: float = 10.0
) -> AsyncIterator[bytes]:
    queue: asyncio.Queue[object] = asyncio.Queue(maxsize=256)

    async def pump() -> None:
        try:
            async for event in events:
                await queue.put(event)
        finally:
            with suppress(asyncio.QueueFull):
                queue.put_nowait(_DONE)

    task = asyncio.create_task(pump())
    try:
        while True:
            try:
                item = await asyncio.wait_for(queue.get(), timeout=keepalive)
            except TimeoutError:
                yield KEEPALIVE
                continue
            if item is _DONE:
                break
            yield encode(item)  # type: ignore[arg-type]
        await task
    finally:
        if not task.done():
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
