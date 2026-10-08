"""What model calls cost. Prices are per million tokens (docs/llm.md §7); prompt cache
writes cost 1.25× input (5-minute TTL) and reads 0.1× input."""

from decimal import Decimal

from muse_api.llm.types import Usage

# model id → (input, output) in USD per million tokens.
PRICES: dict[str, tuple[Decimal, Decimal]] = {
    "claude-fable-5-1": (Decimal("10"), Decimal("50")),
    "claude-fable-5": (Decimal("10"), Decimal("50")),
    "claude-opus-5-5": (Decimal("4"), Decimal("20")),
    "claude-opus-5": (Decimal("5"), Decimal("25")),
    "claude-opus-4-8": (Decimal("5"), Decimal("25")),
    "claude-opus-4-7": (Decimal("5"), Decimal("25")),
    "claude-sonnet-5": (Decimal("2"), Decimal("10")),
    "claude-sonnet-4-6": (Decimal("3"), Decimal("15")),
    "claude-haiku-4-5": (Decimal("1"), Decimal("5")),
}
_MILLION = Decimal(1_000_000)


def price_of(model: str) -> tuple[Decimal, Decimal] | None:
    """Per-million prices for a model id, including dated snapshots of a known model
    ("claude-opus-5-20260915" → "claude-opus-5"); None when unknown."""
    if model in PRICES:
        return PRICES[model]
    known = [k for k in PRICES if model.startswith(f"{k}-")]
    return PRICES[max(known, key=len)] if known else None


def cost_usd(model: str, usage: Usage) -> Decimal:
    """Cost of one call; unknown models (and the no-model fallback) cost nothing here."""
    price = price_of(model)
    if price is None:
        return Decimal(0)
    per_in, per_out = price
    total = (
        Decimal(usage.input_tokens) * per_in
        + Decimal(usage.cache_creation_input_tokens) * per_in * Decimal("1.25")
        + Decimal(usage.cache_read_input_tokens) * per_in * Decimal("0.1")
        + Decimal(usage.output_tokens) * per_out
    )
    return (total / _MILLION).quantize(Decimal("0.000001"))
