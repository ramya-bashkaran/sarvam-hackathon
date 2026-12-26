"""Sign-up, sign-in, guest mode, Google sign-in and sign-out."""

import logging
import secrets
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import RedirectResponse
from psycopg import Connection

from app.accounts import EmailTaken, create_account, create_guest, merge_guest
from app.config import get_settings
from app.db import get_pool
from app.deps import ApiError, get_google, get_optional_user
from app.google import GoogleError, GoogleIdentity, GoogleOIDC
from app.profiles import load_me
from app.schemas import SignIn, SignUp
from app.security import (
    hash_password,
    password_needs_rehash,
    sign,
    unsign,
    verify_dummy,
    verify_password,
)
from app.sessions import (
    CurrentUser,
    clear_session_cookie,
    create_session,
    revoke_all_sessions,
    revoke_session,
    set_session_cookie,
)

logger = logging.getLogger("readora.auth")
router = APIRouter(prefix="/auth", tags=["auth"])

OIDC_COOKIE = "readora_oidc"
OIDC_MAX_AGE_SECONDS = 600
SIGNIN_FAILED = "Incorrect email or password, or too many attempts. Try again in a few minutes."


@router.get("/providers")
def providers(google: Annotated[GoogleOIDC | None, Depends(get_google)]) -> dict[str, bool]:
    return {"password": True, "guest": True, "google": google is not None}


@router.post("/signup", status_code=201)
def signup(
    body: SignUp,
    response: Response,
    current: Annotated[CurrentUser | None, Depends(get_optional_user)],
) -> dict[str, Any]:
    password_hash = hash_password(body.password)
    guest_id = current.id if current and current.is_guest else None
    try:
        with get_pool().connection() as conn:
            user_id = create_account(
                conn,
                email=body.email.lower(),
                password_hash=password_hash,
                upgrade_guest_id=guest_id,
            )
            if current:
                revoke_session(conn, current.token_hash)  # a fresh session after any change
            token = create_session(conn, user_id)
            me = load_me(conn, user_id)
    except EmailTaken:
        raise ApiError(409, "Could not create an account with those details") from None
    set_session_cookie(response, token)
    return me


@router.post("/signin")
def signin(
    body: SignIn,
    response: Response,
    current: Annotated[CurrentUser | None, Depends(get_optional_user)],
) -> dict[str, Any]:
    settings = get_settings()
    with get_pool().connection() as conn:
        row = conn.execute(
            "SELECT id, password_hash, "
            "(locked_until IS NOT NULL AND locked_until > now()) AS locked "
            "FROM users WHERE lower(email) = %s AND NOT is_guest",
            (body.email.lower(),),
        ).fetchone()

    if row is None or row["password_hash"] is None or row["locked"]:
        verify_dummy(body.password)  # same work whether or not the account exists
        raise ApiError(401, SIGNIN_FAILED)

    if not verify_password(row["password_hash"], body.password):
        with get_pool().connection() as conn:
            conn.execute(
                "UPDATE users SET "
                "locked_until = CASE WHEN failed_logins + 1 >= %s "
                "THEN now() + make_interval(mins => %s) ELSE locked_until END, "
                "failed_logins = CASE WHEN failed_logins + 1 >= %s THEN 0 "
                "ELSE failed_logins + 1 END WHERE id = %s",
                (
                    settings.login_max_failures,
                    settings.login_lock_minutes,
                    settings.login_max_failures,
                    row["id"],
                ),
            )
        logger.warning("failed sign-in")
        raise ApiError(401, SIGNIN_FAILED)

    with get_pool().connection() as conn:
        conn.execute(
            "UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = now() "
            "WHERE id = %s",
            (row["id"],),
        )
        if password_needs_rehash(row["password_hash"]):
            conn.execute(
                "UPDATE users SET password_hash = %s WHERE id = %s",
                (hash_password(body.password), row["id"]),
            )
        if current and current.is_guest:
            merge_guest(conn, current.id, row["id"])
        if current:
            revoke_session(conn, current.token_hash)
        token = create_session(conn, row["id"])
        me = load_me(conn, row["id"])
    set_session_cookie(response, token)
    return me


