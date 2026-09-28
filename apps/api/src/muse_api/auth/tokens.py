"""Opaque bearer tokens: random, shown to their holder once, stored only as a hash.

Session tokens (`luno_st_…`) are held by the web app in a sealed, httpOnly cookie
and sent to the API on every request; the API keeps SHA-256 hashes, so a database
dump cannot be replayed.
"""

import hashlib
import hmac
import secrets

SESSION_PREFIX = "luno_st_"


def new_token(prefix: str) -> str:
    return prefix + secrets.token_urlsafe(32)


def hash_token(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def looks_like(token: str, prefix: str) -> bool:
    # Cheap shape check before touching the database; the hash lookup decides.
    return token.startswith(prefix) and 40 <= len(token) <= 100


def same(a: bytes, b: bytes) -> bool:
    return hmac.compare_digest(a, b)
