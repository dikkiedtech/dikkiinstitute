---
name: create-mcq-test
description: Generates a verified JEE Mains (NTA 2025–26 MCQ + mandatory NVT), NEET UG (180-MCQ NTA standard), NDA, or CBSE Board MCQ test JSON for Dikki Institute (2026–27 rationalised syllabus), enforces strict competitive exam filters and anti-option-bias gates via validate_test.py, verifies every calculation with Python, publishes via Git, and returns the mobile student link. Trigger via /create-mcq-test or whenever asked to create an MCQ test, quiz, DPP, or mock exam.
---

# Create Dikki Institute MCQ Test (`/create-mcq-test`)

## 5-Layer Source & Quality Gate (Zero CBSE Leakage into JEE / NEET)

### Layer 1 — Strict Source Separation
- **For `CBSE / School Practice`:** Check connected Notes Creator stores (`01_Notes/`, `02_Topic_Practice/`, `03_Worksheets/`, `04_Tests/`, `06_NCERT_Solutions/`, `NOTEBOOKLM_MAP.md`). *(Class 9: strictly **Ganita Manjari** & **Exploration**.)*
- **For `JEE Mains` & `NEET UG`:** **BLOCK** CBSE `03_Worksheets/` and `04_Tests/`. Source **strictly** from:
  1. Verified PYQ files inside `reference-bank/` (git-ignored) → tag `"sourceType": "pyq"` with real exam year/shift.
  2. Competitive reference stores (`NEET PYQs`, `HC Verma`, `Objective Physics`, `Numericals/` JEE/NEET level).
  3. Fresh NTA-standard questions authored strictly to `references/exam-profiles.md` → tag `"sourceType": "nta_pattern_original"` or `"pyq_adapted"`.
- **ZERO FAKE PYQ RULE:** NEVER invent fake exam years/shifts (`"JEE Main 2023"`) to pass a quota. `"sourceType": "pyq"` is **strictly reserved** for questions verified from `reference-bank/`.

### Layer 2 — Stem Complexity & Subject-Specific NTA Archetype Gate
Follow `references/exam-profiles.md` strictly:
- **Reject CBSE-recall stems** on `JEE Mains` / `NEET` (*"Define..."*, *"What is the SI unit of..."*, *"Who discovered..."*, *"State the law..."*).
- **JEE Mains (NTA 2025–26):** Section A (`mcq`) + Section B (**mandatory `numerical` / NVT, `+4/-1`, zero optional questions**).
  - *Physics:* Multi-concept numericals + Experimental Skills (Vernier/Screw Gauge/Meter Bridge/Optics) + Graph/Match-List.
  - *Chemistry:* Physical numericals/NVT + Inorganic exceptions/coordination Match-List + Organic `A → B → C` reagent sequences.
  - *Maths:* Cross-chapter multi-concept problems (zero trivial 1-step plugs).
- **NEET UG (NTA 2025–26):** 180 compulsory MCQs standard (`45 Phy / 45 Chem / 90 Bio`, zero optional Section B).
  - *Biology:* 100% NCERT line-by-line, `≥ 30%` Statement I/II + Match List I–II + A-R, `≥ 15%` *"How many of the following..."*, bold **`INCORRECT` / `NOT`** traps, NCERT diagram SVGs.
  - *Physics/Chem:* Post-2025 2-step conceptual-numericals + NCERT table/exception traps.

### Layer 3 — Mandatory Metadata Per Question
Follow `references/test-schema.json`. Every competitive question **must** include:
- `questionType` (`"mcq"` | `"numerical"`)
- `difficulty` (`"easy"` | `"medium"` | `"hard"`)
- `archetype` (`multi_numerical` | `experimental_skill` | `statement` | `assertion_reason` | `match` | `how_many` | `graph_svg` | `reagent_sequence` | `concept_trap` | `ncert_exception` | `ncert_line`)
- `sourceType` (`"pyq"` | `"pyq_adapted"` | `"nta_pattern_original"`)
- `conceptsTested` (1–3 exact micro-concepts)
- `idealTimeSec` (`45` NEET Bio, `90` NEET Phy/Chem & JEE Phy/Chem, `120–150` JEE Maths)

### Layer 4 — Trap-Autopsy Distractors & 4-Part Self-Explanatory Step-by-Step Solutions
- Engineer all 3 wrong options from **real student mistakes** (unit conversion, sign error, factor of 2, swapped order, half-true statement) — avoid random filler numbers and avoid making the correct option noticeably longer than distractors.
- **ZERO skipped steps / ZERO telegraphic 1-liners:** Write every competitive `explanation` in strict **4-Part Self-Explanatory Step-by-Step** format so a student studying alone understands *why* and *how* without asking a teacher:
  - **`Concept:`** Core law, formula, or NCERT line (in plain, easy-to-follow English)
  - **`Steps:`** Zero-skip line-by-line working (**Given → Formula → Every substitution & intermediate step → Final Answer with SI unit**) — never jump straight to the answer or write `"solving gives"`
  - **`Fast Method:`** Short exam-hall shortcut / sanity check (where applicable)
  - **`Trap Alert:`** Why the main distractor tricks students

