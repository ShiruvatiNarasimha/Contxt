"""Versioned prompts (`<name>.v<N>.md`). A prompt change ships as a new version with an
eval run; every answer stores the version it was written with (docs/llm.md §1)."""

from functools import cache
from pathlib import Path

_DIR = Path(__file__).parent


@cache
def load(name: str) -> str:
    """The prompt text for `name` ("answer.v1"), frozen for the life of the process."""
    return (_DIR / f"{name}.md").read_text(encoding="utf-8").strip()
