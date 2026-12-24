#!/usr/bin/env python3
"""
Automated QA Validator for Dikki Institute MCQ Test Portal JSON files.

Usage:
    python3 .agents/skills/create-mcq-test/scripts/validate_test.py public/tests/<slug>.json
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REQUIRED_TOP = {
    "id",
    "title",
    "classLevel",
    "subject",
    "level",
    "topics",
    "timeMinutes",
    "positiveMarks",
    "negativeMarks",
    "allowInstantCheck",
    "createdAt",
    "questions",
}
ALLOWED_LEVELS = {"JEE Mains", "CBSE Board", "School Practice"}


def validate_test(path: Path) -> list[str]:
    errors: list[str] = []
    if not path.is_file():
        return [f"File not found: {path}"]

    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return [f"Invalid JSON: {exc}"]

    missing = REQUIRED_TOP - set(data.keys())
    if missing:
        errors.append(f"Missing top-level keys: {sorted(missing)}")

    tid = data.get("id", "")
    if not re.fullmatch(r"[a-z0-9-]+", str(tid)):
        errors.append(f"Invalid id slug '{tid}' (use lowercase letters, digits, hyphens only).")
    if path.stem != tid:
        errors.append(f"Filename stem '{path.stem}' does not match id '{tid}'.")

    if data.get("level") not in ALLOWED_LEVELS:
        errors.append(f"Invalid level '{data.get('level')}'. Must be one of {sorted(ALLOWED_LEVELS)}.")

    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(data.get("createdAt", ""))):
        errors.append(f"Invalid createdAt '{data.get('createdAt')}' (expected YYYY-MM-DD).")

    questions = data.get("questions", [])
    if not isinstance(questions, list) or not questions:
        errors.append("'questions' must be a non-empty list.")
        return errors

    seen_ids: set[int] = set()
    for idx, q in enumerate(questions, start=1):
        qid = q.get("id")
        if not isinstance(qid, int) or qid in seen_ids:
            errors.append(f"Q#{idx}: invalid or duplicate id '{qid}'.")
        else:
            seen_ids.add(qid)

        for key in ("topic", "question", "explanation"):
            val = str(q.get(key, "")).strip()
            if not val:
                errors.append(f"Q{qid}: empty '{key}'.")
            if "$$" in val:
                errors.append(f"Q{qid}: raw '$$' LaTeX found in '{key}' (use clean Unicode instead).")

        opts = q.get("options")
        if not isinstance(opts, list) or len(opts) != 4:
            errors.append(f"Q{qid}: 'options' must have exactly 4 items.")
        else:
            norm = [str(o).strip().lower() for o in opts]
            if any(not o for o in norm):
                errors.append(f"Q{qid}: blank option found.")
            if len(set(norm)) != 4:
                errors.append(f"Q{qid}: duplicate options found: {opts}")
            if any("$$" in str(o) for o in opts):
                errors.append(f"Q{qid}: raw '$$' LaTeX found inside options.")

        corr = q.get("correct")
        if not isinstance(corr, int) or corr not in (0, 1, 2, 3):
            errors.append(f"Q{qid}: 'correct' must be integer 0, 1, 2, or 3 (got {corr!r}).")

    # Check index.json registration
    index_path = path.parent / "index.json"
    if index_path.is_file():
        try:
            idx_data = json.loads(index_path.read_text(encoding="utf-8"))
            if not any(item.get("id") == tid for item in idx_data):
                errors.append(f"Test '{tid}' is not yet registered in {index_path}.")
        except Exception as exc:
            errors.append(f"Could not read {index_path}: {exc}")
    else:
        errors.append(f"Missing master index: {index_path}")

    return errors


def main() -> None:
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    test_path = Path(sys.argv[1])
    errs = validate_test(test_path)
    if errs:
        print(f"VALIDATION FAILED ({len(errs)} error(s)) for {test_path}:")
        for e in errs:
            print("  -", e)
        sys.exit(1)
    data = json.loads(test_path.read_text(encoding="utf-8"))
    print(f"PASS: {test_path.name} ({len(data['questions'])} questions, level={data['level']}, time={data['timeMinutes']} min)")


if __name__ == "__main__":
    main()
