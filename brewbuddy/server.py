"""Brew Buddy on the product page: serves product_page/ and answers chat questions.

    python brewbuddy/server.py            # http://127.0.0.1:8765/?product=classic-cold-brew

Endpoints:
  GET  /api/health   -> {"ok": true}   (the page shows the chat button only if this answers)
  POST /api/ask      {"question": "..."} -> answer + route, model, tokens, ₹ cost, latency
Everything else is a static file from product_page/. Standard library only, like Part C.
Binds to 127.0.0.1: there is no login or rate limit, so it must not be exposed as-is.
"""
import json
import sys
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

from brewbuddy.cost import cost_inr  # noqa: E402

MAX_QUESTION_CHARS = 500     # a customer question, not an essay; also caps token spend per request
MAX_BODY_BYTES = 4096


def ask(question: str) -> dict:
    """Answer one chat question and add the ₹ cost, ready to send to the page."""
    from brewbuddy import assistant          # imported on first use: loads the embedding model once
    r = assistant.answer(question)
    return {"answer": r["answer"], "route": r["route"], "model": r["model"],
            "input_tokens": r["input_tokens"], "output_tokens": r["output_tokens"],
            "cost_inr": round(cost_inr(r), 5), "latency_s": r["latency_s"], "cache_hit": r["cache_hit"]}


def validate(body: bytes) -> tuple[str | None, str | None]:
    """(question, None) if the request is usable, else (None, error message)."""
    try:
        q = json.loads(body or b"{}").get("question", "")
    except (json.JSONDecodeError, AttributeError):
        return None, "Send JSON like {\"question\": \"...\"}."
    if not isinstance(q, str) or not q.strip():
        return None, "Please type a question."
    if len(q) > MAX_QUESTION_CHARS:
        return None, f"Please keep questions under {MAX_QUESTION_CHARS} characters."
    return q.strip(), None


class Handler(SimpleHTTPRequestHandler):
    """Static files from product_page/ plus the two JSON endpoints."""

    def _json(self, data: dict, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802 (http.server naming)
        if self.path.split("?")[0] == "/api/health":
            return self._json({"ok": True})
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/api/ask":
            return self._json({"error": "Not found"}, HTTPStatus.NOT_FOUND)
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY_BYTES:
            return self._json({"error": "Request too large."}, HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
        question, error = validate(self.rfile.read(length))
        if error:
            return self._json({"error": error}, HTTPStatus.BAD_REQUEST)
        try:
            self._json(ask(question))
        except Exception as e:  # noqa: BLE001 (any provider failure -> friendly message, details in the log)
            self.log_error("ask failed: %r", e)
            self._json({"error": "Brew Buddy is unavailable right now. Please try again in a minute."},
                       HTTPStatus.SERVICE_UNAVAILABLE)


def main(port: int = 8765) -> None:
    load_dotenv(ROOT / ".env")
    handler = partial(Handler, directory=str(ROOT / "product_page"))
    print(f"Brew Buddy + product page: http://127.0.0.1:{port}/?product=classic-cold-brew")
    ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 8765)
