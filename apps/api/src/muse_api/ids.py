import os
import time
import uuid


def uuid7() -> uuid.UUID:
    """RFC 9562 UUIDv7: a 48-bit Unix-millisecond timestamp followed by random bits.

    Time-ordered keys keep B-tree inserts append-mostly, which matters for the
    high-volume tables (documents, chunks, events). Python 3.14 ships
    `uuid.uuid7`; drop this helper when the runtime moves there.
    """
    ts_ms = time.time_ns() // 1_000_000
    value = (ts_ms & 0xFFFF_FFFF_FFFF) << 80 | int.from_bytes(os.urandom(10))
    value = (value & ~(0xF << 76)) | (0x7 << 76)  # version 7
    value = (value & ~(0x3 << 62)) | (0x2 << 62)  # RFC 9562 variant
    return uuid.UUID(int=value)
