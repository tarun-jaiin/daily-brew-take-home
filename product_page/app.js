// Renders a product page from products/<slug>.json and the offer banner from config/offers.json.
// All product text is inserted with textContent (never innerHTML), so JSON content can't inject HTML.
// Layout: a dark studio hero with the real-time 3D bottle and glass, "The perfect pour" (a pinned, scroll-driven
// 3D scene), a facts strip, bento benefits, ingredients, "How it's made" (a second 3D scroll scene), serving
// steps, reviews, FAQs and a closing buy band. The 3D (gl.js, WebGL) and all motion (effects.js) are added on
// top: without WebGL or JavaScript motion every step is still there as text, and the hero shows the pack image.
import { initChat } from "./chat.js";
import { initBuyBar, initEffects } from "./effects.js";
import {
  activeOffer, averageRating, bottleVolume, contactLinks, discountPercent, formatINR, parseNowOverride, parseSlug,
  productHref, ratingBreakdown, steepHours, switcherItems, todayIn, validateProduct,
} from "./logic.js";

// Used only if a product JSON has no "theme" (it's optional).
const DEFAULT_THEME = { accent: "#d9a86c", label: "#f3e6cf", label_ink: "#2a160c", liquid: "#2a140a", label_text: "COLD BREW", hero_word: "Cold Brew" };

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

/** Small decorative element with CSS variables (position, depth, delay...). */
function deco(cls, vars) {
  const n = el("span", { cls });
  n.style.cssText = Object.entries(vars).map(([k, v]) => `--${k}:${v}`).join(";");
  return n;
}

/** The giant word, one span per letter so the intro can raise them one after another. */
function heroWord(text) {
  const word = el("p", { cls: "hero-word", attrs: { "aria-hidden": "true" } });
  [...text].forEach((ch, k) => {
    const s = el("span", { text: ch });
    s.style.setProperty("--k", k);
    word.append(s);
  });
  return word;
}

/** Arch-framed drink photo (bento and closing band). Falls back to a warm gradient if there's no photo. */
function archPhoto(p, cls = "arch") {
  const frame = el("div", { cls });
  if (p.photo) {
    frame.append(el("img", { attrs: { src: p.photo.src, alt: p.photo.alt, width: "1100", height: "1650", loading: "lazy", decoding: "async" } }));
  } else {
    frame.classList.add("arch-empty");
  }
  return frame;
}

/** Hero stage: a WebGL canvas (gl.js draws the bottle and a glass of iced cold brew into it). The pack image
 *  underneath is the fallback when WebGL is unavailable, and what screen readers get described. */
function heroStage(p) {
  const wrap = el("div", { cls: "hero-gl", attrs: { role: "img", "aria-label": p.image.alt } });
  wrap.append(el("div", { cls: "hero-glow", attrs: { "aria-hidden": "true" } }),
    el("img", { cls: "hero-fallback", attrs: { src: p.image.src, alt: "", width: "400", height: "400", decoding: "async" } }),
    el("canvas", { cls: "gl", attrs: { "data-world": "hero", "aria-hidden": "true" } }));
  return wrap;
}

/** A pinned scroll story: copy with numbered steps on one side, a 3D canvas on the other. The section is tall;
 *  scrolling through it plays the scene (effects.js maps the scroll position to the world's timeline). */
function renderStory({ cls, id, eyebrow, title, word, steps, world, extra }) {
  const s = el("section", { cls: `story ${cls}`, attrs: { "aria-labelledby": id } });
  const pin = el("div", { cls: "story-pin" });
  pin.append(el("p", { cls: "story-word", text: word, attrs: { "aria-hidden": "true" } }));
  const copy = el("div", { cls: "story-copy" });
  copy.append(el("p", { cls: "eyebrow", text: eyebrow }), el("h2", { text: title, attrs: { id } }));
  const ol = el("ol", { cls: "story-steps" });
  steps.forEach(([name, text], i) => {
    const li = el("li", { cls: "story-step" });
    li.append(el("span", { cls: "story-num", text: String(i + 1).padStart(2, "0"), attrs: { "aria-hidden": "true" } }),
      el("strong", { text: name }), el("p", { text }));
    ol.append(li);
  });
  const bar = el("div", { cls: "story-progress", attrs: { "aria-hidden": "true" } });
  bar.append(el("span"));
  copy.append(ol, bar);
  const stage = el("div", { cls: "story-stage", attrs: { "aria-hidden": "true" } });
  stage.append(el("canvas", { cls: "gl", attrs: { "data-world": world } }));
  if (extra) stage.append(extra);
  pin.append(copy, stage);
  s.append(pin);
  return s;
}

