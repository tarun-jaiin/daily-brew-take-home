# AI Notes

I built this with Claude Code. The full session (keys redacted) is in [ai-logs/claude-code-session.md](ai-logs/claude-code-session.md). Below are real mistakes it made, how each was caught, and one decision I made against its suggestion.

## Mistakes the AI made and how I caught them

### 1. The semantic cache would have served a wrong answer
**What happened:** The AI set the cache threshold to 0.92 (cosine similarity) and said it was safe. The pair "How long does the cold brew last **after opening**?" vs "How long does **unopened** cold brew last?" scores 0.936, so the second question would have got the first one's answer: the wrong shelf life.
**How it was caught:** I asked for the cache to be tested on purpose-made pairs: paraphrases that *should* hit and near-misses that *must not* (`eval/cache_check.json`). That check scored 7/8 at 0.92. The threshold is now 0.95 (8/8), and the reason is written next to the setting in `config/brewbuddy.yaml`.
**Lesson:** A threshold "that sounds right" isn't evidence. The near-miss cases are the ones that hurt customers.

### 2. The "375 px mobile check" wasn't checking 375 px
**What happened:** The AI's first "375 px" screenshots used `--window-size=375,...`, but headless Chrome quietly clamps windows to at least 500 px. The screenshots showed overflow that wasn't real, and the AI almost "fixed" a bug that didn't exist. A check built that way also can't catch real overflow.
**How it was caught:** By measuring the page's actual `innerWidth` instead of trusting the flag. The check was rewritten (`product_page/tests/check_mobile.mjs`) to set a true 375 px viewport through the Chrome DevTools Protocol and compare `scrollWidth`. Later it caught a *real* bug in the redesign: the 3-review strip stretched the page to **489 px** on a phone. The fix was `minmax(0, 1fr)` on the page grid.
**Lesson:** Check that a test *can* fail before trusting it when it passes.

### 3. The retry logic retried a limit that couldn't recover
**What happened:** The AI's retry-with-backoff treated every HTTP 429 the same. Gemini's free tier has a **daily** limit (20 requests/day), and once that limit is hit, retrying just waits and fails again. Later the LLM judge also crashed partway through (a Gemini 503) and lost all its progress, because it only saved at the end.
**How it was caught:** The runs hung or died, and the error text said `PerDay` and 503. The fixes: fail fast on daily-quota errors, use a request timeout, retry only temporary errors (429 per-minute, 500/503/504), and save `judgments.csv` after every batch so a rerun resumes where it stopped.
**Lesson:** "Retry on error" needs to know *which* errors are temporary.

Smaller ones, caught the same way (by running things instead of trusting the claim):
- The product name and size were hard-coded in the 3D bottle's label ("COLD BREW · 200 ML"), which breaks the "nothing hard-coded" requirement.
- The README claimed install times and sizes that were never measured.
- The README still said `llama-3.3-70b` and `max_tokens 300` after the code had moved to gpt-oss and 1024.
- The offer-banner test checked the `hidden` *flag*, not what was on screen. A CSS `display: flex` rule overrode `hidden`, so on days with no offer an empty strip still showed, and the test passed anyway. I found it in a 1024 px screenshot. The test now measures the banner's real height; it failed 3 cases before the CSS fix and passes after.
- In an earlier version of the pour hero, the AI named the caption class `.cap`, but the 3D bottle's cap faces are also `.cap`. The caption rule (opacity 0) made the bottle's cap invisible, so only its top disc floated above the bottle. No test failed; I caught it by zooming into a screenshot frame. The captions were renamed `.fcap` (and later removed when the hero was simplified).

## A decision I made against the AI's suggestion

**Answer quality first, cost second.** The AI optimized Brew Buddy for cost. Its prompt said "answer in 1–3 short sentences", and its health rule said only "don't say if it's safe, tell them to see a doctor". That made the numbers look great, but the answers got thin. The pregnancy answer was just "I'm not sure, consult your doctor". The storage answer dropped the 2–6 °C temperature, and a Hinglish question got a reply in Devanagari script.

