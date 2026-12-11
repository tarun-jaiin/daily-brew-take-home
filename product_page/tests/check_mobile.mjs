// Mobile check at a real 375px viewport, using Chrome's DevTools Protocol (no npm packages).
// Why not `chrome --window-size=375`: headless Chrome clamps windows to >=500px wide,
// so that "375px screenshot" is really a cropped 500px layout.
//
// Usage: (serve product_page first: python3 -m http.server 8765 --bind 127.0.0.1)
//   node tests/check_mobile.mjs [baseUrl] [screenshotDir]
// Checks per page: no horizontal overflow, banner shown/hidden as expected,
// product or error rendered. Exits 1 on any failure.
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://127.0.0.1:8765/index.html";
const SHOT_DIR = process.argv[3] ?? null;
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9333;

const CASES = [
  { name: "classic-offer-on", query: "?now=2026-12-15", banner: true, title: "Daily Brew Classic Cold Brew" },
  { name: "classic-day-after-offer", query: "?now=2027-01-01", banner: false, title: "Daily Brew Classic Cold Brew" },
  { name: "hazelnut-b2g1", query: "?product=hazelnut-cold-brew&now=2027-01-05", banner: true, title: "Daily Brew Hazelnut Cold Brew" },
  { name: "classic-not-in-b2g1", query: "?product=classic-cold-brew&now=2027-01-05", banner: false, title: "Daily Brew Classic Cold Brew" },
  { name: "unknown-product", query: "?product=nope", banner: false, title: "Product not found" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page");
      if (page) return new WebSocket(page.webSocketDebuggerUrl);
    } catch { /* Chrome still starting */ }
    await sleep(200);
  }
  throw new Error("Could not connect to Chrome");
}

function cdp(ws) {
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  return (method, params = {}) => new Promise((resolve, reject) => {
    const myId = ++id;
    pending.set(myId, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
    ws.send(JSON.stringify({ id: myId, method, params }));
  });
}

async function evaluate(send, expr) {
  return (await send("Runtime.evaluate", { expression: expr, returnByValue: true })).result.value;
}

const chrome = spawn(CHROME, [
  "--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "cdp-"))}`, "about:blank",
], { stdio: "ignore" });

let failures = 0;
try {
  const ws = await connect();
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  const send = cdp(ws);
  await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });

  for (const c of CASES) {
    await send("Page.navigate", { url: BASE + c.query });
    // Wait until the app has rendered (aria-busy=false) or shown an error, and the banner fetch settled.
    let state = null;
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      state = await evaluate(send, `({
        ready: document.querySelector('main')?.getAttribute('aria-busy') === 'false' || !!document.querySelector('.error-box'),
        innerWidth, scrollWidth: document.documentElement.scrollWidth,
        bannerVisible: document.getElementById('offer-banner').getBoundingClientRect().height > 0,   // what's on screen, not just the hidden flag
        bannerText: document.getElementById('offer-banner').textContent.trim(),
        h1: document.querySelector('h1')?.textContent ?? '',
      })`);
      if (state.ready) break;
    }
    await sleep(300); // banner loads after the product

    state = await evaluate(send, `({ innerWidth, scrollWidth: document.documentElement.scrollWidth,
      bannerVisible: document.getElementById('offer-banner').getBoundingClientRect().height > 0,   // on screen, not just the hidden flag
      bannerText: document.getElementById('offer-banner').textContent.trim(),
      h1: document.querySelector('h1')?.textContent ?? '' })`);

    const problems = [];
    if (state.innerWidth !== 375) problems.push(`viewport is ${state.innerWidth}px, not 375`);
    if (state.scrollWidth > state.innerWidth) problems.push(`horizontal overflow: ${state.scrollWidth}px`);
    if (state.bannerVisible !== c.banner) problems.push(`banner visible=${state.bannerVisible}, expected ${c.banner}`);
    if (state.h1 !== c.title) problems.push(`h1="${state.h1}", expected "${c.title}"`);
    failures += problems.length ? 1 : 0;
    console.log(`${problems.length ? "FAIL" : "ok  "} ${c.name.padEnd(24)} width=${state.innerWidth} scroll=${state.scrollWidth} banner=${state.bannerVisible ? `"${state.bannerText}"` : "hidden"}${problems.length ? "  <- " + problems.join("; ") : ""}`);

    if (SHOT_DIR) {
      const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
      writeFileSync(join(SHOT_DIR, `${c.name}.png`), Buffer.from(data, "base64"));
    }
  }
  ws.close();
} finally {
  chrome.kill();
}
process.exit(failures ? 1 : 0);
