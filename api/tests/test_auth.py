"""Sign-up, sign-in, sessions, guest mode and unauthenticated access."""

from collections.abc import Iterator

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.rows import dict_row

PASSWORD = "correct horse battery"
EMAIL = "reader@example.com"


@pytest.fixture
def other_client(api_client: TestClient) -> Iterator[TestClient]:
    """A second browser: same app and database, its own cookie jar."""
    yield TestClient(api_client.app, base_url="https://testserver")


def signup(client: TestClient, email: str = EMAIL, password: str = PASSWORD):
    return client.post("/auth/signup", json={"email": email, "password": password})


def signin(client: TestClient, email: str = EMAIL, password: str = PASSWORD):
    return client.post("/auth/signin", json={"email": email, "password": password})


ONBOARDING = {
    "username": "bookworm",
    "bio": "I read at night.",
    "genres": ["fantasy", "poetry-drama"],
    "languages": ["en-IN", "hi-IN"],
    "reading_goal_unit": "pages_per_day",
    "reading_goal_amount": 30,
    "theme": "dark",
    "timezone": "Asia/Kolkata",
}


def database_row(test_database_url: str, sql: str, params: tuple = ()) -> dict | None:
    with psycopg.connect(test_database_url, row_factory=dict_row) as conn:
        return conn.execute(sql, params).fetchone()


# -- sign-up ---------------------------------------------------------------------


def test_signup_creates_account_and_session_cookie(api_client: TestClient) -> None:
    response = signup(api_client)
    assert response.status_code == 201
    body = response.json()
    assert body["user"]["email"] == EMAIL
    assert body["user"]["is_guest"] is False
    assert body["profile"]["onboarding_completed"] is False
    assert body["profile"]["visibility"] == "private"
    assert "password" not in response.text.lower()
    assert api_client.get("/me").status_code == 200


def test_session_cookie_is_secure_httponly_samesite(api_client: TestClient) -> None:
    cookie = signup(api_client).headers["set-cookie"].lower()
    assert "httponly" in cookie
    assert "secure" in cookie
    assert "samesite=lax" in cookie
    assert "path=/" in cookie


def test_password_and_session_token_are_stored_hashed(
    api_client: TestClient, test_database_url: str
) -> None:
    signup(api_client)
    token = api_client.cookies.get("readora_session")
    user = database_row(test_database_url, "SELECT password_hash FROM users")
    assert user is not None
    assert user["password_hash"].startswith("$argon2id$")
    assert PASSWORD not in user["password_hash"]
    session = database_row(test_database_url, "SELECT token_hash FROM sessions")
    assert session is not None
    assert token and token != session["token_hash"]
    assert token not in session["token_hash"]


def test_signup_with_taken_email_is_rejected_in_any_case(api_client: TestClient) -> None:
    signup(api_client)
    response = signup(
        TestClient(api_client.app, base_url="https://testserver"), email="READER@example.com"
    )
    assert response.status_code == 409
    assert response.json() == {"error": "Could not create an account with those details"}


@pytest.mark.parametrize(
    "payload",
    [
        {"email": "not-an-email", "password": PASSWORD},
        {"email": EMAIL, "password": "short"},
        {"email": EMAIL, "password": "x" * 129},
        {"email": EMAIL, "password": PASSWORD, "is_guest": False},
        {"email": EMAIL},
    ],
)
def test_signup_validation_errors_are_generic_and_do_not_echo_input(
    api_client: TestClient, payload: dict
) -> None:
    response = api_client.post("/auth/signup", json=payload)
    assert response.status_code == 422
    assert response.json() == {"error": "Invalid request"}
    assert PASSWORD not in response.text


# -- sign-in ---------------------------------------------------------------------


def test_signin_with_correct_password(api_client: TestClient, other_client: TestClient) -> None:
    signup(api_client)
    response = signin(other_client)
    assert response.status_code == 200
    assert response.json()["user"]["email"] == EMAIL
    assert other_client.get("/me").status_code == 200


def test_signin_failures_do_not_reveal_whether_the_account_exists(
    api_client: TestClient, other_client: TestClient
) -> None:
    signup(api_client)
    wrong_password = signin(other_client, password="wrong password here")
    unknown_email = signin(other_client, email="nobody@example.com")
    assert wrong_password.status_code == unknown_email.status_code == 401
    assert wrong_password.json() == unknown_email.json()
    assert "set-cookie" not in wrong_password.headers


def test_account_locks_after_repeated_failures(
    api_client: TestClient, other_client: TestClient
) -> None:
    signup(api_client)
    for _ in range(5):
        assert signin(other_client, password="wrong password here").status_code == 401
    locked = signin(other_client)  # the right password is refused while locked
    assert locked.status_code == 401
    assert "set-cookie" not in locked.headers


def test_signin_resets_failure_count(
    api_client: TestClient, other_client: TestClient, test_database_url: str
) -> None:
    signup(api_client)
    for _ in range(3):
        signin(other_client, password="wrong password here")
    assert signin(other_client).status_code == 200
    row = database_row(test_database_url, "SELECT failed_logins FROM users")
    assert row == {"failed_logins": 0}


