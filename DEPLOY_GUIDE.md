# Dikki Test Portal — Free 3-Minute Deploy Guide (₹0)

## 1. Preview Locally
```bash
cd "dikki-test-portal"
npm install
npm run dev
```
Open: `http://localhost:5173/?test=class12-chem-solutions-board` *(or whatever port Vite prints)*.

## 2. Optional: Auto-Save Student Scores to Google Sheet
Follow the 5 steps inside `GOOGLE_SHEET_WEBHOOK.js` to get your free Apps Script Web App URL, then paste it into `SHEET_WEBHOOK_URL` in `src/App.jsx`.

## 3. Deploy Free on Vercel (Recommended) or Netlify
1. Push `dikki-test-portal/` to a **GitHub** repo (`reference-bank/` is already git-ignored so private PDFs never upload!).
2. Go to **vercel.com** (free Hobby plan) → **Add New Project** → import that repo.
3. Choose your name (e.g., `dikki-tests`) → click **Deploy** (Build Command: `npm run build`, Output Directory: `dist`).
4. Share your permanent student link on WhatsApp:
   `https://dikki-tests.vercel.app/?test=class12-chem-solutions-board`

Every future test added to `public/tests/` goes live automatically ~20 seconds after `git push`!
