import pytest
from pydantic import ValidationError

from app.config import Settings


def test_settings_load_from_environment() -> None:
    settings = Settings()  # type: ignore[call-arg]
    assert settings.sarvam_api_key.get_secret_value() == "test-key-not-real"
    assert settings.api_host == "127.0.0.1"


def test_secrets_are_not_shown_in_repr() -> None:
    settings = Settings()  # type: ignore[call-arg]
    assert "test-key-not-real" not in repr(settings)
    assert "test-session-secret" not in repr(settings)


def test_missing_sarvam_key_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SARVAM_API_KEY")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)  # type: ignore[call-arg]


def test_short_session_secret_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SESSION_SECRET", "too-short")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)  # type: ignore[call-arg]


def test_migration_url_falls_back_to_pooled_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL_DIRECT")
    settings = Settings(_env_file=None)  # type: ignore[call-arg]
    assert settings.migration_database_url == "postgresql://invalid.invalid/none"
