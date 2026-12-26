"""Configuration loaded from environment variables (and an optional local .env file)."""

from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Postgres (pooled) connection string, used by the app at runtime.
    database_url: SecretStr
    # Postgres direct (non-pooled) connection string, used for migrations and pg_dump.
    # Falls back to database_url when not set.
    database_url_direct: SecretStr | None = None

    sarvam_api_key: SecretStr
    sarvam_base_url: str = "https://api.sarvam.ai"
    sarvam_timeout_seconds: float = Field(default=60.0, gt=0)
    sarvam_max_retries: int = Field(default=3, ge=0)

    session_secret: SecretStr = Field(min_length=32)

    # S3-compatible object storage. Used from sub-task 3 onwards.
    object_storage_endpoint: str | None = None
    object_storage_bucket: str | None = None
    object_storage_access_key_id: SecretStr | None = None
    object_storage_secret_access_key: SecretStr | None = None

    # Public origin of the web app. The browser reaches the API through it (/api/*),
    # so cookies stay same-site. Used for the Google redirect URI and the Origin check.
    web_base_url: str = "http://127.0.0.1:3000"
    # Session cookie "Secure" flag. Keep true; switch off only for plain-http local
    # development in a browser that refuses Secure cookies on localhost (Safari).
    cookie_secure: bool = True
    session_idle_days: int = Field(default=14, ge=1)
    session_max_days: int = Field(default=30, ge=1)
    login_max_failures: int = Field(default=5, ge=1)
    login_lock_minutes: int = Field(default=15, ge=1)
    avatar_describe_per_hour: int = Field(default=10, ge=1)

    # Google sign-in (OpenID Connect). Optional: the button is hidden when unset.
    google_client_id: str | None = None
    google_client_secret: SecretStr | None = None

    api_host: str = "127.0.0.1"
    api_port: int = 8000
    log_level: str = "INFO"

    # Background jobs.
    job_poll_interval_seconds: float = Field(default=2.0, gt=0)
    job_lock_timeout_seconds: int = Field(default=900, gt=0)
    job_max_attempts: int = Field(default=3, ge=1)

    @property
    def migration_database_url(self) -> str:
        return (self.database_url_direct or self.database_url).get_secret_value()


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
