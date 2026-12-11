// Run: cd product_page && npm test   (or: node --test)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  activeOffer, averageRating, discountPercent, formatINR, parseNowOverride, parseSlug,
  isIsoDate, ratingBreakdown, todayIn, validateProduct, validOffer,
} from "../logic.js";

const load = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url)));
const offers = load("config/offers.json").offers;

test("every product JSON file passes validation", () => {
  for (const f of readdirSync(new URL("../products/", import.meta.url))) {
    assert.deepEqual(validateProduct(load(`products/${f}`)), [], f);
  }
});

test("classic product matches the brief: ₹540 / MRP ₹600, 3 benefits, 4 FAQs", () => {
  const p = load("products/classic-cold-brew.json");
  assert.equal(p.price, 540);
  assert.equal(p.mrp, 600);
  assert.equal(p.benefits.length, 3);
  assert.equal(p.faqs.length, 4);
});

test("missing and invalid fields are reported by name", () => {
  const p = load("products/classic-cold-brew.json");
  delete p.faqs;
  p.price = "540";
  const errors = validateProduct(p);
  assert.ok(errors.includes('Missing field "faqs".'));
  assert.ok(errors.some((e) => e.startsWith('Field "price" has an invalid value')));
});

test("image without alt text is rejected", () => {
  const p = load("products/classic-cold-brew.json");
  p.image.alt = "";
  assert.ok(validateProduct(p).some((e) => e.startsWith('Field "image" has an invalid value')));
});

test("price above MRP is rejected", () => {
  const p = { ...load("products/classic-cold-brew.json"), price: 700 };
  assert.match(validateProduct(p).join(), /higher than "mrp"/);
});

test("non-object input does not crash", () => {
  assert.deepEqual(validateProduct(null), ["Product file is not a JSON object."]);
});

test("discount is rounded down, never overstated", () => {
  assert.equal(discountPercent(540, 600), 10);
  assert.equal(discountPercent(600, 660), 9);   // 9.09% -> 9
  assert.equal(discountPercent(600, 600), 0);
});

test("average rating and INR formatting", () => {
  assert.equal(averageRating([{ rating: 5 }, { rating: 4 }, { rating: 5 }]), 4.7);
  assert.equal(formatINR(540), "₹540");
  assert.equal(formatINR(125000), "₹1,25,000");
});

test("BREW15 banner shows on first and last day, hides the day before and after", () => {
  assert.equal(activeOffer(offers, "classic-cold-brew", "2026-11-30"), null);
  assert.equal(activeOffer(offers, "classic-cold-brew", "2026-12-01").id, "brew15-december");
  assert.equal(activeOffer(offers, "classic-cold-brew", "2026-12-31").id, "brew15-december");
  assert.equal(activeOffer(offers, "classic-cold-brew", "2027-01-01"), null);
});

test("product-specific offer only applies to its product", () => {
  assert.equal(activeOffer(offers, "hazelnut-cold-brew", "2027-01-05").id, "hazelnut-b2g1");
  assert.equal(activeOffer(offers, "classic-cold-brew", "2027-01-05"), null);
});

test("'today' is computed in IST, not the visitor's time zone", () => {
  // 2026-12-31 20:00 UTC is already 2027-01-01 01:30 in India.
  const t = new Date("2026-12-31T20:00:00Z");
  assert.equal(todayIn("Asia/Kolkata", t), "2027-01-01");
  assert.equal(todayIn("UTC", t), "2026-12-31");
});

test("URL parameters: ?now override and safe ?product slug", () => {
  assert.equal(parseNowOverride("?now=2027-01-05"), "2027-01-05");
  assert.equal(parseNowOverride("?now=tomorrow"), null);
  assert.equal(parseSlug(""), "classic-cold-brew");
  assert.equal(parseSlug("?product=hazelnut-cold-brew"), "hazelnut-cold-brew");
  assert.equal(parseSlug("?product=../../etc/passwd"), null);
});