### Layer 5 — Hard-Fail Automated Validator (`validate_test.py`)
`validate_test.py` enforces hard-fail gates before publishing:
- **Option Bias Check:** Fails if any single option (`A/B/C/D`) is correct **`> 38%`** when `≥ 10` MCQs.
- **Separate Deleted-Topic Scanners:** Distinct NTA excluded-topic keyword lists for `JEE Mains` vs. `NEET UG`.
- **CBSE-Recall Leak Check:** Flags/fails `> 20%` basic recall stems in `JEE Mains` / `NEET`.
- **Provenance & Fake-PYQ Guard:** Requires `sourceType` + `pyqTag` consistency; enforces `≥ 50% pyq` **only** when `--has-pyq-bank` is passed (verified chapter PYQ file exists in `reference-bank/`).
- **NVT Support:** Validates numeric `correctAnswer` for `questionType: "numerical"` and 4 unique options + `correct ∈ [0..3]` for `questionType: "mcq"`.
- **Typora/KaTeX & SVG Hygiene:** Balanced `$` / `$$`, zero `$` inside `<svg>`.

---

## Step-by-Step Workflow

### 1. Parse Requirements
Extract:
- **Exam:** `JEE Mains`, `NEET`, `NDA Maths`, `NDA GAT`, or `CBSE`
- **Class, Subject, Chapter(s), & Strict Exclusions**
- **Question Count, Section Split (`mcq` vs `numerical`), Timer (`timeMinutes`), & Marking Scheme** (`references/exam-profiles.md`)
- **Source Mode:** `notes`, `online`, or `hybrid` *(never pull CBSE worksheets for JEE/NEET)*

### 2. Source, Deduplicate & Anti-Repeat
- Scan existing `public/tests/*.json` for the same Class + Subject + Chapter and **exclude previously used question stems or identical numerical values** (label subsequent sets `Set B`, `Set C`, etc.).
- Check `reference-bank/` first for verified PYQs of the requested chapter; fill remaining slots with `pyq_adapted` or `nta_pattern_original` items matching `exam-profiles.md`.

### 3. Python Numerical Verification & Diagrams
- Run an inline Python script to verify **every** calculation, unit conversion, stoichiometric/thermodynamic equation, and confirm `options[correct]` (or `correctAnswer` for NVT) is 100% exact **before saving**.
- Use **Typora-style KaTeX LaTeX** (`$...$` inline, `$$...$$` display; double-escape backslashes in JSON as `\\`).
- Embed crisp inline `"svg"` strings built via `../_Automation/scripts/svg_lib.py` whenever possible — **zero `$` signs**, **zero raw `<!-- comments -->`**, **namespaced `<defs>`/`<marker>` IDs** (never bare `id="arr"`), **label halos** (`paint-order="stroke" stroke="#ffffff" stroke-width="3"`), **B&W dual encoding** (color + solid/dashed + direct labels), explicit `viewBox` — or save images under `public/images/` (`"image": "/images/<name>.png"`). `validate_test.py` runs `lint_svgs.py` automatically.

### 4. Save & Register
Write `public/tests/<exam>-<class>-<subject>-<slug>.json` following `references/test-schema.json`, and register its metadata in `public/tests/index.json`:
```json
{
  "id": "<slug>",
  "title": "<Test Title>",
  "classLevel": "Class 12",
  "subject": "Physics",
  "level": "JEE Mains",
  "questionCount": 25,
  "timeMinutes": 60,
  "createdAt": "YYYY-MM-DD"
}
```

### 5. Run Automated Validator
```bash
python3 .agents/skills/create-mcq-test/scripts/validate_test.py public/tests/<slug>.json <expected_count> --strict
```
*(Add `--has-pyq-bank` only when a verified PYQ file exists in `reference-bank/` for that chapter.)*  
Fix every reported `FAIL` until exit code is `0` (`PASS`). Include the 4-line **Pre-Publish Exam Parity Audit** from `references/exam-profiles.md`.

### 6. Auto-Publish & Auto-Sync (Zero Manual Hosting)
Never modify `src/App.jsx` when creating tests. Run:
```bash
python3 scripts/publish_test.py <slug> <expected_count> "<Test Title>"
```
Output:
1. Live mobile student link (`https://dikkiinstitute.vercel.app/?test=<slug>`)
2. Breakdown of `pyq` vs. `pyq_adapted` vs. `nta_pattern_original` questions
3. **4-line Pre-Publish Exam Parity Audit**
4. **3-line WhatsApp-ready message** for the student batch.
