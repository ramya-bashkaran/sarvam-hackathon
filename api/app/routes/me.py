"""The signed-in user's own account: profile, preferences, avatar, onboarding, deletion."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Path, Response

from app.avatar import InvalidTraits, validate_traits
from app.db import get_pool
from app.deps import ApiError, get_current_user
from app.profiles import (
    UsernameTaken,
    complete_onboarding,
    load_me,
    public_profile,
    set_avatar,
    update_preferences,
    update_profile,
)
from app.schemas import AvatarUpdate, DeleteAccount, Onboarding, PreferencesUpdate, ProfileUpdate
from app.sessions import CurrentUser, clear_session_cookie

router = APIRouter(tags=["me"])

INVALID = "Invalid request"
GOAL_FIELDS = ("reading_goal_unit", "reading_goal_amount")


@router.get("/me")
def get_me(user: Annotated[CurrentUser, Depends(get_current_user)]) -> dict[str, Any]:
    with get_pool().connection() as conn:
        return load_me(conn, user.id)


@router.patch("/me/profile")
def patch_profile(
    body: ProfileUpdate, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> dict[str, Any]:
    changes = {key: value for key, value in body.model_dump().items() if value is not None}
    if changes.get("visibility") == "public" and user.is_guest:
        raise ApiError(403, "Create an account to make your profile public")
    try:
        with get_pool().connection() as conn:
            update_profile(conn, user.id, changes)
            me = load_me(conn, user.id)
            if me["profile"]["visibility"] == "public" and not me["profile"]["username"]:
                raise ApiError(400, "Choose a username before making your profile public")
    except UsernameTaken:
        raise ApiError(409, "That username is taken") from None
    return me


@router.patch("/me/preferences")
def patch_preferences(
    body: PreferencesUpdate, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> dict[str, Any]:
    changes = body.model_dump(exclude_unset=True)
    goal_given = [field in changes for field in GOAL_FIELDS]
    if any(goal_given) != all(goal_given):
        raise ApiError(422, INVALID)  # unit and amount are set or cleared together
    if all(goal_given) and (changes[GOAL_FIELDS[0]] is None) != (changes[GOAL_FIELDS[1]] is None):
        raise ApiError(422, INVALID)
    if any(value is None for key, value in changes.items() if key not in GOAL_FIELDS):
        raise ApiError(422, INVALID)
    with get_pool().connection() as conn:
        update_preferences(conn, user.id, changes)
        return load_me(conn, user.id)


@router.put("/me/avatar")
def put_avatar(
    body: AvatarUpdate, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> dict[str, Any]:
    try:
        traits = validate_traits(body.traits)
    except InvalidTraits:
        raise ApiError(422, "Invalid avatar") from None
    with get_pool().connection() as conn:
        set_avatar(conn, user.id, traits)
        return load_me(conn, user.id)


@router.post("/me/onboarding")
def post_onboarding(
    body: Onboarding, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> dict[str, Any]:
    try:
        traits = validate_traits(body.avatar) if body.avatar is not None else None
    except InvalidTraits:
        raise ApiError(422, "Invalid avatar") from None
    preferences: dict[str, Any] = {
        "genres": body.genres,
        "languages": body.languages,
        "reading_goal_unit": body.reading_goal_unit,
        "reading_goal_amount": body.reading_goal_amount,
        "theme": body.theme,
    }
    if body.timezone:
        preferences["timezone"] = body.timezone
    try:
        with get_pool().connection() as conn:
            complete_onboarding(
                conn,
                user.id,
                username=body.username,
                bio=body.bio,
                preferences=preferences,
                traits=traits,
            )
            return load_me(conn, user.id)
    except UsernameTaken:
        raise ApiError(409, "That username is taken") from None


@router.delete("/me", status_code=204)
def delete_me(
    body: DeleteAccount, user: Annotated[CurrentUser, Depends(get_current_user)]
) -> Response:
    with get_pool().connection() as conn:
        conn.execute("DELETE FROM users WHERE id = %s", (user.id,))  # cascades to all user data
    response = Response(status_code=204)
    clear_session_cookie(response)
    return response


@router.get("/profiles/{username}")
def get_profile(
    username: Annotated[str, Path(max_length=64)],
    user: Annotated[CurrentUser, Depends(get_current_user)],
) -> dict[str, Any]:
    """Another reader's public profile. Private and missing profiles both return 404.
    The owner reads their own profile, public or not, through GET /me."""
    with get_pool().connection() as conn:
        profile = public_profile(conn, username)
    if profile is None:
        raise ApiError(404, "Profile not found")
    return profile
