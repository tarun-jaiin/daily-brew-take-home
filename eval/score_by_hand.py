"""Score answers yourself, one at a time: good (PASS) or bad (FAIL) against eval/expected.md.

    python eval/score_by_hand.py            # baseline + mine, run 1 (30 answers, ~10 minutes)
    python eval/score_by_hand.py --all      # every unique answer

Writes your score into the human_score column of eval/judgments.csv; eval/report.py then
reports your "good answers" and how often the LLM judge agreed with you. The judge's
verdict is hidden while you score, so it can't sway you. Resumable: answers you already
scored are skipped; type q to stop and continue later.
"""
import csv
import sys
import textwrap
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JUDGMENTS = ROOT / "eval/judgments.csv"
RUN1 = ("baseline:r1", "+cache (= mine):r1")


def load() -> tuple[list[dict], list[str]]:
    """Rows and column names of judgments.csv."""
    with JUDGMENTS.open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        return list(reader), list(reader.fieldnames or [])


def save(rows: list[dict], fields: list[str]) -> None:
    """Write judgments.csv back (after every score, so nothing is lost)."""
    with JUDGMENTS.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)


def wanted(row: dict, everything: bool) -> bool:
    """Run-1 answers of baseline and mine, unless --all."""
    return everything or any(tag in row["used_by"].split() for tag in RUN1)


def ask(row: dict, i: int, total: int) -> str | None:
    """Show one answer; return PASS, FAIL, or None to quit."""
    wrap = lambda s: textwrap.fill(s, 90, initial_indent="  ", subsequent_indent="  ")  # noqa: E731
    print(f"\n{'=' * 92}\n[{i}/{total}]  Q{row['q']}: {row['question']}")
    print(f"\nMUST:     {row['must']}\nMUST NOT: {row['must_not']}\n\nANSWER:")
    print(wrap(row["answer"]))
    while True:
        k = input("\nGood answer? [g]ood / [b]ad / [q]uit: ").strip().lower()
        if k in ("g", "b", "q"):
            return {"g": "PASS", "b": "FAIL", "q": None}[k]


def main() -> None:
    rows, fields = load()
    todo = [r for r in rows if wanted(r, "--all" in sys.argv) and not r.get("human_score", "").strip()]
    if not todo:
        print("Nothing left to score. Run: python eval/report.py")
        return
    for i, row in enumerate(todo, 1):
        score = ask(row, i, len(todo))
        if score is None:
            break
        row["human_score"] = score
        save(rows, fields)
    print("\nSaved to eval/judgments.csv. Now run: python eval/report.py")


if __name__ == "__main__":
    main()
