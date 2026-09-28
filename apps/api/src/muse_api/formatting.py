"""How dates and tools read to people, shared by answers and briefs."""

from datetime import datetime
from zoneinfo import ZoneInfo

APP_NAMES = {
    "slack": "Slack",
    "teams": "Microsoft Teams",
    "gmail": "Gmail",
    "drive": "Google Drive",
    "docs": "Google Docs",
    "sheets": "Google Sheets",
    "slides": "Google Slides",
    "calendar": "Google Calendar",
    "meet": "Google Meet",
    "notion": "Notion",
    "linear": "Linear",
    "github": "GitHub",
    "hubspot": "HubSpot",
}
_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def app_name(app: str) -> str:
    return APP_NAMES.get(app, app.replace("-", " ").title())


def wall_clock(moment: datetime, tz: ZoneInfo) -> str:
    """ "2026-09-23T16:02": the moment on the workspace's clock, the form the Ask screen
    formats."""
    return moment.astimezone(tz).strftime("%Y-%m-%dT%H:%M")


def day_label(wall: str) -> str:
    """ "Sep 23" from a wall-clock string."""
    month, day = int(wall[5:7]), int(wall[8:10])
    return f"{_MONTHS[month - 1]} {day}"


def today_label(now: datetime, tz: ZoneInfo) -> str:
    """ "Thursday, September 24, 2026"."""
    local = now.astimezone(tz)
    return f"{local:%A}, {local:%B} {local.day}, {local.year}"
