"""Semantic answer cache: reuse an answer when a new question means the same thing.

Uses the question vector retrieval already computed, so a lookup costs one dot
product and no extra embedding call. In memory only: enough to show the
effect; a real deployment would persist it (e.g. Redis) with a TTL so answers
expire when the KB changes.
"""
from dataclasses import dataclass, field

import numpy as np


@dataclass
class SemanticCache:
    threshold: float
    max_entries: int = 1000          # oldest answer is dropped first, so memory can't grow forever
    vectors: list[np.ndarray] = field(default_factory=list)
    answers: list[dict] = field(default_factory=list)

    def get(self, q_vec: np.ndarray) -> tuple[dict | None, float]:
        """Return (cached_answer, similarity) of the closest question, or (None, best_sim)."""
        if not self.vectors:
            return None, 0.0
        sims = np.stack(self.vectors) @ q_vec
        best = int(np.argmax(sims))
        if sims[best] >= self.threshold:
            return self.answers[best], float(sims[best])
        return None, float(sims[best])

    def put(self, q_vec: np.ndarray, answer: dict) -> None:
        """Store an answer under its question vector."""
        self.vectors.append(q_vec)
        self.answers.append(answer)
        if len(self.vectors) > self.max_entries:
            del self.vectors[0], self.answers[0]

    def clear(self) -> None:
        """Forget everything (the eval clears between runs so later runs aren't all hits)."""
        self.vectors.clear()
        self.answers.clear()