# -- sessions --------------------------------------------------------------------


def test_signout_ends_the_session_and_old_cookie_stops_working(
    api_client: TestClient, other_client: TestClient
) -> None:
    signup(api_client)
    token = api_client.cookies.get("readora_session")
    assert api_client.post("/auth/signout").status_code == 204
    assert api_client.get("/me").status_code == 401
    other_client.cookies.set("readora_session", token or "")
    assert other_client.get("/me").status_code == 401


def test_expired_session_is_rejected(api_client: TestClient, test_database_url: str) -> None:
    signup(api_client)
    with psycopg.connect(test_database_url, autocommit=True) as conn:
        conn.execute("UPDATE sessions SET expires_at = now() - interval '1 minute'")
    assert api_client.get("/me").status_code == 401


def test_session_older_than_the_maximum_age_is_rejected(
    api_client: TestClient, test_database_url: str
) -> None:
    signup(api_client)
    with psycopg.connect(test_database_url, autocommit=True) as conn:
        conn.execute("UPDATE sessions SET created_at = now() - interval '31 days'")
    assert api_client.get("/me").status_code == 401


def test_garbage_session_cookie_is_rejected(api_client: TestClient) -> None:
    api_client.cookies.set("readora_session", "not-a-real-token")
    assert api_client.get("/me").status_code == 401


def test_cross_site_origin_is_refused_for_state_changing_requests(api_client: TestClient) -> None:
    signup(api_client)
    bad = api_client.patch(
        "/me/profile", json={"bio": "x"}, headers={"Origin": "https://evil.example"}
    )
    assert bad.status_code == 403
    good = api_client.patch(
        "/me/profile", json={"bio": "x"}, headers={"Origin": "http://127.0.0.1:3000"}
    )
    assert good.status_code == 200


# -- unauthenticated requests ----------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("GET", "/me", None),
        ("PATCH", "/me/profile", {"bio": "hi"}),
        ("PATCH", "/me/preferences", {"theme": "dark"}),
        ("PUT", "/me/avatar", {"traits": {}}),
        ("POST", "/me/onboarding", ONBOARDING),
        ("DELETE", "/me", {"confirm": "delete my account"}),
        ("GET", "/profiles/someone", None),
        ("POST", "/avatar/describe", {"description": "a calm reader"}),
    ],
)
def test_protected_routes_reject_unauthenticated_requests(
    api_client: TestClient, method: str, path: str, body: dict | None
) -> None:
    response = api_client.request(method, path, json=body)
    assert response.status_code == 401
    assert response.json() == {"error": "Not signed in"}


def test_errors_do_not_leak_internals(api_client: TestClient) -> None:
    response = api_client.get("/me")
    assert "Traceback" not in response.text and "psycopg" not in response.text


# -- guest mode ------------------------------------------------------------------


def test_guest_session_works_and_has_no_credentials(
    api_client: TestClient, test_database_url: str
) -> None:
    response = api_client.post("/auth/guest")
    assert response.status_code == 201
    body = response.json()
    assert body["user"]["is_guest"] is True
    assert body["user"]["email"] is None
    assert api_client.get("/me").json()["user"]["is_guest"] is True
    row = database_row(test_database_url, "SELECT password_hash, email FROM users")
    assert row == {"password_hash": None, "email": None}


def test_guest_called_twice_keeps_one_guest(api_client: TestClient, test_database_url: str) -> None:
    first = api_client.post("/auth/guest").json()["user"]["id"]
    second = api_client.post("/auth/guest").json()["user"]["id"]
    assert first == second
    assert database_row(test_database_url, "SELECT count(*) AS n FROM users") == {"n": 1}


def test_guest_can_complete_onboarding_but_not_publish_a_profile(api_client: TestClient) -> None:
    api_client.post("/auth/guest")
    assert api_client.post("/me/onboarding", json=ONBOARDING).status_code == 200
    response = api_client.patch("/me/profile", json={"visibility": "public"})
    assert response.status_code == 403


def test_signup_upgrades_the_guest_in_place_and_keeps_its_data(api_client: TestClient) -> None:
    guest = api_client.post("/auth/guest").json()["user"]["id"]
    api_client.post("/me/onboarding", json=ONBOARDING)
    old_token = api_client.cookies.get("readora_session")

    response = signup(api_client)
    assert response.status_code == 201
    body = response.json()
    assert body["user"]["id"] == guest
    assert body["user"]["is_guest"] is False
    assert body["profile"]["username"] == "bookworm"
    assert body["preferences"]["genres"] == ["fantasy", "poetry-drama"]
    assert api_client.cookies.get("readora_session") != old_token


def test_signin_merges_guest_data_into_an_account_that_has_not_onboarded(
    api_client: TestClient, other_client: TestClient, test_database_url: str
) -> None:
    signup(other_client)  # the account exists, but has no profile yet
    guest = api_client.post("/auth/guest").json()["user"]["id"]
    api_client.post("/me/onboarding", json=ONBOARDING)

    body = signin(api_client).json()
    assert body["user"]["is_guest"] is False
    assert body["user"]["id"] != guest
    assert body["profile"]["username"] == "bookworm"
    assert body["preferences"]["theme"] == "dark"
    assert body["preferences"]["languages"] == ["en-IN", "hi-IN"]
    assert database_row(test_database_url, "SELECT count(*) AS n FROM users") == {"n": 1}


