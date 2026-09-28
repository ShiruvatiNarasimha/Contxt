import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

import sqlalchemy as sa
from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Computed,
    ForeignKey,
    Index,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column

from muse_api.ids import uuid7
from muse_api.models.base import Base, TimestampMixin, pg_enum, tenant_table

EMBEDDING_DIMENSIONS = 1024


class DocumentKind(StrEnum):
    message_thread = "message_thread"
    email_thread = "email_thread"
    doc = "doc"
    sheet = "sheet"
    slides = "slides"
    page = "page"
    ticket = "ticket"
    pull_request = "pull_request"
    ci_run = "ci_run"
    meeting = "meeting"
    calendar_event = "calendar_event"
    crm_record = "crm_record"
    file = "file"


class Document(TimestampMixin, Base):
    """One source object (a thread, a doc, a ticket) as Luno read it.

    `acl` holds principal ids: a person may see the document iff one of their
    principals is in it (architecture.md §6.4). Deleting a source object soft-deletes
    the document and hard-deletes its chunks.
    """

    __tablename__ = tenant_table("documents")
    __table_args__ = (
        UniqueConstraint("workspace_id", "provider", "external_id", name="uq_documents_source"),
        Index("ix_documents_acl", "acl", postgresql_using="gin"),
        Index("ix_documents_connection_stream", "connection_id", "stream"),
        Index("ix_documents_workspace_updated", "workspace_id", sa.text("source_updated_at DESC")),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    connection_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("connections.id", ondelete="CASCADE")
    )
    stream: Mapped[str] = mapped_column(String(300))
    provider: Mapped[str] = mapped_column(String(40))
    # The app inside the provider ("gmail", "drive", "slides"…), for icons and filters.
    app: Mapped[str] = mapped_column(String(40))
    external_id: Mapped[str] = mapped_column(String(300))
    kind: Mapped[DocumentKind] = mapped_column(pg_enum(DocumentKind, "document_kind"))
    title: Mapped[str] = mapped_column(String(500))
    url: Mapped[str | None] = mapped_column(String(2000))
    # Where it lives, in words ("Slack › #eng-atlas").
    location: Mapped[str | None] = mapped_column(String(300))
    status: Mapped[str | None] = mapped_column(String(100))
    author_identity_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("identities.id", ondelete="SET NULL")
    )
    source_created_at: Mapped[datetime]
    source_updated_at: Mapped[datetime]
    content_hash: Mapped[bytes] = mapped_column(LargeBinary(32))
    acl: Mapped[list[uuid.UUID]] = mapped_column(ARRAY(Uuid))
    raw_object_key: Mapped[str | None] = mapped_column(String(500))
    flags: Mapped[list[str]] = mapped_column(
        ARRAY(String(40)), server_default=sa.text("'{}'::varchar[]")
    )
    attributes: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=sa.text("'{}'::jsonb"))
    deleted_at: Mapped[datetime | None]


class Chunk(Base):
    """A passage of a document, the unit of search and citation.

    `text` carries a context header (source, title, author, date) because it helps
    both keyword and vector search and gives the model provenance; `body` is the
    passage alone, what a citation quotes. `acl` is copied from the document on every
    write so filtering never needs a join.
    """

    __tablename__ = tenant_table("chunks")
    __table_args__ = (
        UniqueConstraint("document_id", "ordinal", name="uq_chunks_document_ordinal"),
        Index("ix_chunks_acl", "acl", postgresql_using="gin"),
        Index("ix_chunks_tsv", "tsv", postgresql_using="gin"),
        Index(
            "ix_chunks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
        Index("ix_chunks_workspace_occurred", "workspace_id", sa.text("occurred_at DESC")),
        Index(
            "ix_chunks_unembedded",
            "workspace_id",
            postgresql_where=sa.text("embedding IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid7)
    workspace_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"))
    ordinal: Mapped[int]
    text: Mapped[str] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text)
    token_count: Mapped[int]
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIMENSIONS))
    embedding_model: Mapped[str | None] = mapped_column(String(100))
    tsv: Mapped[str] = mapped_column(
        TSVECTOR, Computed("to_tsvector('english', text)", persisted=True)
    )
    acl: Mapped[list[uuid.UUID]] = mapped_column(ARRAY(Uuid))
    occurred_at: Mapped[datetime]
    attributes: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=sa.text("'{}'::jsonb"))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
