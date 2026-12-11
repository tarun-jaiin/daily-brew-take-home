// Pure functions (no DOM): validation, pricing, offer dates.
// Shared by the page (app.js) and the Node tests (tests/logic.test.js).

/** Required product fields and the check each must pass. */
const PRODUCT_SCHEMA = {
  slug: (v) => typeof v === "string" && /^[a-z0-9-]+$/.test(v),
  name: nonEmptyString,
  size: nonEmptyString,
  tagline: nonEmptyString,
  price: positiveNumber,
  mrp: positiveNumber,
  currency: (v) => v === "INR",
  image: (v) => isObject(v) && nonEmptyString(v.src) && nonEmptyString(v.alt),
  benefits: (v) => listOf(v, (b) => nonEmptyString(b.title) && nonEmptyString(b.text), 3),
  ingredients: (v) => listOf(v, nonEmptyString, 1),
  how_to_serve: (v) => listOf(v, nonEmptyString, 1),
  faqs: (v) => listOf(v, (f) => nonEmptyString(f.q) && nonEmptyString(f.a), 4),
  reviews: (v) => listOf(v, validReview, 1),
};

/** What each field should look like, shown in the error so an editor knows how to fix it. */
const EXPECTED = {
  slug: "lowercase letters, digits and dashes",
  price: "a number above 0", mrp: "a number above 0", currency: '"INR"',
  image: 'an object with non-empty "src" and "alt" (alt text is required for accessibility)',
  benefits: 'at least 3 items, each with "title" and "text"',
  ingredients: "at least 1 non-empty string", how_to_serve: "at least 1 non-empty string",
  faqs: 'at least 4 items, each with "q" and "a"',
  reviews: 'at least 1 item with "name", "rating" (whole number 1-5), "date" (YYYY-MM-DD) and "text"',
  theme: 'hex colours (#rrggbb) for "accent", "label", "label_ink", "liquid", "label_text" (max 12 characters) and optional "hero_word" (max 12)',
  highlights: '1-3 items, each with "value" (max 8 characters) and "label" (max 24)',
  photo: 'an object with "src" (an image in images/, .webp/.jpg/.png) and non-empty "alt"',
};

/** Optional fields: may be absent, but must be valid if present. */
const OPTIONAL_SCHEMA = {
  // Per-product look, so one template renders each product in its own colours.
  theme: (v) => isObject(v) && ["accent", "label", "label_ink", "liquid"].every((k) => isHexColor(v[k]))
    && nonEmptyString(v.label_text) && v.label_text.length <= 12
    && (v.hero_word === undefined || (nonEmptyString(v.hero_word) && v.hero_word.length <= 12)),
  // Up to 3 short facts shown as pills in the hero, e.g. { value: "150 mg", label: "caffeine per bottle" }.
  highlights: (v) => listOf(v, (h) => nonEmptyString(h.value) && h.value.length <= 8
    && nonEmptyString(h.label) && h.label.length <= 24, 1) && v.length <= 3,
  // The served-drink photo (bento and closing band). Local file only: no hot-linking.
  photo: (v) => isObject(v) && isLocalImage(v.src)
    && nonEmptyString(v.alt),
};

