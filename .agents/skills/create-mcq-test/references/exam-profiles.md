# Exam Profiles — Dikki Institute MCQ Test Portal (NTA 2025–26 & CBSE 2026–27)

Load the matching profile below whenever generating a test via `/create-mcq-test`.

---

## Mandatory Question-Level Metadata (All Competitive Tests)
Every question in **JEE Mains** and **NEET UG** tests **must** include:
- `"questionType"`: `"mcq"` | `"numerical"` *(NVT integer/decimal)*
- `"difficulty"`: `"easy"` | `"medium"` | `"hard"`
- `"archetype"`: `"multi_numerical"` | `"experimental_skill"` | `"statement"` | `"assertion_reason"` | `"match"` | `"how_many"` | `"graph_svg"` | `"reagent_sequence"` | `"concept_trap"` | `"ncert_exception"` | `"ncert_line"`
- `"sourceType"`: `"pyq"` | `"pyq_adapted"` | `"nta_pattern_original"`
  - **ZERO FAKE PYQ RULE:** Use `"sourceType": "pyq"` **ONLY** when the question is verified directly from a real PYQ file in `reference-bank/`. For newly authored NTA-level items, use `"nta_pattern_original"` or `"pyq_adapted"` — **never** invent fake exam years or shifts to pass a quota.
  - Enforce the `≥ 50% pyq` gate **only** when a verified PYQ file exists in `reference-bank/` for the requested chapter.
- `"conceptsTested"`: array of 1–3 exact micro-concept names
- `"idealTimeSec"`: target solve time in seconds (`45` NEET Bio, `90` NEET Phy/Chem & JEE Phy/Chem, `120–150` JEE Maths)
- **4-Part Self-Explanatory Step-by-Step `explanation` (ZERO skipped steps):** Every explanation must contain:
  1. **`Concept:`** Core law, NCERT line, or formula tested (plain English)
  2. **`Steps:`** Zero-skip step-by-step working (**Given → Formula → Every substitution & algebraic/unit step → Final Answer with SI unit**) — never jump steps or write `"solving gives"`
  3. **`Fast Method:`** Clean exam-hall shortcut / sanity check (where applicable)
  4. **`Trap Alert:`** Exactly why the main distractor tricks students (unit error, sign error, factor of 2, swapped order, half-true statement, etc.)

---

## What "Easy / Medium / Hard" Actually Means in NTA Exams (NEVER School-Level!)

> **CRITICAL RULE:** In **NEET UG** and **JEE Mains**, `"easy"` does **NOT** mean CBSE/board-easy. Even an `"easy"` question must be **real NTA competitive quality** that triggers `-1` if a student skips a detail.

| Level | Real **NEET UG** Standard (Bio `45s` / Phy-Chem `90s`) | Real **JEE Mains** Standard (`90–150s`) | **Banned** (Low-Level / CBSE Only) |
| :--- | :--- | :--- | :--- |
| **Easy** *(Speed Ranker)* | Sharp **exact NCERT line**, exception, reagent name, or crisp 1-step ratio/formula with **real exam distractors**. | Clean **2-idea application** or standard formula with a subtle **sign / unit / limiting-case** distractor. | *"Define..."*, *"SI unit of..."*, *"Who discovered..."*, plain plug-in numbers with random options. |
| **Medium** *(NTA Core)* | **Statement I & II**, **Match List I–II**, **Assertion–Reason**, or 2-step Phy/Chem conceptual-numerical with unit/sign trap. | **2-to-3 step linked-concept numerical**, graph reading, Organic `A → B → C` sequence, or Inorganic trend + exception. | Single-fact textbook recall disguised as a long paragraph. |
| **Hard** *(Rank Decider)* | **"How many of the following..."** (4–6 statements), bold **`INCORRECT` / `NOT`** multi-line trap, or tricky NCERT table/diagram/post-2025 Phy-Chem numerical. | **Cross-chapter multi-concept** problem, **Experimental Skills** error/Vernier/Meter-Bridge trap, edge-case Calculus/Algebra, or integer NVT requiring exact precision. | Out-of-syllabus trivia or brute-force messy arithmetic with no concept depth. |

---

## 1. JEE Mains (NTA 2025–26)
- **Official NTA 2025–26 Pattern:**
  - **Section A:** Single-choice **MCQs** (`"questionType": "mcq"`, `+4 / -1 / 0`).
  - **Section B:** **Mandatory Numerical Value Type (NVT)** (`"questionType": "numerical"`, **`+4 / -1 / 0` — ZERO optional questions**).
  - Full mock per subject: `20 MCQs (Sec A) + 5 Mandatory NVT (Sec B) = 25 Qs`. For custom 30–50Q practice sets, keep `~80% mcq / ~20% numerical` unless teacher requests MCQ-only.
