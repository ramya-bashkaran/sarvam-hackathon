"""Database operations for users: creating accounts and guests, and merging guest data."""

import logging
from collections.abc import Callable
from typing import Any
from uuid import UUID

from psycopg import Connection
from psycopg.errors import UniqueViolation
from psycopg.types.json import Jsonb

logger = logging.getLogger("readora.accounts")

PREFERENCE_COLUMNS = (
    "timezone",
    "theme",
    "layout",
    "languages",
    "genres",
    "reading_goal_unit",
    "reading_goal_amount",
    "notify_in_app",
    "notify_email",
    "notify_daily_reminder",
    "notify_streak_at_risk",
    "notify_achievements",
    "reminder_time",
)

# Later features that store data per user (books, shelves, progress...) register a
# function here. It runs when a guest signs in to an existing account and must move
# the guest's rows to the account: fn(conn, guest_id, user_id).
GuestMerger = Callable[[Connection[Any], UUID, UUID], None]
_GUEST_MERGERS: list[GuestMerger] = []


def register_guest_merger(merger: GuestMerger) -> None:
    _GUEST_MERGERS.append(merger)


class EmailTaken(Exception):
    """The email or Google account is already used by another user."""


def _init_rows(conn: Connection[Any], user_id: UUID) -> None:
    conn.execute("INSERT INTO profiles (user_id) VALUES (%s)", (user_id,))
    conn.execute("INSERT INTO preferences (user_id) VALUES (%s)", (user_id,))


def create_guest(conn: Connection[Any]) -> UUID:
    row = conn.execute("INSERT INTO users (is_guest) VALUES (true) RETURNING id").fetchone()
    assert row is not None
    _init_rows(conn, row["id"])
    return row["id"]


def create_account(
    conn: Connection[Any],
    *,
    email: str,
    password_hash: str | None = None,
    google_sub: str | None = None,
    email_verified: bool = False,
    upgrade_guest_id: UUID | None = None,
) -> UUID:
    """Create a registered account. With upgrade_guest_id the guest user becomes the
    account in place, so everything the guest created stays with it."""
    try:
        if upgrade_guest_id is not None:
            row = conn.execute(
                "UPDATE users SET email = %s, password_hash = %s, google_sub = %s, "
                "email_verified = %s, is_guest = false, updated_at = now() "
                "WHERE id = %s AND is_guest RETURNING id",
                (email, password_hash, google_sub, email_verified, upgrade_guest_id),
            ).fetchone()
            if row is not None:
                return row["id"]
        row = conn.execute(
            "INSERT INTO users (email, password_hash, google_sub, email_verified) "
            "VALUES (%s, %s, %s, %s) RETURNING id",
            (email, password_hash, google_sub, email_verified),
        ).fetchone()
    except UniqueViolation:
        raise EmailTaken from None
    assert row is not None
    _init_rows(conn, row["id"])
    return row["id"]


def merge_guest(conn: Connection[Any], guest_id: UUID, user_id: UUID) -> None:
    """Move a guest's data to an existing account and delete the guest.

    The account's own profile wins. The guest's profile, preferences and avatar are
    copied over only when the account has not finished onboarding.
    """
    if guest_id == user_id:
        return
    guest = conn.execute(
        "SELECT id FROM users WHERE id = %s AND is_guest FOR UPDATE", (guest_id,)
    ).fetchone()
    if guest is None:
        return
    guest_profile = conn.execute(
        "SELECT username, bio, onboarding_completed_at FROM profiles WHERE user_id = %s",
        (guest_id,),
    ).fetchone()
    guest_prefs = conn.execute(
        f"SELECT {', '.join(PREFERENCE_COLUMNS)} FROM preferences WHERE user_id = %s", (guest_id,)
    ).fetchone()
    guest_avatar = conn.execute(
        "SELECT traits FROM avatars WHERE user_id = %s", (guest_id,)
    ).fetchone()
    target = conn.execute(
        "SELECT onboarding_completed_at FROM profiles WHERE user_id = %s", (user_id,)
    ).fetchone()

    for merger in _GUEST_MERGERS:
        merger(conn, guest_id, user_id)
    conn.execute("DELETE FROM users WHERE id = %s", (guest_id,))  # cascades to guest rows

    if (
        guest_profile is not None
        and guest_profile["onboarding_completed_at"] is not None
        and target is not None
        and target["onboarding_completed_at"] is None
    ):
        # A guest profile is always private, so the visibility stays as it is.
        conn.execute(
            "UPDATE profiles SET username = %s, bio = %s, onboarding_completed_at = %s, "
            "updated_at = now() WHERE user_id = %s",
            (
                guest_profile["username"],
                guest_profile["bio"],
                guest_profile["onboarding_completed_at"],
                user_id,
            ),
        )
        if guest_prefs is not None:
            assignments = ", ".join(f"{column} = %s" for column in PREFERENCE_COLUMNS)
            conn.execute(
                f"UPDATE preferences SET {assignments}, updated_at = now() WHERE user_id = %s",
                (*(guest_prefs[column] for column in PREFERENCE_COLUMNS), user_id),
            )
        if guest_avatar is not None:
            conn.execute(
                "INSERT INTO avatars (user_id, traits) VALUES (%s, %s) "
                "ON CONFLICT (user_id) DO UPDATE SET traits = excluded.traits, updated_at = now()",
                (user_id, Jsonb(guest_avatar["traits"])),
            )
    logger.info("guest data merged")
