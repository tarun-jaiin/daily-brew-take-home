// Scroll smoothness check: scrolls the whole page at a steady 18 px per frame (~1,080 px/s) in headless Chrome
// and records the time between animation frames. 16.7 ms = 60 fps. Headless Chrome is not a real phone,
// so treat this as a regression guard (did a change add slow frames?), not as a device benchmark.
// The last columns show that the 3D really ran: how many WebGL scenes started, and on which GPU renderer.
// Usage: serve product_page (python3 -m http.server 8765 --bind 127.0.0.1), then node tests/scroll_perf.mjs [url]
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const URL_ = process.argv[2] ?? "http://127.0.0.1:8765/?product=classic-cold-brew";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9334;
const VIEWPORTS = [{ w: 390, h: 844, mobile: true }, { w: 1440, h: 900, mobile: false }];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "perf-"))}`, "about:blank"], { stdio: "ignore" });
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  try { const t = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); const p = t.find((x) => x.type === "page"); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {}
  await sleep(200);
}
if (ws.readyState !== 1) await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });

const SCROLL = `new Promise((done) => {
  document.documentElement.style.scrollBehavior = "auto";
  const max = document.documentElement.scrollHeight - innerHeight, gaps = []; let last = 0, y = 0;
  function frame(now) { if (last) gaps.push(now - last); last = now; y += 18; scrollTo(0, y); if (y < max) requestAnimationFrame(frame); else done(gaps); }
  requestAnimationFrame(frame);
})`;

const GL = `(() => { const c = document.createElement("canvas").getContext("webgl2"); const d = c && c.getExtension("WEBGL_debug_renderer_info");
  return [document.querySelectorAll(".gl-ready").length, d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : "none"]; })()`;
console.log(`| Viewport | Frames | Median | p95 | p99 | Frames > 33 ms | 3D scenes started | WebGL renderer |\n|---|---|---|---|---|---|---|---|`);
for (const v of VIEWPORTS) {
  await send("Emulation.setDeviceMetricsOverride", { width: v.w, height: v.h, deviceScaleFactor: 2, mobile: v.mobile });
  await send("Page.enable");
  await send("Page.navigate", { url: URL_ });
  await sleep(3000);
  const gaps = (await send("Runtime.evaluate", { expression: SCROLL, awaitPromise: true, returnByValue: true })).result.value;
  const [started, gpu] = (await send("Runtime.evaluate", { expression: GL, returnByValue: true })).result.value;
  const s = [...gaps].sort((a, b) => a - b), q = (p) => s[Math.floor(p * (s.length - 1))].toFixed(1);
  console.log(`| ${v.w}×${v.h} @2x | ${gaps.length} | ${q(0.5)} ms | ${q(0.95)} ms | ${q(0.99)} ms | ${gaps.filter((g) => g > 33.4).length} | ${started} of 3 | ${gpu} |`);
}
chrome.kill();
process.exit(0);