I told it not to optimize only for money: every customer should get a complete, relevant answer, and the cost table should show whatever that really costs. The changes:
- **Health answers** now give the real caffeine facts and decaf options, say products are "food, not medicine", and end with "please consult your doctor". They still never say "safe" or suggest an amount.
- **Prompt:** asks for complete answers with the specific numbers and conditions, stays on the question, and replies in Hinglish to Hinglish.
- **Knowledge base:** reviewing failed answers exposed an ambiguous entry (kb-016), which I clarified. Both versions were then re-measured from scratch.

**Why:** The brief says "cheaper *without making answers worse*". A cheap answer that doesn't help the customer just moves the cost to the support team.

**Result (from `eval/results.md`):** the cheapest version cost ₹7.69 per 1,000 questions (first commit); the final one costs ₹12.67, still 76% below the baseline's ₹53.47, and it scores 14.7/15 on the judge vs the baseline's 13.3.

### Also: the product page design
After Parts B and C, the AI reviewed the plain product page and recommended targeted fixes: a product image, a sticky buy bar, a rating breakdown. It also warned that "3D" sites often load multi-MB libraries and stutter on phones, and suggested doing any redesign only after the eval.

I decided to go further: a page that people remember. The first version had a real 3D bottle, parallax and a scroll-driven "16-hour brew" story. After seeing it, the client didn't like the scroll-driven story and asked for a landing-style page with an opening animation and real drink photography. A layered parallax version came next. After seeing it, the client sent reference photos of cold brew being poured from a bottle over ice and asked for continuous, cinematic motion with the drink's background removed. The AI proposed a looping "product film" and the client chose it. The first film was a ~14 s loop with ice cubes, sparkles, drifting beans and film grain. The client said it felt slow and not professional. So the final hero is a 6.5 s pour: the bottle tips in one smooth move, a thick glossy stream fills a real (background-removed) glass in about 1.6 s, and it ends on a clean pack shot with one light sweep. There are no particles. The client still wasn't happy and asked for the ice, coffee and milk to be part of a scroll-driven 3D scene. I first built it in CSS 3D (flat planes), which kept the page library-free, but the client rejected that look too. After four rejected versions I stopped guessing and asked for a direction with options: real WebGL 3D (which adds one library, three.js, and our CLAUDE.md says to ask first), real photography, or flat illustration. The client chose WebGL, plus a "how it's made" story. So the final design is a dark studio hero with a real-time 3D bottle and glass, then two pinned scenes that play as you scroll: "The perfect pour" (ice, cold brew, milk) and "How it's made" (beans, cold water, a 16-hour steep counted from the product data, filter and bottle). Every model is built in code, and three.js is vendored and trimmed to the classes used, so there is still no npm dependency or build step. The other sections got scroll parallax, followed by a bento grid, reviews strip and a closing buy band. I kept the assessment as the guardrail. Everything still comes from the product JSON, the date-bound banner and its tests are unchanged, and the page must still pass the 375 px check. It must also turn all motion off for `prefers-reduced-motion`. The photos are licensed (Unsplash License), credited and stored locally. The client's reference images (from other brands' sites) and the Dribbble shot were used only as direction, never copied into the repo.

**Result:** The page code, including the chat, is 35 KB gzipped, plus the lazily loaded three.js bundle (139 KB gzipped) and one WebP photo per product. All 21 tests and the 375 px check pass. Scrolling the whole page with all three 3D scenes running measures 60 fps in headless Chrome on a laptop GPU (1 frame over 33 ms per run). With reduced motion there is no movement at all (step lists beside still 3D frames), and without WebGL the page falls back to text and the pack image. Per-product word, photo and colours from JSON (Classic vs Hazelnut) show the "one template, many products" requirement visually.
