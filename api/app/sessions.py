"""Server-side sessions carried in a Secure, HttpOnly, SameSite cookie."""

from dataclasses import dataclass
from uuid import UUID

from fastapi import Response
from psycopg import Connection

from app.config import get_settings
from app.security import hash_token, new_token

SESSION_COOKIE = "readora_session"


@dataclass(frozen=True)
class CurrentUser:
    id: UUID
    email: str | None
    is_guest: bool
    token_hash: str


def create_session(conn: Connection, user_id: UUID) -> str:
    """Create a session and return the raw token for the cookie."""
    token = new_token()
    conn.execute(
        "INSERT INTO sessions (user_id, token_hash, expires_at) "
        "VALUES (%s, %s, now() + make_interval(days => %s))",
        (user_id, hash_token(token), get_settings().session_idle_days),
    )
    # Expired sessions are removed whenever a new one is created.
    conn.execute("DELETE FROM sessions WHERE expires_at < now()")
    return token


def find_session(conn: Connection, token: str) -> CurrentUser | None:
    settings = get_settings()
    token_hash = hash_token(token)
    row = conn.execute(
        "SELECT u.id, u.email, u.is_guest, "
        "(now() - s.last_seen_at > interval '1 hour') AS stale "
        "FROM sessions s JOIN users u ON u.id = s.user_id "
        "WHERE s.token_hash = %s AND s.expires_at > now() "
        "AND s.created_at > now() - make_interval(days => %s)",
        (token_hash, settings.session_max_days),
    ).fetchone()
    if row is None:
        return None
    if row["stale"]:
        # Refreshed at most hourly, to avoid a database write on every request.
        conn.execute(
            "UPDATE sessions SET last_seen_at = now(), expires_at = least("
            "now() + make_interval(days => %s), "
            "created_at + make_interval(days => %s)) WHERE token_hash = %s",
            (settings.session_idle_days, settings.session_max_days, token_hash),
        )
    return CurrentUser(row["id"], row["email"], row["is_guest"], token_hash)


def revoke_session(conn: Connection, token_hash: str) -> None:
    conn.execute("DELETE FROM sessions WHERE token_hash = %s", (token_hash,))


def revoke_all_sessions(conn: Connection, user_id: UUID) -> None:
    conn.execute("DELETE FROM sessions WHERE user_id = %s", (user_id,))


def set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=settings.session_max_days * 86400,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        SESSION_COOKIE, httponly=True, secure=settings.cookie_secure, samesite="lax", path="/"
    )
