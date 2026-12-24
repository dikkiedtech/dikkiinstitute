---
name: create-mcq-test
description: Generates a verified JEE Mains, NEET UG, NDA, or CBSE Board MCQ test JSON for Dikki Institute (2026–27 rationalised syllabus), reusing questions from connected Notes Creator files and online PYQs, verifies calculations with Python, validates via validate_test.py, publishes via Git, and returns the mobile student link. Trigger via /create-mcq-test or whenever asked to create an MCQ test, quiz, DPP, or mock exam.
---

# Create Dikki Institute MCQ Test (`/create-mcq-test`)

## Connected Notes Creator Stores (Verified Repository Paths)
Always check these **exact** connected workspace stores first when sourcing questions:
1. **Local Chapter Notes & Exported Google Docs:** `../Academics/Class <NN>/<Subject>/01_Notes/` *(including `From_Google_Docs/` — 62/62 Docs mapped in `../_Automation/EXTERNAL_DOCS_MAP.md`)*
2. **Worksheets, Topic Practice & Tests:** `../Academics/Class <NN>/<Subject>/02_Topic_Practice/`, `03_Worksheets/`, `04_Tests/`, `06_NCERT_Solutions/` *(indexed in `../_Automation/INDEX.md`)*
3. **Dedicated Numericals Store:** `../Numericals/Class <NN>/<Subject>/<TopicSlug>/`
4. **NotebookLM Source Map (39 Academic Notebooks + PYQs):** `../_Automation/NOTEBOOKLM_MAP.md` *(includes `NEET PYQs`, `PYQs CBSE Class 12`, `Objective Physics`, `HC Verma`, `RD Sharma / RS Aggarwal`, `Modern ABCs 11`)*
5. **Private Portal Reference Bank (git-ignored):** `reference-bank/`

*(For **Class 9**, strictly use **New NCERT *Ganita Manjari*** for Maths and **New NCERT *Exploration*** for Science — zero legacy books.)*

---

## Step-by-Step Workflow

### 1. Parse Requirements
Extract:
- **Exam:** `JEE Mains`, `NEET`, `NDA Maths`, `NDA GAT`, or `CBSE`
- **Class & Subject**
- **Chapter(s) / Exclusions**
- **Question Count**
- **Timer (`timeMinutes`) & Marking Scheme** *(load defaults from `references/exam-profiles.md`)*
- **Source Mode:** `notes`, `online`, or `hybrid` *(default: `hybrid`)*

### 2. Source Questions (Notes Creator + Online PYQs)
- **Check Notes Creator First:** Scan the connected stores above for matching chapter notes, worked examples, worksheets, or question banks.
  - Reuse existing MCQs directly, and convert high-value subjective questions/worked examples into crisp 4-option MCQs with realistic distractors.
  - Tag these in `pyqTag` as `"Dikki Notes • <Doc Name>"` (or `"JEE Main 2024 • Dikki Notes"` if it is a verified PYQ inside the notes).
- **Fill Remaining / Online PYQ Search:** If more questions are needed (or if `source: online` / `hybrid`), use web search (or `/browser`) to fetch authentic chapter-wise PYQs for the target exam. Record the real exam year/shift in `pyqTag` (**never invent fake years** — if unsure, tag as `"<Exam> PYQ Pattern"`).
- **Deduplicate & Anti-Repeat:** Never repeat the same question across Notes Creator and online sources. Before saving, scan existing `public/tests/*.json` files for the same Class + Subject + Chapter and **exclude previously used question stems or identical numerical values** (label subsequent tests as `Set B`, `Set C`, etc. with fresh Python-verified numbers).

### 3. Mandatory Syllabus & Exam-Parity Audit
Discard any question or pre-2024 PYQ that falls under the deleted topics listed in `references/exam-profiles.md` and replace it with a strictly in-syllabus question. If the prompt specifies a **Selected Difficulty** (`Easy` = 70/25/5, `Medium` = 25/60/15, `Hard` = 10/35/55, `Mix` = 33/33/34), override the default split with that exact ratio; otherwise follow the default **Easy / Medium / Hard %** matrix in `references/exam-profiles.md`. Verify archetype quotas (Statement I/II, Assertion–Reason, Match-the-Following, multi-concept numericals, inline `<svg>` diagrams) and include the 3-line **Pre-Publish Exam Parity Audit** in the final reply.

### 4. Python Verification & Diagrams
Run an inline Python script to verify **every** numerical calculation, unit conversion, chemical equation, and confirm `options[correct]` is 100% accurate. Use **Typora-style KaTeX LaTeX** (`$...$` inline, `$$...$$` display — remember to escape backslashes in JSON as `\\`, e.g., `$\\text{H}_2\\text{SO}_4$`, `$\\dfrac{a}{b}$`) so equations render identically to Typora on both desktop and mobile. For any diagram-based MCQ, embed a crisp responsive inline `"svg"` string (**zero `$` signs**, explicit `viewBox`, dark strokes) or save a local image under `public/images/` and reference it via `"image": "/images/<name>.png"`.

### 5. Save & Register
Write `public/tests/<exam>-<class>-<subject>-<slug>.json` following `references/test-schema.json`, and register its metadata in `public/tests/index.json`:
```json
{
  "id": "<slug>",
  "title": "<Test Title>",
  "classLevel": "Class 12",
  "subject": "Physics",
  "level": "JEE Mains",
  "questionCount": 45,
  "timeMinutes": 120,
  "createdAt": "YYYY-MM-DD"
}
```

### 6. Run Automated Validator
```bash
python3 .agents/skills/create-mcq-test/scripts/validate_test.py public/tests/<slug>.json <expected_count>
```
Fix any reported issue until it exits `0` and prints `PASS`.

### 7. Auto-Publish & Auto-Sync (Zero Manual Hosting)
Never modify `src/App.jsx` when creating tests. Run the one-command publisher (validates JSON, pushes **only** `public/tests/` to GitHub `main` so Vercel auto-deploys in ~30 seconds, and auto-syncs the permanent link into **Dikki Coaching Hub → Content Library → Online MCQ Links**):
```bash
python3 scripts/publish_test.py <slug> <expected_count> "<Test Title>"
```
Output:
1. Live mobile student link (`https://dikkiinstitute.vercel.app/?test=<slug>`)
2. Breakdown of how many questions came from **Notes Creator** vs. **Online PYQs**
3. A **3-line WhatsApp-ready message** for the student batch.