@router.post("/guest", status_code=201)
def guest(
    response: Response, current: Annotated[CurrentUser | None, Depends(get_optional_user)]
) -> dict[str, Any]:
    with get_pool().connection() as conn:
        if current:
            return load_me(conn, current.id)  # already has a session
        user_id = create_guest(conn)
        token = create_session(conn, user_id)
        me = load_me(conn, user_id)
    set_session_cookie(response, token)
    return me


@router.post("/signout", status_code=204)
def signout(current: Annotated[CurrentUser | None, Depends(get_optional_user)]) -> Response:
    if current:
        with get_pool().connection() as conn:
            revoke_session(conn, current.token_hash)
    response = Response(status_code=204)
    clear_session_cookie(response)
    return response


# -- Google (OpenID Connect) -----------------------------------------------------


@router.get("/google/start")
def google_start(google: Annotated[GoogleOIDC | None, Depends(get_google)]) -> RedirectResponse:
    if google is None:
        raise ApiError(404, "Not available")
    auth = google.start()
    response = RedirectResponse(auth.url, status_code=302)
    response.set_cookie(
        OIDC_COOKIE,
        sign({"s": auth.state, "n": auth.nonce, "v": auth.code_verifier}, OIDC_MAX_AGE_SECONDS),
        max_age=OIDC_MAX_AGE_SECONDS,
        httponly=True,
        secure=get_settings().cookie_secure,
        samesite="lax",
        path="/",
    )
    return response


def _resolve_google_user(
    conn: Connection[Any], identity: GoogleIdentity, current: CurrentUser | None
) -> Any:
    """Find, link or create the account for a verified Google identity. Returns the user id,
    or None when the email belongs to a different Google account."""
    guest_id = current.id if current and current.is_guest else None
    by_sub = conn.execute("SELECT id FROM users WHERE google_sub = %s", (identity.sub,)).fetchone()
    if by_sub:
        user_id = by_sub["id"]
    else:
        by_email = conn.execute(
            "SELECT id, email_verified, google_sub FROM users "
            "WHERE lower(email) = %s AND NOT is_guest FOR UPDATE",
            (identity.email,),
        ).fetchone()
        if by_email is None:
            return create_account(
                conn,
                email=identity.email,
                google_sub=identity.sub,
                email_verified=True,
                upgrade_guest_id=guest_id,
            )
        if by_email["google_sub"] is not None:
            return None
        if not by_email["email_verified"]:
            # Our own sign-up never verifies the email, so someone else may have registered
            # it first. Sign out its sessions, and drop its password while linking below.
            revoke_all_sessions(conn, by_email["id"])
        conn.execute(
            "UPDATE users SET google_sub = %s, "
            "password_hash = CASE WHEN email_verified THEN password_hash ELSE NULL END, "
            "email_verified = true WHERE id = %s",
            (identity.sub, by_email["id"]),
        )
        user_id = by_email["id"]
    if guest_id:
        merge_guest(conn, guest_id, user_id)
    return user_id


@router.get("/google/callback")
def google_callback(
    request: Request,
    google: Annotated[GoogleOIDC | None, Depends(get_google)],
    current: Annotated[CurrentUser | None, Depends(get_optional_user)],
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
) -> RedirectResponse:
    web = get_settings().web_base_url.rstrip("/")

    def finish(path: str, token: str | None = None) -> RedirectResponse:
        response = RedirectResponse(f"{web}{path}", status_code=302)
        response.delete_cookie(OIDC_COOKIE, path="/")
        if token:
            set_session_cookie(response, token)
        return response

    cookie = request.cookies.get(OIDC_COOKIE)
    saved = unsign(cookie) if cookie else None
    if (
        google is None
        or error
        or not code
        or not state
        or saved is None
        or not secrets.compare_digest(str(saved.get("s", "")), state)
    ):
        return finish("/signin?error=google")
    try:
        identity = google.identity(code, str(saved["v"]), str(saved["n"]))
    except GoogleError:
        return finish("/signin?error=google")
    if not identity.email_verified:
        return finish("/signin?error=google")

    with get_pool().connection() as conn:
        user_id = _resolve_google_user(conn, identity, current)
        if user_id is None:
            return finish("/signin?error=google")
        if current:
            revoke_session(conn, current.token_hash)
        token = create_session(conn, user_id)
        conn.execute("UPDATE users SET last_login_at = now() WHERE id = %s", (user_id,))
    return finish("/", token)
