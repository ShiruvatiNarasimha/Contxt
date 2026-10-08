"""Answers without a model: the most relevant passages, verbatim and cited."""

from muse_api.llm.extractive import MAX_CHARS, MAX_PASSAGES, ExtractiveLLM, lead
from muse_api.llm.types import AnswerEvent, AnswerRequest, Cite, Finished, Source, TextDelta


def request(n: int, reader: str = "you") -> AnswerRequest:
    return AnswerRequest(
        question="SSO pricing for Acme",
        sources=[
            Source(key=str(i), title=f"Passage {i}", context="", text=f"Fact {i}. More.")
            for i in range(n)
        ],
        today="Thursday, September 24, 2026",
        workspace_name="Halcyon",
        reader=reader,
    )


async def events_of(req: AnswerRequest) -> list[AnswerEvent]:
    return [e async for e in ExtractiveLLM().answer(req)]


def test_lead_keeps_whole_sentences_and_collapses_whitespace() -> None:
    assert lead("One.  Two\n three.") == "One. Two three."
    sentence = "word " * (MAX_CHARS // 5) + "end."
    text = lead(f"First. {sentence}")
    assert text == "First."


def test_lead_cuts_a_long_sentence_on_a_word() -> None:
    text = lead("word " * 200)
    assert text.endswith("word…")
    assert len(text) <= MAX_CHARS + 1


async def test_each_passage_is_cited_in_order_up_to_the_limit() -> None:
    events = await events_of(request(MAX_PASSAGES + 2))
    cites = [e for e in events if isinstance(e, Cite)]
    assert [c.source_index for c in cites] == list(range(MAX_PASSAGES))
    assert cites[0].quote == "Fact 0. More."
    finished = events[-1]
    assert isinstance(finished, Finished)
    assert finished.model == "extractive"
    assert finished.usage.input_tokens == 0


async def test_the_lead_in_names_who_the_answer_is_for() -> None:
    for reader in ("you", "Sam", "everyone here"):
        first = (await events_of(request(1, reader)))[0]
        assert isinstance(first, TextDelta)
        assert first.text.startswith(f"Here are the most relevant passages from what {reader} ")
