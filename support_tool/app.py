"""Internal "Where is my order?" web app. Standard library only (http.server + sqlite3).

    python support_tool/app.py            # then open http://127.0.0.1:8000

Why no framework: 4 JSON endpoints + 1 static page. http.server keeps the tool
dependency-free and every line readable. It binds to 127.0.0.1 only: it's an
internal demo with no login, so it must not be exposed on a network as-is.
"""
import json
import os
import sys
from contextlib import closing
from datetime import date
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import yaml  # noqa: E402

from support_tool import db  # noqa: E402
from support_tool.replies import suggest_reply  # noqa: E402

CONFIG = yaml.safe_load((ROOT / "support_tool/config.yaml").read_text(encoding="utf-8"))
DB_PATH = ROOT / CONFIG["db_path"]
STATIC = {"/": ("index.html", "text/html"), "/app.js": ("app.js", "text/javascript"),
          "/styles.css": ("styles.css", "text/css")}


def today() -> str:
    """Demo 'today': SUPPORT_TODAY env var, else config, else the real date."""
    return os.environ.get("SUPPORT_TODAY") or CONFIG.get("today") or date.today().isoformat()


def tickets_payload(conn) -> list[dict]:
    """Open tickets with latest order, flags and a suggested reply."""
    late_ids = {o["order_id"] for o in db.late_shipments(conn, today(), CONFIG["late_after_days"])}
    multi = {c["phone"]: c["open_tickets"] for c in db.customers_with_multiple_open_tickets(conn)}
    out = []
    for t in db.open_tickets(conn):
        order = t["latest_order"]
        is_late = bool(order) and order["order_id"] in late_ids
        out.append({**t, "late_order": is_late, "customer_open_tickets": multi.get(t["customer_phone"], 1),
                    "suggested_reply": suggest_reply(order, is_late)})
    return out


class Handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: bytes, content_type: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _json(self, data, status: int = HTTPStatus.OK) -> None:
        self._send(status, json.dumps(data, ensure_ascii=False).encode(), "application/json")

    def do_GET(self) -> None:  # noqa: N802 (http.server naming)
        url = urlparse(self.path)
        if url.path in STATIC:
            name, ctype = STATIC[url.path]
            return self._send(HTTPStatus.OK, (ROOT / "support_tool/static" / name).read_bytes(), ctype)
        with closing(db.connect(DB_PATH)) as conn:
            if url.path == "/api/search":
                q = parse_qs(url.query).get("q", [""])[0]
                result = db.search(conn, q)
                if result:
                    late = {o["order_id"] for o in db.late_shipments(conn, today(), CONFIG["late_after_days"])}
                    for o in result["orders"]:
                        o["late"] = o["order_id"] in late
                return self._json(result or {"error": f"No customer found for “{q}”."},
                                  HTTPStatus.OK if result else HTTPStatus.NOT_FOUND)
            if url.path == "/api/tickets":
                return self._json({"today": today(), "tickets": tickets_payload(conn)})
            if url.path == "/api/flags":
                return self._json({"today": today(), "late_after_days": CONFIG["late_after_days"],
                                   "late_shipments": db.late_shipments(conn, today(), CONFIG["late_after_days"]),
                                   "multi_ticket_customers": db.customers_with_multiple_open_tickets(conn)})
        self._json({"error": "not found"}, HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:  # noqa: N802
        parts = urlparse(self.path).path.strip("/").split("/")
        if len(parts) == 4 and parts[:2] == ["api", "tickets"] and parts[3] == "send":
            length = int(self.headers.get("Content-Length", 0))
            reply = (json.loads(self.rfile.read(length) or b"{}").get("reply") or "").strip()
            if not reply:
                return self._json({"error": "Reply is empty."}, HTTPStatus.BAD_REQUEST)
            with closing(db.connect(DB_PATH)) as conn:
                ok = db.send_reply(conn, parts[2], reply)
            return self._json({"ok": ok} if ok else {"error": "Ticket not found or already closed."},
                              HTTPStatus.OK if ok else HTTPStatus.CONFLICT)
        self._json({"error": "not found"}, HTTPStatus.NOT_FOUND)


def main(port: int = 8000) -> None:
    if not DB_PATH.exists():
        db.build(DB_PATH, ROOT / "support_tool/data")
    print(f"Support tool on http://127.0.0.1:{port}  (today = {today()})")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 8000)
