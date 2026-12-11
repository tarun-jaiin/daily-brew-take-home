// Run: cd product_page && npm test   (or: node --test)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  activeOffer, averageRating, discountPercent, formatINR, parseNowOverride, parseSlug,
  ratingBreakdown, storyStepAt, todayIn, validateProduct, xmlEscape,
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
  assert.ok(errors.includes('Field "price" has an invalid value.'));
});

test("image without alt text is rejected", () => {
  const p = load("products/classic-cold-brew.json");
  p.image.alt = "";
  assert.ok(validateProduct(p).includes('Field "image" has an invalid value.'));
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

test("optional theme/brew_story: absent is fine, invalid is reported", () => {
  const p = load("products/classic-cold-brew.json");
  const { theme, brew_story, ...minimal } = p;
  assert.deepEqual(validateProduct(minimal), []);
  assert.ok(validateProduct({ ...p, theme: { ...theme, accent: "gold" } }).includes('Field "theme" has an invalid value.'));
  const unordered = [brew_story[1], brew_story[0]];
  assert.ok(validateProduct({ ...p, brew_story: unordered }).includes('Field "brew_story" has an invalid value.'));
});

test("rating breakdown, story step lookup, XML escaping", () => {
  assert.deepEqual(ratingBreakdown([{ rating: 5 }, { rating: 5 }, { rating: 4 }]).slice(0, 2),
    [{ stars: 5, count: 2 }, { stars: 4, count: 1 }]);
  const story = [{ hour: 0 }, { hour: 4 }, { hour: 10 }, { hour: 16 }];
  assert.equal(storyStepAt(story, 0), 0);
  assert.equal(storyStepAt(story, 9), 1);
  assert.equal(storyStepAt(story, 16), 3);
  assert.equal(xmlEscape(`<b>"A&B"</b>`), "&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;");
});
