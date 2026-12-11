"""Semantic cache behaviour (pure numpy, no model needed)."""
import numpy as np

from brewbuddy.cache import SemanticCache


def _unit(v):
    v = np.array(v, dtype=np.float32)
    return v / np.linalg.norm(v)


def test_hit_above_threshold_miss_below():
    c = SemanticCache(threshold=0.9)
    c.put(_unit([1, 0]), {"answer": "A"})
    assert c.get(_unit([1, 0.1]))[0] == {"answer": "A"}   # cos ~0.995
    assert c.get(_unit([1, 1]))[0] is None                # cos ~0.707


def test_empty_and_clear():
    c = SemanticCache(threshold=0.9)
    assert c.get(_unit([1, 0])) == (None, 0.0)
    c.put(_unit([1, 0]), {"answer": "A"})
    c.clear()
    assert c.get(_unit([1, 0]))[0] is None
