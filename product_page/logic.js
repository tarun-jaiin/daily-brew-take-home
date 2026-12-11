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

/** Optional fields: may be absent, but must be valid if present. */
const OPTIONAL_SCHEMA = {
  // Per-product look, so one template renders each product in its own colours.
  theme: (v) => isObject(v) && ["accent", "label", "label_ink", "liquid"].every((k) => isHexColor(v[k]))
    && nonEmptyString(v.label_text) && v.label_text.length <= 12,
  // The scroll-driven "16-hour brew" timeline. Hours must be in order.
  brew_story: (v) => listOf(v, (s) => Number.isInteger(s.hour) && s.hour >= 0 && s.hour <= 24
    && nonEmptyString(s.title) && nonEmptyString(s.text), 2)
    && v.every((s, i) => i === 0 || s.hour > v[i - 1].hour),
};

function isHexColor(v) { return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v); }
function nonEmptyString(v) { return typeof v === "string" && v.trim() !== ""; }
function positiveNumber(v) { return typeof v === "number" && Number.isFinite(v) && v > 0; }
function isObject(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
function listOf(v, check, min) { return Array.isArray(v) && v.length >= min && v.every((x) => x !== null && check(x)); }
function validReview(r) {
  return nonEmptyString(r.name) && Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5
    && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && nonEmptyString(r.text);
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
    else if (!check(p[field])) errors.push(`Field "${field}" has an invalid value.`);
  }
  for (const [field, check] of Object.entries(OPTIONAL_SCHEMA)) {
    if (field in p && !check(p[field])) errors.push(`Field "${field}" has an invalid value.`);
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
  return offers.find((o) =>
    o.start_date <= today && today <= o.end_date
    && (o.products.includes("*") || o.products.includes(slug))) ?? null;
}

/** Read ?now=YYYY-MM-DD (demo override). Returns null if absent or malformed. */
export function parseNowOverride(search) {
  const v = new URLSearchParams(search).get("now");
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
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

/** Index of the brew-story step reached at a given hour (last step whose hour <= hour). */
export function storyStepAt(story, hour) {
  let index = 0;
  story.forEach((s, i) => { if (s.hour <= hour) index = i; });
  return index;
}

/** Escape text for safe use inside SVG/XML markup. */
export function xmlEscape(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
}
