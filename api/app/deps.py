"""Shared request dependencies: errors, current user, and injectable clients."""

from functools import lru_cache

from fastapi import Request

from app.avatar import ChatClient
from app.config import get_settings
from app.db import get_pool
from app.google import GoogleOIDC
from app.sarvam import get_sarvam_client
from app.sessions import SESSION_COOKIE, CurrentUser, find_session


class ApiError(Exception):
    """An error with a safe, generic message that is returned to the client as-is."""

    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def unauthenticated() -> ApiError:
    return ApiError(401, "Not signed in")


def get_optional_user(request: Request) -> CurrentUser | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    with get_pool().connection() as conn:
        return find_session(conn, token)


def get_current_user(request: Request) -> CurrentUser:
    """Every protected route depends on this: no valid session means 401."""
    user = get_optional_user(request)
    if user is None:
        raise unauthenticated()
    return user


def get_chat_client() -> ChatClient:
    return get_sarvam_client()


@lru_cache
def _google() -> GoogleOIDC | None:
    settings = get_settings()
    if not settings.google_client_id or settings.google_client_secret is None:
        return None
    redirect_uri = f"{settings.web_base_url.rstrip('/')}/api/auth/google/callback"
    return GoogleOIDC(
        settings.google_client_id, settings.google_client_secret.get_secret_value(), redirect_uri
    )


def get_google() -> GoogleOIDC | None:
    return _google()
