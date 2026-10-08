"""Verifying that a request really comes from Slack (v0 signatures).

As slack_sdk 3.44's SignatureVerifier does it: HMAC-SHA256 with the app's signing
secret over `v0:<timestamp>:<raw body>`, compared in constant time, and refused when
the timestamp is more than five minutes from now (no replays of old requests).
"""

import hashlib
import hmac
import time

WINDOW_SECONDS = 60 * 5


def signature_for(secret: str, timestamp: str, body: bytes) -> str:
    digest = hmac.new(
        secret.encode(), b"v0:" + timestamp.encode() + b":" + body, hashlib.sha256
    ).hexdigest()
    return f"v0={digest}"


def verified(
    secret: str,
    *,
    timestamp: str | None,
    signature: str | None,
    body: bytes,
    now: float | None = None,
) -> bool:
    if not secret or not timestamp or not signature:
        return False
    try:
        sent = int(timestamp)
    except ValueError:
        return False
    if abs((time.time() if now is None else now) - sent) > WINDOW_SECONDS:
        return False
    return hmac.compare_digest(signature_for(secret, timestamp, body), signature)
