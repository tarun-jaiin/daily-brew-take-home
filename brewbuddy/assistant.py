"""Brew Buddy, optimized: router -> retrieval -> cache -> model routing -> LLM.

Each optimization can be switched off with a flag, so the eval can measure
them one at a time (ablation).
"""
import time

from brewbuddy import prompts
from brewbuddy.cache import SemanticCache
from brewbuddy.llm import call_llm
from brewbuddy.markets import current_market
from brewbuddy.retrieval import entry_by_id, get_index, load_config, retrieve
from brewbuddy.router import choose_model, route

# Cap on output (reasoning + answer). gpt-oss reasons first, so this must leave room
# for that; the eval reports any answer cut off by it (finish_reason "length").
MAX_TOKENS = 1024

ALL_ON = {"router": True, "retrieval": True, "model_routing": True, "cache": True}

_config = load_config()
cache = SemanticCache(threshold=_config["cache"]["threshold"])


def _result(question: str, answer: str, route_name: str, start: float, *, model: str | None = None,
            model_reason: str | None = None, kb_ids: list[str] | None = None,
            tok_in: int = 0, tok_out: int = 0, cache_hit: bool = False,
            best_cosine: float | None = None) -> dict:
    """Build the answer record every path returns."""
    return {"question": question, "answer": answer, "route": route_name,
            "model": model, "model_reason": model_reason, "kb_ids": kb_ids or [],
            "input_tokens": tok_in, "output_tokens": tok_out,
            "latency_s": round(time.time() - start, 2), "cache_hit": cache_hit,
            "best_cosine": None if best_cosine is None else round(best_cosine, 3)}


def _facts_for(route_name: str, retrieved) -> list:
    """KB entries to send. Medical questions always get the safety + caffeine entries,
    plus the best retrieved entry that isn't one of them."""
    entries = list(retrieved.entries) if retrieved else list(get_index().entries)
    if route_name != "medical":
        return entries
    forced = [entry_by_id(i) for i in _config["retrieval"]["medical_kb_ids"]]
    extra = [e for e in entries if e.id not in {f.id for f in forced}]
    return forced + extra[:1] if retrieved else forced + extra


def answer(question: str, flags: dict | None = None) -> dict:
    """Answer one customer question. flags: see ALL_ON (default: everything on)."""
    flags = {**ALL_ON, **(flags or {})}
    start = time.time()

    # 1. Router: fixed replies that need no LLM.
    route_name = route(question) if flags["router"] else "kb"
    if route_name == "order_status":
        reply = prompts.order_status_reply(current_market()["delivery"]["summary"])
        return _result(question, reply, route_name, start, kb_ids=["kb-004"])
    if route_name == "off_topic":
        return _result(question, prompts.OFF_TOPIC_REPLY, route_name, start)

    # 2. Retrieval (local, free). Also gives the question vector for the cache.
    retrieved = retrieve(question) if (flags["retrieval"] or flags["cache"]) else None
    best_cos = retrieved.best_cosine if retrieved else None
    if flags["retrieval"] and route_name == "kb" and best_cos < _config["retrieval"]["min_cosine"]:
        return _result(question, prompts.NOT_SURE_REPLY, "not_sure", start, best_cosine=best_cos)

    # 3. Semantic cache.
    cacheable = flags["cache"] and route_name not in _config["cache"]["never_cache_routes"]
    if cacheable:
        hit, _sim = cache.get(retrieved.query_vector)
        if hit:
            return {**hit, "question": question, "input_tokens": 0, "output_tokens": 0,
                    "latency_s": round(time.time() - start, 2), "cache_hit": True}

    # 4. Model routing.
    size, reason = choose_model(question) if flags["model_routing"] else ("big", "routing off")
    model = _config["models"][size]

    # 5. LLM call with only the selected facts.
    entries = _facts_for(route_name, retrieved if flags["retrieval"] else None)
    system = prompts.SYSTEM_PROMPT.format(facts=prompts.format_facts(entries))
    if route_name == "medical":
        system += prompts.MEDICAL_RULE
    text, tok_in, tok_out = call_llm(model, system, question, max_tokens=MAX_TOKENS)

    result = _result(question, text, route_name, start, model=model, model_reason=reason,
                     kb_ids=[e.id for e in entries], tok_in=tok_in, tok_out=tok_out,
                     best_cosine=best_cos)
    if cacheable:
        cache.put(retrieved.query_vector, result)
    return result
