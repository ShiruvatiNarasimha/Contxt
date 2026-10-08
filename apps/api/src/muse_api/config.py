from functools import lru_cache
from typing import Literal, Self

from pydantic import AliasChoices, Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# How hard the model works on a route (docs/llm.md §2).
Effort = Literal["low", "medium", "high", "xhigh", "max"]


class ConfigurationError(RuntimeError):
    """The process is configured in a way that must never run. Raised at startup."""


class Settings(BaseSettings):
    """Process configuration. Every field maps to a `MUSE_*` environment variable."""

    # A blank value means "not set" (`.env.example` leaves keys blank), never "".
    model_config = SettingsConfigDict(
        env_prefix="MUSE_", env_file=".env", extra="ignore", env_ignore_empty=True
    )

    env: Literal["development", "test", "production"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    # ── Database ──────────────────────────────────────────────────────────────
    # The runtime connects with `database_url`. When `db_runtime_role` is set, every
    # connection runs `SET ROLE <role>` first, so the app never acts as the table
    # owner and row-level security always applies (architecture.md §7). In production
    # log in as a role that is already `muse_app` and leave this empty.
    database_url: str = "postgresql+psycopg://muse:muse@localhost:5432/muse"
    db_runtime_role: str | None = "muse_app"
    db_pool_size: int = 10
    db_max_overflow: int = 10

    # ── Web app ───────────────────────────────────────────────────────────────
    # Where the web app lives. OAuth redirects are accepted only back to this origin.
    web_url: str = "http://localhost:3000"

    # ── Authentication ────────────────────────────────────────────────────────
    # `dev` signs anyone in by name and email (local development and E2E only).
    # `workos` signs people in with WorkOS AuthKit (Google, Microsoft, email, SSO).
    auth_mode: Literal["dev", "workos"] = "dev"
    workos_client_id: str | None = None
    workos_api_key: SecretStr | None = None
    workos_api_base: str = "https://api.workos.com"
    # Sign-in buttons that go straight to a provider instead of the AuthKit page.
    # They must be enabled for the WorkOS environment (Authentication → Providers).
    workos_direct_providers: list[Literal["google", "microsoft"]] = ["google", "microsoft"]
    # Sessions slide: each use extends them up to `session_idle_days`, never past
    # `session_max_days` after sign-in.
    session_idle_days: int = 30
    session_max_days: int = 90

    # ── Secrets at rest ───────────────────────────────────────────────────────
    # OAuth tokens are envelope-encrypted. Use AWS KMS in production
    # (MUSE_KMS_KEY_ID), or a local 32-byte key: `openssl rand -base64 32`.
    kms_key_id: str | None = None
    encryption_key: SecretStr | None = None

    # ── Search ────────────────────────────────────────────────────────────────
    # auto: Voyage if MUSE_VOYAGE_API_KEY is set, else OpenAI if MUSE_OPENAI_API_KEY
    # is, else a local hashing embedder (keyword-grade; fine for trying Luno out).
    embedding_provider: Literal["auto", "voyage", "openai", "hashing"] = "auto"
    voyage_api_key: SecretStr | None = None
    voyage_embed_model: str = "voyage-3.5"
    voyage_rerank_model: str = "rerank-2.5"
    openai_api_key: SecretStr | None = None
    openai_embed_model: str = "text-embedding-3-small"

    # ── Language model (docs/llm.md) ──────────────────────────────────────────
    # Answers are written by Claude when a key is set (MUSE_ANTHROPIC_API_KEY, or
    # the SDK's own ANTHROPIC_API_KEY). Without one, Luno still answers: it shows
    # the most relevant passages, cited, instead of writing prose.
    anthropic_api_key: SecretStr | None = Field(
        default=None,
        validation_alias=AliasChoices("MUSE_ANTHROPIC_API_KEY", "ANTHROPIC_API_KEY"),
    )
    llm_answer_model: str = "claude-opus-5"
    llm_answer_effort: Effort = "high"
    llm_answer_max_tokens: int = 16000
    # Server-side fallback when the model declines (refusal): re-run on the model
    # Anthropic recommends for that category, inside the same call.
    llm_fallbacks: bool = True
    # Per-workspace spend cap for answers, in US dollars per day (0 = no cap).
    llm_daily_budget_usd: float = 25.0
    # Grading answers in the eval suite (apps/api/evals); nothing at runtime uses it.
    llm_grade_model: str = "claude-opus-5"
    llm_grade_effort: Effort = "high"

    # ── Slack (slack/manifest.yaml creates the app) ───────────────────────────
    # From the app's Basic Information page. Slack is offered only when all three are
    # set; OAuth sends people back to <MUSE_WEB_URL>/connect/slack/callback.
    slack_client_id: str | None = None
    slack_client_secret: SecretStr | None = None
    slack_signing_secret: SecretStr | None = None

    # ── Email ─────────────────────────────────────────────────────────────────
    # outbox: write .eml files to `mail_outbox_dir` (development). smtp / resend: send.
    mail_transport: Literal["outbox", "smtp", "resend"] = "outbox"
    mail_from: str = "Luno <luno@localhost>"
    mail_outbox_dir: str = ".data/outbox"
    smtp_url: SecretStr | None = None
    resend_api_key: SecretStr | None = None

    @property
    def is_production(self) -> bool:
        return self.env == "production"

    @property
    def llm_configured(self) -> bool:
        return self.anthropic_api_key is not None

    @property
    def slack_configured(self) -> bool:
        return bool(self.slack_client_id and self.slack_client_secret and self.slack_signing_secret)

    @property
    def workos_configured(self) -> bool:
        return bool(self.workos_client_id and self.workos_api_key)

    @model_validator(mode="after")
    def _refuse_unsafe_combinations(self) -> Self:
        if self.is_production and self.auth_mode == "dev":
            raise ConfigurationError(
                "MUSE_AUTH_MODE=dev signs anyone in without a password and is refused when "
                "MUSE_ENV=production. Configure WorkOS (MUSE_AUTH_MODE=workos)."
            )
        if self.auth_mode == "workos" and not self.workos_configured:
            raise ConfigurationError(
                "MUSE_AUTH_MODE=workos needs MUSE_WORKOS_CLIENT_ID and MUSE_WORKOS_API_KEY."
            )
        if self.is_production and not (self.kms_key_id or self.encryption_key):
            raise ConfigurationError(
                "Set MUSE_KMS_KEY_ID or MUSE_ENCRYPTION_KEY: OAuth tokens are encrypted at rest."
            )
        if self.is_production and self.mail_transport == "outbox":
            raise ConfigurationError(
                "MUSE_MAIL_TRANSPORT=outbox never delivers email; use smtp or resend in production."
            )
        if self.session_idle_days > self.session_max_days:
            raise ConfigurationError("MUSE_SESSION_IDLE_DAYS cannot exceed MUSE_SESSION_MAX_DAYS.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
