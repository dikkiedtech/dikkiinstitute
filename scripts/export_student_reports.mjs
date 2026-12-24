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
const ROSTER_PATH = path.join(PORTAL_ROOT, 'public', 'tests', 'roster-verify.json');
const OFFLINE_REPORTS_ROOTS = [
  '/Users/gagandeepwadhawan/Desktop/Test_Grading/Dikki Institue Student Reports',
  '/Users/gagandeepwadhawan/Library/CloudStorage/GoogleDrive-venus.wadhawan@gmail.com/My Drive/Dikki Institute Hub/Test_Grading/Dikki Institue Student Reports',
];
const ACADEMICS_ROOT = '/Users/gagandeepwadhawan/Library/Mobile Documents/com~apple~CloudDocs/Typora Document/Academics';
const SOLUTION_PDFS_DIR = '/Users/gagandeepwadhawan/Desktop/Test_Grading/Solution pdfs';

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

// Clean old exported report JSONs, detail MDs & keys so stale hashes don't linger
for (const f of fs.readdirSync(REPORTS_DIR)) {
  if (f.endsWith('.json')) fs.unlinkSync(path.join(REPORTS_DIR, f));
}
for (const f of fs.readdirSync(DETAIL_DIR)) {
  if (f.endsWith('.md')) fs.unlinkSync(path.join(DETAIL_DIR, f));
}
for (const f of fs.readdirSync(KEYS_DIR)) {
  if (f.endsWith('.md') || f.endsWith('.pdf')) fs.unlinkSync(path.join(KEYS_DIR, f));
}

// Build index of available Question Paper + Marking Scheme files (.md preferred, then .pdf)
const tokenize = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/\.(md|pdf|txt)$/i, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !new Set(['test', 'class', 'the', 'and', 'for', 'of', 'in', 'full', 'syllabus', 'pdf', 'md', 'set', 'cbse']).has(t));

const keyCandidates = [];
const keyCopiedCache = new Map(); // srcAbsPath -> { answerKeyPath, answerKeyType }

function addCandidate(absPath, cls, subj, label) {
  if (!absPath || !fs.existsSync(absPath)) return;
  const ext = path.extname(absPath).toLowerCase().replace('.', '');
  if (ext !== 'md' && ext !== 'pdf') return;
  keyCandidates.push({
    absPath,
    ext,
    cls: cls || '',
    subj: normSubj(subj || ''),
    tokens: tokenize(label || path.basename(absPath)),
    baseNorm: path.basename(absPath, path.extname(absPath)).toLowerCase().replace(/[^a-z0-9]+/g, ''),
  });
}

// 1. From grading_jobs (exact teacher-selected answer key!)
try {
  const jobs = db.prepare("SELECT class_tab, subject, test_unit, answer_key_path FROM grading_jobs WHERE answer_key_path != ''").all();
  for (const j of jobs) {
    addCandidate(j.answer_key_path, j.class_tab, j.subject, j.test_unit);
  }
} catch {}

// 2. From Solution pdfs/
if (fs.existsSync(SOLUTION_PDFS_DIR)) {
  for (const f of fs.readdirSync(SOLUTION_PDFS_DIR)) {
    if (!f.toLowerCase().endsWith('.pdf')) continue;
    const cm = f.match(/C(9|10|11|12)/i);
    addCandidate(path.join(SOLUTION_PDFS_DIR, f), cm ? `Class ${cm[1]}` : '', f, f);
  }
}

// 3. From Academics/Class <NN>/<Subject>/04_Tests/*.md
if (fs.existsSync(ACADEMICS_ROOT)) {
  for (const clsDir of fs.readdirSync(ACADEMICS_ROOT)) {
    const cm = clsDir.match(/^Class\s*0?(9|10|11|12)$/i);
    if (!cm) continue;
    const clsName = `Class ${cm[1]}`;
    const clsPath = path.join(ACADEMICS_ROOT, clsDir);
    if (!fs.statSync(clsPath).isDirectory()) continue;
    for (const subjDir of fs.readdirSync(clsPath)) {
      const testsDir = path.join(clsPath, subjDir, '04_Tests');
      if (!fs.existsSync(testsDir)) continue;
      for (const f of fs.readdirSync(testsDir)) {
        if (!f.toLowerCase().endsWith('.md')) continue;
        addCandidate(path.join(testsDir, f), clsName, subjDir, f);
      }
    }
  }
}

