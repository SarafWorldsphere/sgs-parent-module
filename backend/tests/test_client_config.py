from datetime import datetime
from zoneinfo import ZoneInfo

from client_config import DEFAULT_TIMEZONE, get_school_timezone, resolve_timezone, school_today
from saraswati_tenant.context import school_context
from saraswati_tenant.types import School


def _school(timezone: str | None = None) -> School:
    config: dict[str, str] = {"schoolName": "Test School"}
    if timezone is not None:
        config["timezone"] = timezone
    return School(
        tenant_id="test",
        slug="test",
        status="active",
        isolation="rls",
        config=config,
    )


def test_resolve_timezone_accepts_iana_zone():
    assert resolve_timezone("Europe/Berlin") == "Europe/Berlin"
    assert resolve_timezone("Asia/Kolkata") == "Asia/Kolkata"


def test_resolve_timezone_falls_back_to_india_when_missing_or_invalid():
    assert DEFAULT_TIMEZONE == "Asia/Kolkata"
    assert resolve_timezone(None) == DEFAULT_TIMEZONE
    assert resolve_timezone("") == DEFAULT_TIMEZONE
    assert resolve_timezone("Not/AZone") == DEFAULT_TIMEZONE


def test_timezone_comes_from_bound_school_config():
    with school_context(_school("Europe/Berlin")):
        assert get_school_timezone() == "Europe/Berlin"
        expected = datetime.now(ZoneInfo("Europe/Berlin")).date()
        assert school_today() == expected


def test_missing_school_timezone_defaults_to_india():
    assert get_school_timezone() == DEFAULT_TIMEZONE
    with school_context(_school()):
        assert get_school_timezone() == DEFAULT_TIMEZONE
        expected = datetime.now(ZoneInfo("Asia/Kolkata")).date()
        assert school_today() == expected
