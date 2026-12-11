"""Chat server (brewbuddy/server.py): request checks and the /api/ask round trip, with a fake LLM."""
import json
import threading
import urllib.error
import urllib.request
from functools import partial
from http.server import ThreadingHTTPServer

import pytest

from brewbuddy import assistant, server


@pytest.mark.parametrize("body, ok", [
    (b'{"question": "How long does cold brew last?"}', True),
    (b'{"question": "   "}', False),
    (b"not json", False),
    (json.dumps({"question": "x" * 501}).encode(), False),
    (b'{"question": 42}', False),
])
def test_validate(body, ok):
    q, err = server.validate(body)
    assert (q is not None) == ok and (err is None) == ok


@pytest.fixture
def running(monkeypatch):
    """Serve on a free port with the LLM replaced, so no network or key is needed."""
    monkeypatch.setattr(assistant, "call_llm", lambda model, system, user, max_tokens=None: ("fake answer", 300, 100))
    assistant.cache.clear()
    handler = partial(server.Handler, directory=str(server.ROOT / "product_page"))
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()
    assistant.cache.clear()


def post(base: str, payload: dict) -> tuple[int, dict]:
    req = urllib.request.Request(f"{base}/api/ask", data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.load(e)


def test_ask_returns_answer_and_cost(running):
    status, data = post(running, {"question": "How do I make cold brew at home?"})
    assert status == 200 and data["answer"] == "fake answer"
    assert data["model"] == "openai/gpt-oss-20b" and data["cost_inr"] > 0


def test_order_question_costs_nothing(running):
    status, data = post(running, {"question": "Where is my order?"})
    assert status == 200 and data["model"] is None and data["cost_inr"] == 0


def test_bad_request_and_static_files(running):
    assert post(running, {"question": ""})[0] == 400
    with urllib.request.urlopen(f"{running}/api/health") as r:
        assert json.load(r) == {"ok": True}
    with urllib.request.urlopen(f"{running}/index.html") as r:
        assert b"Daily Brew" in r.read()


def test_rate_limit_and_cors(running, monkeypatch):
    from brewbuddy.ratelimit import RateLimiter
    monkeypatch.setattr(server, "limiter", RateLimiter(per_hour=1, per_day=5, site_per_day=10))
    assert post(running, {"question": "How do I make cold brew at home?"})[0] == 200
    status, data = post(running, {"question": "How do I make cold brew at home?"})
    assert status == 429 and "wait" in data["error"]
    origin = sorted(server.CORS_ORIGINS)[0]
    req = urllib.request.Request(f"{running}/api/health", headers={"Origin": origin})
    with urllib.request.urlopen(req) as r:
        assert r.headers["Access-Control-Allow-Origin"] == origin
    req = urllib.request.Request(f"{running}/api/health", headers={"Origin": "https://evil.example"})
    with urllib.request.urlopen(req) as r:
        assert r.headers["Access-Control-Allow-Origin"] is None
    pre = urllib.request.Request(f"{running}/api/ask", method="OPTIONS", headers={"Origin": origin})
    with urllib.request.urlopen(pre) as r:
        assert r.status == 204 and "POST" in r.headers["Access-Control-Allow-Methods"]
