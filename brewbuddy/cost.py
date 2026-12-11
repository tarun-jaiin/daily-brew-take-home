"""₹ cost of one answer, from config/pricing.yaml. Shared by the eval report and the chat server."""
from functools import lru_cache
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


@lru_cache(maxsize=1)
def load_pricing() -> dict:
    """Model prices (USD per 1M tokens) and the USD→INR rate."""
    return yaml.safe_load((ROOT / "config/pricing.yaml").read_text(encoding="utf-8"))


def cost_inr(r: dict, pricing: dict | None = None) -> float:
    """₹ for one answer = (in × in_price + out × out_price) / 1e6 × USD→INR. No model = ₹0."""
    if not r["model"]:
        return 0.0
    pricing = pricing or load_pricing()
    p = pricing["models"][r["model"]]
    usd = (r["input_tokens"] * p["input_usd_per_1m"] + r["output_tokens"] * p["output_usd_per_1m"]) / 1e6
    return usd * pricing["usd_to_inr"]
