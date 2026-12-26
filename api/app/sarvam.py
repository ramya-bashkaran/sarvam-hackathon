"""Single wrapper around Sarvam AI: chat completions and Document AI Parse.

- The key comes from configuration (environment) and is sent in the
  ``api-subscription-key`` header.
- Every call has a timeout.
- HTTP 429 is retried, waiting for the ``Retry-After`` header when present.
- Failures surface as SarvamError with no response body, so callers can return
  generic errors to clients.
"""

import logging
import time
from collections.abc import Callable
from email.utils import parsedate_to_datetime
from functools import lru_cache
from typing import Any, TypeVar

import httpx
from sarvamai import SarvamAI
from sarvamai.core.api_error import ApiError

from app.config import get_settings

logger = logging.getLogger("readora.sarvam")

CHAT_MODELS = frozenset({"sarvam-105b", "sarvam-105b-conversations"})
MAX_RETRY_WAIT_SECONDS = 60.0

T = TypeVar("T")


class SarvamError(Exception):
    """A Sarvam call failed. Carries the HTTP status but never the response body."""

    def __init__(self, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class SarvamRateLimitError(SarvamError):
    """Sarvam kept answering 429 after all retries."""


class _RateLimited(Exception):
    def __init__(self, retry_after: str | None) -> None:
        super().__init__("rate limited")
        self.retry_after = retry_after


def parse_retry_after(value: str | None, fallback: float) -> float:
    """Seconds to wait from a Retry-After header (delta-seconds or HTTP date)."""
    if value:
        try:
            return min(max(float(value), 0.0), MAX_RETRY_WAIT_SECONDS)
        except ValueError:
            try:
                delta = parsedate_to_datetime(value).timestamp() - time.time()
                return min(max(delta, 0.0), MAX_RETRY_WAIT_SECONDS)
            except (TypeError, ValueError):
                pass
    return min(fallback, MAX_RETRY_WAIT_SECONDS)


class SarvamClient:
    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = "https://api.sarvam.ai",
        timeout: float = 60.0,
        max_retries: int = 3,
        http_client: httpx.Client | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        if not base_url.startswith("https://"):
            raise ValueError("Sarvam base URL must use HTTPS")
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout
        self._max_retries = max_retries
        self._sleep = sleep
        self._http = http_client or httpx.Client(timeout=timeout)
        self._sdk = SarvamAI(api_subscription_key=api_key, timeout=timeout)

    # -- retry ---------------------------------------------------------------

    def _call(self, operation: str, fn: Callable[[], T]) -> T:
        """Run fn, retrying on 429 and converting every failure to SarvamError."""
        attempt = 0
        while True:
            try:
                return fn()
            except _RateLimited as limited:
                retry_after = limited.retry_after
            except ApiError as err:
                if err.status_code != 429:
                    logger.error(
                        "sarvam call failed",
                        extra={"operation": operation, "status_code": err.status_code},
                    )
                    raise SarvamError("Sarvam request failed", err.status_code) from None
                headers = {k.lower(): v for k, v in (err.headers or {}).items()}
                retry_after = headers.get("retry-after")
            except httpx.HTTPError as err:
                logger.error(
                    "sarvam call failed",
                    extra={"operation": operation, "error_type": type(err).__name__},
                )
                raise SarvamError("Sarvam request failed") from None

            if attempt >= self._max_retries:
                logger.error("sarvam rate limit exhausted", extra={"operation": operation})
                raise SarvamRateLimitError("Sarvam rate limit exceeded", 429)
            wait = parse_retry_after(retry_after, fallback=2.0**attempt)
            logger.warning(
                "sarvam rate limited, retrying",
                extra={"operation": operation, "wait_seconds": wait, "attempt": attempt + 1},
            )
            self._sleep(wait)
            attempt += 1

    # -- chat completions ----------------------------------------------------

    def chat(self, model: str, messages: list[dict[str, Any]], **params: Any) -> dict[str, Any]:
        """POST /v1/chat/completions. Returns the parsed JSON response."""
        if model not in CHAT_MODELS:
            raise ValueError(f"Unsupported chat model: {model}")

        def send() -> dict[str, Any]:
            response = self._http.post(
                f"{self._base_url}/v1/chat/completions",
                headers={"api-subscription-key": self._api_key},
                json={"model": model, "messages": messages, **params},
                timeout=self._timeout,
            )
            if response.status_code == 429:
                raise _RateLimited(response.headers.get("retry-after"))
            if response.status_code >= 400:
                logger.error(
                    "sarvam call failed",
                    extra={"operation": "chat", "status_code": response.status_code},
                )
                raise SarvamError("Sarvam request failed", response.status_code)
            data: dict[str, Any] = response.json()
            return data

        return self._call("chat", send)

    def chat_text(self, model: str, messages: list[dict[str, Any]], **params: Any) -> str:
        """Return the first choice's message content."""
        data = self.chat(model, messages, **params)
        try:
            content = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError):
            raise SarvamError("Unexpected Sarvam response") from None
        return content or ""

    # -- Document AI Parse ---------------------------------------------------

    def start_parse(
        self,
        file: tuple[str, bytes, str],
        *,
        language: str,
        output_format: str = "md",
    ) -> str:
        """Submit one Parse job (at most 20 pages) and return its job id.

        ``file`` is (filename, content, content_type).
        """
        response = self._call(
            "doc_ai_parse",
            lambda: self._sdk.doc_ai.parse(
                file=[file],
                language=language,
                output_format=output_format,  # type: ignore[arg-type]
                request_options={"max_retries": 0, "timeout_in_seconds": int(self._timeout)},
            ),
        )
        return response.job_id

    def parse_status(self, job_id: str) -> str:
        """Return the job status: pending, running, completed, partially_completed,
        failed or rejected."""
        response = self._call(
            "doc_ai_status",
            lambda: self._sdk.doc_ai.get_status(
                job_id,
                request_options={"max_retries": 0, "timeout_in_seconds": int(self._timeout)},
            ),
        )
        return response.status

    def parse_download_url(self, job_id: str) -> str:
        """Return the presigned URL of a finished Parse job's output ZIP."""
        response = self._call(
            "doc_ai_download_url",
            lambda: self._sdk.doc_ai.get_download_url(
                job_id,
                request_options={"max_retries": 0, "timeout_in_seconds": int(self._timeout)},
            ),
        )
        return response.url


@lru_cache
def get_sarvam_client() -> SarvamClient:
    settings = get_settings()
    return SarvamClient(
        settings.sarvam_api_key.get_secret_value(),
        base_url=settings.sarvam_base_url,
        timeout=settings.sarvam_timeout_seconds,
        max_retries=settings.sarvam_max_retries,
    )
