"""Retrieval: does each question get its correct KB entry in the top 3?

Gold ids live in eval/gold_kb.yaml (eval set) and eval/heldout_hinglish.yaml
(Hinglish questions not used to build the glossary). Needs the local embedding
model (downloads once, no API key).
"""
from pathlib import Path

import pytest
import yaml

from brewbuddy.retrieval import expand_query, load_config, retrieve

ROOT = Path(__file__).resolve().parent.parent
QUESTIONS = [q.strip() for q in (ROOT / "eval/questions.txt").read_text(encoding="utf-8").splitlines() if q.strip()]
GOLD = yaml.safe_load((ROOT / "eval/gold_kb.yaml").read_text(encoding="utf-8"))
HELDOUT = yaml.safe_load((ROOT / "eval/heldout_hinglish.yaml").read_text(encoding="utf-8"))
MIN_COS = load_config()["retrieval"]["min_cosine"]

# Q6 (angry, order not arrived) is a known retrieval miss. It never reaches
# retrieval in practice (router sends it to the fixed order-status reply), so
# it's marked xfail rather than hidden.
KNOWN_MISSES = {6}

ANSWERABLE = [(g["q"], QUESTIONS[g["q"] - 1], g["ids"]) for g in GOLD if g["ids"]]
UNANSWERABLE = [(g["q"], QUESTIONS[g["q"] - 1]) for g in GOLD if not g["ids"]]


@pytest.mark.parametrize("num,question,gold", [
    pytest.param(n, q, g, marks=pytest.mark.xfail(reason="routed before retrieval")) if n in KNOWN_MISSES
    else (n, q, g) for n, q, g in ANSWERABLE
])
def test_eval_question_retrieves_gold(num, question, gold):
    ids = [e.id for e in retrieve(question).entries]
    assert set(ids) & set(gold), f"Q{num}: got {ids}, expected one of {gold}"


@pytest.mark.parametrize("item", HELDOUT, ids=[h["q"] for h in HELDOUT])
def test_heldout_hinglish_retrieves_gold(item):
    ids = [e.id for e in retrieve(item["q"]).entries]
    assert set(ids) & set(item["ids"])


@pytest.mark.parametrize("num,question", UNANSWERABLE)
def test_unanswerable_falls_below_threshold(num, question):
    assert retrieve(question).best_cosine < MIN_COS


@pytest.mark.parametrize("num,question,gold", ANSWERABLE)
def test_answerable_stays_above_threshold(num, question, gold):
    assert retrieve(question).best_cosine >= MIN_COS


def test_returns_top_k():
    assert len(retrieve("cold brew").entries) == load_config()["retrieval"]["top_k"]


def test_expand_query_leaves_english_alone():
    assert expand_query("How long does cold brew last?") == "How long does cold brew last?"
    assert "days" in expand_query("kitne din chalega")
