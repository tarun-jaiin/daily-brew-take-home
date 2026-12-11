// "Ask Brew Buddy": a chat panel on the product page, backed by brewbuddy/server.py (/api/ask).
// Shown only when that backend answers /api/health, so the page still works as a static site.
// All text goes in via textContent (answers and questions are untrusted).
import { chatMeta, cleanAnswer } from "./logic.js";

const SUGGESTIONS = [
  "How long does it last after opening?",
  "BREW15 code kaise use karu?",
  "Is it okay to drink during pregnancy?",
  "Where is my order?",
];

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

/** Add the chat button + panel if the Brew Buddy backend is running. */
export async function initChat(productName) {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (!res.ok) return;
  } catch { return; }                       // static hosting: no chat, nothing breaks

  const fab = el("button", "chat-fab");
  fab.type = "button";
  fab.setAttribute("aria-label", "Ask Brew Buddy");
  fab.append(el("span", "chat-fab-text", "Ask Brew Buddy"));
  fab.setAttribute("aria-haspopup", "dialog");

  const panel = el("section", "chat-panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Chat with Brew Buddy");
  panel.hidden = true;

  const head = el("header", "chat-head");
  const title = el("div");
  title.append(el("p", "chat-title", "Brew Buddy"), el("p", "chat-sub", `Questions about ${productName}, brewing, offers or orders`));
  const close = el("button", "chat-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close chat");
  head.append(title, close);

  const log = el("div", "chat-log");
  log.setAttribute("aria-live", "polite");
  log.append(bubble("bot", "Hi! I'm Brew Buddy. Ask me anything about Daily Brew: brewing, storage, caffeine, offers or orders."));

  const chips = el("div", "chat-chips");
  for (const s of SUGGESTIONS) {
    const c = el("button", "chat-chip", s);
    c.type = "button";
    c.addEventListener("click", () => send(s));
    chips.append(c);
  }

  const form = el("form", "chat-form");
  const input = el("input");
  input.type = "text";
  input.maxLength = 500;
  input.placeholder = "Type your question…";
  input.setAttribute("aria-label", "Your question");
  const go = el("button", "chat-send", "Send");
  go.type = "submit";
  form.append(input, go);

  const costToggle = el("label", "chat-cost-toggle");
  const box = el("input");
  box.type = "checkbox";
  box.checked = true;
  box.addEventListener("change", () => panel.classList.toggle("hide-meta", !box.checked));
  costToggle.append(box, " Show cost per answer");

  panel.append(head, log, chips, form, costToggle);
  document.body.append(fab, panel);

  // Phones: once the sticky buy bar is up, the chat lives inside it instead of floating over content.
  const bar = document.querySelector(".buy-bar");
  const barAsk = el("button", "buy-bar-ask", "Ask");
  barAsk.type = "button";
  barAsk.setAttribute("aria-label", "Ask Brew Buddy");
  barAsk.setAttribute("aria-haspopup", "dialog");
  barAsk.addEventListener("click", () => open(barAsk));
  bar?.querySelector(".buy")?.before(barAsk);

  function bubble(who, text, meta) {
    const b = el("div", `chat-msg ${who}`);
    b.append(el("p", "chat-text", text));
    if (meta) b.append(el("p", "chat-meta", meta));
    return b;
  }

  async function send(question) {
    const q = question.trim();
    if (!q) return;
    chips.hidden = true;
    log.append(bubble("me", q));
    const typing = bubble("bot typing", "Brewing an answer…");
    log.append(typing);
    log.scrollTop = log.scrollHeight;
    input.value = "";
    go.disabled = true;
    try {
      const res = await fetch("/api/ask", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q }),
      });
      const data = await res.json();
      typing.replaceWith(res.ok ? bubble("bot", cleanAnswer(data.answer), chatMeta(data)) : bubble("bot error", data.error));
    } catch {
      typing.replaceWith(bubble("bot error", "Can't reach Brew Buddy right now. Please try again."));
    }
    go.disabled = false;
    log.scrollTop = log.scrollHeight;
    input.focus();
  }

  let opener = fab;
  function open(from = fab) { opener = from; panel.hidden = false; document.body.classList.add("chat-open"); input.focus(); }
  function shut() { panel.hidden = true; document.body.classList.remove("chat-open"); opener.focus(); }
  fab.addEventListener("click", () => open(fab));
  close.addEventListener("click", shut);
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") shut(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });
}
