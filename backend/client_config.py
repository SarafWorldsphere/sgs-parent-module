"""School timezone for the parent portal.

SchoolMiddleware binds the current school for the request. The timezone is
the `timezone` field in that school's config. When the field is missing or
invalid, the clock is Asia/Kolkata.
"""

from __future__ import annotations

import logging
from datetime import date, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

logger = logging.getLogger(__name__)

DEFAULT_TIMEZONE = "Asia/Kolkata"


def resolve_timezone(value: str | None) -> str:
    candidate = (value or "").strip() or DEFAULT_TIMEZONE
    try:
        ZoneInfo(candidate)
        return candidate
    except (ZoneInfoNotFoundError, ValueError):
        logger.warning("Invalid school timezone %r; using %s", value, DEFAULT_TIMEZONE)
        return DEFAULT_TIMEZONE


def _school_config_timezone() -> str | None:
    try:
        from saraswati_tenant import current_school
    except ImportError:
        return None
    try:
        school = current_school()
    except RuntimeError:
        return None
    config = school.config if isinstance(school.config, dict) else {}
    value = config.get("timezone")
    return value if isinstance(value, str) else None


def get_school_timezone() -> str:
    return resolve_timezone(_school_config_timezone())


def school_now() -> datetime:
    return datetime.now(ZoneInfo(get_school_timezone()))


def school_today() -> date:
    return school_now().date()


def public_client_config() -> dict[str, str]:
    return {"timezone": get_school_timezone()}
