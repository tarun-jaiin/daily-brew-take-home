"""Build support_tool/data/support.db from the CSVs.   python support_tool/scripts/build_db.py"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

import yaml  # noqa: E402

from support_tool.db import build  # noqa: E402

if __name__ == "__main__":
    cfg = yaml.safe_load((ROOT / "support_tool/config.yaml").read_text(encoding="utf-8"))
    build(ROOT / cfg["db_path"], ROOT / "support_tool/data")
    print("built", cfg["db_path"])
