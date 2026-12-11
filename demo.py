"""The whole take-home as one website, on one local server:

    python demo.py            # http://127.0.0.1:8765/

  /?product=<slug>   the store's product page (Part A): Classic or Hazelnut, picked from the menu,
                     with the "Ask Brew Buddy" chat (Part B; needs GROQ_API_KEY in .env)
  /support/          the "Where is my order?" support tool (Part C)
  /results/          Part B's measured results (eval/results.md, shown as a web page)

It only routes requests to the existing servers (brewbuddy/server.py and support_tool/app.py), which still run
on their own as before. Standard library only.

Locally it listens on 127.0.0.1 only. Online (Hugging Face Spaces, see Dockerfile) HOST=0.0.0.0 and PORT come from
the environment; the chat is then rate-limited per visitor and per day (config/deploy.yaml). The support tool uses
made-up demo data, which is rebuilt from the CSVs whenever the server restarts.
"""
import os
import html
import re
import sys
from functools import partial
from http import HTTPStatus
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

from brewbuddy import server as chat_server  # noqa: E402
from support_tool import app as support_app  # noqa: E402
from support_tool import db  # noqa: E402

RESULTS_MD = ROOT / "eval" / "results.md"
MOUNTS = ("/support", "/results")


def inline(text: str) -> str:
    """Escape text, then apply **bold**, `code` and [links](url)."""
    t = html.escape(text, quote=False)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"`([^`]+)`", r"<code>\1</code>", t)
    return re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", r'<a href="\2" rel="noopener">\1</a>', t)


def markdown_to_html(md: str) -> str:
    """Just enough Markdown for eval/results.md: headings, tables, bullets, code blocks, paragraphs."""
    out, lines, i = [], md.splitlines(), 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("```"):
            j = i + 1
            while j < len(lines) and not lines[j].startswith("```"):
                j += 1
            out.append(f"<pre>{html.escape(chr(10).join(lines[i + 1:j]))}</pre>")
            i = j + 1
        elif line.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(set(c) <= set("-: ") for c in cells):          # skip the |---|---| line
                    rows.append(cells)
                i += 1
            head = "".join(f"<th>{inline(c)}</th>" for c in rows[0])
            body = "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in rows[1:])
            out.append(f'<div class="table"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>')
        elif m := re.match(r"(#{1,3}) (.*)", line):
            out.append(f"<h{len(m[1])}>{inline(m[2])}</h{len(m[1])}>")
            i += 1
        elif line.startswith("- "):
            items = []
            while i < len(lines) and lines[i].startswith("- "):
                items.append(f"<li>{inline(lines[i][2:])}</li>")
                i += 1
            out.append(f"<ul>{''.join(items)}</ul>")
        elif line.strip():
            out.append(f"<p>{inline(line)}</p>")
            i += 1
        else:
            i += 1
    return "\n".join(out)


def results_page() -> str:
    """eval/results.md as a page, with the same top menu as the store."""
    body = markdown_to_html(RESULTS_MD.read_text(encoding="utf-8")) if RESULTS_MD.exists() else \
        "<p>No results yet: run <code>python eval/report.py</code>.</p>"
    return f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Brew Buddy results · Daily Brew</title>
<style>
body {{ margin: 0; font: 15px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1d1510; background: #f7f2ec; }}
.top {{ display: flex; flex-wrap: wrap; gap: .4rem 1.2rem; align-items: center; padding: .9rem 1.25rem; background: #120c08; color: #f4ece2; }}
.top a {{ color: inherit; text-decoration: none; font-weight: 600; }} .top a[aria-current] {{ text-decoration: underline; text-underline-offset: 5px; }}
.top .logo {{ font-size: 1.15rem; margin-right: auto; }}
main {{ max-width: 1100px; margin: 0 auto; padding: 1.5rem 1.25rem 4rem; }}
h1 {{ font-size: 2rem; letter-spacing: -.02em; }} h2 {{ margin-top: 2.2rem; }}
.table {{ overflow-x: auto; background: #fff; border: 1px solid rgba(29,21,16,.1); border-radius: 14px; }}
table {{ border-collapse: collapse; width: 100%; font-size: .9rem; }}
th, td {{ padding: .55rem .7rem; border-bottom: 1px solid rgba(29,21,16,.08); text-align: left; vertical-align: top; }}
th {{ background: #f1e9df; }} code {{ background: #efe6db; padding: .05rem .3rem; border-radius: 5px; }}
pre {{ background: #1d1510; color: #f4ece2; padding: 1rem; border-radius: 12px; overflow-x: auto; }}
</style></head><body>
<nav class="top" aria-label="Demo"><a class="logo" href="/">Daily Brew</a><a href="/?product=classic-cold-brew">Store</a>
<a href="/support/">Support tool</a><a href="/results/" aria-current="page">Results</a></nav>
<main>{body}</main></body></html>"""


class Handler(chat_server.Handler, support_app.Handler):
    """Store + chat (chat_server.Handler) and the support tool (support_app.Handler, mounted at /support/)."""

    def _html(self, text: str) -> None:
        self._send(HTTPStatus.OK, text.encode("utf-8"), "text/html")

    def _redirect(self, to: str) -> None:
        self.send_response(HTTPStatus.MOVED_PERMANENTLY)
        self.send_header("Location", to)
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802 (http.server naming)
        path = self.path.split("?")[0]
        if path in MOUNTS:
            return self._redirect(path + "/")
        if path.startswith("/support/"):
            self.path = self.path[len("/support"):]
            return support_app.Handler.do_GET(self)
        if path == "/results/":
            return self._html(results_page())
        if path == "/api/health":
            return self._json({"ok": True, "demo": True})     # the page shows the full menu only when demo is true
        return chat_server.Handler.do_GET(self)

    def do_POST(self) -> None:  # noqa: N802
        if self.path.startswith("/support/"):
            self.path = self.path[len("/support"):]
            return support_app.Handler.do_POST(self)
        return chat_server.Handler.do_POST(self)


def main(port: int = 8765, host: str = "127.0.0.1") -> None:
    load_dotenv(ROOT / ".env")
    if not support_app.DB_PATH.exists():
        db.build(support_app.DB_PATH, ROOT / "support_tool/data")
    handler = partial(Handler, directory=str(ROOT / "product_page"))
    print(f"Daily Brew demo: http://{host}:{port}/   (store, chat, /support/, /results/)", flush=True)
    ThreadingHTTPServer((host, port), handler).serve_forever()


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("PORT", 8765)),
         os.environ.get("HOST", "127.0.0.1"))