function findAnswerKeyForTest(cls, subj, title) {
  const tTokens = tokenize(title);
  if (!tTokens.length) return { answerKeyPath: '', answerKeyType: '' };
  const tSet = new Set(tTokens);
  const normSub = normSubj(subj);
  let best = null;
  let bestScore = 0;

  for (const cand of keyCandidates) {
    if (cand.cls && cand.cls !== cls) continue;
    if (cand.subj && normSub && cand.subj !== normSub) continue;
    if (!cand.tokens.length) continue;
    let inter = 0;
    for (const tok of cand.tokens) {
      if (tSet.has(tok)) inter++;
    }
    const union = new Set([...cand.tokens, ...tTokens]).size;
    let score = union > 0 ? inter / union : 0;
    if (cand.ext === 'md') score += 0.05; // slightly prefer Typora Markdown when tied
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  if (!best || bestScore < 0.45) return { answerKeyPath: '', answerKeyType: '' };
  if (keyCopiedCache.has(best.absPath)) return keyCopiedCache.get(best.absPath);

  try {
    const stat = fs.statSync(best.absPath);
    if (stat.size > 4 * 1024 * 1024) return { answerKeyPath: '', answerKeyType: '' }; // keep repo snappy (<4 MB per key)
    const keyHash = sha24(`dikki_key:${best.absPath}`);
    const outName = `${keyHash}.${best.ext}`;
    fs.copyFileSync(best.absPath, path.join(KEYS_DIR, outName));
    const res = { answerKeyPath: `/reports/keys/${outName}`, answerKeyType: best.ext };
    keyCopiedCache.set(best.absPath, res);
    return res;
  } catch {
    return { answerKeyPath: '', answerKeyType: '' };
  }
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

const students = db.prepare(`
  SELECT s.id, s.roll_no, s.name, s.admitted_subjects_json, s.subjects, b.name AS cls
  FROM students s
  JOIN batches b ON b.id = s.batch_id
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

const testsStmt = db.prepare(`
  SELECT t.title, t.subject, t.date, t.max_marks, t.source,
         tr.id AS tr_id, tr.marks, tr.is_absent, tr.max_marks_override, tr.report_pct,
         tr.wrong_count, tr.unattempted_count, tr.total_questions,
         tr.strengths_json, tr.improvements_json, tr.overall_remarks, tr.report_file
  FROM test_results tr
  JOIN tests t ON t.id = tr.test_id
  WHERE tr.student_id = ?
  ORDER BY t.date DESC, tr.id DESC
`);

const rosterOut = {};
let exportedCount = 0;
let detailFilesExported = 0;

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

  // Unguessable per-student report file key (uses roll + full name hash)
  const reportKey = sha24(`dikki_rep:${roll}:${full}`);
  rosterOut[roll] = {
    c: s.cls,
    s: subjList,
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
    if (tr.report_file) {
      const mdText = readOfflineReportFile(tr.report_file);
      if (mdText) {
        detailKey = sha24(`dikki_detail:${roll}:${tr.tr_id}:${tr.report_file}`);
        fs.writeFileSync(path.join(DETAIL_DIR, `${detailKey}.md`), mdText, 'utf-8');
        detailFilesExported++;
      }
    }
    const { answerKeyPath, answerKeyType } = tr.source === 'online_mcq'
      ? { answerKeyPath: '', answerKeyType: '' }
      : findAnswerKeyForTest(s.cls, tr.subject, tr.title);
    return {
      title: tr.title,
      subject: normSubj(tr.subject),
      date: tr.date,
      source: tr.source,
      marks: tr.marks,
      maxMarks: maxM,
      pct,
      isAbsent: Boolean(tr.is_absent),
      wrong: tr.wrong_count || 0,
      unattempted: tr.unattempted_count || 0,
      totalQuestions: tr.total_questions || 0,
      strengths: safeJson(tr.strengths_json, []),
      improvements: safeJson(tr.improvements_json, []),
      remarks: tr.overall_remarks || '',
      reportDetailKey: detailKey,
      answerKeyPath,
      answerKeyType,
    };
  });

  const payload = {
    classLevel: s.cls,
    subjects: subjList,
    updatedAt: new Date().toISOString().slice(0, 10),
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
    subjectiveTests,
  };

  fs.writeFileSync(path.join(REPORTS_DIR, `${reportKey}.json`), JSON.stringify(payload));
  exportedCount++;
}

fs.writeFileSync(ROSTER_PATH, JSON.stringify(rosterOut, null, 2));
console.log(`EXPORTED: ${exportedCount} private student report(s) + ${detailFilesExported} offline Typora Markdown report(s) + ${keyCopiedCache.size} unique Question Paper/Marking Scheme file(s) -> public/reports/`);
console.log(`UPDATED: ${ROSTER_PATH}`);
