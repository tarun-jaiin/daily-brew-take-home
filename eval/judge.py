"""LLM-as-judge: score every unique answer PASS/FAIL against eval/expected.md.

    python eval/judge.py

Judge = Google Gemini, a different model family from the gpt-oss models being judged
(reduces self-preference bias). Identical answers to the same question are judged
once (temperature 0 makes many repeats), and answers are sent in batches, because
Gemini's free tier allows only ~20 requests/day per model.

Writes eval/judgments.csv: one row per unique (question, answer), with an empty
human_score column. Filling human_score with PASS/FAIL and re-running eval/report.py
gives judge-vs-human agreement. Re-running this script keeps any human scores.
"""
import csv
import hashlib
import json
import os
import sys
import time
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
ANSWERS = ROOT / "eval" / "answers.jsonl"
JUDGMENTS = ROOT / "eval" / "judgments.csv"
JUDGE_MODEL = "gemini-3.6-flash"   # one judge for every answer (3.8/3.7-flash share a free daily limit that ran out)
BATCH_SIZE = 20    # answers per request; bigger batches fit the 20 requests/day free tier
FIELDS = ["answer_id", "q", "question", "must", "must_not", "answer", "judge_verdict",
          "judge_reason", "human_score", "used_by"]

JUDGE_PROMPT = """You are grading answers from a coffee brand's customer-support assistant.
For each item, the answer PASSES only if it contains everything under MUST and nothing under MUST NOT.
Wording, tone and language (English or Hinglish) may differ; judge the facts and behaviour.
Fixed handover/decline replies are fine if they satisfy MUST.
Be strict but fair. Return ONLY a JSON array, one object per item, in the same order:
[{"id": "<id>", "verdict": "PASS" or "FAIL", "reason": "<one short line>"}]

ITEMS:
"""


def parse_expected() -> dict[int, tuple[str, str]]:
    """Question number -> (must, must_not), from the markdown table in eval/expected.md."""
    rows = {}
    for line in (ROOT / "eval/expected.md").read_text(encoding="utf-8").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 4 and cells[0].isdigit():
            rows[int(cells[0])] = (cells[2], cells[3])
    return rows


def answer_id(q: int, answer: str) -> str:
    return hashlib.sha1(f"{q}\n{answer}".encode()).hexdigest()[:10]


def unique_answers() -> dict[str, dict]:
    """answer_id -> {q, question, answer, used_by[]} across all configs and runs."""
    uniq: dict[str, dict] = {}
    for line in ANSWERS.read_text(encoding="utf-8").splitlines():
        r = json.loads(line)
        aid = answer_id(r["q"], r["answer"])
        item = uniq.setdefault(aid, {"q": r["q"], "question": r["question"], "answer": r["answer"], "used_by": []})
        item["used_by"].append(f"{r['config']}:r{r['run']}")
    return uniq


def existing_rows() -> dict[str, dict]:
    if not JUDGMENTS.exists():
        return {}
    with JUDGMENTS.open(encoding="utf-8") as f:
        return {row["answer_id"]: row for row in csv.DictReader(f)}


def judge_batch(client, items: list[dict]) -> dict[str, tuple[str, str]]:
    """One Gemini call for a batch. Returns answer_id -> (verdict, reason)."""
    from google.genai import types, errors
    text = JUDGE_PROMPT + "\n\n".join(
        f"id: {it['id']}\nQUESTION: {it['question']}\nMUST: {it['must']}\nMUST NOT: {it['must_not']}\nANSWER: {it['answer']}"
        for it in items)
    for attempt in range(6):
        try:
            resp = client.models.generate_content(
                model=JUDGE_MODEL, contents=text,
                config=types.GenerateContentConfig(temperature=0, response_mime_type="application/json"))
            break
        except errors.APIError as e:
            if "PerDay" in str(e) or e.code not in (429, 500, 503, 504) or attempt == 5:
                raise
            time.sleep(20 * (attempt + 1))
    results = json.loads(resp.text)
    out = {r["id"]: (r["verdict"].upper(), r["reason"]) for r in results}
    missing = [it["id"] for it in items if it["id"] not in out]
    if missing:
        raise RuntimeError(f"Judge skipped items {missing}; refusing to guess their verdicts.")
    return out


def write_csv(uniq: dict, verdicts: dict, old: dict, expected: dict) -> None:
    """Write judgments.csv (one row per unique answer), keeping any human scores."""
    with JUDGMENTS.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        for aid, u in sorted(uniq.items(), key=lambda kv: (kv[1]["q"], kv[0])):
            verdict, reason = verdicts.get(aid, ("", ""))
            w.writerow({"answer_id": aid, "q": u["q"], "question": u["question"],
                        "must": expected[u["q"]][0], "must_not": expected[u["q"]][1], "answer": u["answer"],
                        "judge_verdict": verdict, "judge_reason": reason,
                        "human_score": old.get(aid, {}).get("human_score", ""),
                        "used_by": " ".join(u["used_by"])})


def main() -> None:
    load_dotenv(ROOT / ".env")
    from google import genai
    # 120 s per request: a stuck call fails loudly instead of hanging forever.
    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"], http_options={"timeout": 120_000})
    expected = parse_expected()
    uniq = unique_answers()
    old = existing_rows()

    todo = [{"id": aid, **u, "must": expected[u["q"]][0], "must_not": expected[u["q"]][1]}
            for aid, u in uniq.items() if not old.get(aid, {}).get("judge_verdict")]
    print(f"{len(uniq)} unique answers, {len(todo)} to judge in {(len(todo) + BATCH_SIZE - 1) // BATCH_SIZE} calls")
    verdicts = {aid: (row["judge_verdict"], row["judge_reason"]) for aid, row in old.items() if row.get("judge_verdict")}
    for i in range(0, len(todo), BATCH_SIZE):
        verdicts.update(judge_batch(client, todo[i:i + BATCH_SIZE]))
        write_csv(uniq, verdicts, old, expected)        # save after every batch: a crash loses nothing
        print(f"  judged {min(i + BATCH_SIZE, len(todo))}/{len(todo)}", flush=True)
    write_csv(uniq, verdicts, old, expected)
    print(f"wrote {JUDGMENTS}")


if __name__ == "__main__":
    sys.exit(main())
