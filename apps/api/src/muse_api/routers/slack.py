"""Where Slack calls Luno (slack/manifest.yaml): the Events API.

Every request must carry a valid v0 signature from the app's signing secret, made in
the last five minutes; anything else is refused with 401 and logged (without its
body). Slack wants an answer within 3 seconds, so an event is only recorded and
queued here (services/slack_events.py); a job does the work. Not part of the public
API, so not in the schema.
"""

import json
from typing import Any

import structlog
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from muse_api.config import Settings
from muse_api.connectors.slack.signature import verified
from muse_api.deps import SessionDep
from muse_api.jobs.slack import defer_event
from muse_api.services import slack_events

log = structlog.get_logger(__name__)

router = APIRouter(prefix="/v1/slack", tags=["slack"], include_in_schema=False)

# Slack's payloads are a few kilobytes; nothing legitimate comes near this.
MAX_BODY = 1024 * 1024


async def _signed_body(request: Request) -> bytes:
    """The raw body, once Slack's signature over it checks out."""
    settings: Settings = request.app.state.settings
    if not settings.slack_configured or settings.slack_signing_secret is None:
        raise HTTPException(404, "Slack isn’t set up on this deployment.")
    declared = request.headers.get("content-length")
    if declared is not None and (not declared.isdigit() or int(declared) > MAX_BODY):
        raise HTTPException(413, "That request is too large.")
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_BODY:
            raise HTTPException(413, "That request is too large.")
    if not verified(
        settings.slack_signing_secret.get_secret_value(),
        timestamp=request.headers.get("x-slack-request-timestamp"),
        signature=request.headers.get("x-slack-signature"),
        body=bytes(body),
    ):
        log.warning(
            "slack.signature_refused",
            has_signature="x-slack-signature" in request.headers,
            retry=request.headers.get("x-slack-retry-num"),
        )
        raise HTTPException(401, "That request isn’t signed by Slack.")
    return bytes(body)


@router.post("/events")
async def events(request: Request, session: SessionDep) -> Response:
    body = await _signed_body(request)
    try:
        payload: Any = json.loads(body)
    except ValueError as exc:
        raise HTTPException(400, "That isn’t JSON.") from exc
    if not isinstance(payload, dict):
        raise HTTPException(400, "That isn’t an event.")
    kind = payload.get("type")
    if kind == "url_verification":
        # Slack checking the events URL when the app is set up.
        return JSONResponse({"challenge": str(payload.get("challenge") or "")})
    if kind == "event_callback":
        received = await slack_events.receive(session, payload)
        if received is not None:
            await defer_event(
                str(received.workspace_id),
                received.event_id,
                connection_id=str(received.connection_id),
                stream=received.stream,
                queue=received.queue,
            )
    elif kind == "app_rate_limited":
        # More than Slack's 30,000 events an hour for one workspace: some are dropped,
        # and the next sync reads what they would have changed.
        log.warning("slack.events_rate_limited")
    return Response(status_code=200)
