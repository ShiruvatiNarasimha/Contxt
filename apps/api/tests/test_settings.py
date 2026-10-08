"""Configuration from the environment and `.env`."""

from pathlib import Path

import pytest

from muse_api.config import Settings

API_ROOT = Path(__file__).resolve().parents[1]


def test_blank_values_mean_unset(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """`.env.example` copied as-is leaves keys blank: that must mean "not set", or an
    empty Claude key would switch answers to a model that rejects every call."""
    for name in ("MUSE_ANTHROPIC_API_KEY", "ANTHROPIC_API_KEY", "MUSE_VOYAGE_API_KEY"):
        monkeypatch.delenv(name, raising=False)
    (tmp_path / ".env").write_text(
        "MUSE_ANTHROPIC_API_KEY=\nMUSE_VOYAGE_API_KEY=\nMUSE_ENCRYPTION_KEY=\nMUSE_KMS_KEY_ID=\n",
        encoding="utf-8",
    )
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("MUSE_OPENAI_API_KEY", "")
    settings = Settings()
    assert settings.anthropic_api_key is None
    assert not settings.llm_configured
    assert settings.voyage_api_key is None
    assert settings.openai_api_key is None
    assert settings.encryption_key is None
    assert settings.kms_key_id is None


def test_the_env_example_is_a_working_development_config(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name in ("MUSE_ANTHROPIC_API_KEY", "ANTHROPIC_API_KEY"):
        monkeypatch.delenv(name, raising=False)
    (tmp_path / ".env").write_text(
        (API_ROOT / ".env.example").read_text(encoding="utf-8"), encoding="utf-8"
    )
    monkeypatch.chdir(tmp_path)
    settings = Settings()
    assert settings.env == "development"
    assert settings.auth_mode == "dev"
    assert not settings.llm_configured
    assert settings.llm_answer_model == "claude-opus-5"
