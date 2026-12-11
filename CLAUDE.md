# CLAUDE.md — Daily Brew take-home

## Project goal
Take-home for a tech internship, using a made-up D2C coffee brand, "Daily Brew".
- **Part B (mandatory):** make the "Brew Buddy" support assistant cheaper without making answers worse, and prove it with measured numbers (baseline vs. optimized: tokens, ₹ cost per 1,000 questions, latency, good answers out of 15).
- **Part C:** "Where is my order?" internal tool for support (search by phone/order ID/AWB, suggested replies for open tickets, flags).
- **Part A:** JSON-driven product page template + date-bound offer banner, mobile-first (375 px).

Order of work: B → C → A. Quality and honest measurement matter more than finishing everything.

## Folder structure
```
baseline.py      # Starter code from the assignment. Only call_llm is implemented by us.
kb/              # Knowledge base, one YAML file per entry (id, topic, text)
eval/            # questions.txt, expected.md, results_*.json, scoring
brewbuddy/       # Optimized assistant (Python package)
support_tool/    # Part C
product_page/    # Part A
config/          # Model prices, market settings (e.g. India / Dubai)
tests/           # pytest tests
ai-logs/         # Exported AI session transcripts (redact secrets first)
AI_NOTES.md      # AI mistakes caught + one decision made against the AI
README.md        # Run in <5 min, results table, next steps
```

## How to run
```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env              # GROQ_API_KEY (assistant), GEMINI_API_KEY (judge only)
pytest                            # Python tests (router, retrieval, cache, support tool)

# Everything on one website (store + chat + /support/ + /results/)
python demo.py                                   # http://127.0.0.1:8765/
HOST=0.0.0.0 PORT=7860 python demo.py            # online mode (Docker / Hugging Face Space)
deploy/push_to_hf.sh <user>/<space>              # deploy; GROQ_API_KEY is a Space secret, limits in config/deploy.yaml

# Part B
python baseline.py                # naive version -> results_baseline.json
python eval/run_eval.py           # all configs x 3 runs -> eval/answers.jsonl (resumable, paced)
python eval/judge.py              # Gemini judge -> eval/judgments.csv
python eval/report.py             # -> eval/results.md (source of every README number)

# Part C
python support_tool/scripts/generate_orders.py   # fixed seed -> support_tool/data/*.csv
python support_tool/app.py                       # http://127.0.0.1:8000
python support_tool/scripts/benchmark.py         # 1 lakh orders -> support_tool/benchmark_results.md

# Part A (+ Brew Buddy chat on the page)
python brewbuddy/server.py                       # page + chat: http://127.0.0.1:8765/?product=classic-cold-brew
cd product_page && python3 -m http.server 8765   # static page only: http://localhost:8765/?product=hazelnut-cold-brew
npm test                                         # in product_page/
```

## LLM providers
- Groq runs BOTH baseline (`openai/gpt-oss-120b`) and brewbuddy (`gpt-oss-20b` small / `gpt-oss-120b` big),
  through one shared call path in `brewbuddy/llm.py`. Never mix providers inside a measured run.
- Gemini (`gemini-3.6-flash`) is used only as the LLM judge. Free tier: ~20 requests/day per model, so judge in batches. (3.8-flash and 3.7-flash share one daily quota, which ran out; all answers are judged with 3.6-flash so one judge scores everything.)
- Groq free tier: 8,000 tokens/minute per model. The eval paces requests outside the timed region.
- Token counts come from API usage fields, never estimates. gpt-oss output tokens include reasoning tokens.
- Prices and USD->INR live in `config/pricing.yaml` with source URLs and dates.

## Coding conventions
- Python 3.11+.
- Type hints on all function signatures.
- Small, single-purpose functions with short docstrings.
- No unnecessary abstractions: no classes/frameworks/plugin layers unless they clearly pay for themselves.
- Config (prices, model names, market data) lives in `config/`, not hard-coded in logic.
- Keep dependencies minimal.

## Rules (must follow)
1. **Never commit API keys.** Keys live only in `.env` (gitignored). Never print keys, never paste them into code, docs, tests or logs. Check `ai-logs/` for secrets before committing.
2. **Never invent or estimate numbers in the README.** Every number (tokens, cost, latency, scores) must come from an actual run whose output is saved in the repo. If a number isn't measured yet, leave it as TODO.
3. **Keep `baseline.py` as given; only implement `call_llm`.** Do not change its prompt, KB loading or output format — it is the comparison point.
4. **Prefer simple, explainable solutions over fancy ones.** Every choice must be justifiable in one or two sentences.
5. **Ask before adding any new dependency.** Current allowed deps are in `requirements.txt`. Part C (stdlib http.server + sqlite3) uses none. Part A has no npm dependencies; its one library, three.js (approved by the user 2026-12-11 for the WebGL scenes), is vendored in `product_page/vendor/`.
6. **Keep `baseline.py`'s answer()/__main__ untouched**; eval code imports `baseline.answer`.
