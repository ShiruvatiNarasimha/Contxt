"""Outbound email (invitations now; briefs and notifications later).

Three transports, chosen by `MUSE_MAIL_TRANSPORT`:

- `outbox` (default in development): writes each message to `MUSE_MAIL_OUTBOX_DIR`
  as an .eml file you can open — nothing leaves the machine.
- `smtp`: any SMTP server (Amazon SES, Postmark, SendGrid, Google Workspace…),
  `MUSE_SMTP_URL=smtp://user:pass@host:587` (STARTTLS) or `smtps://…:465`.
- `resend`: the Resend HTTP API with `MUSE_RESEND_API_KEY`.

Addresses and bodies are never logged (CLAUDE.md non-negotiable 6); the recipient's
domain is enough to debug delivery.
"""

import asyncio
import smtplib
import ssl
from dataclasses import dataclass
from datetime import UTC, datetime
from email.message import EmailMessage
from email.utils import make_msgid
from pathlib import Path
from typing import Protocol
from urllib.parse import unquote, urlparse

import httpx
import structlog

from muse_api.config import Settings

log = structlog.get_logger(__name__)


@dataclass(frozen=True)
class Mail:
    to: str
    subject: str
    text: str
    html: str | None = None
    # Retries of the same logical email carry the same key (providers dedupe on it).
    idempotency_key: str | None = None


class Mailer(Protocol):
    async def send(self, mail: Mail) -> None: ...


class MailError(Exception):
    pass


def _domain(address: str) -> str:
    return address.rsplit("@", 1)[-1].lower()


def _message(sender: str, mail: Mail) -> EmailMessage:
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = mail.to
    msg["Subject"] = mail.subject
    msg["Message-ID"] = make_msgid(domain=_domain(sender) or None)
    msg.set_content(mail.text)
    if mail.html:
        msg.add_alternative(mail.html, subtype="html")
    return msg


class OutboxMailer:
    def __init__(self, sender: str, directory: Path) -> None:
        self._sender = sender
        self._dir = directory

    async def send(self, mail: Mail) -> None:
        msg = _message(self._sender, mail)
        stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%f")
        path = self._dir / f"{stamp}.eml"

        def write() -> None:
            self._dir.mkdir(parents=True, exist_ok=True)
            path.write_bytes(bytes(msg))

        await asyncio.to_thread(write)
        log.info("mail.written_to_outbox", domain=_domain(mail.to), file=path.name)


class SmtpMailer:
    def __init__(self, sender: str, url: str) -> None:
        parsed = urlparse(url)
        if parsed.scheme not in ("smtp", "smtps") or not parsed.hostname:
            raise MailError("MUSE_SMTP_URL must look like smtp://user:pass@host:587")
        self._sender = sender
        self._implicit_tls = parsed.scheme == "smtps"
        self._host = parsed.hostname
        self._port = parsed.port or (465 if self._implicit_tls else 587)
        self._user = unquote(parsed.username) if parsed.username else None
        self._password = unquote(parsed.password) if parsed.password else None

    def _send_blocking(self, msg: EmailMessage) -> None:
        context = ssl.create_default_context()
        server: smtplib.SMTP
        if self._implicit_tls:
            server = smtplib.SMTP_SSL(self._host, self._port, timeout=20, context=context)
        else:
            server = smtplib.SMTP(self._host, self._port, timeout=20)
        with server:
            if not self._implicit_tls:
                server.starttls(context=context)
            if self._user and self._password:
                server.login(self._user, self._password)
            server.send_message(msg)

    async def send(self, mail: Mail) -> None:
        try:
            await asyncio.to_thread(self._send_blocking, _message(self._sender, mail))
        except (smtplib.SMTPException, OSError) as exc:
            log.warning("mail.smtp_failed", domain=_domain(mail.to), error=type(exc).__name__)
            raise MailError("The mail server refused the message.") from exc
        log.info("mail.sent", transport="smtp", domain=_domain(mail.to))


class ResendMailer:
    """Resend's HTTP API (shape verified against the official `resend` SDK 2.48)."""

    def __init__(self, sender: str, api_key: str, http: httpx.AsyncClient) -> None:
        self._sender = sender
        self._key = api_key
        self._http = http

    async def send(self, mail: Mail) -> None:
        headers = {"Authorization": f"Bearer {self._key}"}
        if mail.idempotency_key:
            headers["Idempotency-Key"] = mail.idempotency_key
        body: dict[str, object] = {
            "from": self._sender,
            "to": [mail.to],
            "subject": mail.subject,
            "text": mail.text,
        }
        if mail.html:
            body["html"] = mail.html
        try:
            response = await self._http.post(
                "https://api.resend.com/emails", json=body, headers=headers, timeout=15.0
            )
        except httpx.HTTPError as exc:
            raise MailError("Couldn't reach Resend.") from exc
        if response.status_code >= 400:
            log.warning("mail.resend_failed", status=response.status_code, domain=_domain(mail.to))
            raise MailError("Resend refused the message.")
        log.info("mail.sent", transport="resend", domain=_domain(mail.to))


def create_mailer(settings: Settings, http: httpx.AsyncClient) -> Mailer:
    sender = settings.mail_from
    if settings.mail_transport == "smtp":
        if not settings.smtp_url:
            raise MailError("MUSE_MAIL_TRANSPORT=smtp needs MUSE_SMTP_URL.")
        return SmtpMailer(sender, settings.smtp_url.get_secret_value())
    if settings.mail_transport == "resend":
        if not settings.resend_api_key:
            raise MailError("MUSE_MAIL_TRANSPORT=resend needs MUSE_RESEND_API_KEY.")
        return ResendMailer(sender, settings.resend_api_key.get_secret_value(), http)
    return OutboxMailer(sender, Path(settings.mail_outbox_dir))
