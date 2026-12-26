"""Reading and writing profiles, preferences and avatars. All queries are parameterised
and scoped to one user id taken from the session, never from the request body."""

from typing import Any
from uuid import UUID

from psycopg import Connection
from psycopg.errors import UniqueViolation
from psycopg.types.json import Jsonb

from app.accounts import PREFERENCE_COLUMNS
from app.avatar import DEFAULT_TRAITS

# Shown on profiles until reading, streaks and XP features exist.
PLACEHOLDER_STATS: dict[str, Any] = {
    "placeholder": True,
    "books_completed": 0,
    "current_streak": 0,
    "longest_streak": 0,
    "xp": 0,
    "achievements": [],
    "reading_history": [],
}


class UsernameTaken(Exception):
    pass


def _preferences_view(row: dict[str, Any]) -> dict[str, Any]:
    view = {column: row[column] for column in PREFERENCE_COLUMNS}
    view["reminder_time"] = row["reminder_time"].strftime("%H:%M")
    return view


def load_me(conn: Connection[Any], user_id: UUID) -> dict[str, Any]:
    user = conn.execute(
        "SELECT id, email, is_guest FROM users WHERE id = %s", (user_id,)
    ).fetchone()
    profile = conn.execute(
        "SELECT username, bio, visibility, onboarding_completed_at FROM profiles "
        "WHERE user_id = %s",
        (user_id,),
    ).fetchone()
    prefs = conn.execute(
        f"SELECT {', '.join(PREFERENCE_COLUMNS)} FROM preferences WHERE user_id = %s", (user_id,)
    ).fetchone()
    avatar = conn.execute("SELECT traits FROM avatars WHERE user_id = %s", (user_id,)).fetchone()
    assert user is not None and profile is not None and prefs is not None
    return {
        "user": {"id": str(user["id"]), "email": user["email"], "is_guest": user["is_guest"]},
        "profile": {
            "username": profile["username"],
            "bio": profile["bio"],
            "visibility": profile["visibility"],
            "onboarding_completed": profile["onboarding_completed_at"] is not None,
        },
        "preferences": _preferences_view(prefs),
        "avatar": {"traits": avatar["traits"]} if avatar else None,
        "stats": PLACEHOLDER_STATS,
    }


def update_profile(conn: Connection[Any], user_id: UUID, changes: dict[str, Any]) -> None:
    if not changes:
        return
    assignments = ", ".join(f"{column} = %s" for column in changes)  # keys come from the schema
    try:
        conn.execute(
            f"UPDATE profiles SET {assignments}, updated_at = now() WHERE user_id = %s",
            (*changes.values(), user_id),
        )
    except UniqueViolation:
        raise UsernameTaken from None


def update_preferences(conn: Connection[Any], user_id: UUID, changes: dict[str, Any]) -> None:
    if not changes:
        return
    if set(changes) - set(PREFERENCE_COLUMNS):
        raise ValueError("unknown preference")
    assignments = ", ".join(f"{column} = %s" for column in changes)
    conn.execute(
        f"UPDATE preferences SET {assignments}, updated_at = now() WHERE user_id = %s",
        (*changes.values(), user_id),
    )


def set_avatar(conn: Connection[Any], user_id: UUID, traits: dict[str, str]) -> None:
    conn.execute(
        "INSERT INTO avatars (user_id, traits) VALUES (%s, %s) "
        "ON CONFLICT (user_id) DO UPDATE SET traits = excluded.traits, updated_at = now()",
        (user_id, Jsonb(traits)),
    )


def public_profile(conn: Connection[Any], username: str) -> dict[str, Any] | None:
    """The public view of a profile, or None when it does not exist or is private.
    The two cases are indistinguishable to callers."""
    row = conn.execute(
        "SELECT p.username, p.bio, pr.genres, a.traits FROM profiles p "
        "JOIN preferences pr ON pr.user_id = p.user_id "
        "LEFT JOIN avatars a ON a.user_id = p.user_id "
        "WHERE lower(p.username) = lower(%s) AND p.visibility = 'public'",
        (username,),
    ).fetchone()
    if row is None:
        return None
    return {
        "username": row["username"],
        "bio": row["bio"],
        "genres": row["genres"],
        "avatar": {"traits": row["traits"] or DEFAULT_TRAITS},
        "stats": PLACEHOLDER_STATS,
    }


def complete_onboarding(
    conn: Connection[Any],
    user_id: UUID,
    *,
    username: str,
    bio: str,
    preferences: dict[str, Any],
    traits: dict[str, str] | None,
) -> None:
    update_profile(conn, user_id, {"username": username, "bio": bio})
    conn.execute(
        "UPDATE profiles SET onboarding_completed_at = coalesce(onboarding_completed_at, now()) "
        "WHERE user_id = %s",
        (user_id,),
    )
    update_preferences(conn, user_id, preferences)
    if traits is not None:
        set_avatar(conn, user_id, traits)
    else:  # keep an avatar the user already has, otherwise start from the defaults
        conn.execute(
            "INSERT INTO avatars (user_id, traits) VALUES (%s, %s) ON CONFLICT DO NOTHING",
            (user_id, Jsonb(DEFAULT_TRAITS)),
        )