/** "The perfect pour": ice, cold brew, cold milk. Captions come from the product's own serving steps. */
function renderPour(p) {
  if (p.how_to_serve.length < 3) return null;
  return renderStory({ cls: "pour", id: "pour-title", eyebrow: "The perfect pour", title: "Ice. Brew. Milk.", word: "Pour", world: "pour",
    steps: [["Ice", "Fill a glass with ice."], ["Cold brew", p.how_to_serve[1]], ["Cold milk", p.how_to_serve[2]],
      ["Enjoy", p.tagline.split(/(?<=\.)\s/)[0]]] });
}

/** "How it's made": beans, cold water, the steep, the bottle. Every caption is read from the product's own
 *  ingredients, highlights and benefits; the section is left out if the data doesn't say how long it steeps. */
function renderProcess(p) {
  const hours = steepHours(p);
  const coffee = p.ingredients.find((x) => /coffee/i.test(x));
  const water = p.ingredients.find((x) => /water/i.test(x));
  if (!hours || !coffee || !water) return null;
  const steepText = p.benefits.find((b) => /steep/i.test(b.text))?.text ?? `Steeped cold for ${hours} hours.`;
  const extras = p.ingredients.filter((x) => x !== coffee && x !== water);
  const sugar = (p.highlights ?? []).find((h) => /sugar/i.test(h.label));
  const vol = bottleVolume(p.size).toLowerCase();
  const bottled = `Into ${vol ? `${vol} bottles` : "the bottle"}${extras.length ? `, with ${extras.join(", ").toLowerCase()}` : ""}.`
    + (sugar ? ` ${sugar.value} ${sugar.label}.` : "");
  const clock = el("p", { cls: "story-clock" });
  clock.append(el("span", { text: "00" }), el("small", { text: ` / ${hours} h` }));
  const s = renderStory({ cls: "brew", id: "brew-title", eyebrow: "How it's made", title: "Slow, and cold.", word: "Steep", world: "brew",
    steps: [["Beans", coffee], ["Cold water", `${water}, cold.`], [`${hours} hours`, steepText], ["Bottled", bottled]], extra: clock });
  s.dataset.hours = hours;
  return s;
}

function renderHero(p, theme) {
  const hero = el("section", { cls: "hero", attrs: { "aria-labelledby": "product-title" } });
  hero.append(heroWord(theme.hero_word ?? theme.label_text));

  const copy = el("div", { cls: "hero-copy intro-up" });
  copy.append(el("p", { cls: "eyebrow", text: `Daily Brew · ${p.size}` }));
  copy.append(el("h1", { text: p.name, attrs: { id: "product-title" } }));
  copy.append(el("p", { cls: "tagline", text: p.tagline }));
  const avg = averageRating(p.reviews);
  const rating = el("a", { cls: "rating-link", attrs: { href: "#reviews-title" } });
  rating.append(stars(avg), el("span", { text: ` ${avg} · ${p.reviews.length} reviews` }));
  copy.append(rating);

  const side = el("div", { cls: "hero-side intro-up" });
  if (p.highlights) {
    const ul = el("ul", { cls: "highlights", attrs: { "aria-label": "At a glance" } });
    for (const h of p.highlights) {
      const li = el("li", { cls: "highlight" });
      li.append(el("strong", { text: h.value }), el("span", { text: h.label }));
      ul.append(li);
    }
    side.append(ul);
  }
  const buy = el("div", { cls: "hero-buy" });
  buy.append(priceBlock(p, "price-row"), el("p", { cls: "tax-note", text: "Inclusive of all taxes" }),
    el("button", { cls: "buy", text: "Add to cart", attrs: { type: "button", id: "hero-buy" } }));
  side.append(buy);

  hero.append(heroStage(p), copy, side);
  return hero;
}

/** Slanted strip of short facts that scrolls sideways. Decorative repeat of the hero facts and benefits. */
function renderMarquee(p) {
  const words = [...(p.highlights ?? []).map((h) => `${h.value} ${h.label}`), ...p.benefits.map((b) => b.title)];
  const strip = el("div", { cls: "marquee", attrs: { "aria-hidden": "true" } });
  const track = el("div", { cls: "marquee-track" });
  for (let copy = 0; copy < 2; copy++) {           // two copies: the loop moves by exactly one copy
    const run = el("p", { cls: "marquee-run" });
    words.forEach((w) => run.append(el("span", { text: w }), el("span", { cls: "marquee-dot", text: "✦" })));
    track.append(run);
  }
  strip.append(track);
  return strip;
}

