"""Request models. Unknown fields are rejected; limits are enforced on the server."""

from datetime import time
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, field_validator

from app.avatar import MAX_DESCRIPTION_LENGTH
from app.security import MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH
from app.taxonomy import GENRES, LANGUAGES

Username = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_]{3,24}$")]
Bio = Annotated[str, StringConstraints(max_length=280)]
GoalUnit = Literal["minutes_per_day", "pages_per_day", "books_per_month", "books_per_year"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SignUp(Strict):
    email: EmailStr
    password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)


class SignIn(Strict):
    email: EmailStr
    password: str = Field(min_length=1, max_length=MAX_PASSWORD_LENGTH)


class ProfileUpdate(Strict):
    username: Username | None = None
    bio: Bio | None = None
    visibility: Literal["public", "private"] | None = None


def _check_timezone(value: str | None) -> str | None:
    if value is None:
        return value
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError, OSError):
        raise ValueError("unknown timezone") from None
    return value


def _check_unique_allowed(values: list[str] | None, allowed: set[str]) -> list[str] | None:
    if values is None:
        return values
    if len(set(values)) != len(values) or not set(values) <= allowed:
        raise ValueError("value not allowed")
    return values


class PreferencesUpdate(Strict):
    timezone: str | None = Field(default=None, max_length=64)
    theme: Literal["light", "dark", "system"] | None = None
    layout: Literal["auto", "website", "phone"] | None = None
    languages: list[str] | None = Field(default=None, min_length=1, max_length=5)
    genres: list[str] | None = Field(default=None, max_length=len(GENRES))
    reading_goal_unit: GoalUnit | None = None
    reading_goal_amount: int | None = Field(default=None, ge=1, le=10000)
    notify_in_app: bool | None = None
    notify_email: bool | None = None
    notify_daily_reminder: bool | None = None
    notify_streak_at_risk: bool | None = None
    notify_achievements: bool | None = None
    reminder_time: time | None = None

    @field_validator("timezone")
    @classmethod
    def _timezone(cls, value: str | None) -> str | None:
        return _check_timezone(value)

    @field_validator("languages")
    @classmethod
    def _languages(cls, value: list[str] | None) -> list[str] | None:
        return _check_unique_allowed(value, set(LANGUAGES))

    @field_validator("genres")
    @classmethod
    def _genres(cls, value: list[str] | None) -> list[str] | None:
        return _check_unique_allowed(value, set(GENRES))


class AvatarUpdate(Strict):
    traits: dict[str, str]


class AvatarDescribe(Strict):
    description: str = Field(min_length=3, max_length=MAX_DESCRIPTION_LENGTH)


class Onboarding(Strict):
    username: Username
    bio: Bio = ""
    genres: list[str] = Field(min_length=1, max_length=len(GENRES))
    languages: list[str] = Field(min_length=1, max_length=5)
    reading_goal_unit: GoalUnit
    reading_goal_amount: int = Field(ge=1, le=10000)
    theme: Literal["light", "dark", "system"] = "system"
    timezone: str | None = Field(default=None, max_length=64)
    avatar: dict[str, str] | None = None

    @field_validator("timezone")
    @classmethod
    def _timezone(cls, value: str | None) -> str | None:
        return _check_timezone(value)

    @field_validator("languages")
    @classmethod
    def _languages(cls, value: list[str]) -> list[str]:
        return _check_unique_allowed(value, set(LANGUAGES)) or value

    @field_validator("genres")
    @classmethod
    def _genres(cls, value: list[str]) -> list[str]:
        return _check_unique_allowed(value, set(GENRES)) or value


class DeleteAccount(Strict):
    confirm: Literal["delete my account"]