- **Default Timer:** `120` min (`45–50` Qs) or `60` min (`25–30` Qs).
- **Instant Check:** `allowInstantCheck: false`.
- **Target Difficulty Mix:** **≤ 25% Easy** (non-trivial quick formula) | **50% Medium** (2-step / linked concept) | **≥ 25% Hard** (multi-concept / trap / edge case).
- **Subject-Specific NTA Archetype Profiles:**
  - **JEE Physics:** Multi-concept numericals (`≥ 45%`) + **Experimental Skills** (`Vernier Callipers`, `Screw Gauge`, `Meter Bridge`, `Potentiometer/Galvanometer`, `Optical Bench`, error analysis) + **Graph / Match-List** (`≥ 15%` inline `<svg>` with zero `$`).
  - **JEE Chemistry:** Balanced **Physical** (multi-step numericals & NVT) + **Inorganic** (NCERT exceptions, periodic/bonding trends, coordination **Match-List**) + **Organic** (`A → B → C` multi-step reagent sequences, stereochemistry & mechanism traps).
  - **JEE Mathematics:** Multi-concept cross-chapter problems (e.g., matrices + determinants + sequences, calculus + inequalities, complex + geometry). **Reject trivial 1-step formula plugs.**
- **Hard CBSE-Recall Ban:** Reject pure 1-line definitions (*"Define..."*, *"What is the SI unit of..."*, *"Who discovered..."*, *"State the law..."*).
- **Strict Source Gate:** **DO NOT** pull CBSE `03_Worksheets/` or `04_Tests/` into JEE Mains tests. Source only from `reference-bank/`, `NEET/JEE PYQs`, `HC Verma`, `Objective Physics`, `Numericals/` (JEE level), or fresh `"nta_pattern_original"` problems.
- **Strictly Excluded — JEE Main Deleted Topics (Verified NTA 2025–26):**
  - *Physics:* Communication Systems, Transistors, Cyclotron, Earth's Magnetism, Radioactivity (alpha/beta/gamma decay law), Carnot Engine, Resolving Power of Microscope/Telescope, Potentiometer, Geostationary Satellites, Reynolds Number, Newton's Law of Cooling, Damped/Forced Oscillations & Resonance, Doppler Effect in Sound, Davisson–Germer Experiment, Resistor Colour Code, Quality Factor. *(IN syllabus: Experimental Skills — Vernier Callipers, Screw Gauge, Meter Bridge, Optical Bench.)*
  - *Chemistry:* States of Matter, Solid State, Surface Chemistry, Metallurgy (General Principles & Isolation), Hydrogen, s-Block Elements, Polymers, Chemistry in Everyday Life, Environmental Chemistry, Thomson & Rutherford Models. *(IN syllabus: p-Block Groups 13–18 general trends + Principles Related to Practical Chemistry.)*
  - *Mathematics:* Mathematical Induction, Mathematical Reasoning, Tangents & Normals, Planes in 3D, Rolle's & Lagrange's MVT, Scalar & Vector Triple Products, Square Root of a Complex Number, Triangle Inequality, Elementary Transformations of Matrices, Heights & Distances.

---

## 2. NEET UG (NTA / NMC 2025–26)
- **Official NTA 2025–26 Pattern:**
  - **180 compulsory MCQs** (`45 Physics / 45 Chemistry / 90 Biology`, **zero optional Section B**, `180 min`).
  - **Marking Scheme:** `positiveMarks: 4`, `negativeMarks: 1` (`+4 / -1 / 0`).
  - **Instant Check:** `allowInstantCheck: false`.
- **Default Timer:** `45`–`60` min (`45–50` Qs) or `180` min (`180` Qs).
- **Target Difficulty Mix:** **≤ 40% Easy** (sharp NCERT line/ratio) | **45% Medium** (applied / statement / match) | **≥ 15% Hard** (multi-statement / tricky 2-step numerical).
- **Subject-Specific NTA Archetype Profiles:**
  - **NEET Biology (45s/Q):** Strictly **100% NCERT line-by-line** (zero out-of-NCERT trivia). Must include:
    - `≥ 30%` **Statement I/II**, **Match List I–II**, and **Assertion–Reason**
    - `≥ 15%` **"How many of the following statements/examples are correct?"**
    - Bold **`INCORRECT` / `NOT`** trap stems
    - Crisp **NCERT diagram inline `<svg>`** questions (zero `$`)
  - **NEET Physics & Chemistry (90s/Q):** **Post-2025 NTA standard** — 2-step conceptual-numericals, ratio/proportionality drills, NCERT table/exception traps, reaction sequences, and assertion–reason. **Not trivial 1-liners.**
