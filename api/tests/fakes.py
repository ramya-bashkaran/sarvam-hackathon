"""Fake Sarvam client for tests. Same public methods as app.sarvam.SarvamClient,
no network and no API key."""

from typing import Any

from app.google import AuthRequest, GoogleError, GoogleIdentity


class FakeGoogle:
    """Stands in for app.google.GoogleOIDC: no network, fixed state, nonce and verifier."""

    def __init__(self) -> None:
        self.result = GoogleIdentity(
            sub="google-sub-1", email="reader@example.com", email_verified=True
        )
        self.fail = False

    def start(self) -> AuthRequest:
        return AuthRequest(
            "https://accounts.example.invalid/auth", "state-1", "nonce-1", "verifier-1"
        )

    def identity(self, code: str, code_verifier: str, nonce: str) -> GoogleIdentity:
        if self.fail or code != "good-code" or code_verifier != "verifier-1" or nonce != "nonce-1":
            raise GoogleError("rejected")
        return self.result


class FakeSarvamClient:
    def __init__(self) -> None:
        self.chat_error: Exception | None = None
        self.chat_replies: list[str] = []
        self.parse_statuses: list[str] = ["completed"]
        self.calls: list[tuple[str, dict[str, Any]]] = []

    def chat(self, model: str, messages: list[dict[str, Any]], **params: Any) -> dict[str, Any]:
        self.calls.append(("chat", {"model": model, "messages": messages, **params}))
        if self.chat_error is not None:
            raise self.chat_error
        content = self.chat_replies.pop(0) if self.chat_replies else "{}"
        return {"choices": [{"index": 0, "message": {"role": "assistant", "content": content}}]}

    def chat_text(self, model: str, messages: list[dict[str, Any]], **params: Any) -> str:
        data = self.chat(model, messages, **params)
        return str(data["choices"][0]["message"]["content"])

    def start_parse(
        self, file: tuple[str, bytes, str], *, language: str, output_format: str = "md"
    ) -> str:
        self.calls.append(
            ("start_parse", {"filename": file[0], "language": language, "format": output_format})
        )
        return f"fake-job-{len([c for c in self.calls if c[0] == 'start_parse'])}"

    def parse_status(self, job_id: str) -> str:
        self.calls.append(("parse_status", {"job_id": job_id}))
        if len(self.parse_statuses) > 1:
            return self.parse_statuses.pop(0)
        return self.parse_statuses[0]

    def parse_download_url(self, job_id: str) -> str:
        self.calls.append(("parse_download_url", {"job_id": job_id}))
        return f"https://example.invalid/{job_id}.zip"
