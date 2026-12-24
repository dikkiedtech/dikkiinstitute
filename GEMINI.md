# Dikki Institute — MCQ Test Portal Rules

- **Syllabus Compliance:** Every question must strictly follow the latest **2026–27 Rationalised Syllabus** for **JEE Mains (NTA)**, **NEET UG (NMC/NTA)**, **NDA (UPSC)**, or **CBSE Board (Classes 9–12)**. Never include deleted NCERT topics.
  - *Class 9 Mandatory New NCERT Books:* Mathematics = ***Ganita Manjari*** (`iemh101–206`, 14 chapters), Science = ***Exploration*** (`iesc101–113`, 13 chapters). Zero legacy books.
- **Engine Protection:** Never modify `src/App.jsx` when generating a new test. Only create/update JSON files inside `public/tests/`.
- **Data Privacy:** Never commit or push files from `reference-bank/` to GitHub.
- **Verification First:** Never trust scraped/online answer keys blindly. Every numerical calculation, unit conversion, chemical equation, and `correct` index (`0` to `3`) must be independently verified using Python before saving.
- **Typora-Grade LaTeX Math & Chemistry Rendering:** The portal renders **KaTeX** identically to Typora (`$...$` inline, `$$...$$` display, `\frac`, `\sqrt`, `\int`, `\vec`, `\text{...}`, `\xrightarrow{}`). Always balance every `$` and `$$` delimiter properly (JSON-escape backslashes as `\\`), and never put `$` inside `<svg>` strings.
- **Diagrams & Images in MCQs:** Whenever an online MCQ requires a diagram (circuits, ray optics, graphs, FBDs, chemical structures, geometry, biology sketches), include either a crisp inline `"svg"` string (explicit `viewBox`, dark strokes, legible labels, **zero `$` signs**) or an `"image"` path saved inside `public/images/` (never broken external links).
