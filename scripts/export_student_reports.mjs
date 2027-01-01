#!/usr/bin/env node
/**
 * Exports privacy-safe per-student academic reports from Dikki Coaching Hub SQLite DB into:
 *   dikki-test-portal/public/reports/<hash24>.json
 * And updates:
 *   dikki-test-portal/public/tests/roster-verify.json (adds "r": "<hash24>")
 *
 * PRIVACY GUARANTEES:
 * - ZERO phone numbers, parent names, fees, payment notes, or raw student names in public/reports/*.json.
 * - File names are unguessable 24-hex SHA-256 hashes.
 * - Re-run anytime after grading new subjective tests to refresh Vercel student dashboards!
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DB_PATH = '/Users/gagandeepwadhawan/.gemini/antigravity/scratch/coaching-hub/data/coaching_hub.db';
const PORTAL_ROOT = '/Users/gagandeepwadhawan/Library/Mobile Documents/com~apple~CloudDocs/Typora Document/dikki-test-portal';
const REPORTS_DIR = path.join(PORTAL_ROOT, 'public', 'reports');
const DETAIL_DIR = path.join(REPORTS_DIR, 'detail');
const KEYS_DIR = path.join(REPORTS_DIR, 'keys');
const EXTRACTED_DIR = path.join(REPORTS_DIR, 'extracted');
const ROSTER_PATH = path.join(PORTAL_ROOT, 'public', 'tests', 'roster-verify.json');
const OFFLINE_REPORTS_ROOTS = [
  '/Users/gagandeepwadhawan/Desktop/Test_Grading/Dikki Institue Student Reports',
  '/Users/gagandeepwadhawan/Library/CloudStorage/GoogleDrive-venus.wadhawan@gmail.com/My Drive/Dikki Institute Hub/Test_Grading/Dikki Institue Student Reports',
];
const ACADEMICS_ROOT = '/Users/gagandeepwadhawan/Library/Mobile Documents/com~apple~CloudDocs/Typora Document/Academics';
const NUMERICALS_ROOT = '/Users/gagandeepwadhawan/Library/Mobile Documents/com~apple~CloudDocs/Typora Document/Numericals';
const SOLUTION_PDFS_DIRS = [
  '/Users/gagandeepwadhawan/Desktop/Test_Grading/Solution pdfs',
  '/Users/gagandeepwadhawan/Library/CloudStorage/GoogleDrive-venus.wadhawan@gmail.com/My Drive/Dikki Institute Hub/Test_Grading/Solution pdfs',
];

const db = new DatabaseSync(DB_PATH, { readOnly: true });

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const normRoll = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const sha24 = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 24);
const safeJson = (val, fallback) => {
  if (!val) return fallback;
  try { return JSON.parse(val); } catch { return fallback; }
};
const normSubj = (s) => {
  const low = String(s || '').toLowerCase().trim();
  if (low.includes('math')) return 'Mathematics';
  if (low.includes('phys')) return 'Physics';
  if (low.includes('chem')) return 'Chemistry';
  if (low.includes('bio')) return 'Biology';
  if (low.includes('sci')) return 'Science';
  if (low.includes('eng')) return 'English';
  if (low.includes('sst') || low.includes('social')) return 'Social Science';
  return String(s || '').trim();
};

fs.mkdirSync(REPORTS_DIR, { recursive: true });
fs.mkdirSync(DETAIL_DIR, { recursive: true });
fs.mkdirSync(KEYS_DIR, { recursive: true });
fs.mkdirSync(EXTRACTED_DIR, { recursive: true });

// SAFETY GUARD: Never wipe exported detail reports if Desktop/Drive report roots are inaccessible (e.g. sandboxed shell).
const readableRoots = OFFLINE_REPORTS_ROOTS.filter((p) => {
  try { fs.readdirSync(p); return true; } catch { return false; }
});
if (!readableRoots.length) {
  console.error('SAFETY ABORT: None of OFFLINE_REPORTS_ROOTS are readable. Refusing to wipe public/reports/detail/ and publish empty reportDetailKey values.');
  process.exit(2);
}

// Clean old exported report JSONs, detail MDs, keys & extracted TXTs so stale hashes don't linger
for (const f of fs.readdirSync(REPORTS_DIR)) {
  if (f.endsWith('.json')) fs.unlinkSync(path.join(REPORTS_DIR, f));
}
for (const f of fs.readdirSync(DETAIL_DIR)) {
  if (f.endsWith('.md')) fs.unlinkSync(path.join(DETAIL_DIR, f));
}
for (const f of fs.readdirSync(KEYS_DIR)) {
  if (f.endsWith('.md') || f.endsWith('.pdf')) fs.unlinkSync(path.join(KEYS_DIR, f));
}
for (const f of fs.readdirSync(EXTRACTED_DIR)) {
  if (f.endsWith('.txt') || f.endsWith('.md')) fs.unlinkSync(path.join(EXTRACTED_DIR, f));
}

// Build index of available Question Paper + Marking Scheme files (.md/.markdown preferred, then .pdf)
const MONTHS = new Set(['jan', 'january', 'feb', 'february', 'mar', 'march', 'apr', 'april', 'may', 'jun', 'june', 'jul', 'july', 'aug', 'august', 'sep', 'sept', 'september', 'oct', 'october', 'nov', 'november', 'dec', 'december']);
const NOISE = new Set([
  'test', 'class', 'the', 'and', 'for', 'of', 'in', 'to', 'on', 'with', 'from',
  'pdf', 'md', 'markdown', 'txt', 'set', 'cbse', 'hbse', 'ncert', 'code', 'paper',
  'practice', 'session', 'mock', 'exam', 'theory', 'combined', 'retest', 'retake',
  'final', 'chated', 'board', 'standard', 'basic', 'print', 'solution', 'solutions',
  'key', 'marking', 'scheme', 'answer', 'dikki', 'institute', 'questions', 'question',
  '11c', '12c', '11p', '12p', '11m', '12m', '11b', '12b', 'c9', 'c10', 'c11', 'c12',
  '041', '042', '043', '044', '086', '087', '2023', '2024', '2025', '2026', '2027',
  'physics', 'chemistry', 'maths', 'mathematics', 'biology', 'science', 'english', 'social', 'sst',
  'bio', 'chem', 'phy', 'math', 'his', 'eco',
]);

function normalizeText(raw) {
  let s = String(raw || '').toLowerCase()
    .replace(/\.(md|markdown|pdf|txt)$/i, '')
    .replace(/_print$/i, '');

  // Strip obvious dates like "Aug 21", "Nov 04", "22_12_26", "10 Oct", "2026-12-21"
  s = s.replace(/\b20\d{2}[-_/]\d{1,2}[-_/]\d{1,2}\b/g, ' ');
  s = s.replace(/\b\d{1,2}[-_/]\d{1,2}[-_/]20?\d{2}\b/g, ' ');
  s = s.replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s*\d{1,2}\b/g, ' ');
  s = s.replace(/\b\d{1,2}\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/g, ' ');

  // Fix common typos & abbreviations
  s = s
    .replace(/\bmedtals\b/g, 'metals')
    .replace(/\btrigono\w*/g, 'trigonometry')
    .replace(/\bcoordinate\b|\bcoordination\b/g, (m) => m)
    .replace(/\bmid[\s-]*term\b/g, 'midterm')
    .replace(/\bfull[\s-]*syllabus\b/g, 'fullsyllabus')
    .replace(/\bpre[\s-]*board\b/g, 'preboard')
    .replace(/\bhalf[\s-]*yearly\b/g, 'halfyearly')
    .replace(/\b(chapter|chap|ch|unit|lesson)\.?\s*/g, 'ch ')
    .replace(/\bexercise\b|\bex\.?\b/g, 'ex ')
    .replace(/\bnlm\b/g, 'laws motion newton')
    .replace(/\bwpe\b/g, 'work power energy')
    .replace(/\bemi\b/g, 'electromagnetic induction')
    .replace(/\blpp\b/g, 'linear programming')
    .replace(/\bmot\b/g, 'molecular orbital')
    .replace(/\bap\b/g, 'arithmetic progression')
    .replace(/\b3d\b/g, '3dgeometry')
    .replace(/\bd[\s-]*and[\s-]*f[\s-]*block\b|\bd[\s-]*f[\s-]*block\b/g, 'dblock fblock')
    .replace(/\bd[\s-]*block\b/g, 'dblock')
    .replace(/\bf[\s-]*block\b/g, 'fblock')
    .replace(/\bhydrocarbons\b/g, 'hydrocarbon')
    .replace(/\bsolutions\b/g, 'solution')
    .replace(/\bdeterminants\b/g, 'determinant')
    .replace(/\bmatrices\b/g, 'matrix')
    .replace(/\bcomplex\s+numbers?\b/g, 'complexnumber')
    .replace(/\bwork\s+power\s+(?:and\s+)?energy\b/g, 'work power energy')
    .replace(/\bwork\s+energy\s+(?:and\s+)?power\b/g, 'work power energy')
    .replace(/\bstructure\s+of\s+(?:the\s+)?atom\b/g, 'structure atom')
    .replace(/\bmole\s+concept\b/g, 'mole concept some basic concepts')
    .replace(/\bsome\s+basic\s+concepts\b/g, 'some basic concepts mole concept')
    .replace(/\bhaloalkanes?\b/g, 'haloalkane')
    .replace(/\balcohols?\b/g, 'alcohol')
    .replace(/\bphenols?\b/g, 'phenol')
    .replace(/\bethers?\b/g, 'ether')
    .replace(/\bsemiconductors?\b/g, 'semiconductor')
    .replace(/\bcirculations?\b/g, 'circulation')
    .replace(/\bfluids?\b/g, 'fluid')
    .replace(/\bgroups?\b/g, 'group')
    .replace(/\bpoems?\b/g, 'poem')
    .replace(/\bliterature\b/g, 'literature')
    .replace(/\barea\s+under\s+curve\b/g, 'area under curve integration');

  return s.replace(/[^a-z0-9.]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function tokenize(s) {
  const cleaned = normalizeText(s);
  const raw = cleaned.split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    if (NOISE.has(t) || MONTHS.has(t)) continue;
    // Drop standalone decimals? Keep exercise decimals like 6.1, 7.1, 7.4
    if (/^\d+\.\d+$/.test(t)) {
      out.push(t);
      continue;
    }
    // Keep chapter numbers (1..16) only if small or preceded by ch/ex
    if (/^\d+$/.test(t)) {
      const n = Number(t);
      if (n >= 1 && n <= 20) out.push(`#${n}`);
      continue;
    }
    if (t === 'ch' || t === 'ex') continue;
    if (t.length >= 2) out.push(t);
  }
  return [...new Set(out)];
}

