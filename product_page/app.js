// Renders a product page from products/<slug>.json and the offer banner from config/offers.json.
// All product text is inserted with textContent (never innerHTML), so JSON content can't inject HTML.
// Motion lives in effects.js and the 3D bottle in bottle.js; without them the page is still complete.
import { buildBottle } from "./bottle.js";
import { initBuyBar, initEffects } from "./effects.js";
import {
  activeOffer, averageRating, discountPercent, formatINR,
  parseNowOverride, parseSlug, ratingBreakdown, todayIn, validateProduct,
} from "./logic.js";

// Used only if a product JSON has no "theme" (it's optional).
const DEFAULT_THEME = { accent: "#d9a86c", label: "#f3e6cf", label_ink: "#2a160c", liquid: "#2a140a", label_text: "COLD BREW" };

/** Create an element with optional class, text and attributes. */
function el(tag, { cls, text, attrs } = {}) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  for (const [k, v] of Object.entries(attrs ?? {})) node.setAttribute(k, v);
  return node;
}

async function fetchJSON(path) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status}).`);
  try { return await res.json(); }
  catch { throw new Error(`${path} is not valid JSON.`); }
}

/** Replace the page with a clear, readable error instead of a half-broken page. */
function showError(title, problems) {
  const main = document.getElementById("main");
  main.replaceChildren();
  const box = el("div", { cls: "error-box", attrs: { role: "alert" } });
  box.append(el("h1", { text: title }));
  const list = el("ul");
  problems.forEach((p) => list.append(el("li", { text: p })));
  box.append(list);
  main.append(box);
  main.setAttribute("aria-busy", "false");
  document.title = "Product unavailable · Daily Brew";
  console.error(title, problems);
}

function stars(rating) {
  // Full stars round DOWN (4.5 -> 4 stars) so the picture never looks better than the number.
  const full = Math.floor(rating);
  return el("span", { cls: "stars", text: "★".repeat(full) + "☆".repeat(5 - full),
    attrs: { role: "img", "aria-label": `Rated ${rating} out of 5` } });
}

function section(id, eyebrow, title, cls = "") {
  const s = el("section", { cls: `block ${cls}`, attrs: { "aria-labelledby": id } });
  const head = el("header", { cls: "block-head reveal" });
  if (eyebrow) head.append(el("p", { cls: "eyebrow", text: eyebrow }));
  head.append(el("h2", { text: title, attrs: { id } }));
  s.append(head);
  return s;
}

function priceBlock(p, cls) {
  const row = el("p", { cls });
  row.append(el("span", { cls: "price", text: formatINR(p.price) }));
  const pct = discountPercent(p.price, p.mrp);
  if (pct > 0) {
    const mrp = el("span", { cls: "mrp" });
    mrp.append(el("span", { cls: "visually-hidden", text: "MRP " }), el("s", { text: formatINR(p.mrp) }));
    row.append(mrp, el("span", { cls: "discount", text: `${pct}% off` }));
  }
  return row;
}

/** Floating ice cubes and beans. Each has its own depth (--d) for parallax. Decorative only. */
function props() {
  const wrap = el("div", { cls: "props", attrs: { "aria-hidden": "true" } });
  // [kind, x%, y%, depth, rotation, scale]. Kept to the edges and the upper (bottle) area
  // so they never sit on top of the product name, price or button.
  const items = [
    ["ice", 6, 14, 1.0, -12, 1.0], ["ice", 80, 8, 0.6, 18, 0.8], ["ice", 84, 34, 1.3, -8, 1.1],
    ["ice", 3, 40, 0.5, 24, 0.75], ["bean", 22, 5, 0.9, 40, 1], ["bean", 72, 24, 0.5, -30, 0.9],
    ["bean", 12, 30, 1.4, 65, 1.05], ["bean", 93, 20, 0.7, 10, 0.8],
  ];
  for (const [kind, x, y, d, r, s] of items) {
    const n = el("span", { cls: `prop ${kind}` });
    n.style.cssText = `--x:${x}%;--y:${y}%;--d:${d};--r:${r}deg;--s:${s}`;
    wrap.append(n);
  }
  return wrap;
}

function renderHero(p, theme) {
  const hero = el("section", { cls: "hero", attrs: { "aria-labelledby": "product-title" } });
  hero.append(el("div", { cls: "hero-glow", attrs: { "aria-hidden": "true" } }), props());

  const visual = el("div", { cls: "hero-visual", attrs: { role: "img", "aria-label": p.image.alt } });
  visual.append(buildBottle(theme, theme.label_text));

  const copy = el("div", { cls: "hero-copy" });
  copy.append(el("p", { cls: "eyebrow", text: `Daily Brew · ${p.size}` }));
  copy.append(el("h1", { text: p.name, attrs: { id: "product-title" } }));
  copy.append(el("p", { cls: "tagline", text: p.tagline }));
  const avg = averageRating(p.reviews);
  const rating = el("a", { cls: "rating-link", attrs: { href: "#reviews-title" } });
  rating.append(stars(avg), el("span", { text: ` ${avg} · ${p.reviews.length} reviews` }));
  copy.append(rating, priceBlock(p, "price-row"), el("p", { cls: "tax-note", text: "Inclusive of all taxes" }));
  copy.append(el("button", { cls: "buy", text: "Add to cart", attrs: { type: "button", id: "hero-buy" } }));

  hero.append(visual, copy);
  return hero;
}

/** Scroll-driven brew timeline. Under reduced motion it's simply a readable list. */
function renderStory(p, theme) {
  const story = p.brew_story;
  const hours = story[story.length - 1].hour;
  const s = el("section", { cls: "story", attrs: { "aria-labelledby": "story-title" } });
  const sticky = el("div", { cls: "story-sticky" });

  const head = el("header", { cls: "story-head" });
  head.append(el("p", { cls: "eyebrow", text: "Scroll to brew" }), el("h2", { text: `The ${hours}-hour brew`, attrs: { id: "story-title" } }));
  const clock = el("p", { cls: "clock", attrs: { "aria-hidden": "true" } });
  clock.append(el("span", { text: "00", attrs: { "data-clock": "" } }), el("small", { text: "h" }));
  const bar = el("div", { cls: "story-bar", attrs: { "aria-hidden": "true" } });

  const visual = el("div", { cls: "story-visual" });
  visual.append(buildBottle(theme, theme.label_text));

  const list = el("ol", { cls: "story-steps" });
  story.forEach((step, i) => {
    const li = el("li", { attrs: { "data-step": i } });
    li.append(el("span", { cls: "step-hour", text: `${step.hour}h` }), el("h3", { text: step.title }), el("p", { text: step.text }));
    list.append(li);
  });
  list.firstChild.classList.add("active");

  sticky.append(head, clock, bar, visual, list);
  s.append(sticky);
  return s;
}

function renderBenefits(p) {
  const s = section("benefits-title", "Why you'll love it", "Made slow. Tastes effortless.");
  const list = el("ul", { cls: "benefits" });
  p.benefits.forEach((b, i) => {
    const li = el("li", { cls: "card tilt reveal" });
    li.style.setProperty("--i", i);
    li.append(el("span", { cls: "card-num", text: String(i + 1).padStart(2, "0"), attrs: { "aria-hidden": "true" } }),
      el("h3", { text: b.title }), el("p", { text: b.text }));
    list.append(li);
  });
  s.append(list);
  return s;
}

function renderIngredients(p) {
  const n = p.ingredients.length;
  const s = section("ingredients-title", "Ingredients", `Just ${n} ingredient${n === 1 ? "" : "s"}.`, "ingredients");
  const list = el("ul", { cls: "ingredient-list" });
  p.ingredients.forEach((t, i) => {
    const li = el("li", { cls: "reveal", text: t });
    li.style.setProperty("--i", i);
    list.append(li);
  });
  s.append(list);
  return s;
}

function renderServe(p) {
  const s = section("serve-title", "Ritual", "How to serve");
  const list = el("ol", { cls: "serve" });
  p.how_to_serve.forEach((t, i) => {
    const li = el("li", { cls: "card reveal" });
    li.style.setProperty("--i", i);
    li.append(el("span", { cls: "card-num", text: String(i + 1).padStart(2, "0"), attrs: { "aria-hidden": "true" } }), el("p", { text: t }));
    list.append(li);
  });
  s.append(list);
  return s;
}

function renderFaqs(p) {
  const s = section("faq-title", "Good to know", "FAQs");
  const wrap = el("div", { cls: "faqs reveal" });
  p.faqs.forEach((f) => {
    // <details> is keyboard- and screen-reader-accessible with no JS.
    const d = el("details", { cls: "faq" });
    d.append(el("summary", { text: f.q }), el("p", { text: f.a }));
    wrap.append(d);
  });
  s.append(wrap);
  return s;
}

function renderReviews(p) {
  const s = section("reviews-title", "Reviews", "Loved by early risers");
  const avg = averageRating(p.reviews);

  const summary = el("div", { cls: "review-summary card reveal" });
  const score = el("p", { cls: "score" });
  score.append(el("span", { cls: "score-num", text: String(avg) }), stars(avg),
    el("span", { cls: "score-note", text: `Based on ${p.reviews.length} reviews` }));
  const bars = el("ul", { cls: "breakdown", attrs: { "aria-label": "Rating breakdown" } });
  for (const { stars: st, count } of ratingBreakdown(p.reviews)) {
    const li = el("li");
    const track = el("span", { cls: "track", attrs: { "aria-hidden": "true" } });
    const fill = el("span", { cls: "fill" });
    fill.style.width = `${(count / p.reviews.length) * 100}%`;
    track.append(fill);
    li.append(el("span", { text: `${st}★` }), track, el("span", { cls: "count", text: `${count}` }));
    li.setAttribute("aria-label", `${st} stars: ${count} review${count === 1 ? "" : "s"}`);
    bars.append(li);
  }
  summary.append(score, bars);

  const list = el("ul", { cls: "reviews", attrs: { tabindex: "0", "aria-label": "Customer reviews, scroll sideways" } });
  [...p.reviews].sort((a, b) => b.date.localeCompare(a.date)).forEach((r) => {
    const li = el("li", { cls: "review card" });
    li.append(stars(r.rating), el("p", { cls: "review-text", text: `“${r.text}”` }));
    const who = el("p", { cls: "review-meta" });
    who.append(el("strong", { text: r.name }), el("span", { text: r.city ? ` · ${r.city}` : "" }));
    who.append(el("br"), el("time", { text: r.date, attrs: { datetime: r.date } }));
    if (r.verified) who.append(el("span", { cls: "verified", text: " · Verified buyer" }));
    li.append(who);
    list.append(li);
  });
  s.append(summary, list);
  return s;
}

function renderBuyBar(p) {
  const bar = el("div", { cls: "buy-bar", attrs: { role: "region", "aria-label": "Quick buy" } });
  bar.inert = true;
  const info = el("div", { cls: "buy-bar-info" });
  info.append(el("img", { attrs: { src: p.image.src, alt: "", width: "44", height: "44" } }));
  const txt = el("div");
  txt.append(el("p", { cls: "buy-bar-name", text: `${p.name.replace(/^Daily Brew /, "")} · ${p.size}` }), priceBlock(p, "price-row small"));
  info.append(txt);
  bar.append(info, el("button", { cls: "buy", text: "Add to cart", attrs: { type: "button" } }));
  return bar;
}

function applyTheme(theme) {
  const root = document.documentElement.style;
  root.setProperty("--accent", theme.accent);
  root.setProperty("--label", theme.label);
  root.setProperty("--liquid", theme.liquid);
}

function renderBanner(offer) {
  const banner = document.getElementById("offer-banner");
  if (!offer) { banner.hidden = true; return; }
  banner.replaceChildren();
  const msg = el("p", { cls: "offer-msg" });
  msg.append(el("strong", { text: offer.message }));
  if (offer.detail) msg.append(el("span", { cls: "offer-detail", text: ` ${offer.detail}` }));
  banner.append(msg);
  if (offer.code) {
    const btn = el("button", { cls: "offer-code", attrs: { type: "button", "aria-label": `Copy code ${offer.code}` } });
    btn.append(el("span", { text: offer.code }), el("span", { cls: "copy-hint", text: "Copy" }));
    btn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(offer.code); btn.lastChild.textContent = "Copied ✓"; }
      catch { btn.lastChild.textContent = "Use at checkout"; }
      setTimeout(() => { btn.lastChild.textContent = "Copy"; }, 2000);
    });
    banner.append(btn);
  }
  banner.hidden = false;
}

/** The banner must never break the page: any problem just hides it. */
async function loadBanner(slug) {
  try {
    const cfg = await fetchJSON("config/offers.json");
    const today = parseNowOverride(location.search) ?? todayIn(cfg.timezone);
    renderBanner(activeOffer(cfg.offers, slug, today));
  } catch (e) {
    console.warn("Offer banner hidden:", e.message);
    renderBanner(null);
  }
}

async function main() {
  const slug = parseSlug(location.search);
  if (slug === null) return showError("Product not found", ["The product link is invalid."]);

  let product;
  try { product = await fetchJSON(`products/${slug}.json`); }
  catch (e) { return showError("Product not found", [e.message]); }

  const problems = validateProduct(product);
  if (problems.length) return showError(`Product data error in products/${slug}.json`, problems);

  const theme = product.theme ?? DEFAULT_THEME;
  applyTheme(theme);
  document.title = `${product.name} (${product.size}) · Daily Brew`;
  const main = document.getElementById("main");
  const sections = [renderHero(product, theme)];
  if (product.brew_story) sections.push(renderStory(product, theme));
  sections.push(renderBenefits(product), renderIngredients(product), renderServe(product),
    renderFaqs(product), renderReviews(product));
  const bar = renderBuyBar(product);
  main.replaceChildren(...sections);
  document.body.append(bar);
  main.setAttribute("aria-busy", "false");

  initBuyBar(document.getElementById("hero-buy"), bar);
  initEffects(main, product);
  loadBanner(slug);
}

main();
