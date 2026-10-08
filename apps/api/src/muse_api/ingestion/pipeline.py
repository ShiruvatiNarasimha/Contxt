"""Normalized documents → permission-tagged chunks (architecture.md §3.2, §9).

`ingest_page` is idempotent: re-ingesting unchanged content writes nothing. A
document whose text changed is re-chunked (its chunks await embedding); one whose
only change is who may see it gets its ACL updated in place, document and chunks,
without re-chunking — so revoking access never waits for embeddings.
"""

import hashlib
import json
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime

import structlog
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api.connectors.base import IdentityRef, NormalizedDocument, PrincipalRef, SyncPage
from muse_api.ingestion.chunking import chunk_document
from muse_api.models import Chunk, Document, Identity, Principal

log = structlog.get_logger(__name__)


@dataclass
class IngestStats:
    created: int = 0
    updated: int = 0
    acl_updated: int = 0
    unchanged: int = 0
    deleted: int = 0
    skipped: int = 0
    chunks: int = 0
    documents_touched: list[uuid.UUID] = field(default_factory=list)

    def add(self, other: "IngestStats") -> None:
        for name in ("created", "updated", "acl_updated", "unchanged", "deleted", "skipped"):
            setattr(self, name, getattr(self, name) + getattr(other, name))
        self.chunks += other.chunks
        self.documents_touched += other.documents_touched

    @property
    def wrote(self) -> bool:
        return bool(self.created or self.updated or self.acl_updated or self.deleted)


def content_hash(doc: NormalizedDocument) -> bytes:
    """What decides whether a document changed. The ACL is compared separately."""
    payload = {
        "title": doc.title,
        "kind": doc.kind.value,
        "url": doc.url,
        "location": doc.location,
        "status": doc.status,
        "author": [doc.author.provider, doc.author.external_id] if doc.author else None,
        "parts": [
            [
                p.text,
                p.occurred_at.isoformat(),
                [p.author.provider, p.author.external_id] if p.author else None,
                p.anchor,
            ]
            for p in doc.parts
        ],
        "flags": sorted(doc.flags),
        "attributes": doc.attributes,
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True, default=str).encode()).digest()


async def _principal_ids(
    session: AsyncSession, refs: set[PrincipalRef]
) -> dict[PrincipalRef, uuid.UUID]:
    if not refs:
        return {}
    rows = await session.execute(
        select(Principal.id, Principal.kind, Principal.provider, Principal.external_id).where(
            Principal.external_id.in_({r.external_id for r in refs})
        )
    )
    found = {PrincipalRef(kind, provider, ext): pid for pid, kind, provider, ext in rows}
    return {r: found[r] for r in refs if r in found}


async def _identities(
    session: AsyncSession, refs: set[IdentityRef]
) -> dict[IdentityRef, tuple[uuid.UUID, str]]:
    if not refs:
        return {}
    rows = await session.execute(
        select(Identity.id, Identity.provider, Identity.external_id, Identity.display_name).where(
            Identity.external_id.in_({r.external_id for r in refs})
        )
    )
    found = {IdentityRef(p, e): (iid, name) for iid, p, e, name in rows}
    return {r: found[r] for r in refs if r in found}


async def _write_chunks(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    document_id: uuid.UUID,
    doc: NormalizedDocument,
    acl: list[uuid.UUID],
    author_names: dict[str, str],
) -> int:
    await session.execute(delete(Chunk).where(Chunk.document_id == document_id))
    drafts = chunk_document(doc, author_names)
    if drafts:
        await session.execute(
            insert(Chunk).values(
                [
                    {
                        "workspace_id": workspace_id,
                        "document_id": document_id,
                        "ordinal": d.ordinal,
                        "text": d.text,
                        "body": d.body,
                        "token_count": d.tokens,
                        "acl": acl,
                        "occurred_at": d.occurred_at,
                        "attributes": {"anchor": d.anchor} if d.anchor else {},
                    }
                    for d in drafts
                ]
            )
        )
    return len(drafts)


