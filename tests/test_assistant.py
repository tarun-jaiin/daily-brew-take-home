"""End-to-end tests for assistant.answer() with a fake LLM: no network, no API key, no cost."""
import pytest

from brewbuddy import assistant, prompts
from brewbuddy.markets import current_market


@pytest.fixture
def fake_llm(monkeypatch):
    """Replace the LLM call; record every call so tests can check what was sent."""
    calls = []

    def fake(model: str, system: str, user: str, max_tokens: int | None = None):
        calls.append({"model": model, "system": system, "user": user})
        return "fake answer", 100, 20

    monkeypatch.setattr(assistant, "call_llm", fake)
    assistant.cache.clear()
    yield calls
    assistant.cache.clear()


def test_order_status_never_calls_llm(fake_llm):
    r = assistant.answer("Where is my order DB10234?")
    assert r["route"] == "order_status" and r["answer"] == prompts.order_status_reply(current_market()["delivery"]["summary"])
    assert fake_llm == [] and r["input_tokens"] == 0


def test_off_topic_never_calls_llm(fake_llm):
    r = assistant.answer("Who won the IPL?")
    assert r["route"] == "off_topic" and fake_llm == []


def test_medical_gets_safety_entry_and_doctor_rule(fake_llm):
    r = assistant.answer("Is it okay to drink coffee during pregnancy?")
    assert r["route"] == "medical" and "kb-003" in r["kb_ids"]
    assert prompts.MEDICAL_RULE in fake_llm[0]["system"]


def test_normal_question_uses_small_model_and_three_facts(fake_llm):
    r = assistant.answer("How do I make cold brew at home?")
    assert r["route"] == "kb" and len(r["kb_ids"]) == 3
    assert r["model"] == assistant._config["models"]["small"]
    assert (r["input_tokens"], r["output_tokens"]) == (100, 20)


def test_unanswerable_question_says_not_sure_without_llm(fake_llm):
    r = assistant.answer("Do you have a physical store in Mumbai?")
    assert r["route"] == "not_sure" and fake_llm == []


def test_repeat_question_is_served_from_cache(fake_llm):
    assistant.answer("How do I make cold brew at home?")
    r = assistant.answer("How can I make cold brew at home?")
    assert r["cache_hit"] and len(fake_llm) == 1 and r["input_tokens"] == 0


def test_medical_answers_are_never_cached(fake_llm):
    assistant.answer("Is it okay to drink coffee during pregnancy?")
    r = assistant.answer("Is it okay to drink coffee during pregnancy?")
    assert not r["cache_hit"] and len(fake_llm) == 2


def test_all_flags_off_sends_whole_kb_to_big_model(fake_llm):
    off = {"router": False, "retrieval": False, "model_routing": False, "cache": False}
    r = assistant.answer("Who won the IPL?", off)
    assert r["route"] == "kb" and len(r["kb_ids"]) == 18
    assert r["model"] == assistant._config["models"]["big"]


def test_cache_drops_oldest_when_full():
    import numpy as np
    from brewbuddy.cache import SemanticCache
    c = SemanticCache(threshold=0.99, max_entries=2)
    for i in range(3):
        v = np.zeros(3); v[i] = 1.0
        c.put(v, {"answer": str(i)})
    assert len(c.vectors) == 2 and c.get(np.array([1.0, 0, 0]))[0] is None


def test_medical_always_gets_caffeine_and_decaf_facts(fake_llm):
    r = assistant.answer("Is it okay to drink coffee during pregnancy?")
    assert {"kb-003", "kb-005", "kb-010"} <= set(r["kb_ids"]) and len(r["kb_ids"]) == 4
    assert "food, not medicine" in fake_llm[0]["system"]
