# Daily Brew: take-home assignment

## Start here (plain English, 2-minute read)

**Built by Tarun Jain** · [tarunjain.developer@gmail.com](mailto:tarunjain.developer@gmail.com) · [LinkedIn](https://www.linkedin.com/in/tarun-jain005/) · [WhatsApp](https://wa.me/918866389574) · [GitHub](https://github.com/tarun-jaiin)

**What is this?** A take-home task for a tech internship. "Daily Brew" is a made-up coffee brand that sells cold brew online. The task had three parts. Part B was compulsory, and you had to pick A *or* C. I did all three.

**What I built**

| Part | In one sentence | Who it's for |
|---|---|---|
| **B. Brew Buddy** (compulsory) | The brand's AI chat assistant, made **76% cheaper to run** while giving **better answers**. | The business (lower AI bill) and customers (better replies) |
| **C. "Where is my order?" tool** | A support-team screen: find any customer's orders by phone number, order ID or tracking number, see late deliveries, and send a ready-made reply. | The customer support team |
| **A. Product page** | A shop page built from a data file, so a new product needs no new code. It has a date-limited offer banner, works on phones, and has real-time 3D scenes that show how the drink is poured and made. | Shoppers, marketing |

**The main result (Part B), in plain words**

The old assistant pasted the *whole* help guide into every question it sent to the AI, and always used the most expensive AI model. Mine:
1. sends only the 3 most relevant help entries,
2. answers order-status and off-topic messages with a fixed reply, with no AI cost,
3. uses a cheaper AI model for simple questions.

| | Old assistant | Mine |
|---|---|---|
| Cost per 1,000 customer questions | ₹53.47 | **₹12.67** (76% cheaper) |
| Average reply time | 1.12 s | **0.75 s** |
| Good answers out of 15 (checked by an AI judge, 3 runs) | 13.3 | **14.7** |
| Good answers out of 15 (checked by hand) | 13 | **15** |

Every number comes from real, saved test runs. Nothing is estimated. If a number isn't measured yet, it says so (TODO).

**Live product page (no install):** https://tarun-jaiin.github.io/daily-brew-take-home/. Switch Classic / Hazelnut in the top menu and scroll through the 3D scenes. The chat, support tool and results page need the small Python server below, so they only appear when you run it yourself.

### What it looks like (screenshots)

| | |
|---|---|
| **Product page (desktop).** Hazelnut, with the "Buy 2 get 1" offer banner on top. Everything on the page comes from one JSON file.<br><img src="docs/screenshots/store-desktop.webp" alt="Hazelnut product page on desktop with offer banner" width="420"> | **Product page (phone, 375 px).** Classic, with the BREW15 offer banner and its copy button.<br><img src="docs/screenshots/store-mobile.webp" alt="Classic product page on a phone" width="200"> |
| **"The perfect pour" (3D).** As you scroll, the bottle opens and pours over ice, step by step.<br><img src="docs/screenshots/pour-3d.webp" alt="3D pour scene" width="420"> | **"How it's made" (3D).** Beans steep in cold water, then the brew is filtered into the bottle.<br><img src="docs/screenshots/how-its-made.webp" alt="3D how it's made scene" width="420"> |
| **Brew Buddy chat (Part B).** Each reply shows its route, model, tokens, ₹ cost and time. "Where is my order?" costs ₹0 (no AI call); Hinglish gets a Hinglish answer.<br><img src="docs/screenshots/chat.webp" alt="Brew Buddy chat with costs" width="420"> | **Support tool (Part C).** Search by phone, order ID or AWB; open tickets come with a suggested reply to edit and send.<br><img src="docs/screenshots/support-tool.webp" alt="Where is my order support tool" width="420"> |
| **Results page.** The measured table: baseline vs mine, and what each change saved.<br><img src="docs/screenshots/results.webp" alt="Results table" width="420"> | |


**See it yourself (about 5 minutes)**
1. Install Python 3.11+ and get a free key from [Groq](https://console.groq.com) (only the chat needs it).
2. In a terminal, in this folder:
   ```bash
   python3 -m venv .venv && source .venv/bin/activate
   pip install -r requirements.txt
   cp .env.example .env        # then open .env and paste your Groq key
   python demo.py
   ```
3. Open **http://127.0.0.1:8765/**. The top menu has everything:
   - **Classic / Hazelnut**: the two product pages.
   - **Ask Brew Buddy**: the chat. Each reply shows what it cost.
   - **Support tool**: the "Where is my order?" screen.
   - **Results**: all the measured numbers.

**Words used in this README**

| Word | Meaning |
|---|---|
| **LLM / AI model** | The AI that writes the answers (here: OpenAI's open models, run by Groq). |
| **Token** | A small piece of text (about ¾ of a word). AI providers charge per token, so fewer tokens = cheaper. |
| **KB (knowledge base)** | The help guide the assistant answers from (`kb/` folder, one entry per file). |
| **Baseline** | The original, expensive assistant given in the assignment, kept unchanged so we can compare. |
| **Retrieval** | Picking only the few help entries that match the question, instead of sending all of them. |
| **Router** | A simple rule-checker that spots order-status or off-topic messages and replies without calling the AI. |
| **LLM judge** | A *different* AI (Google Gemini) that checks each answer against a written "a good answer must…" list. |
| **₹ / 1,000 questions** | (tokens sent × price + tokens received × price) for 1,000 questions, converted from US$ to ₹. |

**Other files worth opening**
- [AI_NOTES.md](AI_NOTES.md): 3 times the AI got something wrong and how I caught it, plus 1 decision I made against the AI's advice.
- [CLAUDE.md](CLAUDE.md): the rules I gave the AI coding tool (e.g. "never invent numbers", "never commit API keys").
- [ai-logs/](ai-logs/): the full conversation with the AI tool, with keys and email removed.

---

*Everything below is the detailed version for engineers and reviewers.*

> **Numbers policy:** every number in this README comes from a run saved in the repo (`eval/results.md`, `support_tool/benchmark_results.md`). Cells marked **TODO** have not been measured yet and are deliberately left empty.

## Assignment checklist

Every requirement from the brief, where it lives, and how you can check it.

**How we work**

| Brief asks for | Where | Evidence |
|---|---|---|
| CLAUDE.md with structure, conventions, how to run, what not to do | [CLAUDE.md](CLAUDE.md) | 6 hard rules (no keys, no invented numbers, baseline untouched, …) |
| AI session logs | [ai-logs/](ai-logs/) | Both sessions in full (build; then demo video, UI polish, Dubai), API keys and emails redacted |
| 3 AI mistakes caught + 1 decision against the AI | [AI_NOTES.md](AI_NOTES.md) | Each with how it was caught and fixed |
| README: run in < 5 min, results, next week | this file | [Run it](#run-it-in-under-5-minutes), [Results](#results-baseline-vs-mine), [Another week](#what-id-do-with-another-week) |
| Keys out of the repo | `.env.example`, `.gitignore` | `.env` ignored; repo scanned for key patterns before every commit |
| API spend well under ₹200 | [config/pricing.yaml](config/pricing.yaml) | ₹0 actually spent: Groq and Gemini free tiers. The ₹ costs in the tables are what the same tokens would cost at Groq's paid on-demand prices. |

**Part B: Brew Buddy (mandatory)**

| Brief asks for | Where | Evidence |
|---|---|---|
| KB: 5 given entries + 10–15 own | [kb/](kb/) | kb-001..005 verbatim, 13 added (brewing, storage, caffeine, products, offers, orders) |
| Baseline copied, only `call_llm` implemented | [baseline.py](baseline.py) | Prompt, KB loading, output unchanged; real token counts from Groq `usage` |
| 15 questions incl. 2 medical, IPL, angry, 2 Hinglish, unanswerable | [eval/questions.txt](eval/questions.txt) | Plus an order-status question |
| What a good answer contains, per question | [eval/expected.md](eval/expected.md) | MUST and MUST NOT for each |
| At least one way to make it cheaper (bonus: more) | [brewbuddy/](brewbuddy/) | **All four**: retrieval (BM25 + embeddings), model routing, skipping the LLM, semantic cache |
| Results table + cost formula | [Results](#results-baseline-vs-mine) | 3 runs each; every number generated by `eval/report.py` |
| Good answers, scored by hand | `eval/score_by_hand.py` → [eval/judgments.csv](eval/judgments.csv) | Bonus: LLM judge (Gemini, a different model family) on all 3 runs, with judge-vs-human agreement |
| Bonus: Dubai | [Dubai](#bonus-launching-in-dubai-second-market), [config/markets/](config/markets/), [brewbuddy/markets.py](brewbuddy/markets.py) | Implemented, not just described: `ae.yaml` stores only what differs from `in.yaml`; `BREWBUDDY_MARKET=ae` runs Brew Buddy as Dubai; 8 tests |
| Own ideas | | Ablation (each step measured alone), retrieval hit rate on held-out Hinglish, cache-safety check, honest latency (warm-up, retries excluded) |

**Part C: "Where is my order?"**

| Brief asks for | Where | Evidence |
|---|---|---|
| Grow sample data to ~1,000 orders | [generate_orders.py](support_tool/scripts/generate_orders.py) | Brief's 4 orders + 2 tickets kept exactly; 1,000 orders, 60 tickets, fixed seed |
| Search by phone / order ID / AWB, newest first | `/api/search`, [db.py](support_tool/db.py) | Phone normalized (+91, spaces, leading 0); tests |
| Suggested reply per status, editable before send | [replies.py](support_tool/replies.py) | packed / shipped / late / delivered / returned / no order; saved on send |
| Flags: shipped > 7 days and not delivered; > 1 open ticket | `/api/flags` | Boundary tested (exactly 7 days is *not* late) |
| Web page or CLI | `python support_tool/app.py` | Web page, no framework, no new dependencies |
| 1 lakh orders: still fast? which index? (bonus: SQLite) | [1 lakh answer](#if-we-had-1-lakh-orders-would-search-still-be-fast) | SQLite, measured with and without indexes + query plans |

**Part A: product page**

| Brief asks for | Where | Evidence |
|---|---|---|
| Classic Cold Brew: ₹540 / MRP ₹600, 3 benefits, ingredients, how to serve, 4 FAQs, reviews | [products/classic-cold-brew.json](product_page/products/classic-cold-brew.json) | Validated on load; a missing field shows a clear error |
| Content from JSON; 2nd product from 2nd JSON | [products/](product_page/products/) | `?product=hazelnut-cold-brew`: same template, own colours |
| Offer banner from config with start/end dates, hides outside them | [config/offers.json](product_page/config/offers.json) | IST dates, inclusive; `?now=` to demo; tests on both edges |
| Looks good at 375 px | [check_mobile.mjs](product_page/tests/check_mobile.mjs) | Real 375 px viewport in headless Chrome, 5 cases, no overflow |
| Bonus: releasing safely | [Releasing safely](#releasing-safely-on-a-live-store) | Preview, QA list, feature flag, rollback |

---

## Run it in under 5 minutes

Needs Python 3.11+, Node 18+ (for Part A tests only), and a free [Groq](https://console.groq.com) API key.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt          # no PyTorch: embeddings run on ONNX via fastembed
cp .env.example .env                      # then paste your GROQ_API_KEY (and GEMINI_API_KEY for the judge)

python demo.py                            # EVERYTHING ON ONE WEBSITE: http://127.0.0.1:8765/
                                          #   store (Classic / Hazelnut switcher), "Ask Brew Buddy" chat,
                                          #   /support/ (Part C tool), /results/ (Part B numbers)

pytest                                    # router, retrieval, cache, assistant (fake LLM), support tool, demo site. First run downloads the
                                          # embedding model once into .cache/
python baseline.py                        # naive version -> results_baseline.json

# Part B eval (already run; outputs are committed, so these are only needed to reproduce)
python eval/run_eval.py                   # 6 configs x 15 questions x 3 runs -> eval/answers.jsonl
                                          # resumable; paced for Groq's free tier
python eval/judge.py                      # Gemini judge -> eval/judgments.csv (resumable; 20 req/day free)
python eval/report.py                     # -> eval/results.md: the source of every Part B number below

# Part C: support tool
python support_tool/app.py                # http://127.0.0.1:8000
python support_tool/scripts/benchmark.py  # 1 lakh orders -> support_tool/benchmark_results.md

# Try Brew Buddy yourself: product page + "Ask Brew Buddy" chat (needs GROQ_API_KEY)
python brewbuddy/server.py               # http://127.0.0.1:8765/?product=classic-cold-brew

# Part A: product page only (static; the chat button simply doesn't appear)
cd product_page && python3 -m http.server 8765
# open http://localhost:8765/?product=classic-cold-brew
#      http://localhost:8765/?product=hazelnut-cold-brew&now=2027-01-05   (Buy 2 get 1 banner)
#      http://localhost:8765/?now=2027-01-01                                (no banner: offer ended)
npm test                                  # in product_page/: validation, pricing, offer-date tests
node tests/check_mobile.mjs               # real 375px viewport check in headless Chrome (server must be running)
node tests/scroll_perf.mjs                # frame times while scrolling the whole page (server must be running)
```

### How to test everything (about 15 minutes)

**Automatic checks** (no API key or network needed, except the first embedding-model download):

| Command | What it proves |
|---|---|
| `pytest` | Brew Buddy's router, retrieval, cache and answers (with a fake LLM), the chat server, the support tool (search, late flags, replies, data generator) and the one-site demo. |
| `cd product_page && npm test` | Product JSON validation, prices and discounts, offer dates in IST, the product switcher, and both 3D scene timelines. |
| `node tests/check_mobile.mjs` (server running) | Real 375 px viewport: no sideways overflow, and the right offer banner per product and date. |
| `node tests/scroll_perf.mjs` (server running) | Frame times while scrolling the whole page with the 3D running. |

**By hand**, with `python demo.py` running, open http://127.0.0.1:8765/:
1. **Store:** switch Classic ↔ Hazelnut in the top menu. The name, price, label colour on the 3D bottle and the banner change. Scroll through "The perfect pour" and "How it's made" slowly, then quickly.
2. **Offer dates:** add `&now=2027-01-05` to a Hazelnut link (Buy 2 get 1 shows) and `&now=2027-01-01` (no banner).
3. **Chat:** click "Ask Brew Buddy" and ask "how long does cold brew last after opening?", "mera order kahan hai?" and "is it safe in pregnancy?". Each reply shows its route, model, tokens, ₹ cost and time.
4. **Support tool:** open "Support tool" in the menu, search `9876500011` or an order ID, check the late-shipment flags, edit a suggested reply and send it.
5. **Results:** open "Results" in the menu: the cost formula and the baseline-vs-mine table.
6. **Phone size and motion:** Chrome DevTools → device toolbar → 375 px wide (the server only listens on this computer, by design). Then turn on "Reduce motion" in the OS settings and reload: no movement, every step as text, still 3D pictures.
7. **Failure cases:** `?product=nope` (clear "not found" message) and stopping the server mid-chat (friendly error, page keeps working).

---

## Part B: Brew Buddy

### Results (baseline vs mine)

All numbers are copied from [eval/results.md](eval/results.md), generated by `eval/report.py` from the saved answers. Each version answered the 15 questions **3 times** (45 answers); columns are means over all 45.

```
cost per answer (₹)          = (input_tokens × input_price + output_tokens × output_price) / 1,000,000 × USD→INR
cost per 1,000 questions (₹) = mean(cost per answer) × 1,000        (answers with no LLM call cost ₹0)
```
Prices per 1M tokens (Groq, read 2026-12-11, sources in `config/pricing.yaml`): `gpt-oss-120b` $0.33 in / $0.71 out; `gpt-oss-20b` $0.17 in / $0.36 out. USD→INR 92.9139 (RBI reference rate, 27-Nov-2026). Token counts are Groq's `usage` fields; output includes gpt-oss's hidden reasoning tokens (billed as output).

| Version | Avg input tokens | Avg output tokens | Est. cost / 1,000 questions (₹) | Avg latency (s) | p95 latency (s) | Good answers, LLM judge (/15, mean of 3 runs) | Good answers, by hand (/15) |
|---|---|---|---|---|---|---|---|
| Baseline | 1349 | 184 | 53.47 | 1.12 | 1.57 | 13.3 (runs: 13, 14, 13) | 13/15 |
| Mine | 364 | 162 | 12.67 | 0.75 | 1.64 | **14.7** (runs: 15, 14, 15) | **15/15** |

- **76% cheaper** (₹53.47 → ₹12.67 per 1,000 questions), 73% fewer input tokens, faster on average (1.12 s → 0.75 s), **and better answers** (judge: 13.3 → 14.7 out of 15).
- 27% of questions (order status, off-topic, unanswerable) now get a fixed reply with **no LLM call**, and 30 of the 33 LLM answers go to the small `gpt-oss-20b` model.
- **Quality came first, cost second.** Mine sends more tokens than a bare-minimum version would: a longer system prompt with answer-quality rules, and for health questions the caffeine and decaf facts as well as the "consult your doctor" rule. An earlier version was cheaper (₹7.69 per 1,000, in the first commit's `eval/results.md`) but missed things like "food, not medicine" or the storage temperature, so I paid for completeness. See [AI_NOTES.md](AI_NOTES.md).
- **Where each version fails** (judge, all runs): the baseline fails the pregnancy question in all 3 runs (it leaves out "Daily Brew products are food, not medicine") and, in 2 of 3 runs, the angry customer (it promises a refund, which `eval/expected.md` forbids). Mine fails once in 45 answers: in one run of the Hinglish shelf-life question ("cold brew kitne din chalega?") it says "7 days after opening" but leaves out "keep it refrigerated". I didn't tune the prompt to that single test question (that would be fitting the test, not improving the bot), so it stays in the numbers.
- **The judge:** `gemini-3.6-flash` scored every answer of every version against the MUST / MUST NOT lists in `eval/expected.md` (a different model family from the one being judged, so it isn't grading itself). The by-hand column is filled from `eval/score_by_hand.py`, which hides the judge's verdict while you score. By hand, the baseline loses Q3 (no "food, not medicine") and Q6 (promises the angry customer a refund); the judge agreed with the hand score on all 30 hand-scored answers.
- 0 answers cut off at `max_tokens`; 0 rate-limit retries in the baseline and mine rows (answers that hit a retry were re-run, so latency is clean).

### Ablation (each step's effect)

| Step | Runs | Avg input tokens | Avg output tokens | Cost / 1,000 (₹) | Avg latency (s) | LLM calls | Good answers (judge, /15) |
|---|---|---|---|---|---|---|---|
| Baseline | 3 | 1349 | 184 | 53.47 | 1.12 | 100% | 13.3 |
| + my prompt (quality rules) | 3 | 1339 | 178 | 52.78 | 0.98 | 100% | 13.7 |
| + router (no-LLM replies) | 2 | 1084 | 147 | 42.95 | 0.97 | 80% | 15.0 |
| + retrieval (top 3) | 3 | 364 | 131 | 19.81 | 0.42* | 73% | 14.7 |
| + model routing | 3 | 364 | 155 | 12.38 | 0.74 | 73% | 15.0 |
| + cache (= mine) | 3 | 364 | 162 | 12.67 | 0.75 | 73% | 14.7 |

- **Runs:** each step is measured on complete runs of all 15 questions only. Groq's free tier caps `gpt-oss-120b` at 200,000 tokens per day, and the full-knowledge-base steps (baseline, prompt, router) spend ~1,300 input tokens per question on it. That's why `+router` has 2 runs and `+retrieval` was measured over several days.
- **\* `+retrieval` latency** is the mean of only 20 of its 45 answers: the other 25 hit a free-tier rate-limit retry and are excluded so waiting time doesn't count as model time (see `eval/results.md`). Treat that number as rough.
- **Retrieval** is the biggest single saving: input tokens 1084 → 364 and cost ₹42.95 → ₹19.81, because only the 3 relevant KB entries are sent (4 for health questions). Questions whose best match is too weak get the fixed "connecting you to support" reply, so LLM calls drop from 80% to 73%. Judge score 15.0 → 14.7 (one answer in one run; within run-to-run noise on 15 questions).
- **Model routing** then moves simple questions to the small model: ₹19.81 → ₹12.38, at the same quality (15.0).
- **The router** removes 20% of LLM calls (order status and off-topic get fixed replies) and fixes the baseline's worst failure: it can't promise refunds to the angry customer because that question never reaches an LLM.
- **The cache shows no saving here, as expected:** the 15 questions have no near-duplicates and the cache is cleared between runs (the +cache row differs from +model routing only by run-to-run noise). Its *decisions* are tested separately: on 8 paraphrase / near-miss pairs it is right **8/8** at threshold 0.95. At my first threshold (0.92) it was 7/8: "after opening" vs "unopened" scored 0.936 and would have served the wrong shelf life, so I raised it.
- **Retrieval hit rate** (correct KB entry in top 3): hybrid 12/13 on the eval set, **6/6 on held-out Hinglish questions** (BM25 alone: 5/6).

### Try it: Brew Buddy on the product page

Not required by the brief, but it makes Part B something you can use, not just a table. `python brewbuddy/server.py` serves the Part A page with an **"Ask Brew Buddy"** chat (standard library only, like Part C). Each reply shows what it cost:

```
You:         Where is my order?
Brew Buddy:  Sorry your order hasn't reached you yet ... share your order number and I'll hand this over ...
             order status · no LLM call · ₹0.0000 · 0.0 s
```

Order-status, off-topic and unanswerable questions cost ₹0. Simple questions go to the small model, and angry or multi-part ones to the big one. The ₹ figure uses the same formula as the results table (`brewbuddy/cost.py`). Run locally it listens on 127.0.0.1 only, with questions capped at 500 characters.

### Putting the chat online (ready, optional)

The brief doesn't ask for hosting, but the code is ready for it, so the chat can also work on the live GitHub page (and on phones):
- **Where it runs:** a [Hugging Face Space](https://huggingface.co/spaces) builds the `Dockerfile` and runs `python demo.py` (store + chat + support tool + results). The Groq key is stored as a Space *secret*, never in git or the image. **Not deployed yet, on purpose:** Docker Spaces now need a paid PRO plan, and free hosts with 512 MB of memory can't fit the multilingual embedding model (it alone uses nearly all of it). So for this submission the chat runs locally with `python demo.py`.
- **Abuse limits** (`config/deploy.yaml`, enforced in `brewbuddy/ratelimit.py`): 20 questions per visitor per hour, 60 per day, 600 for the whole site per day. That keeps a public demo inside Groq's free tier. Only listed origins (the GitHub page) may call the chat API from another site (CORS).
- **How the page finds it:** `product_page/chat.js` first asks its own server; if there isn't one (GitHub Pages), it uses `api_base` from `product_page/config/chat.json`. Empty means "no online chat", and the page works as before.
- **Deploy:** create a Docker Space, add the `GROQ_API_KEY` secret, run `huggingface-cli login` once, then `deploy/push_to_hf.sh <user>/<space>`.

### How it works

```
question → router ──order status──→ fixed handover reply (no LLM)
                  ──off-topic─────→ fixed polite decline (no LLM)
                  ──medical / kb──→ hybrid retrieval (top 3) ──best match too weak──→ "not sure, connecting you to support" (no LLM)
                                    → semantic cache ──hit──→ cached answer (no LLM)
                                    → model routing (small by default, big if angry / multi-part)
                                    → LLM with 3 KB entries instead of 18
```

### Design decisions and why

| Decision | Why |
|---|---|
| **Groq** for both baseline and mine, same big model (`openai/gpt-oss-120b`); small model `openai/gpt-oss-20b` | Fair comparison: only my changes differ, not the provider. Gemini's free tier allowed 20 requests/day on its big model, too few for 3 eval runs. |
| **Gemini as the LLM judge** (`gemini-3.6-flash`, one model for every answer) | A different model family from the one being judged reduces self-preference bias. When a model's free daily limit ran out mid-judging, I re-judged *everything* with one model instead of mixing two judges in one table. |
| **Rule-based router (regex)** | Free, instant, and every decision points to a pattern. Order status needs a human with order data anyway, so an LLM adds cost and no value. |
| **BM25 + embeddings, fused with RRF** | BM25 is exact on product words (BREW15, French press); embeddings handle paraphrases. RRF merges the two *rankings*, avoiding the problem that BM25 scores and cosine similarities are on different scales. |
| **fastembed (ONNX), not sentence-transformers** | Same model, but no PyTorch dependency. Keeps the "run in 5 minutes" promise. |
| **Hinglish glossary** (`config/hinglish.yaml`) | Measured: the multilingual embedding model understands Hindi in Devanagari, *not* romanized Hindi. "cold brew kitne din chalega?" missed in every retrieval mode until generic Hinglish words were mapped to English. Checked on 6 held-out Hinglish questions written before testing, to avoid tuning to the eval set. |
| **"Not sure" cutoff on best cosine, not on the RRF score** | RRF scores reflect only rank position, not how relevant the top entry is. Cutoff 0.35 sits between the unanswerable questions and the weakest real one. **Caveat:** only 2 negative examples; weak evidence. |
| **numpy array, no vector DB** | 18 entries → one matrix multiply in microseconds. I'd move to pgvector (if already on Postgres) or Qdrant around 100k+ chunks, or when we need filtering, persistence across processes, or incremental updates. |
| **Cache never stores order-status or medical answers; threshold 0.95** | "How long does it last *after opening*" vs "*unopened*" are near-identical sentences with different answers; a low threshold would serve wrong answers. Cache is cleared between eval runs so runs 2–3 aren't fake hits. |
| **Health questions: safety entry + both caffeine entries always sent, fixed answer shape** | Safety shouldn't depend on retrieval ranking. The answer says "food, not medicine", gives the caffeine facts (per bottle/cup, decaf options), then ends with "please consult your doctor". It never says "safe" or suggests an amount. My first version only said "consult your doctor", which was safe but useless; when ranking missed the decaf entry, it even claimed there was no decaf option. |
| **Quality first, then cost** | The first prompt said "1–3 short sentences" to save tokens, and answers got thin: the judge caught a missing 2–6 °C storage temperature, and a reply in Devanagari to a Hinglish question. The prompt now asks for complete answers with the specific numbers and conditions, stays on the question (no unrelated product facts), and replies in Hinglish to Hinglish. This costs some output tokens; the results table shows the honest trade-off. |
| **Fixed an ambiguous KB fact** (kb-016) | "Cold brew can't be returned for hygiene reasons" sat next to the damaged-item policy, so both versions told customers with a *leaking* bottle that it can't be returned. The KB now says the no-returns rule is for returns that are not about damage. Because the baseline also reads the KB, **both** versions were re-measured after this change. |
| **temperature 0, max_tokens 1024** | Stable answers across runs; caps runaway cost. 1024, not lower, because gpt-oss spends part of its output budget on hidden reasoning; no measured answer hit the cap. |

### Known limitations (honest)
- The "angry customer → big model" rule never fires on the eval set: Q6 is angry *and* about a late order, so the router sends it to the fixed handover reply first.
- The eval has no near-duplicate questions, so the cache's real hit rate is unknown until it sees production traffic (its correctness is checked on 8 pairs above).
- 15 questions is a small eval; differences of 1 good answer are noise.
- Even at temperature 0, gpt-oss answers vary a little between runs: mine's one failure (Hinglish shelf-life answer without "keep it refrigerated") happened in 1 of 3 runs. That's why every version is run 3 times and the table shows each run's score.
- **Some Hinglish questions get "not sure" even when the answer is in the KB.** The "not sure" safety cutoff uses meaning-similarity, and the embedding model scores romanized Hindi low. Found while testing after the eval: "bottle toota hua aaya, ab kya karu?" (a held-out question whose correct entry retrieval *does* find) and "Kitne din tak fresh rehta hai?" ("rehta" isn't in the glossary) both get the handover reply instead of an answer. That is safe (no wrong facts), but unhelpful. Adding words to the glossary alone isn't enough: with "rehta" added, the second question got past the cutoff but the model replied in Devanagari asking which product. A proper fix (also letting a strong keyword match pass the cutoff, and telling the model to answer in the customer's script) changes the measured system, so it needs a fresh eval run first; it's in the plan for next week.

### Bonus: launching in Dubai (second market)

`config/markets/in.yaml` is the **base** market. `config/markets/ae.yaml` says `extends: in` and stores **only what differs**: currency (AED), time zone, languages (en + ar instead of Hinglish), delivery days, free-shipping threshold, COD limits, support hours, product prices, and **KB overrides**.

The KB is shared: brewing, storage, caffeine and health-safety entries are identical in both countries. `ae.yaml` replaces only the 5 entries whose facts differ (kb-004 delivery, kb-011 prices, kb-013 offer, kb-017 refunds, kb-018 COD), keeping the same ids so retrieval and eval code don't change. At load time: deep-merge `ae` over `in`, then swap overridden KB texts. Each market gets its own eval questions (including Arabic) and its own results table. For Arabic I'd test whether the multilingual embedding model handles it natively (it should, unlike romanized Hindi) before adding anything like the Hinglish glossary. *(AE values are illustrative placeholders, not real data.)*

**Implemented** in [brewbuddy/markets.py](brewbuddy/markets.py) (stdlib + PyYAML, no new dependency). One market per process, chosen by an environment variable; the default is India, so the measured results above are unchanged.

```bash
python -m brewbuddy.markets ae                       # what Dubai changes vs India
BREWBUDDY_MARKET=ae python brewbuddy/server.py       # Brew Buddy as Dubai: AED prices, UAE delivery times
```

- **Merge:** `extends: in` → dicts merge key by key, lists and scalars replace (so `cod.available` is inherited while `cod.fee` changes). An unknown market or an inheritance loop is a clear error.
- **KB:** the 5 overridden entries replace India's text under the same id; an override for an id that doesn't exist is an error, not silently ignored.
- **Fixed replies:** the order-status reply takes its delivery sentence from the market (`delivery.summary`), so Dubai never says "pin code". India's reply is word-for-word the same as before.
- **Hinglish glossary:** only for markets that set one (Dubai sets `null`).
- **Tests:** [tests/test_markets.py](tests/test_markets.py): merge rules, inheritance, exactly 5 KB entries replaced, errors, India reply unchanged, switching market by environment.
- **Not done yet:** Arabic eval questions and a Dubai results table (it would need its own measured run), real AED prices from the business, and AED prices/offers on the product page.

---

## Part C: "Where is my order?" tool

```bash
python support_tool/scripts/generate_orders.py   # optional: CSVs are committed; fixed seed regenerates them identically
python support_tool/app.py                       # builds the SQLite DB on first run → http://127.0.0.1:8000
```

- **Data** (`support_tool/data/`): the brief's 4 orders and 2 tickets copied exactly, grown to 1,000 orders / 60 tickets by `generate_orders.py` (seed 42). Indian names, real pin-code ranges per city, repeat customers (median 2 orders, max 12), AWB only once shipped with courier-matching prefixes (DL/BD/EK/XB/DT), statuses that match order age (packed → shipped within 1–2 days → delivered 3–7 days later; a few stuck in transit), product prices from the KB. **Ticket messages match the customer's latest order** (a delivered order gets "courier says delivered but I didn't get it", a late shipment gets "10 days and nothing!!"), in English and Hinglish. An earlier version picked messages at random, so "where is my order??" sat next to delivered orders; a test now checks every generated ticket.
- **One column added: `shipped_at`.** The flag "shipped more than 7 days ago" needs a ship date the brief's data doesn't have. For the 4 sample rows it is an assumption (created_at + 1 day, per the KB's "ships in 1–2 business days").
- **At a glance:** three summary cards (open tickets, late shipments, customers with 2+ open tickets); each one jumps to the matching ticket filter.
- **Search** by phone, order ID or AWB → a customer card (name, phone, orders, total spent, open tickets, flags) and all of that customer's orders, newest first. Every customer name in tickets and flags is a link that opens this view. Phone input is normalized (`+91 98765 00011`, `098765-00011`, `919876500011` all work); IDs/AWBs are case-insensitive.
- **Open tickets**: oldest first, each with the customer's latest order and a suggested reply per status (packed / shipped / shipped-and-late / delivered / returned / no order found) in an editable box, with filters (All / Late shipment / Repeat customer) and a Reset button that restores the suggestion. "Send" stores the edited text in `sent_replies` and closes the ticket. Replies are templates, not an LLM: instant, free, and every fact matches the KB.
- **Flags**: shipped > 7 days ago and still not delivered (strictly more than 7 days; tested on the boundary), and customers with > 1 open ticket. "Today" is fixed at 2026-11-28 in `support_tool/config.yaml` (or `SUPPORT_TODAY=YYYY-MM-DD`) so the demo is reproducible.
- **Why the standard library (http.server + sqlite3), not FastAPI/Streamlit:** 4 JSON endpoints and one page don't need a framework, and it adds zero dependencies. The server binds to 127.0.0.1 only: there's no login, so it must not be exposed as-is.

### If we had 1 lakh orders, would search still be fast?

Yes, **because of the indexes**. Measured by `support_tool/scripts/benchmark.py` on 100,000 generated orders ([full results + query plans](support_tool/benchmark_results.md)), median of 300 random lookups:

| Query | Without indexes (ms) | With indexes (ms) | Query plan with index |
|---|---|---|---|
| by AWB | 11.625 | 0.012 | `SEARCH orders USING INDEX idx_orders_awb (awb=?)` |
| customer's orders, newest first (by phone) | 11.034 | 0.055 | `SEARCH … idx_orders_phone_created (customer_phone=?)`, no sort step |
| by order ID (primary key, indexed in both) | 0.015 | 0.015 | `SEARCH … sqlite_autoindex_orders_1 (order_id=?)` |
| late-shipment flag (returns 1,035 rows) | 13.800 | 2.673 | `SEARCH … idx_orders_status_shipped (status=? AND shipped_at<?)` |

- **Data structure:** a B-tree index per lookup key. Without one, SQLite reads every row (`SCAN orders`), so time grows linearly with orders; with one, it walks a tree about log₂(100,000) ≈ 17 levels deep, so lookups stay well under a millisecond as data grows.
- **`(customer_phone, created_at)` composite index:** finds the customer's rows *and* returns them already in date order, so "newest first" needs no separate sort (the unindexed plan shows `USE TEMP B-TREE FOR ORDER BY`).
- **`(status, shipped_at)`:** the flag jumps straight to shipped orders older than the cutoff. It only speeds up 5× because it returns ~1,000 rows; at that point reading rows, not finding them, is the cost. Pagination would fix that if the list grew.
- **Beyond SQLite:** at millions of orders or many concurrent agents writing, I'd move to Postgres with the same indexes. The query design wouldn't change.

---

## Part A: product page

A **landing-style product page with real-time 3D**: a dark studio hero with the Daily Brew bottle and a glass of iced cold brew, then two pinned 3D scenes that play as you scroll, **"The perfect pour"** and **"How it's made"**, then light editorial sections. Plain HTML/CSS/JS with no framework or build step. The 3D is WebGL through **three.js** (the only library, vendored in `product_page/vendor/`, bundled down to the classes used; see its README). Every 3D model is built in code from a few profiles (no model files), and coloured and labelled from the product JSON.

Sizes, measured with `wc -c` / `gzip -c`: page code (HTML + CSS + JS, including the optional chat) 116 KB, **35 KB gzipped**; three.js bundle 544 KB, **139 KB gzipped**, loaded lazily after the text is on screen. Photos are WebP (43–45 KB each).

**Hero (`gl.js`, `createHeroWorld`):** the bottle stands beside a heavy tumbler of black cold brew. Ice floats in it, condensation beads on the glass, and the label is drawn from `theme.label` / `theme.label_text` and the pack size. The set turns slowly under studio light (a light sweep crosses the glass, and a glint in the product's accent colour glides across the label), and a mouse steers it a little. The giant product word sits behind the glass. Without WebGL the hero shows the pack image instead.

**"The perfect pour" (`createPourWorld`, timeline `pourScene(t)` in `logic.js`).** The section is 4.2 screens tall and pinned while you scroll through it:
1. **Ice:** five ice cubes (rounded, with a cloudy core like freezer ice) fall and tumble into the glass.
2. **Cold brew:** the bottle (its cap already off, lying on the table) lifts, arcs over and tips. Cold brew pours from its lip, ripples spread where it lands, the level rises and the ice floats up with it. The liquid inside the bottle stays level as it tips and runs out.
3. **Cold milk:** milk pours in, cream clouds swirl through the coffee and it turns latte-coloured. The ratio is 1:1, as the product's serving steps say.
4. **Enjoy:** the bottle is set back down and the camera settles close on the finished latte.

**"How it's made" (`createBrewWorld`, timeline `brewScene(t)`).** A glass steeping jar on a stone block, with a tap, a paper filter and the bottle below:
1. **Beans:** 64 coffee beans (each with its crease) pour into the jar and pile up.
2. **Cold water** fills the jar.
3. **Steep:** colour leaves the beans and the water turns to cold brew, while a counter runs from 00 to **16 h**. The hours are read from the product's `highlights`, not hard-coded.
4. **Bottled:** the camera pulls back, cold brew runs from the tap through the filter into the bottle, the filter lifts away and the cap twists on. The grounds stay in the jar.

Every caption comes from the product JSON: the ingredients, the steep benefit, the serving steps, "0 g added sugar", and the bottle volume parsed from `size`. For Hazelnut, step 4 says "with natural hazelnut flavour". The section is left out if the data doesn't say how long it steeps. Both timelines are pure functions with unit tests: the order of steps, values only move forward, the 1:1 ratio, and the steep is finished before bottling.

**Smoothness:**
- The scroll scenes follow the scroll with light inertia (frame-rate-independent smoothing) and never take over native scrolling.
- Each scene renders only while it is on screen and something changes, and its frame loop stops once it has caught up.
- The scenes are built in idle time right after load, so shader compilation never lands mid-scroll. Building them on approach cost 5 slow frames; building them in idle time cut that to 1.
- Glass is drawn as reflections only (opacity rises with brightness and at grazing angles), in a single pass with no costly transmission pass.
- Pixel ratio is capped at 1.5 (sharp on Retina, ~44% fewer pixels than 2×), and the hero turntable stops once the hero is mostly scrolled away.
- No backdrop blur over anything that moves (3D canvas, parallax photos, the sticky buy bar): it would be re-blurred on every scroll frame. Those panels use near-opaque backgrounds instead.
- Scroll parallax reads every section's position first, then writes all the styles (no layout thrash). The hero's mouse tilt is eased in one JS loop that stops when settled, instead of a CSS transition that restarts on every pointer event.
- Measured on 2026-12-11, before the changes above, with `node tests/scroll_perf.mjs` (whole page, all 3 scenes running, headless Chrome on an Apple M1 GPU at 2× pixel density): median and p99 frame time 16.7–16.8 ms (60 fps) at both 390 px and 1440 px, with 1 frame over 33 ms in each run. See `product_page/tests/scroll_perf_results.md`. That is a laptop, not a phone.

**Scroll parallax on the other sections:** headings drift slower than content, photos slide inside their frames, the ingredient words move at two depths, step numbers float, the facts strip slides sideways and the closing photo rises. `effects.js` writes one number per visible section (`--p`, -1 to 1) at most once per frame.

**Opening animation (once per visit):** a dark "Daily Brew" curtain lifts, the giant product word (`theme.hero_word`) rises letter by letter, then the hero fades up.

**Reduced motion:** with `prefers-reduced-motion` there is no curtain, turntable, parallax or pinned scroll. Each story becomes a normal list of its four steps beside one still 3D frame of the finished result. **Without WebGL** the stories are the same step lists, and the hero shows the pack image.

**Sections (everything from `products/<slug>.json`):**
- **Hero:** name, tagline, rating, **fact pills** from `highlights` (each is a fact from our data: ~150 mg caffeine per bottle (KB kb-005), 16 h steep (benefits), 0 g added sugar (benefits)), price and MRP with discount %, and Add to cart (a demo store with no checkout: the button confirms with "Added ✓" and a short "Added to cart" message that screen readers announce).
- A **slanted strip** of those facts and the benefit titles gliding sideways.
- **"Why you'll love it" bento grid:** a large photo tile with the tagline, the 3 benefits as tiles that tilt under the pointer, and a dark rating tile that links to the reviews.
- **"Just 2 ingredients."** in big type, **how to serve** as numbered steps, **reviews** (score, rating breakdown, and a strip that glides sideways and pauses on hover or keyboard focus), **FAQs** (`<details>`), and a closing **"Ready to brew?"** band with the photo, price and a second Add to cart.
- **Sticky buy bar** once the hero button scrolls away; **offer banner** with tap-to-copy code.
- **Per-product theme from JSON:** Classic and Hazelnut get their own word, photo, 3D bottle label and accent colour from the same template.
- **Ask Brew Buddy** (when run with `python brewbuddy/server.py`): the Part B assistant as a chat on the page. On phones it opens from the buy bar's "Ask" button, so nothing floats over the content.

**Photos:** two free stock photos under the Unsplash License (free for commercial use; no permission or attribution required), used in the bento and closing band and stored locally as WebP (no hot-linking). A product without a `photo` gets a warm gradient arch instead.

**Footer:** "Built by" with contact links (email, LinkedIn, WhatsApp, GitHub) from `product_page/config/contact.json`. Each link is validated and built in code (`mailto:`, `wa.me/<number>`, `linkedin.com/in/…`, `github.com/<user>`), so a typo can't produce a broken or unsafe link; an empty field is simply left out.

The visual direction came from a Dribbble hero shot and reference photos the client liked: bold type behind the drink, a bottle pouring cold brew over ice, and an amber bottle with a bold label. I used the *ideas* with our own 3D models, data, layout and licensed photos. None of the reference images is in the repo; they belong to other brands and sites.

**Requirements and how they're met:**
- **One template, two products:** `?product=classic-cold-brew` and `?product=hazelnut-cold-brew` render from the same `index.html` + `app.js`. Nothing about a product is in the HTML (the 3D bottle's label and liquid colour come from JSON too).
- **Offer banner** from `product_page/config/offers.json`: whole days in **IST**, inclusive. "Today" is computed in Asia/Kolkata whatever the visitor's own time zone (tested: 20:00 UTC on 31 Dec is already 1 Jan in India). `?now=YYYY-MM-DD` overrides the date for demos. Offers target all products (`"*"`) or specific slugs.
- **Validation:** a missing or invalid field shows a clear error naming it and saying what's expected (e.g. `Missing field "faqs".`, or for an empty alt text: `Field "image" has an invalid value (expected an object with non-empty "src" and "alt" ...)`) instead of a broken page. A bad product link shows a plain "couldn't find this product" message (details go to the console, not the customer). `theme`, `highlights` and `photo` are optional but validated if present (hex colours; short pill text; the photo must be a local file in `images/`, with alt text). A broken offers file only hides the banner, and an offer with a malformed or impossible date (`2026-12-1`, `2026-02-30`, end before start) is ignored instead of being compared wrongly as text.
- **Honest numbers on the page:** discount % and stars round **down** (9.09% → 9%, 4.5 → 4 stars); the average rating is computed from the reviews.
- **Safety:** all JSON text goes in via `textContent`, never `innerHTML`; the 3D label is drawn onto a canvas (text, never markup); `?product=` only accepts `[a-z0-9-]`.
- **Performance:** outside the 3D canvases, JS only writes CSS variables per frame (at most once per animation frame), and CSS turns them into `transform`/`opacity`, which don't trigger layout. The 3D scenes and the sideways strips pause when off screen.
- **Accessibility:** **`prefers-reduced-motion` switches all motion off** (no curtain, no turntable, no parallax, no pinned scroll scenes: step lists with still 3D frames; the gliding review strip becomes a normal sideways-scrolling list). Semantic landmarks, one `h1`, labelled sections, 3D canvases marked `aria-hidden`, with the product's alt text on the hero's container and every scene step written out as text, keyboard-reachable FAQs and review strip (focus pauses it; repeated cards in the loop are `aria-hidden`, so each review is read once), hidden buy bar is `inert`, visible focus ring, colours chosen for WCAG AA contrast (ratios noted in `styles.css`; not yet verified with an automated tool).
- **Mobile-first, verified at 375px:** `tests/check_mobile.mjs` drives headless Chrome with a real 375px viewport and checks no horizontal overflow plus correct banner visibility for 5 cases. It caught a real bug in the redesign: the 3-review strip stretched the page to 489px wide until the page grid got `minmax(0, 1fr)`. (`chrome --window-size=375` isn't enough: headless Chrome clamps windows to ≥500px.)
- **Tests:** `npm test` (21: validation, pricing, offer dates and IST, malformed offer dates, optional fields incl. photo rules, every product photo exists, both 3D timelines, steep hours and bottle volume from the data, helpers) + `node tests/check_mobile.mjs` + `node tests/scroll_perf.mjs`.

### Releasing safely on a live store
1. **Preview first:** deploy to an unpublished preview theme / staging URL (e.g. a Shopify preview theme). Share the preview link for sign-off; never edit the live theme directly.
2. **QA checklist on the preview:** both products render; every JSON passes `npm test`; banner shows on the start and end dates and hides the day before and after (`?now=`); 375px check passes; real iPhone + Android Safari/Chrome; keyboard-only and screen-reader pass; prices match the billing system; Lighthouse accessibility/performance not lower than the current page.
3. **Feature flag:** ship the new template behind a flag (or to 10% of traffic / one product first). The old template stays live and untouched.
4. **Watch:** add-to-cart rate, JS error rate and page load time vs the old page for 24–48 h.
5. **Rollback:** flip the flag off or re-publish the previous theme version: one click, no deploy. Offers are config, so a wrong banner is fixed by editing `offers.json` (or setting its `end_date` to yesterday) without touching code.
6. Remove the `?now=` override in production (or gate it behind the preview flag) so customers can't see future offers.

---

## What I'd do with another week
1. **Finish the ablation and widen human scoring:** measure the third `+router` run on a paid tier (the free tier's daily token cap on the big model is the only blocker), and hand-score every answer, not just run 1, so judge-vs-human agreement covers all of them (the report already computes it).
2. **A bigger eval:** 15 questions can't tell 1 good answer of difference from noise. I'd collect ~100 real support questions (with Hinglish), including near-duplicates so the cache's saving can be measured, not just its correctness.
3. **Fix the angry-customer gap:** angry + order-status questions go to the fixed handover; I'd keep the handover but add an apology line and flag the ticket as urgent in the Part C tool.
4. **Connect B and C:** let Brew Buddy answer "where is my order?" from the Part C database after verifying the phone number, instead of always handing over.
5. **Production basics:** log route/model/tokens per answer, alert on cost per 1,000 drifting up, and run the eval in CI on every prompt or KB change.
6. **Dubai for real:** the `extends:` merge and KB overrides are built; next are Arabic eval questions with their own measured results table, real AED prices from the business, and showing AED prices and UAE offers on the product page.
7. **Fix Hinglish "not sure" answers** (see Known limitations): let a strong keyword match pass the cutoff, answer in the customer's script, add these questions to the held-out set, then re-run the eval and update the table.