async def ingest_page(
    session: AsyncSession,
    *,
    workspace_id: uuid.UUID,
    connection_id: uuid.UUID,
    provider: str,
    stream: str,
    page: SyncPage,
) -> IngestStats:
    """Apply one page of a stream. Runs in the caller's transaction (together with
    the stream's new cursor)."""
    stats = IngestStats()
    principal_refs = {ref for doc in page.documents for ref in doc.acl}
    principal_ids = await _principal_ids(session, principal_refs)
    identity_refs = {
        ref
        for doc in page.documents
        for ref in [doc.author, *(p.author for p in doc.parts)]
        if ref is not None
    }
    identities = await _identities(session, identity_refs)
    author_names = {ref.external_id: name for ref, (_, name) in identities.items()}

    for doc in page.documents:
        acl = sorted({principal_ids[r] for r in doc.acl if r in principal_ids})
        if not acl:
            # Nobody we know may open it: narrow, never widen. Don't store it.
            stats.skipped += 1
            continue
        digest = content_hash(doc)
        author_id = identities[doc.author][0] if doc.author and doc.author in identities else None
        existing = (
            await session.execute(
                select(Document.id, Document.content_hash, Document.acl, Document.deleted_at).where(
                    Document.provider == provider, Document.external_id == doc.external_id
                )
            )
        ).one_or_none()
        values = {
            "connection_id": connection_id,
            "stream": stream,
            "app": doc.app,
            "kind": doc.kind,
            "title": doc.title[:500],
            "url": doc.url,
            "location": doc.location,
            "status": doc.status,
            "author_identity_id": author_id,
            "source_created_at": doc.created_at,
            "source_updated_at": doc.updated_at,
            "content_hash": digest,
            "acl": acl,
            "flags": list(doc.flags),
            "attributes": doc.attributes,
            "deleted_at": None,
        }
        if existing is None:
            document_id = (
                await session.execute(
                    insert(Document)
                    .values(
                        workspace_id=workspace_id,
                        provider=provider,
                        external_id=doc.external_id,
                        **values,
                    )
                    .returning(Document.id)
                )
            ).scalar_one()
            stats.created += 1
            stats.chunks += await _write_chunks(
                session,
                workspace_id=workspace_id,
                document_id=document_id,
                doc=doc,
                acl=acl,
                author_names=author_names,
            )
            stats.documents_touched.append(document_id)
            continue

        document_id, old_hash, old_acl, deleted_at = existing
        if old_hash != digest or deleted_at is not None:
            await session.execute(
                update(Document).where(Document.id == document_id).values(**values)
            )
            stats.updated += 1
            stats.chunks += await _write_chunks(
                session,
                workspace_id=workspace_id,
                document_id=document_id,
                doc=doc,
                acl=acl,
                author_names=author_names,
            )
            stats.documents_touched.append(document_id)
        elif sorted(old_acl) != acl:
            await session.execute(
                update(Document).where(Document.id == document_id).values(acl=acl)
            )
            await session.execute(
                update(Chunk).where(Chunk.document_id == document_id).values(acl=acl)
            )
            stats.acl_updated += 1
            stats.documents_touched.append(document_id)
        else:
            stats.unchanged += 1

    if page.deleted:
        stats.deleted += await delete_documents(
            session, provider=provider, external_ids=page.deleted
        )
    return stats


async def delete_documents(
    session: AsyncSession, *, provider: str, external_ids: Sequence[str]
) -> int:
    """A source object was deleted: soft-delete the document, hard-delete its chunks
    and embeddings (architecture.md §8.4)."""
    ids = list(
        (
            await session.execute(
                update(Document)
                .where(
                    Document.provider == provider,
                    Document.external_id.in_(list(external_ids)),
                    Document.deleted_at.is_(None),
                )
                .values(deleted_at=datetime.now(UTC))
                .returning(Document.id)
            )
        ).scalars()
    )
    if ids:
        await session.execute(delete(Chunk).where(Chunk.document_id.in_(ids)))
    return len(ids)
