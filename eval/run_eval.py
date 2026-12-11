"""Run baseline and every ablation step on the eval questions, 3 runs each.

    python eval/run_eval.py          # resumable: skips (config, run, question) already in answers.jsonl
    python eval/run_eval.py "+cache (= mine)" "+model routing"   # only these configs, in this order

Writes:
  eval/answers.jsonl     one line per answer: tokens, latency, model, route, retries...
  eval/retrieval.json    retrieval hit rate per mode (free, no LLM)
  eval/cache_check.json  semantic-cache decisions on paraphrase / near-miss pairs (free, no LLM)
Then run eval/judge.py and eval/report.py.

Honesty rules built in:
- Embedding model is loaded BEFORE timing (warm-up), so latency isn't inflated by a one-off load.
- Requests are paced (outside the timed region) to stay under Groq's free-tier tokens/minute,
  and any answer whose call still hit a rate-limit retry is flagged so the report can exclude
  its latency.
- The semantic cache is cleared at the start of every run, so runs 2-3 are not free cache hits.
"""
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
os.chdir(ROOT)                 # baseline.py reads kb/ relative to the cwd
sys.path.insert(0, str(ROOT))

import yaml  # noqa: E402

import baseline  # noqa: E402
from brewbuddy import assistant  # noqa: E402
from brewbuddy.llm import LAST_CALL  # noqa: E402
from brewbuddy.retrieval import embed, get_index, retrieve  # noqa: E402

RUNS = 3
TOKENS_PER_MINUTE = 7000       # Groq free tier is 8,000 TPM per model; keep a margin
BASELINE_MODEL = "openai/gpt-oss-120b"
ANSWERS = ROOT / "eval" / "answers.jsonl"

OFF = {"router": False, "retrieval": False, "model_routing": False, "cache": False}
# Each step adds ONE optimization to the previous one.
CONFIGS = [
    ("baseline", None),
    ("+short prompt", OFF),
    ("+router", {**OFF, "router": True}),
    ("+retrieval", {**OFF, "router": True, "retrieval": True}),
    ("+model routing", {**OFF, "router": True, "retrieval": True, "model_routing": True}),
    ("+cache (= mine)", {"router": True, "retrieval": True, "model_routing": True, "cache": True}),
]


def load_questions() -> list[str]:
    return [q.strip() for q in (ROOT / "eval/questions.txt").read_text(encoding="utf-8").splitlines() if q.strip()]


def done_keys() -> set[tuple]:
    """(config, run, q) already answered, so a crashed or rate-limited run can resume."""
    if not ANSWERS.exists():
        return set()
    rows = [json.loads(line) for line in ANSWERS.read_text(encoding="utf-8").splitlines() if line.strip()]
    return {(r["config"], r["run"], r["q"]) for r in rows}


def ask(config: str, flags: dict | None, question: str) -> dict:
    """Answer one question with the given config; returns the measured record."""
    LAST_CALL.clear()
    if flags is None:
        r = baseline.answer(question)
        r.update(route="baseline", model=BASELINE_MODEL, kb_ids=["all"], cache_hit=False)
    else:
        r = assistant.answer(question, flags)
    llm_called = bool(LAST_CALL) and not r.get("cache_hit")
    r.update(llm_called=llm_called, retries=LAST_CALL.get("retries", 0) if llm_called else 0,
             finish_reason=LAST_CALL.get("finish_reason") if llm_called else None,
             reasoning_tokens=LAST_CALL.get("reasoning_tokens") if llm_called else None)
    if not llm_called:
        r["model"] = None      # no model was paid for (fixed reply or cache hit)
    return r


def pace(record: dict) -> None:
    """Sleep (outside timing) long enough to stay under the tokens/minute limit."""
    if record["llm_called"]:
        time.sleep((record["input_tokens"] + record["output_tokens"]) / TOKENS_PER_MINUTE * 60)