test("optional theme/photo: absent is fine, invalid is reported", () => {
  const p = load("products/classic-cold-brew.json");
  const { theme, photo, ...minimal } = p;
  assert.deepEqual(validateProduct(minimal), []);
  assert.ok(validateProduct({ ...p, theme: { ...theme, accent: "gold" } }).some((e) => e.startsWith('Field "theme" has an invalid value')));
  const bad = (ph) => validateProduct({ ...p, photo: { ...photo, ...ph } }).some((e) => e.startsWith('Field "photo" has an invalid value'));
  assert.ok(bad({ src: "https://example.com/x.webp" }), "no hot-linked images");
  assert.ok(bad({ src: "images/../../secret.webp" }), "no path tricks");
  assert.ok(bad({ alt: " " }), "alt text required");
  assert.equal(bad({}), false);
});

test("every product photo exists", () => {
  for (const f of readdirSync(new URL("../products/", import.meta.url))) {
    const p = load(`products/${f}`);
    if (!p.photo) continue;
    for (const src of [p.photo.src]) {
      assert.ok(readFileSync(new URL(`../${src}`, import.meta.url)).length > 1000, `${f}: ${src} missing`);
    }
  }
});

test("rating breakdown", () => {
  assert.deepEqual(ratingBreakdown([{ rating: 5 }, { rating: 5 }, { rating: 4 }]).slice(0, 2),
    [{ stars: 5, count: 2 }, { stars: 4, count: 1 }]);
});

test("offers with malformed or impossible dates are ignored, not compared as strings", () => {
  const base = { id: "x", message: "Sale", products: ["*"] };
  const bad = { ...base, start_date: "2026-12-1", end_date: "2026-12-31" };     // "2026-12-1" > "2026-12-05" as text
  assert.equal(activeOffer([bad], "classic-cold-brew", "2026-12-05"), null);
  assert.equal(validOffer({ ...base, start_date: "2026-02-30", end_date: "2026-03-01" }), false);
  assert.equal(validOffer({ ...base, start_date: "2026-12-31", end_date: "2026-12-01" }), false);
  assert.equal(validOffer({ ...base, start_date: "2026-12-01", end_date: "2026-12-31" }), true);
  assert.equal(isIsoDate("2028-02-29"), true);
  assert.equal(isIsoDate("2027-02-29"), false);
  assert.equal(parseNowOverride("?now=2026-13-01"), null);
});

test("invalid-field errors say what is expected (e.g. missing alt text)", () => {
  const p = JSON.parse(readFileSync(new URL("../products/classic-cold-brew.json", import.meta.url)));
  const errs = validateProduct({ ...p, image: { src: "x.svg", alt: "" } });
  assert.equal(errs.length, 1);
  assert.match(errs[0], /"image".*"alt"/);
});

test("chat answers are shown as plain text, with a cost line", async () => {
  const { cleanAnswer, chatMeta } = await import("../logic.js");
  assert.equal(cleanAnswer("Use **BREW15** at checkout.\n- step one  \n* step two"), "Use BREW15 at checkout.\n• step one\n• step two");
  assert.equal(chatMeta({ route: "kb", model: "openai/gpt-oss-20b", input_tokens: 300, output_tokens: 110,
    cost_inr: 0.0062, latency_s: 0.64, cache_hit: false }), "kb · gpt-oss-20b · 410 tokens · ₹0.0062 · 0.6 s");
  assert.equal(chatMeta({ route: "order_status", model: null, input_tokens: 0, output_tokens: 0,
    cost_inr: 0, latency_s: 0, cache_hit: false }), "order status · no LLM call · ₹0.0000 · 0.0 s");
});

import { pourScene, POUR_ICE } from "../logic.js";

test("pour scene: ice is in before the pour, the glass only fills, ends 1:1 coffee and milk", () => {
  const at = (t) => pourScene(t);
  assert.deepEqual(at(0).ice, Array(POUR_ICE).fill(0));
  assert.ok(at(0.25).ice.every((v) => v === 1), "all ice settled before the bottle tips");
  assert.equal(at(0.25).fill, 0);
  let prev = -1;
  for (let t = 0; t <= 1.0001; t += 0.01) { const f = at(t).fill; assert.ok(f >= prev - 1e-9); prev = f; }
  assert.ok(Math.abs(at(1).fill - 0.94) < 1e-9);
  assert.equal(at(0.6).milk, 0);              // coffee first, then milk
  assert.equal(at(1).tip, 0);                 // bottle stands back up
  assert.equal(at(0.45).coffeeStream, true);
  assert.equal(at(0.45).milkStream, false);
  assert.deepEqual([0, 0.3, 0.7, 0.95].map((t) => at(t).step), [0, 1, 2, 3]);
  assert.deepEqual(at(-5), at(0));            // out-of-range scroll is clamped
});

