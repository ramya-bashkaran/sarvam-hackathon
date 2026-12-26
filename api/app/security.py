"""Password hashing, session token hashing and short-lived signed values."""

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.config import get_settings

# argon2id with the library defaults (the RFC 9106 low-memory profile).
_hasher = PasswordHasher()
# Verified when an account does not exist, so sign-in takes the same time either way.
_DUMMY_HASH = _hasher.hash("readora-dummy-password")

MIN_PASSWORD_LENGTH = 10
MAX_PASSWORD_LENGTH = 128


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def verify_dummy(password: str) -> None:
    verify_password(_DUMMY_HASH, password)


def password_needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


def new_token() -> str:
    return secrets.token_urlsafe(32)


def _key() -> bytes:
    return get_settings().session_secret.get_secret_value().encode()


def hash_token(token: str) -> str:
    """Keyed hash stored in the database instead of the raw session token."""
    return hmac.new(_key(), token.encode(), hashlib.sha256).hexdigest()


def sign(payload: dict[str, Any], max_age_seconds: int) -> str:
    body = {**payload, "exp": int(time.time()) + max_age_seconds}
    raw = base64.urlsafe_b64encode(json.dumps(body, separators=(",", ":")).encode()).decode()
    mac = hmac.new(_key(), raw.encode(), hashlib.sha256).hexdigest()
    return f"{raw}.{mac}"


def unsign(value: str) -> dict[str, Any] | None:
    """Return the payload if the signature is valid and the value has not expired."""
    raw, _, mac = value.partition(".")
    expected = hmac.new(_key(), raw.encode(), hashlib.sha256).hexdigest()
    if not raw or not hmac.compare_digest(mac, expected):
        return None
    try:
        body = json.loads(base64.urlsafe_b64decode(raw.encode()))
    except ValueError:
        return None
    if not isinstance(body, dict) or int(body.get("exp", 0)) < time.time():
        return None
    return body