def test_signin_keeps_the_accounts_own_profile_over_the_guests(
    api_client: TestClient, other_client: TestClient
) -> None:
    signup(other_client)
    other_client.post("/me/onboarding", json={**ONBOARDING, "username": "original"})
    api_client.post("/auth/guest")
    api_client.post("/me/onboarding", json={**ONBOARDING, "username": "guestname"})

    body = signin(api_client).json()
    assert body["profile"]["username"] == "original"
    # The guest's username is free again once the guest is gone.
    third = TestClient(api_client.app, base_url="https://testserver")
    signup(third, email="third@example.com")
    assert (
        third.post("/me/onboarding", json={**ONBOARDING, "username": "guestname"}).status_code
        == 200
    )


# -- Google sign-in --------------------------------------------------------------


def start_google(client: TestClient):
    return client.get("/auth/google/start", follow_redirects=False)


def finish_google(client: TestClient, code: str = "good-code", state: str = "state-1"):
    return client.get(
        "/auth/google/callback", params={"code": code, "state": state}, follow_redirects=False
    )


def test_providers_lists_google_only_when_configured(api_client: TestClient) -> None:
    assert api_client.get("/auth/providers").json() == {
        "password": True,
        "guest": True,
        "google": True,
    }
    from app.deps import get_google

    api_client.app.dependency_overrides[get_google] = lambda: None
    assert api_client.get("/auth/providers").json()["google"] is False
    assert start_google(api_client).status_code == 404


def test_google_start_redirects_and_sets_a_signed_state_cookie(api_client: TestClient) -> None:
    response = start_google(api_client)
    assert response.status_code == 302
    assert response.headers["location"].startswith("https://accounts.example.invalid/")
    cookie = response.headers["set-cookie"].lower()
    assert "readora_oidc" in cookie and "httponly" in cookie and "secure" in cookie


def test_google_callback_creates_a_verified_account_and_session(api_client: TestClient) -> None:
    start_google(api_client)
    response = finish_google(api_client)
    assert response.status_code == 302
    assert response.headers["location"] == "http://127.0.0.1:3000/"
    me = api_client.get("/me").json()
    assert me["user"]["email"] == "reader@example.com"
    assert me["user"]["is_guest"] is False


def test_google_callback_signs_in_the_same_account_next_time(
    api_client: TestClient, other_client: TestClient
) -> None:
    start_google(api_client)
    finish_google(api_client)
    first = api_client.get("/me").json()["user"]["id"]
    start_google(other_client)
    finish_google(other_client)
    assert other_client.get("/me").json()["user"]["id"] == first


@pytest.mark.parametrize(
    ("code", "state"),
    [("good-code", "wrong-state"), ("bad-code", "state-1"), ("", "state-1")],
)
def test_google_callback_rejects_bad_state_or_code(
    api_client: TestClient, code: str, state: str
) -> None:
    start_google(api_client)
    response = finish_google(api_client, code=code, state=state)
    assert response.status_code == 302
    assert response.headers["location"].endswith("/signin?error=google")
    assert api_client.get("/me").status_code == 401


def test_google_callback_without_the_state_cookie_is_rejected(api_client: TestClient) -> None:
    response = finish_google(api_client)
    assert response.headers["location"].endswith("/signin?error=google")
    assert api_client.get("/me").status_code == 401


def test_google_with_an_unverified_email_is_rejected(api_client: TestClient, fake_google) -> None:
    fake_google.result = fake_google.result.__class__("sub-x", "reader@example.com", False)
    start_google(api_client)
    response = finish_google(api_client)
    assert response.headers["location"].endswith("/signin?error=google")


def test_google_links_to_an_existing_account_and_drops_the_unverified_password(
    api_client: TestClient, other_client: TestClient
) -> None:
    signup(other_client)  # someone registered this email with a password first
    start_google(api_client)
    finish_google(api_client)
    assert api_client.get("/me").status_code == 200
    # The earlier password and session no longer work: the email owner is the Google user.
    assert other_client.get("/me").status_code == 401
    assert signin(other_client).status_code == 401


def test_google_upgrades_a_guest_in_place(api_client: TestClient) -> None:
    guest = api_client.post("/auth/guest").json()["user"]["id"]
    api_client.post("/me/onboarding", json=ONBOARDING)
    start_google(api_client)
    finish_google(api_client)
    me = api_client.get("/me").json()
    assert me["user"]["id"] == guest
    assert me["user"]["is_guest"] is False
    assert me["profile"]["username"] == "bookworm"


def test_google_account_cannot_sign_in_with_a_password(
    api_client: TestClient, other_client: TestClient
) -> None:
    start_google(api_client)
    finish_google(api_client)
    assert signin(other_client).status_code == 401
