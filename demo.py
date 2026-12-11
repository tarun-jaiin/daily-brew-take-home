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
        elif line.startswith("_") and line.rstrip().endswith("_") and len(line.strip()) > 2:  # _whole-line note_
            out.append(f'<p class="note"><em>{inline(line.strip()[1:-1])}</em></p>')
            i += 1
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
body {{ margin: 0; font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; color: #1d1510; background: #f5f1ec; -webkit-font-smoothing: antialiased; }}
.top {{ display: flex; flex-wrap: wrap; gap: .4rem .3rem; align-items: center; padding: .85rem 1.5rem; background: linear-gradient(180deg, #2a1c12, #17100b); color: #f6efe7; border-bottom: 3px solid #d9a86c; }}
.top a {{ color: inherit; text-decoration: none; font-weight: 600; padding: .35rem .9rem; border-radius: 999px; opacity: .8; }}
.top a:hover {{ opacity: 1; }} .top a[aria-current] {{ opacity: 1; background: #f6efe7; color: #17100b; }}
.top .logo {{ font-size: 1.15rem; margin-right: auto; opacity: 1; padding-left: 0; display: flex; align-items: center; gap: .55rem; }}
.top .logo::before {{ content: "DB"; display: inline-grid; place-items: center; width: 32px; height: 32px; border-radius: 9px; background: #d9a86c; color: #1a110a; font-size: .78rem; font-weight: 800; }}
main {{ max-width: 1100px; margin: 0 auto; padding: 2rem 1.25rem 4rem; }}
h1 {{ font-size: 2.2rem; letter-spacing: -.025em; line-height: 1.15; margin: .5rem 0 1rem; }}
h2 {{ margin-top: 2.6rem; font-size: 1.35rem; letter-spacing: -.01em; padding-left: .8rem; border-left: 4px solid #d9a86c; }}
h3 {{ margin-top: 1.8rem; }} .note {{ color: #6b5f57; font-size: .9rem; }}
p, li {{ max-width: 78ch; }}
.table {{ overflow-x: auto; background: #fff; border: 1px solid #ece5dd; border-radius: 16px; box-shadow: 0 1px 2px rgba(31,26,23,.05), 0 10px 28px -16px rgba(31,26,23,.22); margin: 1rem 0; }}
table {{ border-collapse: collapse; width: 100%; min-width: 680px; font-size: .9rem; font-variant-numeric: tabular-nums; }}
th, td {{ padding: .65rem .85rem; border-bottom: 1px solid #ece5dd; text-align: left; vertical-align: top; }}
tbody tr:last-child td {{ border-bottom: 0; }} tbody tr:hover {{ background: #fcfaf7; }}
th {{ background: #faf7f3; font-size: .74rem; text-transform: uppercase; letter-spacing: .05em; color: #6b5f57; }}
code {{ background: #f3e9dd; color: #7a3f0e; padding: .08rem .35rem; border-radius: 6px; font-size: .88em; }}
pre {{ background: #1d1510; color: #f4ece2; padding: 1.1rem 1.2rem; border-radius: 14px; overflow-x: auto; }} pre code {{ background: none; color: inherit; padding: 0; }}
blockquote {{ margin: 1rem 0; padding: .8rem 1.1rem; background: #fbefe2; border-left: 4px solid #d9a86c; border-radius: 0 12px 12px 0; }}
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