function isLocalImage(v) { return typeof v === "string" && /^images\/[a-z0-9-]+\.(webp|jpg|png)$/.test(v); }
function isHexColor(v) { return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v); }
function nonEmptyString(v) { return typeof v === "string" && v.trim() !== ""; }
function positiveNumber(v) { return typeof v === "number" && Number.isFinite(v) && v > 0; }
function isObject(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
function listOf(v, check, min) { return Array.isArray(v) && v.length >= min && v.every((x) => x !== null && check(x)); }
function validReview(r) {
  return nonEmptyString(r.name) && Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5
    && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && nonEmptyString(r.text);
}

function invalid(field) {
  const want = EXPECTED[field] ?? "a non-empty string";
  return `Field "${field}" has an invalid value (expected ${want}).`;
}

/**
 * Check a product object. Returns a list of human-readable problems ([] = valid).
 * Every problem names the field, so a content editor knows exactly what to fix.
 */
export function validateProduct(p) {
  if (!isObject(p)) return ["Product file is not a JSON object."];
  const errors = [];
  for (const [field, check] of Object.entries(PRODUCT_SCHEMA)) {
    if (!(field in p)) errors.push(`Missing field "${field}".`);
    else if (!check(p[field])) errors.push(invalid(field));
  }
  for (const [field, check] of Object.entries(OPTIONAL_SCHEMA)) {
    if (field in p && !check(p[field])) errors.push(invalid(field));
  }
  if (errors.length === 0 && p.price > p.mrp) errors.push(`"price" (${p.price}) is higher than "mrp" (${p.mrp}).`);
  return errors;
}

/** Discount % rounded DOWN, so we never advertise more than the real discount. */
export function discountPercent(price, mrp) {
  return mrp > price ? Math.floor(((mrp - price) / mrp) * 100) : 0;
}

/** Average star rating to 1 decimal, computed from reviews so it can never disagree with them. */
export function averageRating(reviews) {
  const sum = reviews.reduce((s, r) => s + r.rating, 0);
  return Math.round((sum / reviews.length) * 10) / 10;
}

/** ₹540 style price (Indian digit grouping). */
export function formatINR(amount) {
  return "₹" + amount.toLocaleString("en-IN");
}

/** Today's date as YYYY-MM-DD in the given time zone (IST by default), whatever the visitor's own zone. */
export function todayIn(timeZone = "Asia/Kolkata", now = new Date()) {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * The offer to show for a product on a given day (YYYY-MM-DD), or null.
 * Inclusive on both ends. ISO date strings compare correctly as plain strings.
 */
export function activeOffer(offers, slug, today) {
  return offers.find((o) => validOffer(o)
    && o.start_date <= today && today <= o.end_date
    && (o.products.includes("*") || o.products.includes(slug))) ?? null;
}

/** A real calendar date written exactly as YYYY-MM-DD (so string comparison is date comparison). */
export function isIsoDate(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** An offer is used only if its dates are real, in order, and it targets a product list. */
export function validOffer(o) {
  return isObject(o) && isIsoDate(o.start_date) && isIsoDate(o.end_date) && o.start_date <= o.end_date
    && Array.isArray(o.products) && nonEmptyString(o.message);
}

/** Read ?now=YYYY-MM-DD (demo override). Returns null if absent or malformed. */
export function parseNowOverride(search) {
  const v = new URLSearchParams(search).get("now");
  return isIsoDate(v) ? v : null;
}

/** Read ?product=<slug>; only [a-z0-9-] allowed so it can't point outside products/. */
export function parseSlug(search, fallback = "classic-cold-brew") {
  const v = new URLSearchParams(search).get("product");
  if (v === null) return fallback;
  return /^[a-z0-9-]+$/.test(v) ? v : null;
}

/** Count of reviews per star rating, 5 down to 1: [{ stars: 5, count: 2 }, ...]. */
export function ratingBreakdown(reviews) {
  return [5, 4, 3, 2, 1].map((stars) => ({ stars, count: reviews.filter((r) => r.rating === stars).length }));
}

/** Chat answers come back as light Markdown; show them as plain text (bold markers removed, bullets kept). */
export function cleanAnswer(text) {
  return String(text)
    .replace(/\*\*(.+?)\*\*/g, "$1")          // **bold** -> bold
    .replace(/^\s*[*-]\s+/gm, "• ")           // "- item" / "* item" -> "• item"
    .replace(/[ \t]+$/gm, "")                 // trailing spaces Markdown uses for line breaks
    .trim();
}

/** One-line "what did this answer cost" note shown under each chat reply. */
export function chatMeta(r) {
  const who = r.model ? r.model.replace(/^openai\//, "") : "no LLM call";
  const parts = [r.route.replace("_", " "), r.cache_hit ? "cached" : who];
  if (r.model && !r.cache_hit) parts.push(`${r.input_tokens + r.output_tokens} tokens`);
  parts.push(`₹${r.cost_inr.toFixed(4)}`, `${r.latency_s.toFixed(1)} s`);
  return parts.join(" · ");
}

/* ---------- the "perfect pour" scroll scene: one pure timeline, t = scroll progress 0..1 ----------
   Ice drops first, then the bottle tips and pours (1 part cold brew), then cold milk (1 part), then the
   camera settles on the finished latte. Every value is 0..1 (or degrees for orbit) so it's easy to test. */
export const POUR_ICE = 5;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const span = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = (x) => x * x * (3 - 2 * x);

/** Ice cube i (0..POUR_ICE-1): 0 = above the frame, 1 = resting in the glass. Falls with gravity (ease-in). */
export function iceDrop(t, i) {
  const e = span(t, 0.03 + i * 0.035, 0.1 + i * 0.035);
  return e * e;
}

/** Everything the scene needs at progress t. */
export function pourScene(t) {
  t = clamp01(t);
  const tip = smooth(span(t, 0.25, 0.33)) - smooth(span(t, 0.58, 0.66));   // bottle tips in, holds, returns
  const coffee = smooth(span(t, 0.33, 0.57));                                // 1 part cold brew
  const milk = smooth(span(t, 0.66, 0.86));                                  // 1 part cold milk
  return {
    ice: Array.from({ length: POUR_ICE }, (_, i) => iceDrop(t, i)),
    tip,
    coffeeStream: t > 0.31 && t < 0.58,
    milkStream: t > 0.645 && t < 0.86,
    fill: 0.47 * coffee + 0.47 * milk,          // share of the glass height; 1:1 coffee and milk
    milk,                                       // how far the milk has mixed in (colour + clouds)
    coffee,                                     // how much of the bottle has been poured
    orbit: -22 + 44 * smooth(t),                // camera swings around the glass (degrees)
    step: t < 0.24 ? 0 : t < 0.62 ? 1 : t < 0.88 ? 2 : 3,
  };
}

/* ---------- "How it's made" scroll scene (same idea as the pour: one pure timeline, t = 0..1) ----------
   Beans drop into a steeping jar, cold filtered water fills it, it steeps (the jar turns to coffee while
   a dial counts the hours), then it is drained through a paper filter into the bottle and capped. */
export const BEANS = 64;

/** Bean i (0..BEANS-1): 0 = above the jar, 1 = resting on the pile. Falls with gravity, staggered. */
export function beanDrop(t, i) {
  const e = span(t, 0.02 + i * 0.0026, 0.09 + i * 0.0026);
  return e * e;
}

/** Everything the brewing scene needs at progress t. */
export function brewScene(t) {
  t = clamp01(t);
  return {
    water: smooth(span(t, 0.27, 0.44)),         // jar fills with cold water
    waterStream: t > 0.26 && t < 0.44,
    steep: smooth(span(t, 0.47, 0.7)),          // water -> cold brew; the dial counts the hours
    pullBack: smooth(span(t, 0.68, 0.78)),      // camera pulls back to show the jar above the bottle
    drain: smooth(span(t, 0.77, 0.91)),         // jar -> filter -> bottle
    tapStream: t > 0.76 && t < 0.91,
    funnelOff: smooth(span(t, 0.91, 0.95)),
    cap: smooth(span(t, 0.94, 0.995)),
    step: t < 0.25 ? 0 : t < 0.46 ? 1 : t < 0.72 ? 2 : 3,
  };
}

/** Steeping time in whole hours, read from the product's highlights (e.g. "16 h" / "slow cold steep"); null if absent. */
export function steepHours(product) {
  const h = (product.highlights ?? []).find((x) => /steep/i.test(x.label));
  const m = h && /^(\d{1,2})\s*h/i.exec(h.value.trim());
  return m ? Number(m[1]) : null;
}

/** Per-bottle volume from the pack size ("200 ml × 6 pack" -> "200 ML"), for the 3D label; "" if absent. */
export function bottleVolume(size) {
  const m = /(\d+\s*ml)\b/i.exec(size);
  return m ? m[1].replace(/\s+/g, " ").toUpperCase() : "";
}

/** Entries of config/products.json usable in the product switcher: a valid slug and a short label; others are dropped. */
export function switcherItems(index) {
  const list = isObject(index) && Array.isArray(index.products) ? index.products : [];
  return list.filter((x) => isObject(x) && typeof x.slug === "string" && /^[a-z0-9-]+$/.test(x.slug)
    && nonEmptyString(x.label) && x.label.length <= 16);
}

/** Link to another product that keeps the other query parameters (e.g. ?now= for demos). */
export function productHref(search, slug) {
  const q = new URLSearchParams(search);
  q.set("product", slug);
  return `?${q}`;
}

/** Footer contact links from config/contact.json. Each one is checked and built here (never taken as a raw URL),
 *  so a typo can't produce a broken or unsafe link; anything invalid or empty is simply left out. */
export function contactLinks(c) {
  if (!isObject(c)) return [];
  const links = [];
  if (typeof c.email === "string" && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(c.email.trim())) {
    links.push({ label: "Email", href: `mailto:${c.email.trim()}`, text: c.email.trim() });
  }
  if (typeof c.linkedin === "string" && /^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9_-]+\/?$/.test(c.linkedin.trim())) {
    links.push({ label: "LinkedIn", href: c.linkedin.trim(), text: "LinkedIn" });
  }
  const phone = typeof c.whatsapp === "string" ? c.whatsapp.replace(/[\s()+-]/g, "") : "";
  if (/^\d{10,15}$/.test(phone)) links.push({ label: "WhatsApp", href: `https://wa.me/${phone}`, text: "WhatsApp" });
  if (typeof c.github === "string" && /^[A-Za-z0-9-]{1,39}$/.test(c.github.trim())) {
    links.push({ label: "GitHub", href: `https://github.com/${c.github.trim()}`, text: "GitHub" });
  }
  return links;
}

/** The online chat server from config/chat.json ({ "api_base": "https://….hf.space" }): https only, no path,
 *  no trailing slash. Anything else returns null (no chat) rather than calling an unexpected address. */
export function apiBase(cfg) {
  const v = cfg && typeof cfg.api_base === "string" ? cfg.api_base.trim().replace(/\/+$/, "") : "";
  return /^https:\/\/[a-z0-9.-]+$/i.test(v) ? v : null;
}
