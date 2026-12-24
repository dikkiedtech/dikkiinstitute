---
name: create-mcq-test
description: Generates a verified CBSE or JEE Mains MCQ test JSON for Dikki Institute, validates all questions and calculations via Python, registers it in the portal index, deploys via Git, and outputs the live mobile-ready student link. Use whenever asked to create an MCQ test, practice quiz, DPP, or mock exam.
---

# Create Dikki Institute MCQ Test

Follow these steps strictly in order whenever the user requests a new MCQ test.

## Step 1: Parse Requirements
Extract the following parameters from the user's prompt. If any are omitted, apply the defaults in brackets:
- **Class & Subject:** e.g., Class 12 Physics, Class 11 Chemistry
- **Chapter(s) / Topics:** Exact chapter names (note any explicit exclusions like "except Purification")
- **Question Count:** Exact integer (e.g., `30`, `45`, `50`)
- **Difficulty / Exam Level:** `JEE Mains`, `CBSE Board`, or `School Practice`
- **Timer (`timeMinutes`):** Integer in minutes (default: `120` for 45–50 Qs JEE/Board; `60` for 30 Qs; `0` for untimed practice)
- **Marking Scheme:** `positiveMarks` / `negativeMarks` (default: `+4` / `-1` for JEE/Board; `+1` / `0` for School Practice)
- **Instant Answer Check (`allowInstantCheck`):** `true` for untimed practice, `false` for timed exams
- **Question Source:**
  - If the user specifies a file in `reference-bank/`, read that file and extract/adapt questions from it.
  - Otherwise, generate fresh, high-probability CBSE/JEE Mains 2026–27 questions.

## Step 2: Inspect the JSON Schema
Read `.agents/skills/create-mcq-test/references/test-schema.json` to ensure 100% adherence to all required keys and data types.

## Step 3: Draft & Verify Questions
1. Distribute questions evenly across the chapter's core subtopics (`topics` array).
2. For every numerical or formula-based question, write and execute a quick inline Python calculation to verify the exact numerical answer and confirm it matches `options[correct]`.
3. Ensure every question has:
   - Exactly 4 distinct options (`options` array of length 4).
   - A valid zero-based `correct` index (`0`, `1`, `2`, or `3`).
   - A concise, step-by-step `explanation` citing the exact formula, law, or NCERT concept.
   - Clean Unicode formatting (`²`, `³`, `⁻`, `→`, `Δ`, `μ`, `θ`, `H₂O`, `CO₂`) — no raw `$$` LaTeX blocks.

## Step 4: Save the Test JSON
Generate a clean, lowercase, hyphen-separated slug:
`<class>-<subject>-<topic-slug>-<level>`
*(Example: `class12-phy-wave-optics-jee`)*

Write the complete JSON file to:
`public/tests/<slug>.json`

## Step 5: Register in Master Index
Open `public/tests/index.json` (create it as `[]` if it doesn't exist) and append or update the entry for this test:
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

## Step 6: Run Automated QA Validator
Run:
```bash
python3 .agents/skills/create-mcq-test/scripts/validate_test.py "public/tests/<slug>.json"
```
Fix any reported issue before proceeding. Never modify `src/App.jsx` when creating tests.

## Step 7: Deploy & Return Student Link
If a Git remote is configured (and the user asks to deploy), stage **only** `public/tests/<slug>.json` and `public/tests/index.json` (never `reference-bank/`), commit, and push. Output the live test link (`?test=<slug>`).
