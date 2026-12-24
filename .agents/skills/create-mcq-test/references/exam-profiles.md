# Exam Profiles — Dikki Institute MCQ Test Portal (2026–27)

Load the matching profile below whenever generating a test via `/create-mcq-test`.

---

## 1. JEE Mains (NTA)
- **Marking Scheme:** `positiveMarks: 4`, `negativeMarks: 1` (displayed as `+4 / -1 / 0`).
- **Default Timer:** `120` min (`45–50` Qs) or `60` min (`30` Qs).
- **Instant Check:** `allowInstantCheck: false`.
- **Target Difficulty Mix:** **25% Easy** (direct formula) | **50% Medium** (2-step / standard PYQ) | **25% Hard** (multi-concept / trap / edge case).
- **Question Archetype Quotas:**
  - `≥ 40%` multi-concept numericals & calculations
  - `≥ 15%` graph / diagram / data-interpretation MCQs (inline `<svg>` with zero `$`)
  - `≤ 20%` direct conceptual / trend / statement-based MCQs
  - `≥ 20%` trap-distractor MCQs (unit conversion, sign error, factor of 2, limiting case)
- **Strictly Excluded (Deleted Topics):**
  - *Physics:* Communication Systems, Potentiometer, Transistors, Cyclotron, Earth's Magnetism, Radioactivity (α/β/γ decay laws), Carnot Engine.
  - *Chemistry:* States of Matter, Surface Chemistry, Metallurgy (General Principles & Isolation), Hydrogen, s-Block Elements, Polymers, Chemistry in Everyday Life.
  - *Mathematics:* Mathematical Induction, Mathematical Reasoning, Tangents & Normals, Planes in 3D.

---

## 2. NEET UG (NTA / NMC)
- **Marking Scheme:** `positiveMarks: 4`, `negativeMarks: 1` (`+4 / -1 / 0`).
- **Default Timer:** `45`–`60` min (`45–50` Qs).
- **Instant Check:** `allowInstantCheck: false`.
- **Target Difficulty Mix:** **40% Easy** (direct NCERT line) | **45% Medium** (applied / statement / match) | **15% Hard** (multi-statement / tricky numerical).
- **Question Archetype Quotas:**
  - `≥ 25%` **Statement I / II**, **Assertion–Reason**, and **Match-the-Following** MCQs
  - `≥ 35%` strictly **NCERT line-by-line** conceptual recall (exceptions, orders, examples)
  - `≥ 25%` fast 1-minute formula / ratio numericals *(Physics & Physical Chemistry)*
  - `≥ 10%` diagram / graph / reaction-pathway MCQs (inline `<svg>` with zero `$`)
- **Exclusions:** Follow latest NMC/NTA 2026–27 rationalised syllabus (zero deleted NCERT chapters/subtopics).

---

## 3. NDA (UPSC)
- **Mathematics Paper:** `positiveMarks: 2.5`, `negativeMarks: 0.83` (`+2.5 / -0.83 / 0`).
- **GAT (English + Science / General Studies):** `positiveMarks: 4`, `negativeMarks: 1.33` (`+4 / -1.33 / 0`).
- **Instant Check:** `allowInstantCheck: false`.
- **Target Difficulty Mix:** **45% Easy** (speed direct-formula / fact) | **40% Medium** (2-step / paired statement) | **15% Hard** (UPSC multi-statement / elimination).
- **Question Archetype Quotas:**
  - *Maths:* `≥ 50%` speed-solvable (<60s) standard identities/shortcuts + `≥ 20%` multi-concept property checks + `≥ 15%` statement-based (`I only`, `II only`, `Both`, `Neither`).
  - *GAT:* `≥ 35%` UPSC statement-based (`Consider the following statements...`) + `≥ 40%` direct conceptual Science/GS/English usage + `≥ 15%` real-life application / numerical.

---

## 4. CBSE / School Practice (Classes 9–12)
- **Marking Scheme:** `positiveMarks: 1`, `negativeMarks: 0` (no negative marking, unless the teacher explicitly asks for `+4 / -1`).
- **Default Timer:** `0` (untimed) for practice, or `60`–`120` min for mock exams.
- **Instant Check:** `allowInstantCheck: true` for untimed practice; `false` for timed exams.
- **Target Difficulty Mix:** **30% Easy** (Knowledge / Recall) | **45% Medium** (Understanding & Application) | **25% Hard / Competency** (HOTS / Analysis).
- **Question Archetype Quotas:**
  - `≥ 20%` **Assertion–Reason** MCQs (authentic CBSE 4-option phrasing)
  - `≥ 25%` competency / real-life scenario / mini case-based MCQs
  - `≥ 15%` diagram / graph / formula-application MCQs (inline `<svg>` with zero `$`)
- **CBSE Only Numerical MCQs Sub-Mode** *(inherits `dikki-numerical-creator` rules)*:
  - When **`Only Numerical MCQs`** is enabled for **CBSE / School Practice**, **100% of questions must be numerical/calculation-based MCQs** strictly inside the rationalised CBSE 2026–27 syllabus.
  - Calibrate strictly to the chosen **Difficulty Level**: **`NCERT`** (standard clean values), **`Board Level`** (exam-weightage SI-unit problems), **`HOTS / Competency`** (multi-step/tricky applications), or **`Mix`**.
  - Check **every** calculation, unit conversion, and `options[correct]` value independently in **Python**.
  - Write **every** `explanation` in clear, step-by-step **`Given → Formula → Substitution → Boxed Final Answer with SI Units`** format so students can learn directly from the Report Card.
- **Syllabus:** Strictly **CBSE 2026–27 rationalised NCERT syllabus**.
  - *Class 9 Mandatory Books:* Maths = ***Ganita Manjari*** (`iemh101–206`), Science = ***Exploration*** (`iesc101–113`). Zero legacy books.

---

## Pre-Publish Exam Parity Audit (Mandatory in Final Summary)
Before running `publish_test.py`, include a quick 3-line audit confirming:
1. Actual **Easy / Medium / Hard %** vs. the profile target above.
2. Actual **Archetype breakdown** (Statement/A-R/Match vs. Numerical vs. Diagram vs. Conceptual).
3. Confirmation of **0 deleted topics** + exact **Notes Creator vs. Online PYQ** question counts.
