from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from muse_api.retrieval.planner import plan

NY = ZoneInfo("America/New_York")
# The Halcyon snapshot's "now": Thursday, Sep 24 2026, 09:12 in New York.
NOW = datetime(2026, 9, 24, 9, 12, tzinfo=NY)


def at(day: int, month: int = 9, year: int = 2026) -> datetime:
    return datetime(year, month, day, tzinfo=NY)


def test_since_a_weekday_means_the_most_recent_one() -> None:
    p = plan("What changed on Atlas since Monday?", now=NOW, tz=NY)
    assert (p.since, p.until, p.time_label) == (at(21), None, "since Monday")
    assert p.text == "What changed on Atlas"


def test_since_today_s_weekday_means_a_week_ago() -> None:
    p = plan("What changed since Thursday?", now=NOW, tz=NY)
    assert p.since == at(17)


def test_what_we_believed_on_a_date_is_everything_known_by_then() -> None:
    p = plan("What did we believe about Atlas on Sep 10?", now=NOW, tz=NY)
    assert (p.since, p.until, p.time_label) == (None, at(11), "as of Sep 10")


def test_on_a_date_is_that_day() -> None:
    p = plan("What happened on September 10th?", now=NOW, tz=NY)
    assert (p.since, p.until, p.time_label) == (at(10), at(11), "Sep 10")


@pytest.mark.parametrize(
    ("question", "since", "until", "label"),
    [
        ("Any news today?", at(24), None, "today"),
        ("What shipped yesterday?", at(23), at(24), "yesterday"),
        ("What did we decide last week?", at(14), at(21), "last week"),
        ("What did we decide this week?", at(21), None, "this week"),
        ("Who joined last month?", at(1, 8), at(1), "last month"),
        ("Incidents since Sep 1", at(1), None, "since Sep 1"),
        ("Incidents before Sep 1", None, at(1), "before Sep 1"),
    ],
)
def test_relative_scopes(
    question: str, since: datetime | None, until: datetime | None, label: str
) -> None:
    p = plan(question, now=NOW, tz=NY)
    assert (p.since, p.until, p.time_label) == (since, until, label)


def test_last_n_days_counts_back_from_now() -> None:
    p = plan("What happened in the last 3 days?", now=NOW, tz=NY)
    assert p.since == datetime(2026, 9, 21, 9, 12, tzinfo=NY)
    assert p.text == "What happened"


def test_dates_without_a_year_are_never_in_the_future() -> None:
    assert plan("What happened on Dec 30?", now=NOW, tz=NY).since == at(30, 12, 2025)


def test_impossible_dates_are_ignored() -> None:
    p = plan("What happened on Feb 30?", now=NOW, tz=NY)
    assert (p.since, p.until, p.time_label) == (None, None, None)


def test_tools_count_only_when_the_question_puts_something_in_them() -> None:
    p = plan("What did Priya write in Slack about retries?", now=NOW, tz=NY)
    assert p.apps == {"slack"}
    assert p.text == "What did Priya write about retries"
    assert plan("Is there slack in the Atlas plan?", now=NOW, tz=NY).apps == frozenset()
    assert plan("Acme renewal from email and in the CRM", now=NOW, tz=NY).apps == {
        "gmail",
        "hubspot",
    }


def test_a_question_that_is_only_a_scope_keeps_its_words() -> None:
    assert plan("Yesterday?", now=NOW, tz=NY).text == "Yesterday?"


def test_how_a_question_asks_is_not_what_it_is_about() -> None:
    """In "what did we agree on …" or "what did Priya say about …", the verb frames the
    question. Keyword search drops it; the question itself is kept for everything else."""
    p = plan("What did we agree on SSO pricing with Acme?", now=NOW, tz=NY)
    assert p.text == "What did we SSO pricing with Acme"
    assert p.question == "What did we agree on SSO pricing with Acme?"
    assert plan("What did Priya say in Slack about retries?", now=NOW, tz=NY).text == (
        "What did Priya retries"
    )
    # The topic stays, even when it's a verb; so do names that contain one.
    assert plan("Why did Atlas slip to Oct 14?", now=NOW, tz=NY).text == (
        "Why did Atlas slip to Oct 14"
    )
    assert plan("Why did settle-daily fail?", now=NOW, tz=NY).text == "Why did settle-daily fail"
    # A question that is nothing but its framing keeps its words.
    assert plan("What did we decide?", now=NOW, tz=NY).text == "What did we decide"
