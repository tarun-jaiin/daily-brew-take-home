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

## A decision I made against the AI's suggestion

**The product page design.** After Parts B and C, the AI reviewed the plain product page and recommended targeted fixes: a product image, a sticky buy bar, a rating breakdown. It also warned that "3D" sites often load multi-MB libraries and stutter on phones, and suggested doing any redesign only after the eval.

I decided to go further: a page that people remember. It has a real 3D bottle, parallax, and a scroll-driven "16-hour brew" story, in a warm, premium style instead of the futuristic one it first proposed. I kept the assessment as the guardrail. Everything still comes from the product JSON, the date-bound banner and its tests are unchanged, and the page must still pass the 375 px check. It must also turn all motion off for `prefers-reduced-motion`.

**Result:** No 3D library and no image downloads: the whole page is 17 KB gzipped. All tests and the 375 px check pass. Per-product colours from JSON (Classic vs Hazelnut) now show the "one template, many products" requirement visually.
