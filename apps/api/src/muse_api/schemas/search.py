import uuid
from datetime import datetime

from pydantic import BaseModel


class SearchHitOut(BaseModel):
    # The passage (chunk) that matched, and the document it belongs to.
    id: uuid.UUID
    document_id: uuid.UUID
    app: str
    kind: str
    title: str
    location: str | None
    date: datetime
    author: str | None
    # The passage itself.
    text: str
    url: str | None
    status: str | None
    # Who can open it, in words.
    audience: str
    score: float
    # Query words found in the passage, for highlighting.
    matched: list[str]


class SearchOut(BaseModel):
    query: str
    took_ms: int
    results: list[SearchHitOut]
    # The time scope read from the query ("since Monday"), if any.
    time_scope: str | None
