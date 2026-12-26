"""Onboarding, profiles, visibility, preferences and account deletion."""

import psycopg
import pytest
from fastapi.testclient import TestClient

from tests.test_auth import EMAIL, ONBOARDING, PASSWORD, signup


@pytest.fixture
def other_client(api_client: TestClient) -> TestClient:
    return TestClient(api_client.app, base_url="https://testserver")


@pytest.fixture
def reader(api_client: TestClient) -> TestClient:
    """A signed-in, onboarded reader."""
    signup(api_client)
    assert api_client.post("/me/onboarding", json=ONBOARDING).status_code == 200
    return api_client


# -- onboarding ------------------------------------------------------------------


def test_onboarding_saves_profile_preferences_and_avatar(api_client: TestClient) -> None:
    signup(api_client)
    response = api_client.post(
        "/me/onboarding", json={**ONBOARDING, "avatar": {"hair_style": "curly"}}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["profile"]["username"] == "bookworm"
    assert body["profile"]["bio"] == "I read at night."
    assert body["profile"]["onboarding_completed"] is True
    assert body["profile"]["visibility"] == "private"
    prefs = body["preferences"]
    assert prefs["genres"] == ["fantasy", "poetry-drama"]
    assert prefs["languages"] == ["en-IN", "hi-IN"]
    assert prefs["reading_goal_unit"] == "pages_per_day"
    assert prefs["reading_goal_amount"] == 30
    assert prefs["theme"] == "dark"
    assert prefs["timezone"] == "Asia/Kolkata"
    assert body["avatar"]["traits"]["hair_style"] == "curly"
    assert body["avatar"]["traits"]["skin_tone"] == "tan"  # missing traits get defaults


def test_onboarding_without_an_avatar_starts_from_the_defaults(api_client: TestClient) -> None:
    signup(api_client)
    body = api_client.post("/me/onboarding", json=ONBOARDING).json()
    assert body["avatar"]["traits"]["hair_style"] == "short"


def test_profile_shows_placeholder_stats(reader: TestClient) -> None:
    stats = reader.get("/me").json()["stats"]
    assert stats["placeholder"] is True
    assert stats["books_completed"] == stats["current_streak"] == stats["xp"] == 0
    assert stats["achievements"] == [] and stats["reading_history"] == []


@pytest.mark.parametrize(
    "change",
    [
        {"username": "ab"},
        {"username": "has space"},
        {"username": "x" * 25},
        {"genres": []},
        {"genres": ["not-a-genre"]},
        {"genres": ["fantasy", "fantasy"]},
        {"languages": []},
        {"languages": ["xx-XX"]},
        {"reading_goal_unit": "lightyears"},
        {"reading_goal_amount": 0},
        {"theme": "neon"},
        {"timezone": "Mars/Olympus"},
        {"bio": "x" * 281},
        {"avatar": {"hair_style": "mohawk"}},
        {"avatar": {"cape": "red"}},
        {"is_guest": True},
    ],
)
def test_onboarding_rejects_invalid_input(api_client: TestClient, change: dict) -> None:
    signup(api_client)
    response = api_client.post("/me/onboarding", json={**ONBOARDING, **change})
    assert response.status_code == 422
    assert api_client.get("/me").json()["profile"]["onboarding_completed"] is False


def test_username_must_be_unique_ignoring_case(
    reader: TestClient, other_client: TestClient
) -> None:
    signup(other_client, email="second@example.com")
    response = other_client.post("/me/onboarding", json={**ONBOARDING, "username": "BookWorm"})
    assert response.status_code == 409
    assert response.json() == {"error": "That username is taken"}
    assert other_client.get("/me").json()["profile"]["onboarding_completed"] is False


# -- visibility ------------------------------------------------------------------


def test_public_profile_is_visible_to_other_signed_in_readers(
    reader: TestClient, other_client: TestClient
) -> None:
    reader.patch("/me/profile", json={"visibility": "public"})
    signup(other_client, email="second@example.com")
    response = other_client.get("/profiles/bookworm")
    assert response.status_code == 200
    body = response.json()
    assert body["username"] == "bookworm"
    assert body["bio"] == "I read at night."
    assert body["genres"] == ["fantasy", "poetry-drama"]
    assert body["avatar"]["traits"]
    # Nothing private is exposed.
    for secret in (EMAIL, PASSWORD, "timezone", "notify", "user_id", "email"):
        assert secret not in response.text


def test_private_profile_looks_the_same_as_a_missing_one(
    reader: TestClient, other_client: TestClient
) -> None:
    signup(other_client, email="second@example.com")
    private = other_client.get("/profiles/bookworm")
    missing = other_client.get("/profiles/nobody_here")
    assert private.status_code == missing.status_code == 404
    assert private.json() == missing.json()


def test_visibility_changes_take_effect_at_once(
    reader: TestClient, other_client: TestClient
) -> None:
    signup(other_client, email="second@example.com")
    reader.patch("/me/profile", json={"visibility": "public"})
    assert other_client.get("/profiles/bookworm").status_code == 200
    reader.patch("/me/profile", json={"visibility": "private"})
    assert other_client.get("/profiles/bookworm").status_code == 404


def test_public_profile_lookup_ignores_username_case(
    reader: TestClient, other_client: TestClient
) -> None:
    reader.patch("/me/profile", json={"visibility": "public"})
    signup(other_client, email="second@example.com")
    assert other_client.get("/profiles/BOOKWORM").status_code == 200


def test_cannot_go_public_without_a_username(api_client: TestClient) -> None:
    signup(api_client)
    response = api_client.patch("/me/profile", json={"visibility": "public"})
    assert response.status_code == 400
    assert api_client.get("/me").json()["profile"]["visibility"] == "private"


def test_visibility_must_be_public_or_private(reader: TestClient) -> None:
    assert reader.patch("/me/profile", json={"visibility": "friends"}).status_code == 422


# -- authorisation ---------------------------------------------------------------


def test_requests_cannot_name_another_user(reader: TestClient, other_client: TestClient) -> None:
    signup(other_client, email="second@example.com")
    other_id = other_client.get("/me").json()["user"]["id"]
    for path, method in (
        ("/me/profile", "PATCH"),
        ("/me/preferences", "PATCH"),
        ("/me/avatar", "PUT"),
    ):
        response = reader.request(method, path, json={"user_id": other_id})
        assert response.status_code == 422
    assert other_client.get("/me").json()["profile"]["username"] is None


def test_one_readers_changes_never_touch_another(
    reader: TestClient, other_client: TestClient
) -> None:
    signup(other_client, email="second@example.com")
    other_client.post("/me/onboarding", json={**ONBOARDING, "username": "second"})
    reader.patch("/me/profile", json={"bio": "changed"})
    reader.patch("/me/preferences", json={"theme": "light"})
    other = other_client.get("/me").json()
    assert other["profile"]["bio"] == "I read at night."
    assert other["preferences"]["theme"] == "dark"


# -- profile and preference updates ----------------------------------------------


def test_profile_update_changes_username_and_bio(reader: TestClient) -> None:
    body = reader.patch("/me/profile", json={"username": "renamed", "bio": "new bio"}).json()
    assert body["profile"]["username"] == "renamed"
    assert body["profile"]["bio"] == "new bio"


def test_username_cannot_be_taken_from_another_reader(
    reader: TestClient, other_client: TestClient
) -> None:
    signup(other_client, email="second@example.com")
    other_client.post("/me/onboarding", json={**ONBOARDING, "username": "second"})
    response = other_client.patch("/me/profile", json={"username": "bookworm"})
    assert response.status_code == 409
    assert other_client.get("/me").json()["profile"]["username"] == "second"


def test_preferences_update_is_partial(reader: TestClient) -> None:
    response = reader.patch(
        "/me/preferences",
        json={
            "layout": "phone",
            "notify_email": True,
            "notify_daily_reminder": False,
            "reminder_time": "07:30",
        },
    )
    assert response.status_code == 200
    prefs = response.json()["preferences"]
    assert prefs["layout"] == "phone"
    assert prefs["notify_email"] is True
    assert prefs["notify_daily_reminder"] is False
    assert prefs["reminder_time"] == "07:30"
    assert prefs["theme"] == "dark"  # untouched
    assert prefs["genres"] == ["fantasy", "poetry-drama"]


def test_notifications_default_to_email_off(api_client: TestClient) -> None:
    prefs = signup(api_client).json()["preferences"]
    assert prefs["notify_email"] is False
    assert prefs["notify_in_app"] is True
    assert prefs["timezone"] == "UTC"
    assert prefs["theme"] == "system"


def test_reading_goal_can_be_cleared_but_not_half_set(reader: TestClient) -> None:
    cleared = reader.patch(
        "/me/preferences", json={"reading_goal_unit": None, "reading_goal_amount": None}
    )
    assert cleared.status_code == 200
    assert cleared.json()["preferences"]["reading_goal_unit"] is None
    assert (
        reader.patch("/me/preferences", json={"reading_goal_unit": "books_per_year"}).status_code
        == 422
    )
    assert (
        reader.patch(
            "/me/preferences", json={"reading_goal_unit": None, "reading_goal_amount": 5}
        ).status_code
        == 422
    )


@pytest.mark.parametrize(
    "change",
    [
        {"theme": None},
        {"theme": "neon"},
        {"layout": "tablet"},
        {"languages": []},
        {"languages": ["en-IN", "en-IN"]},
        {"genres": ["nope"]},
        {"timezone": "Not/AZone"},
        {"reminder_time": "late"},
        {"notify_email": "yes please"},
        {"reading_goal_amount": 10001, "reading_goal_unit": "pages_per_day"},
    ],
)
def test_preferences_reject_invalid_values(reader: TestClient, change: dict) -> None:
    assert reader.patch("/me/preferences", json=change).status_code == 422


def test_empty_preference_update_is_a_no_op(reader: TestClient) -> None:
    assert reader.patch("/me/preferences", json={}).status_code == 200


# -- account deletion ------------------------------------------------------------


def test_delete_account_removes_all_data_and_ends_the_session(
    reader: TestClient, test_database_url: str
) -> None:
    assert reader.request("DELETE", "/me", json={"confirm": "wrong"}).status_code == 422
    assert reader.get("/me").status_code == 200
    response = reader.request("DELETE", "/me", json={"confirm": "delete my account"})
    assert response.status_code == 204
    assert reader.get("/me").status_code == 401
    with psycopg.connect(test_database_url) as conn:
        for table in ("users", "profiles", "preferences", "avatars", "sessions"):
            count = conn.execute(f"SELECT count(*) FROM {table}").fetchone()
            assert count == (0,), table
