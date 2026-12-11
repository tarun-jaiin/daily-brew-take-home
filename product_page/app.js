// Renders a product page from products/<slug>.json and the offer banner from config/offers.json.
// All product text is inserted with textContent (never innerHTML), so JSON content can't inject HTML.
// Layout: a looping "product film" hero (3D bottle, then the served drink) with an intro animation, then
// a facts strip, bento benefits, ingredients, serving steps, reviews, FAQs and a closing buy band.
// Motion lives in effects.js and styles.css, the 3D bottle in bottle.js; without them the page is still complete.
import { buildBottle } from "./bottle.js";
import { initChat } from "./chat.js";
import { initBuyBar, initEffects } from "./effects.js";
import {
  activeOffer, averageRating, discountPercent, formatINR,
  parseNowOverride, parseSlug, ratingBreakdown, todayIn, validateProduct,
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

/** Coffee beans drifting down through the whole hero at different depths (far ones small and soft). */
function beanDust() {
  const wrap = el("div", { cls: "dust", attrs: { "aria-hidden": "true" } });
  // [x%, depth 0..1, duration s, start offset s, rotation]
  [[6, .3, 15, 0, 40], [18, .8, 11, 4, -20], [31, .4, 17, 9, 70], [47, .2, 19, 2, 10], [62, .9, 12, 7, -60],
   [74, .5, 14, 11, 30], [86, .7, 13, 1, -45], [94, .3, 18, 6, 80]]
    .forEach(([x, d, t, o, r]) => wrap.append(deco("dust-bean", { x: `${x}%`, d, t: `${t}s`, o: `-${o}s`, r: `${r}deg` })));
  return wrap;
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

/** The served glass, background removed. Two copies of the same cut-out: a pale "empty" one, and the
 *  full-colour one revealed from the bottom up while the pour runs, so the glass visibly fills. The light
 *  sweep, bubbles and sparkles are masked to the glass's own outline, so they only appear on the glass. */
function glass(p) {
  const wrap = el("div", { cls: "glass-wrap" });
  if (!p.photo?.cutout) {                 // no cut-out: show the framed photo instead (still a complete page)
    wrap.classList.add("no-cutout");
    wrap.append(archPhoto(p, "arch glass-arch"));
    return wrap;
  }
  wrap.style.setProperty("--cut", `url("${p.photo.cutout}")`);     // validated local path (logic.js)
  const img = (cls) => el("img", { cls, attrs: { src: p.photo.cutout, alt: "", width: "873", height: "1062", decoding: "async" } });
  const ringHolder = (side) => {               // same orbit twice: cubes behind the glass, cubes in front of it
    const holder = el("div", { cls: `ring-holder ${side}` });
    const ring = el("div", { cls: "ring" });
    [0, 120, 240].forEach((a, k) => ring.append(deco("orbit-ice", { a: `${a}deg`, k })));
    holder.append(ring);
    return holder;
  };
  const fx = el("div", { cls: "glass-fx" });
  fx.append(el("span", { cls: "sheen" }));
  [[34, 0, 3.6], [48, 1.2, 4.2], [60, 2.3, 3.2], [42, 3.1, 4.8], [55, .6, 3.9], [66, 1.8, 4.4]]
    .forEach(([x, o, t]) => fx.append(deco("bubble", { x: `${x}%`, o: `-${o}s`, t: `${t}s` })));
  [[28, 40, 0], [70, 52, 1.1], [38, 66, 2.2], [62, 30, 3.3]]
    .forEach(([x, y, o]) => fx.append(deco("sparkle", { x: `${x}%`, y: `${y}%`, o: `-${o}s` })));
  wrap.append(el("span", { cls: "glass-shadow" }), ringHolder("back"), img("glass glass-empty"), img("glass glass-full"),
    el("span", { cls: "fill-line" }), fx, ringHolder("front"));
  return wrap;
}

/** The hero "film": one stage that loops forever like a product commercial (~14 s):
 *  1. the bottle floats in, tilted and turning;  2. it swings into a pouring pose, ice drops into the glass,
 *  a stream of cold brew pours and the glass fills;  3. pack shot: bottle and full glass together, light
 *  sweeping over the glass, ice orbiting. Then it starts again. All of it is CSS keyframes on one clock. */
function film(p, theme) {
  const f = el("div", { cls: "film", attrs: { role: "img",
    "aria-label": p.photo ? `${p.image.alt}, pouring into a glass: ${p.photo.alt}` : p.image.alt } });
  f.style.setProperty("--pour", theme.liquid);
  f.append(el("div", { cls: "film-glow", attrs: { "aria-hidden": "true" } }));

  const stage = el("div", { cls: "stage", attrs: { "aria-hidden": "true" } });
  const rig = el("div", { cls: "rig" });                  // pivots at the bottle's mouth, so pouring tilts it naturally
  const bp = el("div", { cls: "bottle-pos" });
  bp.append(buildBottle(theme, theme.label_text));
  rig.append(bp);
  const stream = el("div", { cls: "stream" });
  stream.append(el("span", { cls: "stream-core" }));
  const splash = el("div", { cls: "splash" });
  [[-14, 0], [10, 1], [-4, 2], [16, 3], [-18, 4]].forEach(([x, k]) => splash.append(deco("drop", { dx: `${x}px`, k })));
  const iceDrop = el("div", { cls: "ice-drop" });
  [[-22, 0, -14], [6, 1, 22], [20, 2, -6]].forEach(([x, k, r]) => iceDrop.append(deco("drop-ice", { dx: `${x}px`, k, r: `${r}deg` })));
  stage.append(glass(p), iceDrop, stream, splash, rig);

  // Captions + progress bars on the same clock. Text comes from the product JSON.
  const caps = el("ol", { cls: "film-caps", attrs: { "aria-hidden": "true" } });
  const firstSentence = p.tagline.split(/(?<=\.)\s/)[0];
  [["a", "01 · The bottle", p.benefits[0].title], ["b", "02 · The pour", p.how_to_serve[1] ?? p.how_to_serve[0]],
   ["c", "03 · Ready", firstSentence]].forEach(([k, num, text]) => {
    const li = el("li", { cls: `fcap fcap-${k}` });
    li.append(el("span", { cls: "fcap-bar" }), el("span", { cls: "fcap-num", text: num }), el("span", { cls: "fcap-text", text }));
    caps.append(li);
  });
  f.append(stage, caps);
  return f;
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

  hero.append(beanDust(), film(p, theme), copy, side);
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
  const s = section("benefits-title", "Why you'll love it", "Made slow. Tastes effortless.");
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

/** Photo credit in the footer (the Unsplash License doesn't require it, but it's the right thing to do). */
function renderCredit(photo) {
  if (!photo) return;
  const note = el("p", { cls: "credit" });
  note.append(el("span", { text: "Drink photo: " }), el("a", { text: photo.credit, attrs: { href: photo.credit_url, rel: "noopener" } }));
  document.querySelector(".site-footer").append(note);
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
  const sections = [renderHero(product, theme), renderMarquee(product), renderBento(product),
    renderIngredients(product), renderServe(product), renderReviews(product), renderFaqs(product), renderCta(product)];
  const bar = renderBuyBar(product);
  main.replaceChildren(...sections);
  document.body.append(bar);
  main.setAttribute("aria-busy", "false");

  renderCredit(product.photo);
  initBuyBar(document.getElementById("hero-buy"), bar);
  initEffects(main);
  loadBanner(slug);
  initChat(product.name);              // only appears when brewbuddy/server.py is running
}

main();