/** Bento grid: drink photo tile, one tile per benefit, and a rating tile. */
function renderBento(p) {
  const s = section("benefits-title", "Why you'll love it", "Made slow. Tastes effortless.", "bento-block");
  const grid = el("ul", { cls: "bento" });

  const photo = el("li", { cls: "tile tile-photo reveal" });
  photo.append(archPhoto(p, "tile-img"), el("p", { cls: "tile-caption", text: p.tagline }));
  grid.append(photo);

  p.benefits.forEach((b, i) => {
    const li = el("li", { cls: "tile tilt reveal" });
    li.style.setProperty("--i", i + 1);
    li.append(el("span", { cls: "card-num", text: String(i + 1).padStart(2, "0"), attrs: { "aria-hidden": "true" } }),
      el("h3", { text: b.title }), el("p", { text: b.text }));
    grid.append(li);
  });

  const avg = averageRating(p.reviews);
  const score = el("li", { cls: "tile tile-dark reveal" });
  score.style.setProperty("--i", p.benefits.length + 1);
  const link = el("a", { cls: "tile-score", attrs: { href: "#reviews-title" } });
  link.append(el("span", { cls: "score-num", text: String(avg) }), stars(avg),
    el("span", { cls: "score-note", text: `from ${p.reviews.length} reviews · read them` }));
  score.append(link);
  grid.append(score);

  s.append(grid);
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
  const s = section("serve-title", "Ritual", "How to serve", "serve-block");
  const list = el("ol", { cls: "serve" });
  p.how_to_serve.forEach((t, i) => {
    const li = el("li", { cls: "step reveal" });
    li.style.setProperty("--i", i);
    li.append(el("span", { cls: "step-num", text: String(i + 1).padStart(2, "0"), attrs: { "aria-hidden": "true" } }), el("p", { text: t }));
    list.append(li);
  });
  s.append(list);
  return s;
}

