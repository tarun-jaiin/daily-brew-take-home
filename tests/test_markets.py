"""Second market (Dubai): inheritance from India, KB overrides, and the assistant serving one market per process."""
import pytest

from brewbuddy import markets, prompts, retrieval
from brewbuddy.markets import apply_kb_overrides, deep_merge, load_market

DUBAI_OVERRIDES = {"kb-004", "kb-011", "kb-013", "kb-017", "kb-018"}


def test_deep_merge_rules():
    base = {"a": 1, "nested": {"x": 1, "y": 2}, "list": [1, 2]}
    out = deep_merge(base, {"nested": {"y": 3}, "list": [9], "new": True})
    assert out == {"a": 1, "nested": {"x": 1, "y": 3}, "list": [9], "new": True}
    assert base["nested"] == {"x": 1, "y": 2}          # base not modified


def test_india_is_the_base_and_overrides_nothing():
    india = load_market("in")
    assert india["currency"] == "INR" and india["kb"]["overrides"] == {}


def test_dubai_inherits_what_it_does_not_mention():
    india, dubai = load_market("in"), load_market("ae")
    assert dubai["currency"] == "AED" and dubai["languages"] == ["en", "ar"]
    assert dubai["payments"]["cod"] == {"available": True, "max_order": 500, "fee": 10}   # `available` from India
    assert dubai["kb"]["dir"] == india["kb"]["dir"]                                        # same shared KB folder
    assert "extends" not in dubai


def test_dubai_replaces_only_five_kb_entries():
    base = retrieval.load_kb() if markets.current_code() == "in" else None
    assert base is not None, "tests run with the default market"
    dubai = apply_kb_overrides(base, load_market("ae")["kb"]["overrides"])
    changed = {a.id for a, b in zip(base, dubai) if a.text != b.text}
    assert changed == DUBAI_OVERRIDES
    assert [e.id for e in dubai] == [e.id for e in base]                                   # same ids and order
    assert "AED" in next(e.text for e in dubai if e.id == "kb-011")


def test_unknown_override_id_is_an_error():
    with pytest.raises(ValueError, match="kb-999"):
        apply_kb_overrides(retrieval.load_kb(), {"kb-999": "x"})


def test_unknown_market_is_an_error():
    with pytest.raises(ValueError, match="Unknown market"):
        load_market("zz")


def test_india_order_reply_is_unchanged_and_dubai_uses_its_delivery_times():
    india = prompts.order_status_reply(load_market("in")["delivery"]["summary"])
    assert "Orders ship in 1–2 business days and delivery takes 3–7 business days depending on your pin code." in india
    dubai = prompts.order_status_reply(load_market("ae")["delivery"]["summary"])
    assert "1–3 business days across the UAE" in dubai and "pin code" not in dubai


def test_market_is_chosen_by_environment(monkeypatch):
    monkeypatch.setenv("BREWBUDDY_MARKET", "ae")
    markets.current_market.cache_clear()
    try:
        assert markets.current_market()["currency"] == "AED"
        kb = {e.id: e.text for e in retrieval.load_kb()}
        assert "AED 45" in kb["kb-011"]
    finally:
        monkeypatch.delenv("BREWBUDDY_MARKET")
        markets.current_market.cache_clear()
    assert markets.current_market()["currency"] == "INR"
