"""Hybrid retrieval over the KB: BM25 (keywords) + embeddings (meaning), fused with RRF.

Why both:
- BM25 is exact on product words ("BREW15", "French press", "hazelnut").
- A multilingual embedding model understands paraphrases and Hinglish
  ("kitne din chalega" ~ "how long does it last"), which BM25 cannot.
- Reciprocal Rank Fusion combines the two rankings without having to put
  BM25 scores and cosine similarities on the same scale.

Vectors live in a plain numpy matrix: with ~20 entries a brute-force dot
product takes microseconds, so a vector database would add setup and nothing else.
"""
import glob
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np
import yaml
from rank_bm25 import BM25Okapi

from brewbuddy.markets import apply_kb_overrides, current_market

ROOT = Path(__file__).resolve().parent.parent
KB_DIR = ROOT / "kb"
CONFIG_PATH = ROOT / "config" / "brewbuddy.yaml"
EMBED_CACHE_DIR = ROOT / ".cache" / "fastembed"

STOPWORDS = {
    "a", "an", "the", "is", "are", "am", "i", "my", "me", "you", "your", "it", "of",
    "to", "in", "on", "for", "and", "or", "do", "does", "can", "how", "what", "with",
    "be", "this", "that", "at", "by", "from", "our", "we", "should", "much", "many",
    # common Hinglish fillers
    "kya", "hai", "ka", "ki", "ke", "ko", "aur", "se", "mein", "me",
}


@dataclass
class KBEntry:
    id: str
    topic: str
    text: str


def load_config() -> dict:
    """Read config/brewbuddy.yaml."""
    return yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8"))


def load_kb() -> list[KBEntry]:
    """Load every kb/*.yaml file (each holds a one-item list), then apply the current market's KB overrides
    (none for India, the default)."""
    entries = []
    for path in sorted(glob.glob(str(KB_DIR / "*.yaml"))):
        for item in yaml.safe_load(Path(path).read_text(encoding="utf-8")):
            entries.append(KBEntry(item["id"], item["topic"], item["text"]))
    return apply_kb_overrides(entries, current_market()["kb"].get("overrides") or {})


def tokenize(text: str) -> list[str]:
    """Lowercase word tokens without stopwords, for BM25."""
    return [t for t in re.findall(r"\w+", text.lower()) if t not in STOPWORDS]


@lru_cache(maxsize=1)
def _hinglish_glossary() -> dict[str, str]:
    """Romanized-Hindi word -> English words (config/hinglish.yaml); empty for markets without Hinglish."""
    path = current_market().get("hinglish_glossary")
    return yaml.safe_load((ROOT / path).read_text(encoding="utf-8")) if path else {}


def expand_query(question: str) -> str:
    """Append English meanings of known Hinglish words to the question.

    "cold brew kitne din chalega?" -> "... how many days last". The original
    words are kept, so English questions are unchanged.
    """
    glossary = _hinglish_glossary()
    extra = [glossary[w] for w in re.findall(r"\w+", question.lower()) if w in glossary]
    return f"{question} {' '.join(extra)}" if extra else question


@lru_cache(maxsize=1)
def _embedder():
    """Load the embedding model once (downloads on first use into .cache/)."""
    from fastembed import TextEmbedding
    return TextEmbedding(load_config()["embedding_model"], cache_dir=str(EMBED_CACHE_DIR))


def embed(texts: list[str]) -> np.ndarray:
    """Embed texts and L2-normalize, so a dot product equals cosine similarity."""
    vecs = np.array(list(_embedder().embed(texts)), dtype=np.float32)
    return vecs / np.linalg.norm(vecs, axis=1, keepdims=True)


@dataclass
class Index:
    entries: list[KBEntry]
    bm25: BM25Okapi
    vectors: np.ndarray  # shape (n_entries, dim), normalized


@lru_cache(maxsize=1)
def get_index() -> Index:
    """Build the BM25 and vector index over the KB once per process."""
    entries = load_kb()
    docs = [f"{e.topic} {e.text}" for e in entries]
    return Index(entries, BM25Okapi([tokenize(d) for d in docs]), embed(docs))


@dataclass
class Retrieved:
    entries: list[KBEntry]   # top-k after fusion, best first
    best_cosine: float       # similarity of the closest entry by meaning (0..1-ish)
    query_vector: np.ndarray  # reused by the semantic cache


def rrf_fuse(rankings: list[list[int]], k: int) -> list[int]:
    """Reciprocal Rank Fusion: score(d) = sum over rankings of 1 / (k + rank)."""
    scores: dict[int, float] = {}
    for ranking in rankings:
        for rank, doc in enumerate(ranking, start=1):
            scores[doc] = scores.get(doc, 0.0) + 1.0 / (k + rank)
    return sorted(scores, key=lambda d: scores[d], reverse=True)


def retrieve(question: str, mode: str = "hybrid", top_k: int | None = None) -> Retrieved:
    """Return the top-k KB entries for a question.

    mode: "hybrid" (default), "bm25" or "embedding"; the single modes exist
    so the eval can show what each half contributes.
    """
    cfg = load_config()["retrieval"]
    top_k = top_k or cfg["top_k"]
    index = get_index()

    query = expand_query(question)
    q_vec = embed([query])[0]
    cosines = index.vectors @ q_vec
    by_embedding = list(np.argsort(-cosines))
    bm25_scores = index.bm25.get_scores(tokenize(query))
    by_bm25 = list(np.argsort(-bm25_scores))

    if mode == "bm25":
        order = by_bm25
    elif mode == "embedding":
        order = by_embedding
    else:
        order = rrf_fuse([by_bm25, by_embedding], cfg["rrf_k"])

    top = [index.entries[i] for i in order[:top_k]]
    return Retrieved(top, float(cosines.max()), q_vec)


def entry_by_id(kb_id: str) -> KBEntry:
    """Look up a KB entry by id (e.g. to force kb-003 for medical questions)."""
    return next(e for e in get_index().entries if e.id == kb_id)
