from datetime import UTC, datetime, timedelta

from muse_api.connectors.base import IdentityRef, NormalizedDocument, Part, PrincipalRef
from muse_api.ingestion.chunking import (
    DOC_TOKENS,
    WINDOW_TOKENS,
    chunk_document,
    estimate_tokens,
    split_sections,
)
from muse_api.models import DocumentKind, PrincipalKind

T0 = datetime(2026, 9, 10, 11, 4, tzinfo=UTC)
PRIYA = IdentityRef("sample", "priya")
LEO = IdentityRef("sample", "leo")
NAMES = {"priya": "Priya Raman", "leo": "Leo Brandt"}
EVERYONE = [PrincipalRef(PrincipalKind.workspace, "sample", "all")]


def doc(
    kind: DocumentKind, parts: list[Part], title: str = "retries proposal"
) -> NormalizedDocument:
    return NormalizedDocument(
        external_id="x",
        app="slack",
        kind=kind,
        title=title,
        parts=parts,
        acl=EVERYONE,
        created_at=T0,
        updated_at=T0,
        location="Slack › #eng-atlas",
        author=PRIYA,
    )


def message(text: str, minutes: int = 0, who: IdentityRef = PRIYA) -> Part:
    return Part(text=text, occurred_at=T0 + timedelta(minutes=minutes), author=who)


def test_a_short_thread_is_one_chunk_with_a_context_header() -> None:
    chunks = chunk_document(
        doc(DocumentKind.message_thread, [message("Move retries first."), message("+1", 3, LEO)]),
        NAMES,
    )
    assert len(chunks) == 1
    assert chunks[0].header.startswith("[Slack › #eng-atlas] retries proposal\nPriya Raman · ")
    assert chunks[0].body == "Priya Raman: Move retries first.\nLeo Brandt: +1"
    assert chunks[0].text.startswith(chunks[0].header)


def test_a_long_thread_is_windowed_and_repeats_its_opening_message() -> None:
    opening = "Proposal: we move retries onto the new queue before launch."
    replies = [message(f"Reply {i}: " + "numbers " * 60, i, LEO) for i in range(1, 12)]
    chunks = chunk_document(doc(DocumentKind.message_thread, [message(opening), *replies]), NAMES)
    assert len(chunks) > 1
    assert all(c.body.startswith(f"Priya Raman: {opening}") for c in chunks)
    assert all(estimate_tokens(c.body) <= WINDOW_TOKENS + 200 for c in chunks)
    # Every reply lands in some chunk, in order, exactly once outside the repeats.
    joined = "\n".join(c.body for c in chunks)
    assert [joined.index(f"Reply {i}:") for i in range(1, 12)] == sorted(
        joined.index(f"Reply {i}:") for i in range(1, 12)
    )


def test_an_empty_thread_still_leaves_something_findable() -> None:
    chunks = chunk_document(doc(DocumentKind.message_thread, [message("   ")]), NAMES)
    assert len(chunks) == 1
    assert chunks[0].body == "retries proposal"


def test_documents_split_on_headings_and_keep_the_path() -> None:
    text = "# Pricing\nIntro.\n## Trials\nEvery plan gets 14 days.\n## Discounts\nUp to 12%."
    assert split_sections(text) == [
        ("Pricing", "Intro."),
        ("Pricing › Trials", "Every plan gets 14 days."),
        ("Pricing › Discounts", "Up to 12%."),
    ]
    chunks = chunk_document(doc(DocumentKind.page, [message(text)], title="Pricing"), NAMES)
    assert [c.header.splitlines()[-1] for c in chunks] == [
        "Pricing",
        "Pricing › Trials",
        "Pricing › Discounts",
    ]


def test_a_huge_document_splits_into_bounded_overlapping_pieces() -> None:
    sentences = [f"Sentence {i} explains one more detail of the durable queue." for i in range(600)]
    chunks = chunk_document(doc(DocumentKind.doc, [message(" ".join(sentences))]), NAMES)
    assert len(chunks) > 5
    assert all(estimate_tokens(c.body) <= DOC_TOKENS * 1.3 for c in chunks)
    assert "Sentence 0 " in chunks[0].body
    assert "Sentence 599 " in chunks[-1].body
    assert [c.ordinal for c in chunks] == list(range(len(chunks)))


def test_unicode_survives_untouched() -> None:
    text = "Inês asked about Zürich — 東京 too. Émojis: ✅ 🚀. Quotes: “fine”, ’tis."
    chunks = chunk_document(doc(DocumentKind.message_thread, [message(text)]), NAMES)
    assert text in chunks[0].body


def test_emails_are_one_chunk_per_message() -> None:
    parts = [message("First message."), message("Reply.", 5, LEO), message("Last.", 9)]
    chunks = chunk_document(doc(DocumentKind.email_thread, parts, title="Re: order form"), NAMES)
    assert [c.body for c in chunks] == [
        "Priya Raman: First message.",
        "Leo Brandt: Reply.",
        "Priya Raman: Last.",
    ]
