#!/usr/bin/env python3
"""
Automated QA & NTA Exam-Parity Validator for Dikki Institute MCQ Test Portal JSON files.

Usage:
    python3 .agents/skills/create-mcq-test/scripts/validate_test.py <path_to_json> <expected_count> [--strict] [--has-pyq-bank]

Flags:
    --strict        Hard-fail competitive metadata (difficulty, archetype, sourceType, idealTimeSec,
                    Trap-Autopsy 3-part explanation, CBSE-recall cap, deleted topics, option bias).
                    Automatically enabled for newly authored JEE Mains / NEET tests unless --legacy.
    --legacy        Run structural + option-bias + deleted-topic checks only (for older pre-v2 tests).
    --has-pyq-bank  Enforce >= 50% verified sourceType == "pyq" (use only when a verified PYQ file
                    exists in reference-bank/ for that chapter).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

VALID_QUESTION_TYPES = {"mcq", "numerical"}
VALID_DIFFICULTIES = {"easy", "medium", "hard"}
VALID_SOURCE_TYPES = {"pyq", "pyq_adapted", "nta_pattern_original"}
VALID_ARCHETYPES = {
    "multi_numerical",
    "experimental_skill",
    "statement",
    "assertion_reason",
    "match",
    "how_many",
    "graph_svg",
    "reagent_sequence",
    "concept_trap",
    "ncert_exception",
    "ncert_line",
}

# Separate NTA 2025-26 deleted-topic keyword scanners (lowercase substring regexes)
DELETED_TOPICS_JEE: dict[str, list[str]] = {
    "Physics": [
        r"\bcommunication system",
        r"\btransistor\b",
        r"\bcyclotron\b",
        r"\bearth'?s magnetism\b",
        r"\bcarnot engine\b",
        r"\balpha decay\b",
        r"\bbeta decay\b",
        r"\bgamma decay\b",
        r"\bpotentiometer\b",
        r"\bresolving power\b",
        r"\bgeostationary satellite",
        r"\breynolds number\b",
        r"\bnewton'?s law of cooling\b",
        r"\bdamped oscillation",
        r"\bdoppler effect\b",
        r"\bdavisson[\s\-–]?germer\b",
        r"\bcolor code\b|\bcolour code\b",
        r"\bquality factor\b",
    ],
    "Chemistry": [
        r"\bstates of matter\b",
        r"\bsolid state\b",
        r"\bbragg'?s law\b",
        r"\bsurface chemistry\b",
        r"\bmetallurgy\b",
        r"\bpolymers?\b",
        r"\bchemistry in everyday life\b",
        r"\benvironmental chemistry\b",
        r"\bs[- ]block element",
        r"\bfreundlich\b",
        r"\bboyle'?s law\b",
        r"\bcharles'? law\b",
        r"\bellingham diagram\b",
    ],
    "Mathematics": [
        r"\bmathematical induction\b",
        r"\bmathematical reasoning\b",
        r"\btautology\b",
        r"\bcontrapositive\b",
        r"\bscalar triple product\b",
        r"\bvector triple product\b",
        r"\brolle'?s theorem\b",
        r"\blagrange'?s mean value\b",
        r"\bequation of (?:the )?plane\b",
        r"\belementary transformation",
        r"\btriangle inequality\b",
    ],
}

DELETED_TOPICS_NEET: dict[str, list[str]] = {
    "Physics": [
        r"\bcommunication system",
        r"\btransistor\b",
        r"\bcyclotron\b",
        r"\bearth'?s magnetism\b",
        r"\bcarnot engine\b",
        r"\balpha decay\b",
        r"\bbeta decay\b",
        r"\bgamma decay\b",
        r"\bresolving power\b",
        r"\bgeostationary satellite",
        r"\breynolds number\b",
        r"\bnewton'?s law of cooling\b",
        r"\bdamped oscillation",
        r"\bdoppler effect\b",
        r"\bdavisson[\s\-–]?germer\b",
    ],
    "Chemistry": [
        r"\bstates of matter\b",
        r"\bsurface chemistry\b",
        r"\bmetallurgy\b",
        r"\bpolymers?\b",
        r"\bchemistry in everyday life\b",
        r"\benvironmental chemistry\b",
        r"\bs[- ]block element",
        r"\bsolid state\b",
        r"\bbragg'?s law\b",
    ],
    "Biology": [
        r"\btransport in plants\b",
        r"\bmineral nutrition\b",
        r"\bdigestion and absorption\b",
        r"\breproduction in organisms\b",
        r"\bstrategies for enhancement in food production\b",
        r"\benvironmental issues\b",
        r"\becological succession\b",
        r"\bnutrient cycling\b",
    ],
}

CBSE_RECALL_PATTERNS = [
    r"^\s*define\b",
    r"\bwhat is the si unit of\b",
    r"\bsi unit of\b.*\bis\s*[:?]",
    r"\bwho discovered\b",
    r"\bwho proposed\b",
    r"\bstate the law\b",
    r"^\s*name the\b",
]


def check_balanced_latex(text: str) -> str | None:
    """Ensure $$ and $ delimiters are balanced (ignoring escaped \\$)."""
    cleaned = text.replace(r"\$", "")
    if cleaned.count("$$") % 2 != 0:
        return "unbalanced '$$' display math delimiters"
    without_display = cleaned.replace("$$", "")
    if without_display.count("$") % 2 != 0:
        return "unbalanced '$' inline math delimiters"
    return None


def is_competitive(exam_type: str) -> str | None:
    et = (exam_type or "").lower()
    if "jee" in et:
        return "JEE Mains"
    if "neet" in et:
        return "NEET"
    return None


def detect_cbse_recall(stem: str) -> bool:
    s = stem.strip().lower()
    return any(re.search(pat, s) for pat in CBSE_RECALL_PATTERNS)


def validate_test(
    path: Path,
    expected_count: int,
    *,
    strict: bool = False,
    legacy: bool = False,
    has_pyq_bank: bool = False,
) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    if not path.is_file():
        return [f"File not found: {path}"], []

    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return [f"Invalid JSON: {exc}"], []

    exam_type = str(data.get("examType") or data.get("level") or "")
    subject = str(data.get("subject") or "")
    comp_mode = is_competitive(exam_type)
    enforce_strict = strict or (comp_mode is not None and not legacy)

    questions = data.get("questions", [])
    if not isinstance(questions, list):
        return ["'questions' must be a list."], []

    if len(questions) != expected_count:
        errors.append(f"Expected {expected_count} questions, found {len(questions)}.")

    expected_ids = list(range(1, len(questions) + 1))
    actual_ids = [q.get("id") for q in questions]
    if actual_ids != expected_ids:
        errors.append(f"Question IDs must be sequential 1..{len(questions)} with no duplicates (got {actual_ids[:10]}...).")

    opt_counter: Counter[int] = Counter()
    mcq_count = 0
    nvt_count = 0
    difficulty_counter: Counter[str] = Counter()
    source_counter: Counter[str] = Counter()
    archetype_counter: Counter[str] = Counter()
    recall_hits: list[int] = []
    option_length_outliers: list[int] = []

    deleted_map = DELETED_TOPICS_JEE if comp_mode == "JEE Mains" else DELETED_TOPICS_NEET if comp_mode == "NEET" else {}
    deleted_patterns = deleted_map.get(subject, [])

    for idx, q in enumerate(questions, start=1):
        qid = q.get("id", idx)
        qtype = str(q.get("questionType", "mcq")).strip().lower()
        if qtype not in VALID_QUESTION_TYPES:
            errors.append(f"Q{qid}: invalid 'questionType'={qtype!r} (expected 'mcq' or 'numerical').")
            qtype = "mcq"

        stem = str(q.get("text") or q.get("question") or "").strip()
        if not stem:
            errors.append(f"Q{qid}: empty question text ('text').")
        if (err := check_balanced_latex(stem)):
            errors.append(f"Q{qid}: {err} in question text.")

        # Validate MCQ vs NVT fields
        if qtype == "mcq":
            mcq_count += 1
            opts = q.get("options")
            if not isinstance(opts, list) or len(opts) != 4:
                errors.append(f"Q{qid}: 'options' must have exactly 4 items for mcq.")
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
                else:
                    opt_counter[corr] += 1
                    # Option-length clue warning: correct option > 1.8x average distractor length
                    lens = [len(str(o).strip()) for o in opts]
                    dist_avg = (sum(lens) - lens[corr]) / 3.0
                    if dist_avg >= 12 and lens[corr] > 1.8 * dist_avg:
                        option_length_outliers.append(qid)
        else:
            nvt_count += 1
            ans = q.get("correctAnswer")
            if ans is None or not isinstance(ans, (int, float)):
                errors.append(f"Q{qid}: numerical (NVT) question must have numeric 'correctAnswer' (got {ans!r}).")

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

        # Deleted-topic keyword scan (JEE / NEET separated)
        if deleted_patterns:
            haystack = f"{stem} {expl}".lower()
            for pat in deleted_patterns:
                if re.search(pat, haystack):
                    errors.append(f"Q{qid}: possible deleted {comp_mode} {subject} topic hit ({pat}).")
                    break

        # CBSE-recall stem detector (for competitive modes)
        if comp_mode and detect_cbse_recall(stem):
            recall_hits.append(qid)

        # Strict competitive metadata & 3-part Trap-Autopsy checks
        diff = str(q.get("difficulty", "")).strip().lower()
        src = str(q.get("sourceType", "")).strip().lower()
        arch = str(q.get("archetype", "")).strip().lower()
        ideal_sec = q.get("idealTimeSec")
        concepts = q.get("conceptsTested")

        if diff:
            if diff not in VALID_DIFFICULTIES:
                errors.append(f"Q{qid}: invalid 'difficulty'={diff!r}.")
            else:
                difficulty_counter[diff] += 1
        elif enforce_strict:
            errors.append(f"Q{qid}: missing 'difficulty' (easy|medium|hard).")

        if src:
            if src not in VALID_SOURCE_TYPES:
                errors.append(f"Q{qid}: invalid 'sourceType'={src!r} (expected {sorted(VALID_SOURCE_TYPES)}).")
            else:
                source_counter[src] += 1
        elif enforce_strict:
            errors.append(f"Q{qid}: missing 'sourceType' (pyq|pyq_adapted|nta_pattern_original).")

        if arch:
            if arch not in VALID_ARCHETYPES:
                errors.append(f"Q{qid}: invalid 'archetype'={arch!r}.")
            else:
                archetype_counter[arch] += 1
        elif enforce_strict:
            errors.append(f"Q{qid}: missing 'archetype'.")

        if ideal_sec is not None:
            if not isinstance(ideal_sec, (int, float)) or ideal_sec <= 0:
                errors.append(f"Q{qid}: 'idealTimeSec' must be a positive number (got {ideal_sec!r}).")
        elif enforce_strict:
            errors.append(f"Q{qid}: missing 'idealTimeSec'.")

        if concepts is not None:
            if not isinstance(concepts, list) or len(concepts) == 0:
                errors.append(f"Q{qid}: 'conceptsTested' must be a non-empty list.")
        elif enforce_strict:
            warnings.append(f"Q{qid}: recommended field 'conceptsTested' missing.")

        if enforce_strict:
            low_expl = expl.lower()
            missing_parts = [p for p in ("concept:", "steps:", "fast method:", "trap alert:") if p not in low_expl]
            if missing_parts:
                errors.append(f"Q{qid}: explanation missing 4-part self-explanatory tag(s): {missing_parts}.")
            else:
                # Reject empty/placeholder Trap Alert (e.g. "Trap Alert: none")
                m = re.search(r"trap alert:\s*(.+)", low_expl)
                trap_body = m.group(1).strip() if m else ""
                if len(trap_body) < 12 or trap_body in {"none", "none.", "n/a", "nil", "no trap", "no trap."}:
                    errors.append(f"Q{qid}: 'Trap Alert:' must explain a real distractor mistake (min 12 chars).")
                # Reject ultra-short Steps: body
                ms = re.search(r"steps:\s*(.+?)\s*fast method:", low_expl, re.S)
                if ms and len(ms.group(1).strip()) < 25:
                    errors.append(f"Q{qid}: 'Steps:' is too short — write full self-explanatory step-by-step working.")

            # Fake-PYQ provenance guard: non-'pyq' items must not claim a specific exam year (e.g. "JEE Main 2024")
            if src in {"nta_pattern_original", "pyq_adapted"} and re.search(
                r"\b(jee|neet|aiims|aipmt)\s*(main|mains|adv|advanced|ug)?\s*20\d{2}\b",
                pyq_tag.lower(),
            ):
                if src == "nta_pattern_original":
                    errors.append(
                        f"Q{qid}: FAKE-PYQ GUARD — sourceType is 'nta_pattern_original' but pyqTag claims a real exam year ({pyq_tag!r})."
                    )

    # Shared strict SVG lint pass (valid XML, duplicate IDs across SVGs, comments, bounds)
    all_svgs = [
        str(q["svg"]).strip()
        for q in questions
        if isinstance(q, dict) and isinstance(q.get("svg"), str) and q["svg"].strip().startswith("<svg")
    ]
    if all_svgs:
        try:
            _auto_scripts = path.resolve().parents[3] / "_Automation" / "scripts"
            if _auto_scripts.is_dir() and str(_auto_scripts) not in sys.path:
                sys.path.insert(0, str(_auto_scripts))
            import lint_svgs  # type: ignore

            s_errs, s_warns = lint_svgs.lint_svg_list(all_svgs, is_markdown=False)
            for e in s_errs:
                if "raw '$'" not in e:
                    errors.append(f"SVG LINT: {e}")
            for w in s_warns:
                warnings.append(f"SVG LINT: {w}")
        except ImportError:
            pass

    # Hard-fail Anti-Option-Bias check (> 38% for any single option A/B/C/D when >= 10 MCQs)
    if mcq_count >= 10:
        dist_parts = []
        for idx, letter in enumerate("ABCD"):
            pct = (opt_counter[idx] / mcq_count) * 100.0
            dist_parts.append(f"{letter}:{pct:.1f}%({opt_counter[idx]})")
            if pct > 38.0:
                errors.append(
                    f"OPTION BIAS FAIL: Option {letter} is correct {opt_counter[idx]}/{mcq_count} ({pct:.1f}% > 38.0% max)."
                )
        warnings.append("Option distribution: " + " | ".join(dist_parts))

    # Option-length clue warning
    if option_length_outliers:
        warnings.append(f"Option-length clue (>1.8x distractor avg) on Qs: {option_length_outliers[:10]}")

    # CBSE-recall cap for competitive tests (> 20%)
    if comp_mode and questions:
        recall_pct = (len(recall_hits) / len(questions)) * 100.0
        if recall_pct > 20.0:
            msg = f"CBSE-RECALL LEAK: {len(recall_hits)}/{len(questions)} ({recall_pct:.1f}% > 20%) match basic recall stems: {recall_hits[:10]}"
            if enforce_strict:
                errors.append(msg)
            else:
                warnings.append(msg)

    # Competitive easy-question cap
    if comp_mode and difficulty_counter:
        total_d = sum(difficulty_counter.values())
        easy_pct = (difficulty_counter["easy"] / total_d) * 100.0
        cap = 25.0 if comp_mode == "JEE Mains" else 40.0
        if easy_pct > cap and enforce_strict:
            errors.append(f"DIFFICULTY FAIL: {comp_mode} easy={easy_pct:.1f}% exceeds cap {cap:.0f}%.")

    # Archetype quota hard-fail checks (strict mode, >= 10 questions)
    if enforce_strict and comp_mode and len(questions) >= 10 and archetype_counter:
        total_q = len(questions)
        if comp_mode == "NEET" and subject.lower() == "biology":
            sam_cnt = (
                archetype_counter["statement"]
                + archetype_counter["match"]
                + archetype_counter["assertion_reason"]
            )
            how_many_cnt = archetype_counter["how_many"]
            if (sam_cnt / total_q) * 100.0 < 30.0:
                errors.append(
                    f"ARCHETYPE FAIL (NEET Bio): Statement/Match/A-R is {sam_cnt}/{total_q} ({sam_cnt/total_q*100:.1f}% < 30% min)."
                )
            if (how_many_cnt / total_q) * 100.0 < 15.0:
                errors.append(
                    f"ARCHETYPE FAIL (NEET Bio): 'how_many' is {how_many_cnt}/{total_q} ({how_many_cnt/total_q*100:.1f}% < 15% min)."
                )
        elif comp_mode == "JEE Mains" and subject.lower() in {"physics", "mathematics"}:
            num_cnt = archetype_counter["multi_numerical"] + archetype_counter["experimental_skill"]
            if (num_cnt / total_q) * 100.0 < 40.0:
                errors.append(
                    f"ARCHETYPE FAIL (JEE {subject}): multi_numerical/experimental_skill is {num_cnt}/{total_q} ({num_cnt/total_q*100:.1f}% < 40% min)."
                )

    # Verified PYQ bank check (ONLY when --has-pyq-bank is passed)
    if has_pyq_bank and questions:
        pyq_pct = (source_counter["pyq"] / len(questions)) * 100.0
        if pyq_pct < 50.0:
            errors.append(
                f"PYQ PROVENANCE FAIL: --has-pyq-bank is active, but only {source_counter['pyq']}/{len(questions)} ({pyq_pct:.1f}% < 50%) have sourceType='pyq'."
            )

    # Summary warning/info lines
    if nvt_count or mcq_count:
        warnings.append(f"Question types: {mcq_count} MCQ | {nvt_count} NVT")
    if difficulty_counter:
        warnings.append(f"Difficulty counts: {dict(difficulty_counter)}")
    if source_counter:
        warnings.append(f"Source counts: {dict(source_counter)}")
    if archetype_counter:
        warnings.append(f"Archetype counts: {dict(archetype_counter)}")

    return errors, warnings


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate Dikki Institute MCQ/NVT test JSON.")
    parser.add_argument("path", help="Path to test JSON file")
    parser.add_argument("expected_count", type=int, help="Expected total question count")
    parser.add_argument("--strict", action="store_true", help="Enforce strict competitive exam metadata & Trap-Autopsy format")
    parser.add_argument("--legacy", action="store_true", help="Allow legacy pre-v2 tests without new metadata fields")
    parser.add_argument("--has-pyq-bank", action="store_true", help="Enforce >=50%% verified reference-bank PYQs")
    args = parser.parse_args()

    test_path = Path(args.path)
    errs, warns = validate_test(
        test_path,
        args.expected_count,
        strict=args.strict,
        legacy=args.legacy,
        has_pyq_bank=args.has_pyq_bank,
    )

    if warns:
        print("INFO / AUDIT:")
        for w in warns:
            print("  •", w)

    if errs:
        print(f"FAIL ({len(errs)} error(s)) for {test_path}:")
        for e in errs[:30]:
            print("  -", e)
        if len(errs) > 30:
            print(f"  ... and {len(errs) - 30} more error(s).")
        sys.exit(1)

    print(f"PASS: {test_path.name} ({args.expected_count} questions verified)")


if __name__ == "__main__":
    main()
