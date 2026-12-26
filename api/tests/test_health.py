import pytest
from fastapi.testclient import TestClient


def test_health_is_ok_and_has_request_id(api_client: TestClient) -> None:
    response = api_client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response.headers["X-Request-ID"]


def test_health_db_checks_database(api_client: TestClient) -> None:
    response = api_client.get("/health/db")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_health_db_returns_generic_error_when_database_is_down(
    api_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken() -> None:
        raise RuntimeError("password=secret host=db.internal")

    monkeypatch.setattr("app.main.get_pool", broken)
    response = api_client.get("/health/db")
    assert response.status_code == 503
    assert response.json() == {"status": "degraded", "database": "unavailable"}
    assert "secret" not in response.text