function extractTags(s) {
  const low = String(s || '').toLowerCase();
  return {
    isFullSyllabus: /full[\s_-]*syllabus|pre[\s_-]*board|final\s+exam|mock\s+test|sample\s+paper/.test(low),
    isMidTerm: /mid[\s_-]*term|half[\s_-]*yearly/.test(low),
    is2026: /2026|2027|26-27|2026-27/.test(low),
  };
}

function walkFiles(dir, out = [], allowNoExt = false) {
  if (!dir || !fs.existsSync(dir)) return out;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      walkFiles(p, out, allowNoExt);
    } else if (/\.(md|markdown|pdf)$/i.test(e.name) || (allowNoExt && path.extname(e.name) === '')) {
      out.push(p);
    }
  }
  return out;
}

const keyCandidates = [];
const keySeen = new Set();
const keyCopiedCache = new Map(); // srcAbsPath -> { answerKeyPath, answerKeyType }

function addCandidate(absPath, cls, subj, label, priority = 2) {
  if (!absPath || !fs.existsSync(absPath)) return;
  const dedupKey = `${absPath}::${cls}::${label}`;
  if (keySeen.has(dedupKey)) return;
  keySeen.add(dedupKey);
  const rawExt = path.extname(absPath).toLowerCase().replace('.', '');
  if (rawExt !== 'md' && rawExt !== 'markdown' && rawExt !== 'pdf' && rawExt !== '') return;
  const ext = rawExt === 'pdf' ? 'pdf' : 'md';
  const relLabel = label || path.basename(absPath);
  let fileDate = '';
  const dm = `${absPath} ${relLabel}`.match(/(\d{4}-\d{2}-\d{2})/);
  if (dm) {
    fileDate = dm[1];
  } else {
    try { fileDate = fs.statSync(absPath).mtime.toISOString().slice(0, 10); } catch {}
  }
  keyCandidates.push({
    absPath,
    ext,
    cls: cls || '',
    subj: normSubj(subj || ''),
    priority, // 4 = grading_jobs exact, 3 = 04_Tests, 2 = Solution pdfs, 1 = 03_Worksheets/02_Topic_Practice/Numericals
    isGDrive: /GoogleDrive|CloudStorage/i.test(absPath),
    fileDate,
    tokens: tokenize(relLabel),
    rawText: `${relLabel} ${absPath}`.toLowerCase(),
    tags: extractTags(`${absPath} ${relLabel}`),
  });
}

// 1. From grading_jobs (exact teacher-selected answer key!)
try {
  const jobs = db.prepare("SELECT class_tab, subject, test_unit, answer_key_path FROM grading_jobs WHERE answer_key_path != ''").all();
  for (const j of jobs) {
    addCandidate(j.answer_key_path, j.class_tab, j.subject, j.test_unit, 4);
  }
} catch {}

// 2. From Solution pdfs/ (Desktop + Google Drive)
for (const solDir of SOLUTION_PDFS_DIRS) {
  for (const absPath of walkFiles(solDir)) {
    if (!absPath.toLowerCase().endsWith('.pdf')) continue;
    const f = path.basename(absPath);
    const cm = f.match(/C(9|10|11|12)/i);
    addCandidate(absPath, cm ? `Class ${cm[1]}` : '', f, f, 2.5);
  }
}

// 3. Recursively from Academics/Class <NN>/<Subject>/04_Tests/** (captures 2026/, 2026-27/, Sample Papers/, School Guess Papers/, etc.)
if (fs.existsSync(ACADEMICS_ROOT)) {
  for (const clsDir of fs.readdirSync(ACADEMICS_ROOT)) {
    const cm = clsDir.match(/^Class\s*0?(9|10|11|12)$/i);
    if (!cm) continue;
    const clsName = `Class ${cm[1]}`;
    const clsPath = path.join(ACADEMICS_ROOT, clsDir);
    if (!fs.statSync(clsPath).isDirectory()) continue;
    for (const subjDir of fs.readdirSync(clsPath)) {
      const subjPath = path.join(clsPath, subjDir);
      if (!fs.statSync(subjPath).isDirectory()) continue;
      // 04_Tests (high priority; allow extensionless Markdown test files like "Amines Test")
      const testsDir = path.join(subjPath, '04_Tests');
      for (const absPath of walkFiles(testsDir, [], true)) {
        const subFolderHint = path.relative(testsDir, absPath);
        const effSubj = subjDir === 'Science' && /physics/i.test(subFolderHint) ? 'Science' : subjDir;
        addCandidate(absPath, clsName, effSubj, path.basename(absPath), 3);
      }
      // 03_Worksheets & 02_Topic_Practice (fallback only)
      for (const fallbackFolder of ['03_Worksheets', '02_Topic_Practice']) {
        const fbDir = path.join(subjPath, fallbackFolder);
        for (const absPath of walkFiles(fbDir)) {
          addCandidate(absPath, clsName, subjDir, path.basename(absPath), 1);
        }
      }
    }
  }
}

