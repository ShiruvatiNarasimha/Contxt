"""Asking Luno end to end on the Halcyon sample: streamed, cited answers drawn only from
what every reader can open, stored as they streamed, private to the asker, hidden once
a source is out of reach, stoppable, and honest when there is nothing to go on."""

import asyncio
import json
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from muse_api import tenancy
from muse_api.answers import engine
from muse_api.llm.fake import FakeLLM
from muse_api.llm.types import Cite, LLMError, TextDelta
from muse_api.models import Answer, AnswerStatus, UsageEvent
from muse_api.retrieval.search import Hit, Passage
from muse_api.runtime import Runtime
from muse_api.services.workspaces import access as workspace_access
from tests.factories import SignedIn
from tests.halcyon import Halcyon, connect, count, join, run_sync

Event = dict[str, Any]


def parse(body: str) -> list[Event]:
    events = []
    for chunk in body.split("\n\n"):
        data = [line[5:].lstrip() for line in chunk.split("\n") if line.startswith("data:")]
        if data:
            events.append(json.loads("\n".join(data)))
    return events


def first(events: list[Event], kind: str) -> Event:
    return next(e for e in events if e["type"] == kind)


async def ask(
    client: AsyncClient, h: Halcyon, who: SignedIn, question: str, **body: object
) -> list[Event]:
    response = await client.post(
        f"/v1/workspaces/{h.slug}/ask", json={"question": question, **body}, headers=who.headers
    )
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/event-stream")
    return parse(response.text)


async def synced(
    client: AsyncClient, session: AsyncSession, runtime: Runtime, h: Halcyon, *tools: str
) -> None:
    for tool in tools:
        await run_sync(session, runtime, h, await connect(client, h, tool))


def titles(events: list[Event]) -> list[str]:
    return [s["title"] for s in first(events, "sources")["sources"]]


def blocks_of(events: list[Event]) -> list[Event]:
    """Rebuild the blocks the way the Ask screen applies the events."""
    blocks: list[Event] = []
    for e in events:
        if e["type"] == "block":
            blocks.append({"kind": e["kind"], "runs": []})
        elif e["type"] == "delta":
            runs = blocks[-1]["runs"]
            for run in e["runs"]:
                prev = runs[-1] if runs else None
                if prev and "t" in prev and "t" in run:
                    runs[-1] = {"t": prev["t"] + run["t"]}
                elif prev and "strong" in prev and "strong" in run:
                    runs[-1] = {"strong": prev["strong"] + run["strong"]}
                else:
                    runs.append(run)
    return blocks


def text_of(events: list[Event]) -> str:
    return "".join(
        run.get("t", "") + run.get("strong", "")
        for e in events
        if e["type"] == "delta"
        for run in e["runs"]
    )


async def test_an_answer_streams_with_sources_and_citations(
    halcyon: Halcyon,
    client: AsyncClient,
    session: AsyncSession,
    runtime: Runtime,
    llm: FakeLLM,
) -> None:
    await synced(client, session, runtime, halcyon, "slack", "google")
    events = await ask(
        client, halcyon, halcyon.owner, "What did we agree on SSO pricing with Acme?"
    )

    kinds = [e["type"] for e in events]
    assert kinds[0] == "meta"
    assert kinds[-1] == "done"
    assert "error" not in kinds
    meta = first(events, "meta")
    assert meta["audience"] == "dm"
    assert meta["audienceLabel"] == "Just you"
    assert meta["readers"][0]["name"] == "Tom Becker"

    assert "#deal-acme · SSO pricing" in titles(events)
    cites = [r["cite"] for e in events if e["type"] == "delta" for r in e["runs"] if "cite" in r]
    assert cites == [1, 2]
    done = first(events, "done")
    assert done["abstained"] is False
    assert done["summary"].startswith("2 sources from ")

    # The model got every source as data, with the date and workspace in the question.
    request = llm.requests[0]
    assert request.question == "What did we agree on SSO pricing with Acme?"
    assert request.today == "Thursday, September 24, 2026"
    assert len(request.sources) == len(titles(events))

    # Stored exactly as it streamed, and listed for its asker.
    conversation_id = meta["conversationId"]
    stored = (
        await client.get(
            f"/v1/workspaces/{halcyon.slug}/conversations/{conversation_id}",
            headers=halcyon.owner.headers,
        )
    ).json()
    turn = stored["turns"][0]
    assert turn["status"] == "done"
    assert turn["hidden"] is False
    assert turn["view"]["blocks"] == blocks_of(events)
    assert turn["view"]["sources"] == first(events, "sources")["sources"]
    listed = (
        await client.get(
            f"/v1/workspaces/{halcyon.slug}/conversations", headers=halcyon.owner.headers
        )
    ).json()["conversations"]
    assert [(c["id"], c["questions"]) for c in listed] == [(conversation_id, 1)]
    assert await count(session, select(func.count()).select_from(UsageEvent)) == 1


