import json
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from sarvamai.core.api_error import ApiError

from app.sarvam import SarvamClient, SarvamError, SarvamRateLimitError, parse_retry_after


def make_client(handler: Any, sleeps: list[float], max_retries: int = 3) -> SarvamClient:
    return SarvamClient(
        "test-key-not-real",
        max_retries=max_retries,
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
        sleep=sleeps.append,
    )


def ok_response() -> httpx.Response:
    return httpx.Response(
        200, json={"choices": [{"message": {"role": "assistant", "content": "hello"}}]}
    )


def test_chat_sends_key_header_model_and_messages() -> None:
    seen: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["key"] = request.headers["api-subscription-key"]
        seen["body"] = json.loads(request.content)
        return ok_response()

    client = make_client(handler, [])
    text = client.chat_text("sarvam-105b", [{"role": "user", "content": "hi"}], max_tokens=50)
    assert text == "hello"
    assert seen["url"] == "https://api.sarvam.ai/v1/chat/completions"
    assert seen["key"] == "test-key-not-real"
    assert seen["body"]["model"] == "sarvam-105b"
    assert seen["body"]["max_tokens"] == 50


def test_conversations_model_is_allowed() -> None:
    client = make_client(lambda _r: ok_response(), [])
    assert client.chat_text("sarvam-105b-conversations", []) == "hello"


def test_unknown_model_is_rejected() -> None:
    client = make_client(lambda _r: ok_response(), [])
    with pytest.raises(ValueError):
        client.chat("gpt-4", [])


def test_http_base_url_is_rejected() -> None:
    with pytest.raises(ValueError):
        SarvamClient("k", base_url="http://api.sarvam.ai")


def test_429_is_retried_honouring_retry_after() -> None:
    responses = [
        httpx.Response(429, headers={"Retry-After": "7"}),
        httpx.Response(429, headers={"Retry-After": "3"}),
        ok_response(),
    ]
    sleeps: list[float] = []
    client = make_client(lambda _r: responses.pop(0), sleeps)
    assert client.chat_text("sarvam-105b", []) == "hello"
    assert sleeps == [7.0, 3.0]


def test_429_without_retry_after_backs_off() -> None:
    responses = [httpx.Response(429), ok_response()]
    sleeps: list[float] = []
    client = make_client(lambda _r: responses.pop(0), sleeps)
    client.chat_text("sarvam-105b", [])
    assert sleeps == [1.0]


def test_429_gives_up_after_max_retries() -> None:
    sleeps: list[float] = []
    client = make_client(lambda _r: httpx.Response(429, headers={"Retry-After": "1"}), sleeps, 2)
    with pytest.raises(SarvamRateLimitError):
        client.chat("sarvam-105b", [])
    assert len(sleeps) == 2


def test_server_error_is_generic_and_not_retried() -> None:
    calls: list[int] = []

    def handler(_r: httpx.Request) -> httpx.Response:
        calls.append(1)
        return httpx.Response(500, json={"error": {"message": "internal detail with key sk_123"}})

    client = make_client(handler, [])
    with pytest.raises(SarvamError) as info:
        client.chat("sarvam-105b", [])
    assert info.value.status_code == 500
    assert "sk_123" not in str(info.value)
    assert len(calls) == 1


def test_timeout_becomes_sarvam_error() -> None:
    def handler(_r: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow")

    client = make_client(handler, [])
    with pytest.raises(SarvamError):
        client.chat("sarvam-105b", [])


def test_parse_retry_after_values() -> None:
    assert parse_retry_after("5", 1.0) == 5.0
    assert parse_retry_after("9999", 1.0) == 60.0
    assert parse_retry_after(None, 4.0) == 4.0
    assert parse_retry_after("garbage", 2.0) == 2.0


def test_document_parse_retries_429_from_sdk() -> None:
    sleeps: list[float] = []
    client = make_client(lambda _r: ok_response(), sleeps)
    calls: list[dict[str, Any]] = []

    def parse(**kwargs: Any) -> Any:
        calls.append(kwargs)
        if len(calls) == 1:
            raise ApiError(status_code=429, headers={"Retry-After": "4"}, body="slow down")
        return SimpleNamespace(job_id="job-1")

    client._sdk = SimpleNamespace(doc_ai=SimpleNamespace(parse=parse))  # type: ignore[assignment]
    job_id = client.start_parse(("book.pdf", b"%PDF", "application/pdf"), language="en-IN")
    assert job_id == "job-1"
    assert sleeps == [4.0]
    assert calls[0]["language"] == "en-IN"
    assert calls[0]["output_format"] == "md"
    assert calls[0]["request_options"]["max_retries"] == 0


def test_document_status_error_is_generic() -> None:
    client = make_client(lambda _r: ok_response(), [])

    def get_status(*_a: Any, **_k: Any) -> Any:
        raise ApiError(status_code=404, body="job secret detail")

    client._sdk = SimpleNamespace(doc_ai=SimpleNamespace(get_status=get_status))  # type: ignore[assignment]
    with pytest.raises(SarvamError) as info:
        client.parse_status("missing")
    assert "secret" not in str(info.value)
    assert info.value.status_code == 404