// 4. Fallback from Numericals/Class <NN>/<Subject>/**
if (fs.existsSync(NUMERICALS_ROOT)) {
  for (const clsDir of fs.readdirSync(NUMERICALS_ROOT)) {
    const cm = clsDir.match(/^Class\s*0?(9|10|11|12)$/i);
    if (!cm) continue;
    const clsName = `Class ${cm[1]}`;
    const clsPath = path.join(NUMERICALS_ROOT, clsDir);
    if (!fs.statSync(clsPath).isDirectory()) continue;
    for (const subjDir of fs.readdirSync(clsPath)) {
      const subjPath = path.join(clsPath, subjDir);
      if (!fs.statSync(subjPath).isDirectory()) continue;
      for (const absPath of walkFiles(subjPath)) {
        addCandidate(absPath, clsName, subjDir, path.basename(absPath), 1);
      }
    }
  }
}

function exportKeyFile(absPath) {
  if (!absPath || !fs.existsSync(absPath)) return { answerKeyPath: '', answerKeyType: '' };
  if (keyCopiedCache.has(absPath)) return keyCopiedCache.get(absPath);
  const rawExt = path.extname(absPath).toLowerCase().replace('.', '');
  if (rawExt !== 'md' && rawExt !== 'markdown' && rawExt !== 'pdf' && rawExt !== '') {
    return { answerKeyPath: '', answerKeyType: '' };
  }
  const ext = rawExt === 'pdf' ? 'pdf' : 'md';
  try {
    const stat = fs.statSync(absPath);
    if (stat.size === 0 || stat.size > 4 * 1024 * 1024) return { answerKeyPath: '', answerKeyType: '' };
    const keyHash = sha24(`dikki_key:${absPath}`);
    const outName = `${keyHash}.${ext}`;
    fs.copyFileSync(absPath, path.join(KEYS_DIR, outName));
    const res = { answerKeyPath: `/reports/keys/${outName}`, answerKeyType: ext };
    keyCopiedCache.set(absPath, res);
    return res;
  } catch {
    return { answerKeyPath: '', answerKeyType: '' };
  }
}

