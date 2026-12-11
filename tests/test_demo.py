"""One-site demo (demo.py): the store, the support tool under /support/ and the results page on one server."""
import json
import threading
import urllib.request
from functools import partial
from http.server import ThreadingHTTPServer

import pytest

import demo
from support_tool import app as support_app
from support_tool import db


@pytest.fixture
def base(tmp_path, monkeypatch):
    """Serve demo.Handler on a free port, with the support tool on a fresh copy of the demo data."""
    monkeypatch.setattr(support_app, "DB_PATH", tmp_path / "support.db")
    db.build(support_app.DB_PATH, demo.ROOT / "support_tool/data")
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), partial(demo.Handler, directory=str(demo.ROOT / "product_page")))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()


def get(url: str) -> tuple[int, str]:
    with urllib.request.urlopen(url) as r:
        return r.status, r.read().decode("utf-8")


def test_store_chat_support_and_results_on_one_site(base):
    assert "app.js" in get(f"{base}/?product=hazelnut-cold-brew")[1]                    # store page
    assert json.loads(get(f"{base}/api/health")[1]) == {"ok": True, "demo": True}       # chat backend + full menu
    assert "Where is my order?" in get(f"{base}/support/")[1]                            # support tool page
    assert "tickets" in json.loads(get(f"{base}/support/api/tickets")[1])                # its API, mounted
    assert get(f"{base}/support")[1] == get(f"{base}/support/")[1]                      # redirect to the slash
    status, page = get(f"{base}/results/")
    assert status == 200 and "<table>" in page and "Baseline" in page


def test_support_reply_is_sent_through_the_mount(base):
    tickets = json.loads(get(f"{base}/support/api/tickets")[1])["tickets"]
    tid = tickets[0]["ticket_id"]
    req = urllib.request.Request(f"{base}/support/api/tickets/{tid}/send", data=json.dumps({"reply": "On its way!"}).encode(),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as r:
        assert json.load(r) == {"ok": True}
    left = {t["ticket_id"] for t in json.loads(get(f"{base}/support/api/tickets")[1])["tickets"]}
    assert tid not in left


def test_markdown_tables_and_escaping():
    out = demo.markdown_to_html("# T\n\n| A | B |\n|---|---|\n| **1** | <x> |\n\n- `c`\n")
    assert "<h1>T</h1>" in out and "<th>A</th>" in out and "<strong>1</strong>" in out
    assert "&lt;x&gt;" in out and "<x>" not in out and "<li><code>c</code></li>" in out