function renderFaqs(p) {
  const s = section("faq-title", "Good to know", "FAQs", "faq-block");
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

function reviewCard(r) {
  const li = el("li", { cls: "review card" });
  li.append(stars(r.rating), el("p", { cls: "review-text", text: `“${r.text}”` }));
  const who = el("p", { cls: "review-meta" });
  who.append(el("strong", { text: r.name }), el("span", { text: r.city ? ` · ${r.city}` : "" }));
  who.append(el("br"), el("time", { text: r.date, attrs: { datetime: r.date } }));
  if (r.verified) who.append(el("span", { cls: "verified", text: " · Verified buyer" }));
  li.append(who);
  return li;
}

function renderReviews(p) {
  const s = section("reviews-title", "Reviews", "Loved by early risers", "reviews-block");
  const avg = averageRating(p.reviews);

  const summary = el("div", { cls: "review-summary reveal" });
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

  // Gliding strip of reviews. The second copy only fills the loop: hidden from screen readers and
  // dropped under reduced motion, where the first copy becomes a normal sideways-scrolling list.
  const sorted = [...p.reviews].sort((a, b) => b.date.localeCompare(a.date));
  const strip = el("div", { cls: "review-strip", attrs: { role: "region", tabindex: "0", "aria-label": "Customer reviews" } });
  const track = el("div", { cls: "review-track" });
  const list = el("ul", { cls: "reviews" });
  const echo = el("ul", { cls: "reviews echo", attrs: { "aria-hidden": "true" } });
  // With only a few reviews one copy is narrower than a wide screen, so repeat cards to at least 6;
  // the repeats are aria-hidden so screen readers hear each review once.
  const n = Math.max(sorted.length, 6);
  for (let i = 0; i < n; i++) {
    const r = sorted[i % sorted.length];
    const card = reviewCard(r);
    if (i >= sorted.length) card.setAttribute("aria-hidden", "true");
    list.append(card);
    echo.append(reviewCard(r));
  }
  track.append(list, echo);
  strip.append(track);
  s.append(summary, strip);
  return s;
}

/** Closing band: photo, price and a second Add to cart. */
function renderCta(p) {
  const s = el("section", { cls: "cta", attrs: { "aria-labelledby": "cta-title" } });
  const text = el("div", { cls: "cta-text reveal" });
  text.append(el("p", { cls: "eyebrow", text: "Ready when you are" }), el("h2", { text: "Ready to brew?", attrs: { id: "cta-title" } }),
    el("p", { cls: "cta-sub", text: `${p.name} · ${p.size}` }), priceBlock(p, "price-row"),
    el("button", { cls: "buy buy-light", text: "Add to cart", attrs: { type: "button" } }));
  const pic = el("div", { cls: "cta-pic reveal" });
  pic.append(archPhoto(p));
  s.append(text, pic);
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

/** Footer: who built this page, with contact links from config/contact.json. Never breaks the page. */
async function loadContact() {
  try {
    const cfg = await fetchJSON("config/contact.json");
    const links = contactLinks(cfg);
    if (!links.length) return;
    const box = el("div", { cls: "contact" });
    box.append(el("p", { cls: "contact-name", text: nonEmpty(cfg.name) ? `Built by ${cfg.name}` : "Built by" }));
    const list = el("ul", { cls: "contact-links", attrs: { "aria-label": "Contact" } });
    for (const l of links) {
      const a = el("a", { text: l.text, attrs: { href: l.href, "aria-label": `${l.label}: ${l.text}` } });
      if (l.href.startsWith("https://")) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
      const li = el("li");
      li.append(a);
      list.append(li);
    }
    box.append(list);
    document.querySelector(".site-footer").prepend(box);
  } catch (e) { console.warn("Contact details hidden:", e.message); }
}

const nonEmpty = (v) => typeof v === "string" && v.trim() !== "";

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

/** Header menu: a switcher between the products in config/products.json, plus links to the support tool and the
 *  results when the page is served by the one-site demo (demo.py). Like the banner, it can never break the page. */
async function loadNav(slug) {
  const nav = document.getElementById("site-nav");
  try {
    const items = switcherItems(await fetchJSON("config/products.json"));
    if (items.length > 1) {
      const group = el("div", { cls: "switcher", attrs: { role: "group", "aria-label": "Choose a product" } });
      for (const it of items) {
        const a = el("a", { text: it.label, attrs: { href: productHref(location.search, it.slug) } });
        if (it.slug === slug) a.setAttribute("aria-current", "page");
        group.append(a);
      }
      nav.append(group);
    }
  } catch (e) { console.warn("Product switcher hidden:", e.message); }
  try {
    const health = await (await fetch("/api/health", { cache: "no-store" })).json();
    if (health.demo) {
      nav.append(el("a", { cls: "nav-link", text: "Support tool", attrs: { href: "/support/" } }),
        el("a", { cls: "nav-link", text: "Results", attrs: { href: "/results/" } }));
    }
  } catch { /* static hosting: no demo links */ }
  nav.hidden = nav.childElementCount === 0;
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

/** Demo store, no checkout: "Add to cart" confirms with a short button state and a toast (announced to screen readers). */
function initAddToCart() {
  const toast = el("div", { cls: "cart-toast", attrs: { role: "status", "aria-live": "polite" } });
  document.body.append(toast);
  let count = 0, timer;
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".buy");
    if (!btn || btn.classList.contains("added")) return;
    count += 1;
    const label = btn.textContent;
    btn.classList.add("added"); btn.textContent = "Added ✓";
    setTimeout(() => { btn.classList.remove("added"); btn.textContent = label; }, 1600);
    toast.textContent = `Added to cart · ${count} ${count === 1 ? "pack" : "packs"}`;
    toast.classList.add("show");
    clearTimeout(timer); timer = setTimeout(() => toast.classList.remove("show"), 2600);
  });
}

async function main() {
  const slug = parseSlug(location.search);
  if (slug === null) return showError("Product not found", ["The product link is invalid."]);

  let product;
  try { product = await fetchJSON(`products/${slug}.json`); }
  catch (e) {
    console.error(e);                     // details for developers; customers get a plain message
    return showError("Product not found", ["We couldn't find this product. Please check the link."]);
  }

  const problems = validateProduct(product);
  if (problems.length) return showError(`Product data error in products/${slug}.json`, problems);

  const theme = product.theme ?? DEFAULT_THEME;
  applyTheme(theme);
  document.title = `${product.name} (${product.size}) · Daily Brew`;
  const main = document.getElementById("main");
  const sections = [renderHero(product, theme), renderPour(product), renderMarquee(product), renderBento(product),
    renderIngredients(product), renderProcess(product), renderServe(product), renderReviews(product), renderFaqs(product),
    renderCta(product)].filter(Boolean);
  const bar = renderBuyBar(product);
  main.replaceChildren(...sections);
  document.body.append(bar);
  main.setAttribute("aria-busy", "false");

  loadContact();
  initBuyBar(document.getElementById("hero-buy"), bar);
  initAddToCart();
  initEffects(main, { theme, volume: bottleVolume(product.size) });
  loadBanner(slug);
  loadNav(slug);
  initChat(product.name);              // only appears when brewbuddy/server.py is running
}

main();