- **Strict Source Gate:** **DO NOT** pull CBSE `03_Worksheets/` or `04_Tests/` into NEET tests. Source only from `reference-bank/`, `NEET PYQs`, NCERT line-by-line banks, or fresh `"nta_pattern_original"` problems.
- **Strictly Excluded — NEET UG Deleted Topics (Verified NMC/NTA 2025–26):**
  - *Physics:* Communication Systems, Transistors, Cyclotron, Earth's Magnetism, Radioactivity (alpha/beta/gamma decay laws), Carnot Engine, Geostationary Satellites, Reynolds Number, Newton's Law of Cooling, Damped/Forced Oscillations & Resonance, Doppler Effect in Sound, Davisson–Germer Experiment, Resolving Power. *(IN syllabus: Unit 20 Experimental Skills — Vernier Callipers, Screw Gauge, Simple Pendulum, Surface Tension, Viscosity, Resonance Column, Meter Bridge, Potentiometer, Optics/Diodes.)*
  - *Chemistry:* States of Matter, Solid State, Surface Chemistry, Metallurgy, Hydrogen, s-Block Elements, Polymers, Chemistry in Everyday Life, Environmental Chemistry. *(IN syllabus: p-Block general trends + Unit 20 Principles Related to Practical Chemistry.)*
  - *Biology:* Transport in Plants, Mineral Nutrition, Digestion and Absorption, Reproduction in Organisms, Strategies for Enhancement in Food Production, Environmental Issues, Ecological Succession & Nutrient Cycling. *(IN syllabus: Frog & added plant families — Malvaceae/Fabaceae/Solanaceae/Liliaceae/Gramineae/Compositae/Cruciferae per NMC bulletin.)*

---

## 3. NDA (UPSC)
- **Mathematics Paper:** `positiveMarks: 2.5`, `negativeMarks: 0.83` (`+2.5 / -0.83 / 0`).
- **GAT (English + Science / General Studies):** `positiveMarks: 4`, `negativeMarks: 1.33` (`+4 / -1.33 / 0`).
- **Instant Check:** `allowInstantCheck: false`.
- **Target Difficulty Mix:** **45% Easy** | **40% Medium** | **15% Hard**.
- **Archetypes:**
  - *Maths:* `≥ 50%` speed-solvable (<60s) identities/shortcuts + `≥ 20%` multi-concept property checks + `≥ 15%` statement-based.
  - *GAT:* `≥ 35%` UPSC statement-based (`Consider the following statements...`) + `≥ 40%` conceptual Science/GS/English + `≥ 15%` application/numerical.

---

## 4. CBSE / School Practice (Classes 9–12)
- **Marking Scheme:** `positiveMarks: 1`, `negativeMarks: 0` (unless teacher explicitly asks for `+4 / -1`).
- **Default Timer:** `0` (untimed) for practice, or `60`–`120` min for mock exams.
- **Instant Check:** `allowInstantCheck: true` for untimed practice; `false` for timed exams.
- **Target Difficulty Mix:** **30% Easy** | **45% Medium** | **25% Hard / Competency**.
- **Archetypes:** `≥ 20%` Assertion–Reason, `≥ 25%` competency/case-based, `≥ 15%` diagram/graph/formula-application.
- **CBSE Only Numerical MCQs Sub-Mode:** 100% numericals, Python-verified, step-by-step `Given → Formula → Substitution → Boxed Final Answer with SI Units`.
- **Class 9 Mandatory Books:** Maths = ***Ganita Manjari*** (`iemh101–206`), Science = ***Exploration*** (`iesc101–113`). Zero legacy books.

---

## Pre-Publish Exam Parity Audit (Mandatory in Final Summary)
Before running `publish_test.py`, include a 4-line audit confirming:
1. **Option Bias Check:** Exact `%` distribution of `A / B / C / D` (each **`≤ 38%`** for `≥ 10` MCQs).
2. **Difficulty & Archetype Mix:** Actual `Easy / Medium / Hard %` and `MCQ vs NVT`, `Numerical`, `Statement/A-R/Match`, `How many`, `SVG` counts vs. profile target.
3. **Provenance Honesty:** Exact counts of `"pyq"` (from `reference-bank/` only) vs. `"pyq_adapted"` vs. `"nta_pattern_original"`.
4. **Syllabus & Recall Guard:** `0` deleted topics and `0` disallowed CBSE-recall leaks.
