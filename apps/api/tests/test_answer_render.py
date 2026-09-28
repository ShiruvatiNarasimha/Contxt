"""Streamed answer text becomes the Ask screen's blocks and runs, whatever the chunk
boundaries: split mid-word, mid-marker or mid-bold."""

from typing import Any

import pytest

from muse_api.answers.render import BlockWriter


def render(chunks: list[str | int]) -> list[dict[str, Any]]:
    """Feed text chunks (str) and citations (int), then rebuild the blocks the way the
    client applies the events."""
    writer = BlockWriter()
    events: list[dict[str, Any]] = []
    for c in chunks:
        events += writer.cite(c) if isinstance(c, int) else writer.feed(c)
    events += writer.finish()
    blocks: list[dict[str, Any]] = []
    for e in events:
        if e["type"] == "block":
            blocks.append({"kind": e["kind"], "runs": []})
        else:
            runs = blocks[-1]["runs"]
            for run in e["runs"]:
                if runs and set(runs[-1]) == set(run) and "cite" not in run:
                    key = next(iter(run))
                    runs[-1] = {key: runs[-1][key] + run[key]}
                else:
                    runs.append(run)
    return blocks


def test_paragraphs_bold_and_citations() -> None:
    blocks = render(
        ["Atlas launches **Oct 14**", 1, ". It moved from Sep 30.\n\nPriya owns it.", 2]
    )
    assert blocks == [
        {
            "kind": "p",
            "runs": [
                {"t": "Atlas launches "},
                {"strong": "Oct 14"},
                {"cite": 1},
                {"t": ". It moved from Sep 30."},
            ],
        },
        {"kind": "p", "runs": [{"t": "Priya owns it."}, {"cite": 2}]},
    ]


def test_lists_become_items() -> None:
    blocks = render(["Three things:\n- SSO at the Team price", 1, "\n- A DPA\n1. CSV exports"])
    assert [b["kind"] for b in blocks] == ["p", "li", "li", "li"]
    assert blocks[1]["runs"] == [{"t": "SSO at the Team price"}, {"cite": 1}]
    assert blocks[3]["runs"] == [{"t": "CSV exports"}]


@pytest.mark.parametrize("cut", range(1, 40))
def test_any_chunk_boundary_gives_the_same_blocks(cut: int) -> None:
    text = "**Bold** start.\n\n- item *one*\n- item two\n\nEnd with a star *"
    whole = render([text])
    assert render([text[:cut], text[cut:]]) == whole


def test_single_newlines_join_a_paragraph() -> None:
    assert render(["one\ntwo"]) == [{"kind": "p", "runs": [{"t": "one two"}]}]


def test_headings_read_as_bold_paragraphs() -> None:
    assert render(["## Timeline\nIt slipped."]) == [
        {"kind": "p", "runs": [{"strong": "Timeline"}]},
        {"kind": "p", "runs": [{"t": "It slipped."}]},
    ]


def test_a_citation_before_any_text_opens_a_paragraph() -> None:
    assert render([3, "Done."]) == [{"kind": "p", "runs": [{"cite": 3}, {"t": "Done."}]}]


def test_repeated_citations_of_one_source_mark_once() -> None:
    assert render(["Yes.", 1, 1]) == [{"kind": "p", "runs": [{"t": "Yes."}, {"cite": 1}]}]


def test_the_text_is_kept_for_history() -> None:
    writer = BlockWriter()
    writer.feed("Hello **there**")
    writer.cite(1)
    writer.finish()
    assert writer.text == "Hello **there**"
