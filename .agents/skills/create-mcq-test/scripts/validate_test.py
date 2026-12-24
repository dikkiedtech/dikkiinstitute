#!/usr/bin/env python3
"""
Automated QA Validator for Dikki Institute MCQ Test Portal JSON files.

Usage:
    python3 .agents/skills/create-mcq-test/scripts/validate_test.py <path_to_json> <expected_count>
"""

from __future__ import annotations

import json
import sys
from pathlib import Path


def check_balanced_latex(text: str) -> str | None:
    """Ensure $$ and $ delimiters are balanced (ignoring escaped \\$)."""
    cleaned = text.replace(r"\$", "")
    if cleaned.count("$$") % 2 != 0:
        return "unbalanced '$$' display math delimiters"
    without_display = cleaned.replace("$$", "")
    if without_display.count("$") % 2 != 0:
        return "unbalanced '$' inline math delimiters"
    return None


def validate_test(path: Path, expected_count: int) -> list[str]:
    errors: list[str] = []
    if not path.is_file():
        return [f"File not found: {path}"]

    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return [f"Invalid JSON: {exc}"]

    questions = data.get("questions", [])
    if not isinstance(questions, list):
        return ["'questions' must be a list."]

    if len(questions) != expected_count:
        errors.append(f"Expected {expected_count} questions, found {len(questions)}.")

    expected_ids = list(range(1, len(questions) + 1))
    actual_ids = [q.get("id") for q in questions]
    if actual_ids != expected_ids:
        errors.append(f"Question IDs must be sequential 1..{len(questions)} with no duplicates (got {actual_ids[:10]}...).")

    for idx, q in enumerate(questions, start=1):
        qid = q.get("id", idx)
        stem = str(q.get("text") or q.get("question") or "").strip()
        if not stem:
            errors.append(f"Q{qid}: empty question text ('text').")
        if (err := check_balanced_latex(stem)):
            errors.append(f"Q{qid}: {err} in question text.")

        opts = q.get("options")
        if not isinstance(opts, list) or len(opts) != 4:
            errors.append(f"Q{qid}: 'options' must have exactly 4 items.")
        else:
            norm = [str(o).strip().lower() for o in opts]
            if any(not o for o in norm):
                errors.append(f"Q{qid}: blank option found.")
            if len(set(norm)) != 4:
                errors.append(f"Q{qid}: duplicate options found: {opts}")
            for oidx, opt_val in enumerate(opts):
                if (err := check_balanced_latex(str(opt_val))):
                    errors.append(f"Q{qid} option {oidx}: {err}.")

        corr = q.get("correct")
        if not isinstance(corr, int) or corr not in (0, 1, 2, 3):
            errors.append(f"Q{qid}: 'correct' must be integer in [0, 1, 2, 3] (got {corr!r}).")

        expl = str(q.get("explanation", "")).strip()
        if not expl:
            errors.append(f"Q{qid}: empty 'explanation'.")
        if (err := check_balanced_latex(expl)):
            errors.append(f"Q{qid}: {err} in explanation.")

        pyq_tag = str(q.get("pyqTag", "")).strip()
        if not pyq_tag:
            errors.append(f"Q{qid}: missing or empty 'pyqTag'.")

        svg = q.get("svg")
        if svg is not None:
            svg_str = str(svg).strip()
            if svg_str and not svg_str.startswith("<svg"):
                errors.append(f"Q{qid}: 'svg' must start with '<svg'.")
            if "$" in svg_str:
                errors.append(f"Q{qid}: raw '$' sign found inside 'svg' (use Unicode symbols).")

    return errors


def main() -> None:
    if len(sys.argv) < 3:
        print("Usage: python3 validate_test.py <path_to_json> <expected_count>")
        sys.exit(1)
    test_path = Path(sys.argv[1])
    try:
        expected_count = int(sys.argv[2])
    except ValueError:
        print(f"ERROR: expected_count must be an integer (got {sys.argv[2]!r})")
        sys.exit(1)

    errs = validate_test(test_path, expected_count)
    if errs:
        print(f"FAIL ({len(errs)} error(s)) for {test_path}:")
        for e in errs:
            print("  -", e)
        sys.exit(1)

    print(f"PASS: {test_path.name} ({expected_count} questions verified)")


if __name__ == "__main__":
    main()