import { brewScene, beanDrop, BEANS, steepHours, bottleVolume } from "../logic.js";

test("brew scene: beans, then water, then steep, then bottle; values only move forward", () => {
  const at = (t) => brewScene(t);
  assert.equal(beanDrop(0, 0), 0);
  assert.ok(Array.from({ length: BEANS }, (_, i) => beanDrop(0.26, i)).every((v) => v === 1), "all beans in before the water");
  assert.equal(at(0.26).water, 0);
  assert.equal(at(0.46).steep, 0);              // water is in before steeping starts
  assert.equal(at(0.46).water, 1);
  assert.equal(at(0.76).drain, 0);              // fully steeped before it is bottled
  assert.equal(at(0.76).steep, 1);
  for (const k of ["water", "steep", "drain", "cap"]) {
    let prev = -1;
    for (let t = 0; t <= 1.0001; t += 0.01) { const v = at(t)[k]; assert.ok(v >= prev - 1e-9, k); prev = v; }
  }
  assert.equal(at(1).cap, 1);
  assert.deepEqual([0.1, 0.3, 0.6, 0.9].map((t) => at(t).step), [0, 1, 2, 3]);
});

test("steep hours and bottle volume come from the product data", () => {
  assert.equal(steepHours({ highlights: [{ value: "16 h", label: "slow cold steep" }] }), 16);
  assert.equal(steepHours({ highlights: [{ value: "0 g", label: "added sugar" }] }), null);
  assert.equal(steepHours({}), null);
  assert.equal(bottleVolume("200 ml × 6 pack"), "200 ML");
  assert.equal(bottleVolume("6 pack"), "");
});

import { switcherItems, productHref } from "../logic.js";

test("product switcher: only valid entries; links keep ?now=", () => {
  const items = switcherItems({ products: [{ slug: "classic-cold-brew", label: "Classic" }, { slug: "Bad Slug", label: "X" },
    { slug: "x", label: "" }, null] });
  assert.deepEqual(items.map((i) => i.slug), ["classic-cold-brew"]);
  assert.deepEqual(switcherItems(null), []);
  assert.equal(productHref("?product=classic-cold-brew&now=2027-01-05", "hazelnut-cold-brew"), "?product=hazelnut-cold-brew&now=2027-01-05");
  assert.equal(productHref("", "hazelnut-cold-brew"), "?product=hazelnut-cold-brew");
  const index = JSON.parse(readFileSync(new URL("../config/products.json", import.meta.url)));
  for (const { slug } of switcherItems(index)) {
    assert.ok(readFileSync(new URL(`../products/${slug}.json`, import.meta.url)).length > 0, `${slug} listed but missing`);
  }
});

import { contactLinks } from "../logic.js";

test("contact links are validated and built safely; bad or empty ones are left out", () => {
  const links = contactLinks({ email: "me@example.com", linkedin: "https://www.linkedin.com/in/some-one/",
    whatsapp: "+91 98765 43210", github: "someone" });
  assert.deepEqual(links.map((l) => l.href), ["mailto:me@example.com", "https://www.linkedin.com/in/some-one/",
    "https://wa.me/919876543210", "https://github.com/someone"]);
  assert.deepEqual(contactLinks({ email: "not-an-email", linkedin: "javascript:alert(1)", whatsapp: "12", github: "a/b" }), []);
  assert.deepEqual(contactLinks(null), []);
  const cfg = JSON.parse(readFileSync(new URL("../config/contact.json", import.meta.url)));
  assert.equal(contactLinks(cfg).length, Object.values(cfg).filter((v) => typeof v === "string" && v && v !== cfg.name).length,
    "every filled-in contact in config/contact.json is valid");
});

import { apiBase } from "../logic.js";

test("online chat server address: https host only", () => {
  assert.equal(apiBase({ api_base: "https://someone-daily-brew.hf.space/" }), "https://someone-daily-brew.hf.space");
  assert.equal(apiBase({ api_base: "http://insecure.example" }), null);
  assert.equal(apiBase({ api_base: "https://x.example/path" }), null);
  assert.equal(apiBase({ api_base: "" }), null);
  assert.equal(apiBase(null), null);
});
