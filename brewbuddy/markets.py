"""Markets (countries): config/markets/<code>.yaml, where a market can say `extends: <base>`.

Why: a second country (Dubai, `ae`) should not copy everything. Its file lists only what differs; the
rest is inherited from India (`in`). Merge rule: dicts merge key by key, lists and scalars replace.

The assistant serves ONE market per process, chosen by the BREWBUDDY_MARKET environment variable
(default "in", which is exactly the measured setup). The KB is shared; a market replaces only the entries
whose facts differ (same ids, so retrieval and eval code don't change).

    python -m brewbuddy.markets ae      # show what Dubai changes compared with India
"""
import os
import sys
from functools import lru_cache
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
MARKETS_DIR = ROOT / "config" / "markets"
DEFAULT_MARKET = "in"


def deep_merge(base: dict, override: dict) -> dict:
    """Return base with override applied: nested dicts merge, anything else is replaced."""
    out = dict(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = deep_merge(out[key], value)
        else:
            out[key] = value
    return out


def read_market_file(code: str) -> dict:
    """Read one market file as written (no inheritance)."""
    path = MARKETS_DIR / f"{code}.yaml"
    if not path.exists():
        known = sorted(p.stem for p in MARKETS_DIR.glob("*.yaml"))
        raise ValueError(f'Unknown market "{code}". Known markets: {", ".join(known)}')
    return yaml.safe_load(path.read_text(encoding="utf-8")) or {}


def load_market(code: str, _seen: tuple = ()) -> dict:
    """Market config with its `extends` chain merged in (base first, then each override)."""
    if code in _seen:
        raise ValueError(f"Market inheritance loop: {' -> '.join(_seen + (code,))}")
    own = read_market_file(code)
    parent = own.pop("extends", None)
    return deep_merge(load_market(parent, _seen + (code,)), own) if parent else own


def current_code() -> str:
    """Market this process serves: BREWBUDDY_MARKET, default "in"."""
    return os.environ.get("BREWBUDDY_MARKET", DEFAULT_MARKET).strip().lower() or DEFAULT_MARKET


@lru_cache(maxsize=None)
def current_market() -> dict:
    """The merged config of the market this process serves (read once)."""
    return load_market(current_code())


def apply_kb_overrides(entries: list, overrides: dict) -> list:
    """Replace the text of overridden KB entries (same id, same topic). Unknown ids are an error, not ignored."""
    by_id = {e.id for e in entries}
    unknown = sorted(set(overrides) - by_id)
    if unknown:
        raise ValueError(f"KB overrides for unknown ids: {', '.join(unknown)}")
    return [type(e)(e.id, e.topic, overrides[e.id]) if e.id in overrides else e for e in entries]


def format_price(market: dict, amount: float) -> str:
    """Price with the market's currency symbol, e.g. "₹540" or "AED 45"."""
    return f"{market['currency_symbol']}{amount:g}"


def describe(code: str) -> str:
    """Human-readable summary of what a market changes compared with its base."""
    own = read_market_file(code)
    merged = load_market(code)
    lines = [f"{merged['country']} ({code}), currency {merged['currency']}, languages {', '.join(merged['languages'])}"]
    if base := own.get("extends"):
        changed = sorted(k for k in own if k not in ("extends", "code"))
        lines.append(f"extends {base}; overrides: {', '.join(changed)}")
    lines.append(f"delivery: {merged['delivery']['summary']}")
    for slug, p in merged["products"].items():
        lines.append(f"{slug}: {format_price(merged, p['price'])} (MRP {format_price(merged, p['mrp'])})")
    overrides = merged["kb"]["overrides"]
    lines.append(f"KB entries replaced: {', '.join(sorted(overrides)) or 'none'} (all others shared)")
    return "\n".join(lines)


if __name__ == "__main__":
    print(describe(sys.argv[1] if len(sys.argv) > 1 else current_code()))