async def test_answers_follow_the_tickets_and_prs_their_sources_name(
    halcyon: Halcyon,
    client: AsyncClient,
    session: AsyncSession,
    runtime: Runtime,
    llm: FakeLLM,
) -> None:
    """The launch sync transcript says "Priya walked through ATL-212": the ticket that
    explains the slip shares no words with the question, but it comes along."""
    await synced(client, session, runtime, halcyon, "slack", "google", "notion", "linear")
    events = await ask(client, halcyon, halcyon.owner, "Why did Atlas slip to Oct 14?")
    found = titles(events)
    assert "ATL-212 · Retries fail above 2k rps" in found
    assert found.index("ATL-212 · Retries fail above 2k rps") > found.index(
        "Launch sync · transcript 14:32"
    )

    # Only what the asker can open: Sam can't open the transcript, so its reference
    # leads nowhere for him (the ticket itself is open to everyone).
    sam = await join(client, halcyon, "sam@halcyon.io", "Sam Ortiz")
    events = await ask(client, halcyon, sam, "Why did Atlas slip to Oct 14?")
    assert "Launch sync · transcript 14:32" not in titles(events)


async def test_nothing_to_go_on_means_saying_so_without_calling_a_model(
    halcyon: Halcyon,
    client: AsyncClient,
    session: AsyncSession,
    runtime: Runtime,
    llm: FakeLLM,
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    events = await ask(client, halcyon, halcyon.owner, "What is the capital of France?")
    assert first(events, "sources")["sources"] == []
    assert first(events, "done")["abstained"] is True
    assert text_of(events) == engine.ABSTAIN
    assert llm.requests == []


async def test_private_content_never_reaches_the_model_for_someone_who_cannot_open_it(
    halcyon: Halcyon,
    client: AsyncClient,
    session: AsyncSession,
    runtime: Runtime,
    llm: FakeLLM,
) -> None:
    await synced(client, session, runtime, halcyon, "slack", "google")
    sam = await join(client, halcyon, "sam@halcyon.io", "Sam Ortiz")
    events = await ask(client, halcyon, sam, "What did we agree on SSO pricing with Acme?")
    assert "#deal-acme · SSO pricing" not in titles(events)
    sent = " ".join(s.text + s.title + s.context for r in llm.requests for s in r.sources)
    assert "Marcus, let’s make sure SSO pricing" not in sent
    assert "Q3 board update" not in sent


async def test_in_a_channel_only_what_every_member_can_open_is_used(
    halcyon: Halcyon,
    client: AsyncClient,
    session: AsyncSession,
    runtime: Runtime,
    llm: FakeLLM,
) -> None:
    await synced(client, session, runtime, halcyon, "slack", "google")
    audiences = (
        await client.get(f"/v1/workspaces/{halcyon.slug}/audiences", headers=halcyon.owner.headers)
    ).json()
    launch = next(a for a in audiences["audiences"] if a["label"] == "#launch-atlas")
    assert launch["members"] == 18

    events = await ask(
        client, halcyon, halcyon.owner, "SSO pricing for Acme", audience=launch["id"]
    )
    meta = first(events, "meta")
    assert meta["audienceLabel"] == "#launch-atlas · 18 people"
    assert len(meta["readers"]) == 18
    assert "#deal-acme · SSO pricing" not in titles(events)
    # The asker is told what was left out and why — titles only, which they can open.
    excluded = first(events, "done")["access"]["excluded"]
    assert {
        "title": "#deal-acme · SSO pricing",
        "app": "slack",
        "why": "15 of 18 readers can’t open it",
    } in excluded
    assert "18 people" in (llm.requests[0].audience_note or "")
    assert llm.requests[0].reader == "everyone here"


async def test_every_channel_in_the_sample_company_is_an_audience_for_its_members(
    halcyon: Halcyon,
    client: AsyncClient,
    session: AsyncSession,
    runtime: Runtime,
    llm: FakeLLM,
) -> None:
    await synced(client, session, runtime, halcyon, "slack", "google", "teams")
    audiences = (
        await client.get(f"/v1/workspaces/{halcyon.slug}/audiences", headers=halcyon.owner.headers)
    ).json()["audiences"]
    channels = {
        a["label"]: (a["members"], a["external"]) for a in audiences if a["kind"] == "channel"
    }
    # #leadership is a Slack channel (and, separately, a Drive group): Luno can answer
    # there. The Teams shared channel shows once, counting its two Pellam guests.
    assert channels == {
        "#deal-acme": (3, 0),
        "#launch-atlas": (18, 0),
        "#leadership": (4, 0),
        "#people-ops": (2, 0),
        "Pellam × Halcyon": (6, 2),
    }
    leadership = next(a for a in audiences if a["label"] == "#leadership")
    events = await ask(
        client,
        halcyon,
        halcyon.owner,
        "Senior Engineer salary band",
        audience=leadership["id"],
    )
    # Comp bands are for the People team; Ravi is in #leadership but not in it.
    assert "Comp bands 2026" not in titles(events)
    whys = {e["title"]: e["why"] for e in first(events, "done")["access"]["excluded"]}
    assert whys["Comp bands 2026"] == "1 of 4 readers can’t open it"


async def test_nobody_answers_in_a_channel_they_are_not_in(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime, llm: FakeLLM
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    sam = await join(client, halcyon, "sam@halcyon.io", "Sam Ortiz")
    deal = next(
        a
        for a in (
            await client.get(
                f"/v1/workspaces/{halcyon.slug}/audiences", headers=halcyon.owner.headers
            )
        ).json()["audiences"]
        if a["label"] == "#deal-acme"
    )
    response = await client.post(
        f"/v1/workspaces/{halcyon.slug}/ask",
        json={"question": "anything", "audience": deal["id"]},
        headers=sam.headers,
    )
    assert response.status_code == 404
    bad = await client.post(
        f"/v1/workspaces/{halcyon.slug}/ask",
        json={"question": "anything", "audience": "channel:not-a-uuid"},
        headers=halcyon.owner.headers,
    )
    assert bad.status_code == 400


async def test_admins_preview_as_someone_and_see_only_what_both_can_open(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime, llm: FakeLLM
) -> None:
    await synced(client, session, runtime, halcyon, "slack", "google")
    people = (
        await client.get(f"/v1/workspaces/{halcyon.slug}/audiences", headers=halcyon.owner.headers)
    ).json()["people"]
    sam_id = next(p["id"] for p in people if p["name"] == "Sam Ortiz")
    events = await ask(
        client,
        halcyon,
        halcyon.owner,
        "What did we agree on SSO pricing with Acme?",
        preview_as=sam_id,
    )
    meta = first(events, "meta")
    assert meta["preview"] is True
    assert meta["asker"]["name"] == "Sam Ortiz"
    assert "#deal-acme · SSO pricing" not in titles(events)
    whys = {e["title"]: e["why"] for e in first(events, "done")["access"]["excluded"]}
    assert whys["#deal-acme · SSO pricing"] == "Sam Ortiz can’t open it"
    # The model answers as it would for Sam.
    assert llm.requests[0].reader == "Sam"
    assert llm.requests[0].audience_note is None

    # Previewing is for admins.
    sam = await join(client, halcyon, "sam@halcyon.io", "Sam Ortiz")
    response = await client.post(
        f"/v1/workspaces/{halcyon.slug}/ask",
        json={"question": "anything", "preview_as": sam_id},
        headers=sam.headers,
    )
    assert response.status_code == 403


async def test_a_conversation_carries_its_earlier_answers(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime, llm: FakeLLM
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    first_events = await ask(client, halcyon, halcyon.owner, "SSO pricing for Acme")
    conversation_id = first(first_events, "meta")["conversationId"]
    await ask(
        client, halcyon, halcyon.owner, "Who owns that deal?", conversation_id=conversation_id
    )
    assert llm.requests[1].history[0].question == "SSO pricing for Acme"
    stored = (
        await client.get(
            f"/v1/workspaces/{halcyon.slug}/conversations/{conversation_id}",
            headers=halcyon.owner.headers,
        )
    ).json()
    assert [t["question"] for t in stored["turns"]] == [
        "SSO pricing for Acme",
        "Who owns that deal?",
    ]


async def test_an_answer_is_hidden_once_a_source_is_out_of_reach(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime, llm: FakeLLM
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    events = await ask(
        client, halcyon, halcyon.owner, "What did we agree on SSO pricing with Acme?"
    )
    assert "#deal-acme · SSO pricing" in titles(events)
    conversation_id = first(events, "meta")["conversationId"]

    left_out = await client.put(
        f"/v1/workspaces/{halcyon.slug}/connections/slack/exclusion",
        json={"stream": "#deal-acme", "excluded": True},
        headers=halcyon.owner.headers,
    )
    assert left_out.status_code == 200
    turn = (
        await client.get(
            f"/v1/workspaces/{halcyon.slug}/conversations/{conversation_id}",
            headers=halcyon.owner.headers,
        )
    ).json()["turns"][0]
    assert turn["hidden"] is True
    assert turn.get("view") is None


async def test_conversations_are_private_to_whoever_asked(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime, llm: FakeLLM
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    events = await ask(client, halcyon, halcyon.owner, "SSO pricing for Acme")
    conversation_id = first(events, "meta")["conversationId"]
    dana = await join(client, halcyon, "dana@halcyon.io", "Dana Whitfield")
    other = await client.get(
        f"/v1/workspaces/{halcyon.slug}/conversations/{conversation_id}", headers=dana.headers
    )
    assert other.status_code == 404
    listed = await client.get(f"/v1/workspaces/{halcyon.slug}/conversations", headers=dana.headers)
    assert listed.json()["conversations"] == []
    # Row-level security agrees, whatever the query: Dana's session sees no answers.
    tenancy.bind(session, workspace_id=halcyon.id, user_id=uuid.UUID(dana.user_id))
    assert await count(session, select(func.count()).select_from(Answer)) == 0


async def test_feedback_and_deleting_a_conversation(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime, llm: FakeLLM
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    events = await ask(client, halcyon, halcyon.owner, "SSO pricing for Acme")
    meta = first(events, "meta")
    rated = await client.put(
        f"/v1/workspaces/{halcyon.slug}/answers/{meta['answerId']}/feedback",
        json={"rating": "down", "note": "Missed the DPA"},
        headers=halcyon.owner.headers,
    )
    assert rated.status_code == 200
    url = f"/v1/workspaces/{halcyon.slug}/conversations/{meta['conversationId']}"
    turn = (await client.get(url, headers=halcyon.owner.headers)).json()["turns"][0]
    assert turn["feedback"] == "down"

    assert (await client.delete(url, headers=halcyon.owner.headers)).status_code == 204
    assert (await client.get(url, headers=halcyon.owner.headers)).status_code == 404
    tenancy.bind(session, workspace_id=halcyon.id, user_id=uuid.UUID(halcyon.owner.user_id))
    assert await count(session, select(func.count()).select_from(Answer)) == 0


async def test_a_model_failure_is_an_error_event_and_is_recorded(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime, llm: FakeLLM
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    llm.error = LLMError("Luno couldn’t reach its language model. Try again.", retryable=True)
    events = await ask(client, halcyon, halcyon.owner, "SSO pricing for Acme")
    assert events[-1] == {
        "type": "error",
        "message": "Luno couldn’t reach its language model. Try again.",
    }
    tenancy.bind(session, workspace_id=halcyon.id, user_id=uuid.UUID(halcyon.owner.user_id))
    async with session.begin():
        answer = (await session.execute(select(Answer))).scalar_one()
    assert answer.status == AnswerStatus.error


async def test_an_answer_that_cites_nothing_counts_as_not_found(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime, llm: FakeLLM
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    llm.script = [TextDelta("I couldn’t find the salary bands in what you can open.")]
    events = await ask(client, halcyon, halcyon.owner, "What are the salary bands for engineers?")
    assert first(events, "done")["abstained"] is True


async def test_citations_outside_the_sources_are_ignored(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime, llm: FakeLLM
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    llm.script = [TextDelta("SSO is at the Team price."), Cite(0, "SSO"), TextDelta(" Done.")]
    events = await ask(client, halcyon, halcyon.owner, "SSO pricing for Acme")
    cites = [r["cite"] for e in events if e["type"] == "delta" for r in e["runs"] if "cite" in r]
    assert cites == [1]


async def test_over_budget_answers_fall_back_to_passages(
    halcyon: Halcyon,
    client: AsyncClient,
    session: AsyncSession,
    runtime: Runtime,
    llm: FakeLLM,
    app: FastAPI,
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    tenancy.bind(session, workspace_id=halcyon.id, user_id=None)
    async with session.begin():
        session.add(
            UsageEvent(
                workspace_id=halcyon.id,
                route="answer",
                model="claude-opus-5",
                cost_usd=Decimal("1000"),
            )
        )
    events = await ask(client, halcyon, halcyon.owner, "SSO pricing for Acme")
    assert first(events, "done")["note"] == engine.OVER_BUDGET
    assert llm.requests == []
    assert text_of(events).startswith("Here are the most relevant passages")


async def test_stopping_an_answer_closes_the_model_call_and_keeps_what_streamed(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    hold = asyncio.Event()
    fake = FakeLLM(hold=hold)
    runtime.llm = fake
    user_id = uuid.UUID(halcyon.owner.user_id)
    found = await workspace_access(session, slug=halcyon.slug, user_id=user_id)
    assert found is not None
    prepared = await engine.prepare(
        session,
        found,
        user_id=user_id,
        user_name="Tom Becker",
        question="SSO pricing for Acme",
        conversation_id=None,
        audience="dm",
        preview_as=None,
    )
    seen: list[Event] = []
    writing = asyncio.Event()

    async def consume() -> None:
        async for event in engine.run(session, runtime, found, prepared):
            seen.append(event)
            if event["type"] == "delta":
                writing.set()

    task = asyncio.create_task(consume())
    await writing.wait()
    task.cancel()
    await asyncio.gather(task, return_exceptions=True)

    assert fake.closed_early == 1
    async with session.begin():
        answer = await session.get(Answer, prepared.answer_id)
        assert answer is not None
        await session.refresh(answer)
    assert answer.status == AnswerStatus.stopped
    assert answer.text


async def test_sharing_checks_every_source_against_the_new_readers(
    halcyon: Halcyon, client: AsyncClient, session: AsyncSession, runtime: Runtime, llm: FakeLLM
) -> None:
    await synced(client, session, runtime, halcyon, "slack")
    events = await ask(
        client, halcyon, halcyon.owner, "What did we agree on SSO pricing with Acme?"
    )
    answer_id = first(events, "meta")["answerId"]
    audiences = (
        await client.get(f"/v1/workspaces/{halcyon.slug}/audiences", headers=halcyon.owner.headers)
    ).json()["audiences"]
    launch = next(a for a in audiences if a["label"] == "#launch-atlas")
    assert launch["surface"] == "slack"

    url = f"/v1/workspaces/{halcyon.slug}/answers/{answer_id}/share-check"
    wide = (
        await client.post(url, json={"audience": launch["id"]}, headers=halcyon.owner.headers)
    ).json()
    # #deal-acme is private to 3 people: not everyone in #launch-atlas can open it.
    assert wide["ok"] is False
    assert wide["blocked"] >= 1
    assert wide["readers"] == 18
    private = (
        await client.post(url, json={"audience": "dm"}, headers=halcyon.owner.headers)
    ).json()
    assert private == {"ok": True, "blocked": 0, "readers": 1}


def hit(size: int) -> Hit:
    passage = Passage(
        chunk_id=uuid.uuid4(),
        document_id=uuid.uuid4(),
        ordinal=0,
        body="x" * size,
        text="x" * size,
        occurred_at=datetime(2026, 9, 24, tzinfo=UTC),
        app="slack",
        kind="message",
        provider="sample",
        title="t",
        location=None,
        url=None,
        status=None,
        author=None,
        acl=[],
        anchor=None,
    )
    return Hit(passage=passage, score=1.0)


def test_sources_are_the_best_ones_that_fit_the_budget() -> None:
    hits = [hit(400), hit(300), hit(500), hit(10)]
    assert engine.within_budget(hits, budget=800) == hits[:2]
    # The best source always goes in, however long.
    long = [hit(5000), hit(10)]
    assert engine.within_budget(long, budget=800) == long[:1]