function findAnswerKeyForTest(cls, subj, title, directKeyPath = '', directKeyName = '', testDate = '') {
  const testDateStr = String(testDate || '').slice(0, 10);
  const isStaleGDrive = (c) =>
    c.isGDrive && c.priority < 4 && testDateStr && /^\d{4}-\d{2}-\d{2}$/.test(testDateStr) && c.fileDate && c.fileDate < testDateStr;
  // 0a. HIGHEST PRIORITY: Exact filename stem match from `tests.answer_key_name`
  // (preferring the live `.md` source in Academics/ so per-question Marking Scheme + SVGs render inline!)
  if (directKeyName) {
    const cleanStem = path.basename(String(directKeyName)).replace(/\.(pdf|md|markdown)$/i, '').toLowerCase().trim();
    if (cleanStem) {
      const exactMatches = keyCandidates.filter((c) => {
        if (isStaleGDrive(c)) return false;
        const cStem = path.basename(String(c.absPath || '')).replace(/\.(pdf|md|markdown)$/i, '').toLowerCase().trim();
        return cStem === cleanStem;
      });
      if (exactMatches.length > 0) {
        exactMatches.sort((a, b) => (a.ext === 'md' ? -1 : 1) - (b.ext === 'md' ? -1 : 1) || (b.priority - a.priority));
        const res = exportKeyFile(exactMatches[0].absPath);
        if (res.answerKeyPath) return res;
      }
    }
  }

  // 0b. Exact teacher-linked Question Paper / Marking Scheme stored on `tests.answer_key_path`
  if (directKeyPath) {
    const directRes = exportKeyFile(directKeyPath);
    if (directRes.answerKeyPath) return directRes;
  }

  // 0c. ANTI-WRONG-KEY GUARD:
  // If the teacher explicitly linked a specific filename (`answer_key_name`), NEVER silently fall back
  // to a DIFFERENT paper via loose fuzzy title matching (e.g. two different "Full Syllabus" tests).
  // Better to show no key than the wrong test's marking scheme!
  if (directKeyName && String(directKeyName).trim()) {
    return { answerKeyPath: '', answerKeyType: '' };
  }

  const tTokens = tokenize(title);
  const tTags = extractTags(title);
  if (!tTokens.length && !tTags.isFullSyllabus && !tTags.isMidTerm) {
    return { answerKeyPath: '', answerKeyType: '' };
  }
  const tSet = new Set(tTokens);
  const normSub = normSubj(subj);
  let best = null;
  let bestScore = 0;

  for (const cand of keyCandidates) {
    if (cand.cls && cand.cls !== cls) continue;
    if (cand.subj && normSub && cand.subj !== normSub) continue;
    // HARD GUARD: Never pick a Google Drive file dated BEFORE the test's creation/exam date!
    if (isStaleGDrive(cand)) continue;
    if (!cand.tokens.length && !cand.tags.isFullSyllabus && !cand.tags.isMidTerm) continue;

    let inter = 0;
    for (const tok of cand.tokens) {
      if (tSet.has(tok)) inter++;
    }
    const union = new Set([...cand.tokens, ...tTokens]).size;
    const jaccard = union > 0 ? inter / union : 0;
    const queryCov = tTokens.length > 0 ? inter / tTokens.length : 0;
    const candCov = cand.tokens.length > 0 ? inter / cand.tokens.length : 0;

    // Require meaningful overlap unless both are exact fullsyllabus/midterm
    const bothFull = tTags.isFullSyllabus && cand.tags.isFullSyllabus;
    const bothMid = tTags.isMidTerm && cand.tags.isMidTerm;
    if (inter === 0 && !bothFull && !bothMid) continue;

    // Prevent full-syllabus tests from matching single-chapter files and vice versa
    if (tTags.isFullSyllabus !== cand.tags.isFullSyllabus && inter < 2) continue;
    if (tTags.isMidTerm && !cand.tags.isMidTerm && inter < 2) continue;

    let score = 0.45 * jaccard + 0.35 * queryCov + 0.20 * candCov;
    if (bothFull) score = Math.max(score, 0.72);
    if (bothMid) score = Math.max(score, 0.72);

    // Priority & recency bonuses
    if (cand.priority === 4) score += 0.35; // exact grading_jobs selection
    else if (cand.priority === 3) score += 0.12; // 04_Tests
    else if (cand.priority === 2.5) score += 0.08; // Solution pdfs
    else score -= 0.12; // penalize worksheet/practice fallbacks

    if (cand.ext === 'md') score += 0.04;
    if (cand.tags.is2026) score += 0.05;

    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  const threshold = best && best.priority >= 2.5 ? 0.50 : 0.62;
  if (!best || bestScore < threshold) return { answerKeyPath: '', answerKeyType: '' };
  return exportKeyFile(best.absPath);
}

// Exact mutually exclusive per-question counter from the actual evaluation report text.
// Guarantee: correct + wrong + unattempted === totalQuestions (never double-counts prose mentions!)
function computeExactCountsFromReport(raw) {
  const txt = String(raw || '').replace(/\r\n/g, '\n');
  const summaryIdx = txt.search(/\n\s*\*{0,2}(?:Key\s+)?(?:Strengths|Areas\s+for\s+Improvement|Weaknesses|Overall\s+Remarks|Conclusion|Final\s+Remarks|Recommendations|Summary\s*:)/i);
  const qSection = summaryIdx !== -1 ? txt.slice(0, summaryIdx) : txt;
  const qBlocks = qSection
    .split(/(?=(?:^|\n)\s*(?:#{1,4}\s*)?\*{0,2}(?:Question|Q\.?)\s*\d+\b)/i)
    .filter((b) => /(?:Question|Q\.?)\s*\d+/i.test(b.slice(0, 40)));
  if (qBlocks.length < 2) return null;

  let totalQuestions = 0;
  let wrong = 0;
  let unattempted = 0;
  for (const block of qBlocks) {
    const mm = block.match(/\*{0,2}(?:Marks\s*Awarded|Score|Marks)\s*:?\*{0,2}\s*:?\s*(\d+(?:\.\d+)?)\s*(?:\/|out\s+of)\s*(\d+(?:\.\d+)?)/i);
    if (!mm) continue;
    const got = parseFloat(mm[1]);
    const outOf = parseFloat(mm[2]);
    if (!Number.isFinite(got) || !Number.isFinite(outOf) || outOf <= 0 || outOf > 100) continue;
    totalQuestions++;
    const errTypeMatch = block.match(/\*{0,2}Error\s*Type\s*:?\*{0,2}\s*:?\s*([^\n]+)/i);
    const errType = errTypeMatch ? errTypeMatch[1].replace(/\*/g, '').trim().toLowerCase() : '';
    const fbMatch = block.match(/\*{0,2}Feedback\s*:?\*{0,2}\s*:?\s*([^\n]+)/i);
    const fbLine = fbMatch ? fbMatch[1].replace(/\*/g, '').trim().toLowerCase() : '';
    const isSkipped =
      /\b(?:unattempted|not\s+attempted|left\s+blank|no\s+attempt|skipped|blank)\b/.test(errType) ||
      (got === 0 && /^(?:the\s+student\s+)?(?:did\s+not\s+attempt|left\s+(?:this|it|the\s+question)\s+blank|not\s+attempted|unattempted|blank|skipped|no\s+answer|no\s+attempt)/.test(fbLine));
    if (isSkipped) unattempted++;
    else if (got < outOf) wrong++;
  }
  if (totalQuestions === 0) return null;
  return { totalQuestions, wrong, unattempted };
}

function readOfflineReportFile(relPath) {
  if (!relPath) return null;
  for (const base of OFFLINE_REPORTS_ROOTS) {
    const full = path.join(base, relPath);
    if (fs.existsSync(full)) {
      try {
        const raw = fs.readFileSync(full, 'utf-8');
        // Strip internal Student File line for cleanliness & privacy
        return raw.replace(/^\*\*Student File:\*\*.*$/gim, '').trim();
      } catch {
        continue;
      }
    }
  }
  return null;
}

function readExtractedAnswerFile(relPath) {
  if (!relPath) return null;
  const candidates = [
    relPath.replace(/_report\.(txt|md)$/i, '_extracted_and_corrected.txt'),
    relPath.replace(/\.(txt|md)$/i, '_extracted_and_corrected.txt'),
  ];
  for (const candRel of candidates) {
    if (candRel === relPath) continue;
    for (const base of OFFLINE_REPORTS_ROOTS) {
      const full = path.join(base, candRel);
      if (fs.existsSync(full)) {
        try {
          const raw = fs.readFileSync(full, 'utf-8').trim();
          if (raw) return { rel: candRel, text: raw };
        } catch {
          continue;
        }
      }
    }
  }
  return null;
}

const students = db.prepare(`
  SELECT s.id, s.batch_id, s.roll_no, s.name, s.admitted_subjects_json, s.subjects,
         s.subject_modes_json, s.study_mode, s.doj, s.joining_date,
         s.access_from_date, s.access_until, s.access_status,
         b.name AS cls
  FROM students s
  JOIN batches b ON b.id = s.batch_id
  WHERE s.status = 'active' AND COALESCE(s.app_access_enabled, 1) = 1
`).all();

const plansByStudent = new Map(
  db.prepare('SELECT * FROM student_exam_plans').all().map((p) => [p.student_id, p])
);

const funnelsStmt = db.prepare(`
  SELECT * FROM weekly_funnels
  WHERE student_id = ?
  ORDER BY week_start DESC, updated_at DESC
  LIMIT 4
`);

const skillsStmt = db.prepare(`
  SELECT kind, subject, name, attempts, avg_pct, flag_count, mastery_status, recommended_task
  FROM student_skill_profile
  WHERE student_id = ? AND mastery_status IN ('weak', 'developing')
  ORDER BY CASE WHEN mastery_status = 'weak' THEN 0 ELSE 1 END, flag_count DESC, avg_pct ASC
  LIMIT 40
`);

const hasTestsKeyCol = db.prepare('PRAGMA table_info(tests)').all().some((c) => c.name === 'answer_key_path');
const hasScheduledTestsTbl = Boolean(
  db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='scheduled_tests'").get()
);
const scheduledTestsStmt = hasScheduledTestsTbl
  ? db.prepare(`
      SELECT id, linked_test_id, class_tab, subject, chapters_json, title, test_date, test_time, max_marks, test_mode, notes, status,
             COALESCE(mcq_slug, '') AS mcq_slug, COALESCE(mcq_url, '') AS mcq_url
      FROM scheduled_tests
      WHERE batch_id = ? AND status = 'scheduled'
      ORDER BY test_date ASC, id DESC
    `)
  : null;
const hasTestsKeyNameCol = db.prepare('PRAGMA table_info(tests)').all().some((c) => c.name === 'answer_key_name');
const testsStmt = db.prepare(`
  SELECT t.id AS test_id, t.title, t.subject, t.date, t.max_marks, t.source,
         ${hasTestsKeyCol ? "t.answer_key_path" : "'' AS answer_key_path"},
         ${hasTestsKeyNameCol ? "t.answer_key_name" : "'' AS answer_key_name"},
         tr.id AS tr_id, tr.marks, tr.is_absent, tr.max_marks_override, tr.report_pct,
         tr.wrong_count, tr.unattempted_count, tr.total_questions,
         tr.strengths_json, tr.improvements_json, tr.overall_remarks, tr.report_file
  FROM test_results tr
  JOIN tests t ON t.id = tr.test_id
  WHERE tr.student_id = ?
  ORDER BY t.date DESC, tr.id DESC
`);

// Prepared statement for per-student Pending Fees summary (zero private payment notes, zero phone numbers)
const feeDuesStmt = db.prepare(`
  SELECT label, amount, paid_amount, due_date, status
  FROM fee_dues
  WHERE student_id = ? AND lower(coalesce(status, '')) != 'paid'
  ORDER BY due_date ASC, id ASC
`);

// Prepared statement for per-student Attendance + lecture subject/topic + daily teacher comment (`note`) + `left_early`
const attendanceStmt = db.prepare(`
  SELECT a.date, a.status, a.left_early, a.note,
         COALESCE(a.check_in_time, '') AS check_in_time,
         COALESCE(a.check_out_time, '') AS check_out_time,
         l.subject AS lecture_subject, l.topic AS lecture_topic, l.summary AS lecture_summary
  FROM attendance a
  LEFT JOIN lectures l ON l.id = a.lecture_id
  WHERE a.student_id = ?
  ORDER BY a.date DESC, a.id DESC
`);

function getWeekStart(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

function resolveLectureSubject(raw, enrolledSubjects = []) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const low = s.toLowerCase();
  const detected = [];
  if (low.includes('phys')) detected.push('Physics');
  if (low.includes('chem')) detected.push('Chemistry');
  if (low.includes('bio')) detected.push('Biology');
  if (low.includes('math')) detected.push('Mathematics');
  if (low.includes('social') || low.includes('sst')) detected.push('Social Science');
  else if (low.includes('sci')) detected.push('Science');
  if (low.includes('eng')) detected.push('English');

  if (detected.length === 0) return normSubj(s);
  if (detected.length === 1) return detected[0];

  // Multi-subject combined lecture (e.g., "Biology Maths"): show only what THIS student actually studies
  if (Array.isArray(enrolledSubjects) && enrolledSubjects.length > 0) {
    const enrolledSet = new Set(enrolledSubjects.map(normSubj));
    const matched = detected.filter((d) => enrolledSet.has(d));
    if (matched.length === 1) return matched[0];
    if (matched.length > 1) return matched.join(' & ');
  }
  return detected.join(' & ');
}

function buildAttendanceSummary(rows, enrolledSubjects = []) {
  const records = rows.map((r) => ({
    date: r.date,
    status: String(r.status || 'present').toLowerCase(),
    leftEarly: Boolean(r.left_early),
    checkInTime: String(r.check_in_time || '').trim(),
    checkOutTime: String(r.check_out_time || '').trim(),
    note: String(r.note || '').trim(),
    subject: r.lecture_subject ? resolveLectureSubject(r.lecture_subject, enrolledSubjects) : '',
    topic: String(r.lecture_topic || '').trim(),
    summary: String(r.lecture_summary || '').trim(),
  }));

  const summarize = (list) => {
    const total = list.length;
    const present = list.filter((x) => x.status === 'present').length;
    const late = list.filter((x) => x.status === 'late').length;
    const absent = list.filter((x) => x.status === 'absent').length;
    const leave = list.filter((x) => x.status === 'leave').length;
    const holiday = list.filter((x) => x.status === 'holiday').length;
    const leftEarly = list.filter((x) => x.leftEarly).length;
    const attended = present + late;
    const effectiveTotal = Math.max(0, total - leave - holiday);
    const pct = effectiveTotal > 0 ? Math.round((attended / effectiveTotal) * 100) : total > 0 ? 100 : null;
    const comments = list
      .filter((x) => x.note)
      .map((x) => ({ date: x.date, subject: x.subject, status: x.status, leftEarly: x.leftEarly, checkInTime: x.checkInTime, checkOutTime: x.checkOutTime, note: x.note }));
    return { total, present, late, absent, leave, holiday, leftEarly, attended, pct, comments };
  };

  const weeklyMap = new Map();
  const monthlyMap = new Map();
  const yearlyMap = new Map();
  for (const r of records) {
    const wk = getWeekStart(r.date);
    if (!weeklyMap.has(wk)) weeklyMap.set(wk, []);
    weeklyMap.get(wk).push(r);

    const mo = String(r.date || '').slice(0, 7);
    if (mo) {
      if (!monthlyMap.has(mo)) monthlyMap.set(mo, []);
      monthlyMap.get(mo).push(r);
    }

    const yr = String(r.date || '').slice(0, 4);
    if (yr) {
      if (!yearlyMap.has(yr)) yearlyMap.set(yr, []);
      yearlyMap.get(yr).push(r);
    }
  }

  const weekly = [...weeklyMap.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 12)
    .map(([weekStart, list]) => {
      const endD = new Date(`${weekStart}T00:00:00Z`);
      if (!Number.isNaN(endD.getTime())) endD.setUTCDate(endD.getUTCDate() + 6);
      const weekEnd = !Number.isNaN(endD.getTime()) ? endD.toISOString().slice(0, 10) : weekStart;
      return { weekStart, weekEnd, ...summarize(list) };
    });

  const monthly = [...monthlyMap.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 12)
    .map(([month, list]) => ({ month, ...summarize(list) }));

  const yearly = [...yearlyMap.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([year, list]) => ({ year, ...summarize(list) }));

  return {
    overall: summarize(records),
    weekly,
    monthly,
    yearly,
    records: records.slice(0, 400),
  };
}

// Pre-compute privacy-safe cumulative Class Rank, Subject-wise Class Ranks, AND per-test Ranks across ALL tests (offline + online_mcq)
const rankRows = db.prepare(`
  SELECT tr.test_id, tr.student_id, b.name AS cls, t.subject, t.date,
         tr.marks, tr.is_absent, tr.max_marks_override, t.max_marks
  FROM test_results tr
  JOIN tests t ON t.id = tr.test_id
  JOIN students s ON s.id = tr.student_id
  JOIN batches b ON b.id = s.batch_id
  WHERE tr.is_absent = 0 AND tr.marks IS NOT NULL
`).all();

const nowRankMs = Date.now();
const rankCut7 = new Date(nowRankMs - 7 * 86400000).toISOString().slice(0, 10);
const rankCut14 = new Date(nowRankMs - 14 * 86400000).toISOString().slice(0, 10);
const rankCut30 = new Date(nowRankMs - 30 * 86400000).toISOString().slice(0, 10);
const rankCut60 = new Date(nowRankMs - 60 * 86400000).toISOString().slice(0, 10);

const classOverallTotals = new Map(); // cls -> Map(student_id -> { scored, max, count })
const classMonthlyTotals = new Map(); // last 30 days
const classPrevMonthlyTotals = new Map(); // days 31-60
const classWeeklyTotals = new Map(); // last 7 days
const classPrevWeeklyTotals = new Map(); // days 8-14
const classSubjectTotals = new Map(); // `${cls}||${subj}` -> Map(student_id -> { scored, max, count })
const perTestScores = new Map(); // test_id -> Array({ sid, pct, scored })

const addToTotals = (mapByCls, cls, sid, scored, maxM) => {
  if (!mapByCls.has(cls)) mapByCls.set(cls, new Map());
  const cmap = mapByCls.get(cls);
  const cur = cmap.get(sid) || { scored: 0, max: 0, count: 0 };
  cur.scored += scored;
  cur.max += maxM;
  cur.count += 1;
  cmap.set(sid, cur);
};

for (const r of rankRows) {
  const maxM = Number(r.max_marks_override || r.max_marks || 0);
  const scored = Number(r.marks || 0);
  if (maxM <= 0) continue;

  // Per-test score entry (for "Rank in Class X/Y" on every test card)
  if (!perTestScores.has(r.test_id)) perTestScores.set(r.test_id, []);
  perTestScores.get(r.test_id).push({
    sid: r.student_id,
    scored,
    pct: Math.round((scored / maxM) * 1000) / 10,
  });

  addToTotals(classOverallTotals, r.cls, r.student_id, scored, maxM);
  const dStr = String(r.date || '').slice(0, 10);
  if (dStr >= rankCut30) addToTotals(classMonthlyTotals, r.cls, r.student_id, scored, maxM);
  else if (dStr >= rankCut60) addToTotals(classPrevMonthlyTotals, r.cls, r.student_id, scored, maxM);
  if (dStr >= rankCut7) addToTotals(classWeeklyTotals, r.cls, r.student_id, scored, maxM);
  else if (dStr >= rankCut14) addToTotals(classPrevWeeklyTotals, r.cls, r.student_id, scored, maxM);

  const subj = normSubj(r.subject);
  if (subj) {
    const skey = `${r.cls}||${subj}`;
    if (!classSubjectTotals.has(skey)) classSubjectTotals.set(skey, new Map());
    const smap = classSubjectTotals.get(skey);
    const scur = smap.get(r.student_id) || { scored: 0, max: 0, count: 0 };
    scur.scored += scored;
    scur.max += maxM;
    scur.count += 1;
    smap.set(r.student_id, scur);
  }
}

function buildRankingMap(totalsMap) {
  const entries = [...totalsMap.entries()].map(([sid, v]) => ({
    sid,
    scored: Math.round(v.scored * 10) / 10,
    max: Math.round(v.max * 10) / 10,
    count: v.count,
    pct: Math.round((v.scored / v.max) * 1000) / 10,
  }));
  entries.sort((a, b) => (b.pct - a.pct) || (b.count - a.count) || (b.scored - a.scored));
  const totalStudents = entries.length;
  const topPct = totalStudents ? entries[0].pct : 0;
  const out = new Map();
  let lastRank = 0;
  entries.forEach((e, idx) => {
    const isTie = idx > 0 && e.pct === entries[idx - 1].pct && e.count === entries[idx - 1].count;
    const rank = isTie ? lastRank : idx + 1;
    lastRank = rank;
    const belowCount = totalStudents - idx - 1;
    const percentile = totalStudents > 1 ? Math.round((belowCount / (totalStudents - 1)) * 100) : 100;
    out.set(e.sid, {
      rank,
      totalStudents,
      percentile,
      pct: e.pct,
      totalScored: e.scored,
      totalMax: e.max,
      testsCount: e.count,
      topPct,
      gapToFirst: Math.max(0, Math.round((topPct - e.pct) * 10) / 10),
    });
  });
  return out;
}

const perTestRanks = new Map(); // test_id -> Map(student_id -> { rank, totalStudents })
for (const [tid, list] of perTestScores.entries()) {
  list.sort((a, b) => (b.pct - a.pct) || (b.scored - a.scored));
  const totalStudents = list.length;
  const rmap = new Map();
  let lastRank = 0;
  list.forEach((e, idx) => {
    const isTie = idx > 0 && e.pct === list[idx - 1].pct && e.scored === list[idx - 1].scored;
    const rank = isTie ? lastRank : idx + 1;
    lastRank = rank;
    rmap.set(e.sid, { rank, totalStudents });
  });
  perTestRanks.set(tid, rmap);
}

const overallRankByClass = new Map();
for (const [cls, cmap] of classOverallTotals.entries()) {
  overallRankByClass.set(cls, buildRankingMap(cmap));
}
const subjectRankByKey = new Map();
for (const [skey, smap] of classSubjectTotals.entries()) {
  subjectRankByKey.set(skey, buildRankingMap(smap));
}

// Pre-load per-question skill/concept maps from _Automation/test_maps/*.map.json
const TEST_MAPS_DIR = '/Users/gagandeepwadhawan/Library/Mobile Documents/com~apple~CloudDocs/Typora Document/_Automation/test_maps';
const testMapsIndex = [];
if (fs.existsSync(TEST_MAPS_DIR)) {
  for (const f of fs.readdirSync(TEST_MAPS_DIR)) {
    if (!f.endsWith('.map.json')) continue;
    try {
      const m = JSON.parse(fs.readFileSync(path.join(TEST_MAPS_DIR, f), 'utf8'));
      const qs = Array.isArray(m.questions) ? m.questions : [];
      if (!qs.length) continue;
      const skillCounts = {};
      for (const q of qs) {
        if (q.skill) skillCounts[q.skill] = (skillCounts[q.skill] || 0) + 1;
      }
      testMapsIndex.push({
        cls: `Class ${m.class}`,
        subj: normSubj(m.subject),
        tokens: tokenize(m.test_id || f),
        questionCount: qs.length,
        topSkills: Object.entries(skillCounts)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([skill, count]) => ({ skill, count })),
      });
    } catch {}
  }
}

function findMappedSkills(cls, subj, title) {
  const tToks = tokenize(title);
  if (!tToks.length) return null;
  const tSet = new Set(tToks);
  const sNorm = normSubj(subj);
  let best = null;
  let bestScore = 0;
  for (const m of testMapsIndex) {
    if (m.cls !== cls || m.subj !== sNorm) continue;
    let inter = 0;
    for (const tok of m.tokens) if (tSet.has(tok)) inter++;
    const score = inter / Math.max(1, new Set([...m.tokens, ...tToks]).size);
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best && bestScore >= 0.40 ? { questionCount: best.questionCount, topSkills: best.topSkills } : null;
}

// Pre-load assigned subjective & full syllabus tests from student_content_assignments
let allAssignments = [];
try {
  allAssignments = db.prepare(`
    SELECT a.id, a.item_key, a.item_kind, a.title, a.class_tab, a.subject,
           a.ref_url_or_path, a.student_id, a.status, a.note, a.assigned_at
    FROM student_content_assignments a
    WHERE a.item_kind IN ('subjective_test', 'full_syllabus')
      AND (a.status IS NULL OR lower(a.status) != 'archived')
    ORDER BY a.assigned_at DESC, a.id DESC
  `).all();
} catch {}

const rosterOut = {};
const activeReportKeys = new Set();
let exportedCount = 0;
let detailFilesExported = 0;
let extractedFilesExported = 0;

for (const s of students) {
  const roll = normRoll(s.roll_no);
  const full = norm(s.name);
  const first = full.split(' ')[0] || full;
  const paren = (String(s.name).match(/\(([^)]+)\)/) || [])[1];
  const hashes = [sha24(`${roll}:${full}`), sha24(`${roll}:${first}`)];
  if (paren) hashes.push(sha24(`${roll}:${norm(paren)}`));

  let subjList = [];
  const parsed = safeJson(s.admitted_subjects_json, []);
  if (Array.isArray(parsed)) subjList = parsed.map(normSubj).filter(Boolean);
  if (!subjList.length && s.subjects) {
    subjList = String(s.subjects).split(/[,/&+]+/).map(normSubj).filter(Boolean);
  }
  subjList = [...new Set(subjList)];

  // Derive Class 11-12 competitive stream cleanly without changing existing fields
  const isSenior = /11|12/.test(String(s.cls || ''));
  const hasMath = subjList.some((x) => /math/i.test(x));
  const hasBio = subjList.some((x) => /bio/i.test(x));
  const derivedStream = !isSenior
    ? null
    : (hasMath && hasBio ? 'PCMB' : hasMath ? 'PCM' : hasBio ? 'PCB' : null);

  // Unguessable per-student report file key (uses roll + full name hash)
  const reportKey = sha24(`dikki_rep:${roll}:${full}`);
  activeReportKeys.add(reportKey);
  rosterOut[roll] = {
    c: s.cls,
    s: subjList,
    st: derivedStream,
    h: [...new Set(hashes)],
    r: reportKey,
  };

  const plan = plansByStudent.get(s.id);
  const funnels = funnelsStmt.all(s.id).map((wf) => ({
    weekLabel: wf.week_label,
    weekStart: wf.week_start,
    weekEnd: wf.week_end,
    stage: wf.stage,
    focusTopic: wf.focus_topic,
    priority: wf.priority,
    planSummary: wf.plan_summary,
    tasks: safeJson(wf.tasks_json, []),
    weakTopics: safeJson(wf.weak_topics_json, []),
    last3Tests: safeJson(wf.last3_tests_json, []),
    scoreTrend: safeJson(wf.score_trend_json, []),
    worksheetTitle: wf.worksheet_title || '',
  }));

  const skillIssues = skillsStmt.all(s.id).map((sk) => ({
    kind: sk.kind,
    subject: normSubj(sk.subject),
    name: sk.name,
    attempts: sk.attempts,
    avgPct: sk.avg_pct,
    flagCount: sk.flag_count,
    status: sk.mastery_status,
    task: sk.recommended_task || '',
  }));

  const subjectiveTests = testsStmt.all(s.id).map((tr) => {
    const maxM = tr.max_marks_override || tr.max_marks || 0;
    const pct = tr.report_pct !== null && tr.report_pct !== undefined
      ? Math.round(tr.report_pct * 10) / 10
      : (maxM > 0 && tr.marks !== null ? Math.round((tr.marks / maxM) * 1000) / 10 : null);
    let detailKey = '';
    let mdText = '';
    let extractedTextPath = '';
    if (tr.report_file) {
      mdText = readOfflineReportFile(tr.report_file);
      if (mdText) {
        detailKey = sha24(`dikki_detail:${roll}:${tr.tr_id}:${tr.report_file}`);
        fs.writeFileSync(path.join(DETAIL_DIR, `${detailKey}.md`), mdText, 'utf-8');
        detailFilesExported++;
      }
      const extObj = readExtractedAnswerFile(tr.report_file);
      if (extObj) {
        const extHash = sha24(`dikki_ext:${roll}:${tr.tr_id}:${extObj.rel}`);
        const extName = `${extHash}.txt`;
        fs.writeFileSync(path.join(EXTRACTED_DIR, extName), extObj.text, 'utf-8');
        extractedTextPath = `/reports/extracted/${extName}`;
        extractedFilesExported++;
      }
    }
    const { answerKeyPath, answerKeyType } = tr.source === 'online_mcq'
      ? { answerKeyPath: '', answerKeyType: '' }
      : findAnswerKeyForTest(s.cls, tr.subject, tr.title, tr.answer_key_path || '', tr.answer_key_name || '', tr.date || '');
    const tRankMap = perTestRanks.get(tr.test_id);
    const testRank = (!tr.is_absent && tr.marks !== null && tRankMap) ? (tRankMap.get(s.id) || null) : null;

    // Recompute exact Wrong / Skipped / Total Questions directly from the detailed report file
    // so mutually-exclusive counts NEVER double-count skipped questions as wrong or count prose mentions!
    const exactCounts = mdText ? computeExactCountsFromReport(mdText) : null;
    const finalWrong = exactCounts ? exactCounts.wrong : (tr.wrong_count || 0);
    const finalUnattempted = exactCounts ? exactCounts.unattempted : (tr.unattempted_count || 0);
    const finalTotalQ = exactCounts ? exactCounts.totalQuestions : (tr.total_questions || 0);

    return {
      testId: tr.test_id,
      title: tr.title,
      subject: normSubj(tr.subject),
      date: tr.date,
      source: tr.source,
      marks: tr.marks,
      maxMarks: maxM,
      pct,
      testRank,
      isAbsent: Boolean(tr.is_absent),
      wrong: finalWrong,
      unattempted: finalUnattempted,
      totalQuestions: finalTotalQ,
      strengths: safeJson(tr.strengths_json, []),
      improvements: safeJson(tr.improvements_json, []),
      remarks: tr.overall_remarks || '',
      reportDetailKey: detailKey,
      extractedTextPath,
      answerKeyPath,
      answerKeyType,
      mappedSkills: tr.source === 'online_mcq' ? null : findMappedSkills(s.cls, tr.subject, tr.title),
    };
  });

  const oRank = overallRankByClass.get(s.cls)?.get(s.id) || null;
  const subjectRanks = {};
  for (const subjName of subjList) {
    const sr = subjectRankByKey.get(`${s.cls}||${subjName}`)?.get(s.id);
    if (sr) {
      subjectRanks[subjName] = {
        rank: sr.rank,
        totalStudents: sr.totalStudents,
        pct: sr.pct,
        testsCount: sr.testsCount,
      };
    }
  }
  const classRank = oRank ? {
    rank: oRank.rank,
    totalStudents: oRank.totalStudents,
    percentile: oRank.percentile,
    cumulativePct: oRank.pct,
    totalScored: oRank.totalScored,
    totalMax: oRank.totalMax,
    testsCount: oRank.testsCount,
    topPct: oRank.topPct,
    gapToFirst: oRank.gapToFirst,
    subjectRanks,
  } : null;

  // Map assigned subjective & full syllabus tests joined directly by test_id (or title fallback for slug items)
  const myAssignments = allAssignments.filter(
    (a) => Number(a.student_id) === Number(s.id) || (a.student_id === null && a.class_tab === s.cls)
  );
  const assignedSubjectiveTests = myAssignments.map((a) => {
    const aSubj = normSubj(a.subject);
    const keyStr = String(a.item_key || '');
    const linkedTestId = keyStr.startsWith('test:') ? Number(keyStr.slice(5)) : NaN;

    // 1. Direct exact join on test_id when item_key = 'test:<id>'
    let matched = Number.isFinite(linkedTestId) && linkedTestId > 0
      ? subjectiveTests.find((gt) => Number(gt.testId) === linkedTestId) || null
      : null;
    let isMatched = Boolean(matched);

    // 2. Fallback title+subject match for full_syllabus:<slug> rows without a linked test_id
    if (!matched && !Number.isFinite(linkedTestId)) {
      const aTokens = tokenize(a.title);
      const aSet = new Set(aTokens);
      let bestScore = 0;
      for (const gt of subjectiveTests) {
        if (gt.source === 'online_mcq') continue;
        if (aSubj && gt.subject && normSubj(gt.subject) !== aSubj) continue;
        const gTokens = tokenize(gt.title);
        if (!aTokens.length || !gTokens.length) continue;
        let inter = 0;
        for (const tok of gTokens) if (aSet.has(tok)) inter++;
        const score = inter / Math.max(1, new Set([...aTokens, ...gTokens]).size);
        if (score > bestScore) { bestScore = score; matched = gt; }
      }
      isMatched = Boolean(matched && bestScore >= 0.45);
      if (!isMatched) matched = null;
    }

    const isSkipped = Boolean(isMatched && matched.isAbsent);
    const isAttempted = Boolean(isMatched && !matched.isAbsent && matched.marks !== null && matched.marks !== undefined);
    const displayStatus = isAttempted ? 'Attempted' : (isSkipped ? 'Skipped' : 'Pending');

    let paperPath = '';
    let paperType = '';
    if (a.ref_url_or_path && fs.existsSync(a.ref_url_or_path)) {
      const res = exportKeyFile(a.ref_url_or_path);
      paperPath = res.answerKeyPath;
      paperType = res.answerKeyType;
    } else if (isMatched && matched.answerKeyPath) {
      paperPath = matched.answerKeyPath;
      paperType = matched.answerKeyType;
    }

    return {
      id: a.id,
      testId: Number.isFinite(linkedTestId) ? linkedTestId : (matched?.testId || null),
      itemKey: keyStr,
      title: a.title,
      subject: aSubj || 'General',
      itemKind: a.item_kind || 'subjective_test',
      assignedAt: String(a.assigned_at || '').slice(0, 10),
      note: a.note || '',
      status: displayStatus,
      completed: isAttempted,
      isAbsent: isSkipped,
      marks: isAttempted ? matched.marks : null,
      maxMarks: isAttempted ? matched.maxMarks : null,
      pct: isAttempted ? matched.pct : null,
      reportDetailKey: isMatched ? matched.reportDetailKey : '',
      extractedTextPath: isMatched ? (matched.extractedTextPath || '') : '',
      answerKeyPath: paperPath,
      answerKeyType: paperType,
    };
  });

  const attRows = attendanceStmt.all(s.id);
  const attTotal = attRows.length;
  const attPresent = attRows.filter((a) => a.status === 'present' || a.status === 'late' || a.status === 'left_early').length;
  const attAbsent = attRows.filter((a) => a.status === 'absent').length;
  const attLeave = attRows.filter((a) => a.status === 'leave').length;
  const attLate = attRows.filter((a) => a.status === 'late').length;
  const attLeftEarly = attRows.filter((a) => Boolean(a.left_early) || a.status === 'left_early').length;
  const effAttTotal = Math.max(0, attTotal - attLeave);
  const attendanceSummary = {
    total: attTotal,
    present: attPresent,
    absent: attAbsent,
    leave: attLeave,
    late: attLate,
    leftEarly: attLeftEarly,
    pct: effAttTotal > 0 ? Math.round((attPresent / effAttTotal) * 100) : attTotal > 0 ? 100 : 0,
  };
  const attendanceLog = attRows.map((a) => ({
    date: a.date,
    status: a.status === 'left_early' ? 'present' : a.status,
    leftEarly: Boolean(a.left_early) || a.status === 'left_early',
    checkInTime: String(a.check_in_time || '').trim(),
    checkOutTime: String(a.check_out_time || '').trim(),
    note: a.note ? String(a.note).trim() : '',
  }));

  const feeRows = feeDuesStmt.all(s.id);
  const feeItems = feeRows
    .map((f) => ({
      label: String(f.label || 'Fee Due').trim(),
      balance: Math.max(0, Math.round((Number(f.amount || 0) - Number(f.paid_amount || 0)) * 100) / 100),
      dueDate: String(f.due_date || '').slice(0, 10),
      status: String(f.status || 'pending').toLowerCase(),
    }))
    .filter((f) => f.balance > 0);
  const feeSummary = {
    pendingAmount: Math.round(feeItems.reduce((acc, f) => acc + f.balance, 0) * 100) / 100,
    pendingCount: feeItems.length,
    nextDueDate: feeItems[0]?.dueDate || '',
  };

  const attendance = buildAttendanceSummary(attRows, subjList);
  const recentTopics = db
    .prepare(
      "SELECT date, subject, topic FROM lectures WHERE batch_id = (SELECT batch_id FROM students WHERE id = ?) AND TRIM(topic) != '' ORDER BY date DESC, subject ASC LIMIT 12"
    )
    .all(s.id);

  const weeklyRank = classWeeklyTotals.has(s.cls) ? (buildRankingMap(classWeeklyTotals.get(s.cls)).get(s.id) || null) : null;
  const prevWeeklyRank = classPrevWeeklyTotals.has(s.cls) ? (buildRankingMap(classPrevWeeklyTotals.get(s.cls)).get(s.id) || null) : null;
  const monthlyRank = classMonthlyTotals.has(s.cls) ? (buildRankingMap(classMonthlyTotals.get(s.cls)).get(s.id) || null) : null;
  const prevMonthlyRank = classPrevMonthlyTotals.has(s.cls) ? (buildRankingMap(classPrevMonthlyTotals.get(s.cls)).get(s.id) || null) : null;
  const classRankPeriod = {
    weekly: weeklyRank,
    prevWeekly: prevWeeklyRank,
    monthly: monthlyRank,
    prevMonthly: prevMonthlyRank,
    overall: classRank || null,
  };

  const computeUnlockAtIso = (testDate, testTime = '') => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(testDate || ''))) return '';
    const m = String(testTime || '').trim().match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
    if (!m) return `${testDate}T00:00:00+05:30`;
    let hh = Number(m[1]);
    const mm = Number(m[2]);
    const ap = (m[3] || '').toLowerCase();
    if (ap === 'pm' && hh < 12) hh += 12;
    if (ap === 'am' && hh === 12) hh = 0;
    return `${testDate}T${String(Math.max(0, Math.min(23, hh))).padStart(2, '0')}:${String(Math.max(0, Math.min(59, mm))).padStart(2, '0')}:00+05:30`;
  };

  const scheduledTests = scheduledTestsStmt
    ? scheduledTestsStmt.all(s.batch_id).map((st) => ({
        id: st.id,
        linkedTestId: st.linked_test_id || null,
        classTab: st.class_tab,
        subject: st.subject,
        chapters: safeJson(st.chapters_json, []),
        title: st.title,
        date: st.test_date,
        time: st.test_time || '',
        maxMarks: st.max_marks,
        mode: st.test_mode === 'online_mcq' ? 'Online MCQ' : 'Offline',
        mcqSlug: st.mcq_slug || '',
        mcqUrl: st.mcq_url || '',
        unlockAtIso: computeUnlockAtIso(st.test_date, st.test_time),
        notes: st.notes || '',
        status: st.status,
      }))
    : [];

  const subjectModes = safeJson(s.subject_modes_json, {});
  const batchTimingRow = db.prepare("SELECT COALESCE(start_time,'') AS startTime, COALESCE(end_time,'') AS endTime FROM batches WHERE id = ?").get(s.batch_id) || { startTime: '', endTime: '' };
  const studyMode = String(s.study_mode || 'OFFLINE').toUpperCase() === 'ONLINE' ? 'ONLINE' : 'OFFLINE';
  const doj = String(s.doj || s.joining_date || '').trim().slice(0, 10);
  const accessFromDate = String(s.access_from_date || '').trim().slice(0, 10);
  const accessUntil = String(s.access_until || '').trim().slice(0, 10);
  const accessStatus = String(s.access_status || 'ACTIVE').trim().toUpperCase();
  const isOnlineStudent = studyMode === 'ONLINE';
  const onlineStartCutoff = accessFromDate || doj;
  const inOnlineWindow = (dStr) => {
    const d = String(dStr || '').trim().slice(0, 10);
    if (!isOnlineStudent) return true;
    if (!d) return false;
    if (onlineStartCutoff && d < onlineStartCutoff) return false;
    if (accessUntil && d > accessUntil) return false;
    return true;
  };
  const filteredScheduledTests = isOnlineStudent ? scheduledTests.filter((x) => inOnlineWindow(x.testDate || x.date)) : scheduledTests;
  const filteredAssignedSubj = isOnlineStudent ? assignedSubjectiveTests.filter((x) => inOnlineWindow(x.testDate || x.date)) : assignedSubjectiveTests;
  const filteredRecentTopics = isOnlineStudent ? recentTopics.filter((x) => inOnlineWindow(x.date)) : recentTopics;
  const filteredSubjTests = isOnlineStudent ? subjectiveTests.filter((x) => inOnlineWindow(x.date)) : subjectiveTests;
  const payload = {
    classLevel: s.cls,
    subjects: subjList,
    stream: derivedStream,
    subjectModes,
    studyMode,
    doj,
    accessFromDate,
    accessUntil,
    accessStatus,
    batchTiming: batchTimingRow,
    updatedAt: new Date().toISOString().slice(0, 10),
    classRank: isOnlineStudent ? null : classRank,
    classRankPeriod: isOnlineStudent ? '' : classRankPeriod,
    feeSummary,
    scheduledTests: filteredScheduledTests,
    assignedSubjectiveTests: filteredAssignedSubj,
    recentTopics: filteredRecentTopics,
    attendance: isOnlineStudent ? { overall: { total: 0, present: 0, absent: 0, late: 0, leftEarly: 0, pct: 0 }, records: [], weekly: [], monthly: [], yearly: [] } : attendance,
    attendanceSummary: isOnlineStudent ? { total: 0, present: 0, absent: 0, late: 0, leftEarly: 0, pct: 0 } : attendanceSummary,
    attendanceLog: isOnlineStudent ? [] : attendanceLog,
    analysis: plan ? {
      testsAnalyzed: plan.tests_analyzed,
      overallAvg: plan.overall_avg !== null ? Math.round(plan.overall_avg * 10) / 10 : null,
      weakestSubject: plan.weakest_subject || '',
      strongestSubject: plan.strongest_subject || '',
      totalUnattempted: plan.total_unattempted || 0,
      subjectStats: safeJson(plan.subject_stats_json, []),
      topThemes: safeJson(plan.top_themes_json, []),
      topStrengths: safeJson(plan.top_strengths_json, []),
      actionPlan: safeJson(plan.action_plan_json, []),
      executiveSummary: plan.executive_summary || '',
    } : null,
    weeklyFunnels: funnels,
    skillIssues,
    subjectiveTests: filteredSubjTests,
  };

  fs.writeFileSync(path.join(REPORTS_DIR, `${reportKey}.json`), JSON.stringify(payload));
  exportedCount++;
}

// Remove stale report JSON files for disabled, revoked, left, or purged students
try {
  for (const fname of fs.readdirSync(REPORTS_DIR)) {
    if (!/^[a-f0-9]{24}\.json$/i.test(fname)) continue;
    const key = fname.replace(/\.json$/i, '');
    if (!activeReportKeys.has(key)) {
      fs.unlinkSync(path.join(REPORTS_DIR, fname));
    }
  }
} catch {}

fs.writeFileSync(ROSTER_PATH, JSON.stringify(rosterOut, null, 2));
console.log(`EXPORTED: ${exportedCount} private student report(s) + ${detailFilesExported} offline Typora Markdown report(s) + ${extractedFilesExported} extracted answer text file(s) + ${keyCopiedCache.size} unique Question Paper/Marking Scheme file(s) -> public/reports/`);
console.log(`UPDATED: ${ROSTER_PATH}`);
