"""What model calls cost."""

from decimal import Decimal

from muse_api.llm.types import Usage
from muse_api.llm.usage import cost_usd, price_of


def test_cost_counts_input_output_and_cache_at_their_rates() -> None:
    usage = Usage(
        input_tokens=1_000_000,
        output_tokens=100_000,
        cache_creation_input_tokens=1_000_000,
        cache_read_input_tokens=1_000_000,
    )
    # Opus 5: $5 in, $25 out; cache writes 1.25×, reads 0.1× input.
    assert cost_usd("claude-opus-5", usage) == Decimal("5") + Decimal("2.5") + Decimal(
        "6.25"
    ) + Decimal("0.5")


def test_dated_snapshots_are_priced_as_their_model() -> None:
    assert price_of("claude-opus-5-20260915") == price_of("claude-opus-5")
    # The longest known id wins: Opus 5.5 is not Opus 5.
    assert price_of("claude-opus-5-5-20261001") == price_of("claude-opus-5-5")
    assert price_of("claude-opus-5-5") != price_of("claude-opus-5")


def test_unknown_models_and_the_fallback_cost_nothing() -> None:
    assert price_of("extractive") is None
    assert cost_usd("extractive", Usage(input_tokens=10)) == 0
    assert price_of("claude-opus") is None