def run_answers(only: list[str] | None = None) -> None:
    """Answer every question for each config (or only the named ones, in the given order)."""
    questions = load_questions()
    configs = CONFIGS if not only else [next(c for c in CONFIGS if c[0] == name) for name in only]
    done = done_keys()
    get_index(); embed(["warm-up"])            # load the embedding model before any timing
    with ANSWERS.open("a", encoding="utf-8") as out:
        for config, flags in configs:
            for run in range(1, RUNS + 1):
                assistant.cache.clear()
                for qi, question in enumerate(questions, start=1):
                    if (config, run, qi) in done:
                        continue
                    r = ask(config, flags, question)
                    r.update(config=config, run=run, q=qi)
                    out.write(json.dumps(r, ensure_ascii=False) + "\n")
                    out.flush()
                    print(f"{config:16} run{run} Q{qi:<2} {r['route']:12} {str(r['model']):22} "
                          f"in={r['input_tokens']:<5} out={r['output_tokens']:<4} {r['latency_s']}s"
                          + (f" retries={r['retries']}" if r["retries"] else "")
                          + (" TRUNCATED" if r["finish_reason"] == "length" else ""), flush=True)
                    pace(r)


def retrieval_hit_rates() -> dict:
    """Correct KB id in top 3, per retrieval mode, on the eval set and the held-out Hinglish set."""
    questions = load_questions()
    gold = yaml.safe_load((ROOT / "eval/gold_kb.yaml").read_text(encoding="utf-8"))
    heldout = yaml.safe_load((ROOT / "eval/heldout_hinglish.yaml").read_text(encoding="utf-8"))
    sets = {"eval (answerable questions)": [(questions[g["q"] - 1], g["ids"]) for g in gold if g["ids"]],
            "held-out Hinglish": [(h["q"], h["ids"]) for h in heldout]}
    out = {}
    for name, items in sets.items():
        out[name] = {}
        for mode in ("bm25", "embedding", "hybrid"):
            hits = [bool({e.id for e in retrieve(q, mode=mode).entries} & set(ids)) for q, ids in items]
            out[name][mode] = {"hits": sum(hits), "total": len(hits)}
    return out


CACHE_PAIRS = [  # (cached question, new question, should the cache hit?)
    ("How long does the cold brew last after opening?", "After opening, how long does cold brew last?", True),
    ("How do I make cold brew at home?", "How can I make cold brew at home?", True),
    ("What is the price of the Hazelnut Cold Brew pack?", "What's the price of the hazelnut cold brew pack?", True),
    ("What water temperature should I use for a French press?", "Which water temperature is right for a French press?", True),
    ("How long does the cold brew last after opening?", "How long does unopened cold brew last?", False),
    ("What is the price of the Hazelnut Cold Brew pack?", "What is the price of the Classic Cold Brew pack?", False),
    ("How much caffeine is in the cold brew?", "How much caffeine is in the decaf beans?", False),
    ("Can I pay cash on delivery for a subscription?", "Can I pay cash on delivery for a normal order?", False),
]


def cache_check() -> dict:
    """Would the cache (at its configured threshold) hit on each pair? Uses the same vectors as retrieval."""
    threshold = assistant.cache.threshold
    rows = []
    for cached, new, should_hit in CACHE_PAIRS:
        sim = float(retrieve(cached).query_vector @ retrieve(new).query_vector)
        rows.append({"cached": cached, "new": new, "should_hit": should_hit,
                     "cosine": round(sim, 3), "hit": sim >= threshold})
    return {"threshold": threshold, "pairs": rows}


if __name__ == "__main__":
    (ROOT / "eval/retrieval.json").write_text(json.dumps(retrieval_hit_rates(), indent=2), encoding="utf-8")
    (ROOT / "eval/cache_check.json").write_text(json.dumps(cache_check(), indent=2, ensure_ascii=False), encoding="utf-8")
    print("retrieval + cache checks written")
    run_answers(sys.argv[1:])
    print("done")
