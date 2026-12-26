"""Avatar options and the description-to-traits endpoint."""

import time
from collections import defaultdict, deque
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends

from app.avatar import DEFAULT_TRAITS, TRAIT_OPTIONS, ChatClient, describe_to_traits
from app.config import get_settings
from app.deps import ApiError, get_chat_client, get_current_user
from app.sarvam import SarvamError
from app.schemas import AvatarDescribe
from app.sessions import CurrentUser
from app.taxonomy import GENRES, LANGUAGES, READING_GOAL_UNITS

router = APIRouter(tags=["avatar"])

# Recent describe calls per user, to cap model usage. In memory: one API process.
_recent_calls: dict[UUID, deque[float]] = defaultdict(deque)


def reset_rate_limits() -> None:
    _recent_calls.clear()


def _check_rate_limit(user_id: UUID) -> None:
    limit = get_settings().avatar_describe_per_hour
    now = time.monotonic()
    calls = _recent_calls[user_id]
    while calls and now - calls[0] > 3600:
        calls.popleft()
    if len(calls) >= limit:
        raise ApiError(429, "Too many requests. Try again later.")
    calls.append(now)


@router.get("/avatar/options")
def avatar_options() -> dict[str, Any]:
    """The allowed traits, so the builder offers exactly what the server accepts."""
    return {"traits": TRAIT_OPTIONS, "defaults": DEFAULT_TRAITS}


@router.get("/options")
def onboarding_options() -> dict[str, Any]:
    """Genres, languages and goal units offered in onboarding and settings."""
    return {
        "genres": [{"id": key, "label": label} for key, (label, _) in GENRES.items()],
        "languages": [{"id": key, "label": label} for key, label in LANGUAGES.items()],
        "reading_goal_units": [
            {"id": key, "label": label} for key, label in READING_GOAL_UNITS.items()
        ],
    }


@router.post("/avatar/describe")
def avatar_describe(
    body: AvatarDescribe,
    user: Annotated[CurrentUser, Depends(get_current_user)],
    client: Annotated[ChatClient, Depends(get_chat_client)],
) -> dict[str, Any]:
    """Turn a text description into validated avatar traits. The user can edit the result."""
    _check_rate_limit(user.id)
    try:
        traits, source = describe_to_traits(client, body.description.strip())
    except SarvamError:
        raise ApiError(503, "Avatar suggestions are unavailable right now") from None
    return {"traits": traits, "source": source}
