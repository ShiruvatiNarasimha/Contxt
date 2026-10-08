"""A workspace's clock. Sample workspaces are a snapshot and live at its moment (the
Halcyon story is "now" at Thursday Sep 24, 09:12 New York); real ones at the real time.
"""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from muse_api.models import Workspace


def timezone_of(workspace: Workspace) -> ZoneInfo:
    try:
        return ZoneInfo(str(workspace.settings.get("timezone") or "UTC"))
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("UTC")


def now_for(workspace: Workspace) -> datetime:
    as_of = workspace.settings.get("as_of")
    if as_of:
        return datetime.fromisoformat(str(as_of))
    return datetime.now(UTC)
