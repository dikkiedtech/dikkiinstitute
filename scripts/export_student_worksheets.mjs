#!/usr/bin/env node
/**
 * Automated Worksheet Publisher for Dikki Student Portal.
 * Scans Academics/Class <NN>/<Subject>/03_Worksheets/ (local files only, st_blocks > 0)
 * Parses YAML frontmatter + auto-infers question counts, marks, breakdown & chapters.
 * Strips Blueprint / Audit / Teacher-only sections before writing hashed public .md files.
 * Optional targeting via YAML `assigned_to` or coaching_hub.db `student_content_assignments` (item_kind='worksheet').
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const PORTAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKSPACE_ROOT = path.resolve(PORTAL_ROOT, '..');
const ACADEMICS_ROOT = path.join(WORKSPACE_ROOT, 'Academics');
const DB_PATH = '/Users/gagandeepwadhawan/.gemini/antigravity/scratch/coaching-hub/data/coaching_hub.db';
const OUT_DIR = path.join(PORTAL_ROOT, 'public', 'worksheets');
const FILES_DIR = path.join(OUT_DIR, 'files');
const INDEX_PATH = path.join(OUT_DIR, 'index.json');

const sha24 = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 24);

// SAFETY GUARD: Never wipe public/worksheets/ if Academics/ is inaccessible.
try {
  fs.readdirSync(ACADEMICS_ROOT);
} catch {
  console.error('SAFETY ABORT: ACADEMICS_ROOT is not readable. Refusing to wipe public/worksheets/.');
  process.exit(2);
}

const normSubj = (s) => {
  const low = String(s || '').toLowerCase().trim();
  if (low.includes('communicative') || low.includes('eng comm') || low.includes('eng_comm')) return 'English Communicative';
  if (low.includes('math')) return 'Mathematics';
  if (low.includes('phys')) return 'Physics';
  if (low.includes('chem')) return 'Chemistry';
  if (low.includes('bio')) return 'Biology';
  if (low.includes('sci')) return 'Science';
  if (low.includes('eng')) return 'English';
  if (low.includes('sst') || low.includes('social')) return 'Social Science';
  if (low.includes('commercial') || low.includes('fine art')) return 'Commercial Arts';
  if (low.includes('physical edu')) return 'Physical Education';
  return String(s || '').trim();
};

const normClass = (c) => {
  const m = String(c || '').match(/(\d{1,2})/);
  if (!m) return '';
  return `Class ${Number(m[1])}`;
};

const parseFrontmatter = (raw) => {
  const text = String(raw || '').replace(/\r\n/g, '\n');
  if (!text.startsWith('---\n')) return { meta: {}, body: text, hasFm: false };
  const endIdx = text.indexOf('\n---', 4);
  if (endIdx === -1) return { meta: {}, body: text, hasFm: false };
  const fmBlock = text.slice(4, endIdx);
  const body = text.slice(endIdx + 4).replace(/^\n+/, '');
  const meta = {};
  let currentListKey = null;
  for (const rawLine of fmBlock.split('\n')) {
    const line = rawLine.replace(/\s+#.*$/, '').trimEnd();
    if (!line.trim()) continue;
    if (/^\s*-\s+/.test(line) && currentListKey) {
      const val = line.replace(/^\s*-\s+/, '').trim().replace(/^["']|["']$/g, '');
      if (Array.isArray(meta[currentListKey])) meta[currentListKey].push(val);
      continue;
    }
    const kv = line.match(/^([a-zA-Z0-9_]+)\s*:\s*(.*)$/);
    if (!kv) {
      currentListKey = null;
      continue;
    }
    const key = kv[1].trim();
    const rawVal = kv[2].trim();
    if (!rawVal) {
      meta[key] = [];
      currentListKey = key;
      continue;
    }
    currentListKey = null;
    if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      meta[key] = rawVal
        .slice(1, -1)
        .split(',')
        .map((x) => x.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    } else {
      meta[key] = rawVal.replace(/^["']|["']$/g, '');
    }
  }
  return { meta, body, hasFm: true };
};

const stripTeacherSections = (body) => {
  // Remove Blueprint / Exclusion Audit / Teacher Reference sections while keeping Questions, Quick Key & Solutions.
  const lines = String(body || '').split('\n');
  const out = [];
  let skipping = false;
  for (const line of lines) {
    const t = line.trim();
    if (/^##\s+.*(blueprint|exclusion audit|teacher reference|rationalised syllabus audit|source audit)/i.test(t)) {
      skipping = true;
      continue;
    }
    if (skipping && /^---\s*$/.test(t)) {
      skipping = false;
      continue;
    }
    if (skipping && /^##\s+/.test(t)) {
      skipping = false;
    }
    if (!skipping) out.push(line);
  }
  return out
    .join('\n')
    .replace(/<!--\s*ANS_START\s*-->\s*/g, '')
    .replace(/<!--\s*ANS_END\s*-->\s*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

const extractChapters = (meta, body) => {
  if (Array.isArray(meta.chapters) && meta.chapters.length > 0) {
    return meta.chapters.map((c) => c.trim()).filter(Boolean);
  }
  // Check "**Included Chapters (N):**" line inside body
  const incMatch = body.match(/\*\*Included Chapters\s*(?:\(\d+\))?:\*\*\s*\n?([^\n#]+)/i);
  if (incMatch) {
    const parts = incMatch[1]
      .split(/[•·]/)
      .map((s) => s.replace(/^\d+\.\s*/, '').replace(/\*\([^)]*\)\*/g, '').replace(/\*/g, '').trim())
      .filter((s) => s.length >= 2 && s.length <= 90);
    if (parts.length > 0) return parts;
  }
  const ch = String(meta.chapter || '').trim();
  const tp = String(meta.topic || '').trim();
  if (tp && tp.includes(',') && tp.split(',').length >= 2) {
    return tp.split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (ch) return [ch];
  return [];
};

const extractStats = (body) => {
  // Analyze only question section (before Quick Answer Key / Detailed Solutions)
  const splitIdx = body.search(/^##\s+.*(quick answer key|detailed|answer key|marking scheme|solutions)/im);
  const qSection = splitIdx !== -1 ? body.slice(0, splitIdx) : body;
  const qMatches = [...qSection.matchAll(/^\*\*Q(\d+)\.\*\*([^\n]*)/gm)];
  const breakdown = { vsa1: 0, sa2: 0, sa3: 0, case4: 0, la5: 0 };
  let totalMarks = 0;
  for (let i = 0; i < qMatches.length; i++) {
    const start = qMatches[i].index;
    const end = i + 1 < qMatches.length ? qMatches[i + 1].index : qSection.length;
    const chunk = qSection.slice(start, end);
    const markTags = [...chunk.matchAll(/\*{0,2}\[(\d+(?:\.\d+)?)\s*(?:M|Marks?)?\]\*{0,2}/gi)];
    let qMark = 0;
    if (markTags.length > 0) {
      const last = Number(markTags[markTags.length - 1][1]);
      if (markTags.length >= 2 && markTags.every((m) => Number(m[1]) <= 2.5)) {
        qMark = markTags.reduce((acc, m) => acc + Number(m[1]), 0);
      } else {
        qMark = last;
      }
    }
    totalMarks += qMark;
    if (qMark === 1) breakdown.vsa1++;
    else if (qMark === 2) breakdown.sa2++;
    else if (qMark === 3) breakdown.sa3++;
    else if (qMark === 4) breakdown.case4++;
    else if (qMark >= 5) breakdown.la5++;
  }
  if (!totalMarks) {
    const headerM = body.slice(0, 1200).match(/(?:Maximum|Total)\s*Marks\*{0,2}\s*[:|]\s*\*{0,2}\s*(\d+)/i);
    if (headerM) totalMarks = Number(headerM[1]);
  }
  return {
    questionCount: qMatches.length,
    totalMarks: Math.round(totalMarks * 10) / 10,
    breakdown,
  };
};

const inferTitle = (meta, body, fallbackName) => {
  const headings = [...body.slice(0, 1200).matchAll(/^#{1,2}\s+(.+)$/gm)]
    .map((m) => m[1].replace(/\*/g, '').trim())
    .filter((h) => h && !/IITJEE\s+NEET\s+NDA/i.test(h) && !/^DIKKI\s+INSTITUTE$/i.test(h));
  if (headings.length > 0) {
    return headings[0].replace(/^DIKKI Institute\s*[—–-]\s*/i, '').trim();
  }
  return fallbackName.replace(/\.md$/i, '').replace(/_/g, ' ');
};

const inferSourceType = (meta, body) => {
  const low = `${meta.source || ''} ${meta.source_type || ''} ${body.slice(0, 1200)}`.toLowerCase();
  if (low.includes('ncert only') || low.includes('strictly ncert')) return 'NCERT Only';
  if (low.includes('pyq') && low.includes('high-probability')) return 'PYQ + High-Prob';
  if (low.includes('pyq')) return 'PYQ';
  if (low.includes('high-probability')) return 'High-Probability';
  return 'Mixed';
};

const inferDifficulty = (meta, body) => {
  const cleanHeader = body.slice(0, 1200).replace(/IITJEE\s+NEET\s+NDA\s+CBSE/gi, '');
  const low = `${meta.difficulty || ''} ${cleanHeader}`.toLowerCase();
  if (low.includes('jee')) return 'JEE';
  if (low.includes('neet')) return 'NEET';
  if (low.includes('hots')) return 'HOTS';
  if (low.includes('basic')) return 'Basic';
  if (low.includes('board')) return 'Board Level';
  return 'Standard';
};

const inferSetLabel = (meta, filename) => {
  if (meta.set_label) return String(meta.set_label);
  const m = `${filename} ${meta.title || ''}`.match(/\bset[_\s-]*([a-e])\b/i);
  return m ? `Set ${m[1].toUpperCase()}` : 'Set A';
};

// Optional: load student roll-number lookup + worksheet assignments from coaching_hub.db
const nameToRolls = new Map();
const dbAssignmentsByKey = new Map(); // filename or title -> Set(roll_no)
try {
  if (fs.existsSync(DB_PATH)) {
    const db = new DatabaseSync(DB_PATH, { readOnly: true });
    for (const s of db.prepare("SELECT id, roll_no, name FROM students WHERE status = 'active'").all()) {
      const r = String(s.roll_no || '').trim().toUpperCase();
      const full = String(s.name || '').toLowerCase().trim();
      const first = full.split(/\s+/)[0] || '';
      if (r && full) {
        if (!nameToRolls.has(full)) nameToRolls.set(full, []);
        nameToRolls.get(full).push(r);
        if (first && !nameToRolls.has(first)) nameToRolls.set(first, []);
        if (first) nameToRolls.get(first).push(r);
      }
    }
    try {
      const rows = db.prepare(`
        SELECT a.title, a.ref_url_or_path, s.roll_no
        FROM student_content_assignments a
        LEFT JOIN students s ON s.id = a.student_id
        WHERE a.item_kind = 'worksheet'
          AND (a.status IS NULL OR lower(a.status) != 'archived')
      `).all();
      for (const row of rows) {
        if (!row.roll_no) continue;
        const r = String(row.roll_no).trim().toUpperCase();
        for (const k of [row.ref_url_or_path, row.title]) {
          if (!k) continue;
          const normK = path.basename(String(k)).toLowerCase();
          if (!dbAssignmentsByKey.has(normK)) dbAssignmentsByKey.set(normK, new Set());
          dbAssignmentsByKey.get(normK).add(r);
        }
      }
    } catch {}
    db.close();
  }
} catch {}

fs.mkdirSync(FILES_DIR, { recursive: true });
for (const f of fs.readdirSync(FILES_DIR)) {
  if (f.endsWith('.md')) fs.unlinkSync(path.join(FILES_DIR, f));
}

const walkLocalWorksheets = (dir, out = []) => {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkLocalWorksheets(full, out);
    } else if (ent.isFile() && /\.(md|markdown)$/i.test(ent.name)) {
      try {
        const st = fs.statSync(full);
        if (st.blocks > 0 && st.size >= 400) out.push({ full, mtime: st.mtime });
      } catch {}
    }
  }
  return out;
};

const items = [];
const classDirs = fs.readdirSync(ACADEMICS_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory() && /^Class \d{2}$/.test(d.name));

for (const cDir of classDirs) {
  const clsPath = path.join(ACADEMICS_ROOT, cDir.name);
  const subjDirs = fs.readdirSync(clsPath, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const sDir of subjDirs) {
    const wsRoot = path.join(clsPath, sDir.name, '03_Worksheets');
    if (!fs.existsSync(wsRoot)) continue;
    const found = walkLocalWorksheets(wsRoot);
    for (const fObj of found) {
      let raw = '';
      try {
        raw = fs.readFileSync(fObj.full, 'utf8');
      } catch {
        continue;
      }
      const { meta, body, hasFm } = parseFrontmatter(raw);
      // Publish ONLY clean structured YAML worksheets with status=final (keeps drafts & legacy notes off the portal)
      if (!hasFm) continue;
      const docType = String(meta.doc_type || '').toLowerCase();
      const status = String(meta.status || 'final').toLowerCase();
      if (docType && docType !== 'worksheet') continue;
      if (status === 'draft' || status === 'archived') continue;

      const classLevel = normClass(meta.class || cDir.name);
      const subject = normSubj(meta.subject || sDir.name);
      const dateStr = String(meta.date || fObj.mtime.toISOString().slice(0, 10)).slice(0, 10);
      const fname = path.basename(fObj.full);
      // Skip separate *_Solutions.md companion file so each worksheet appears once
      if (/_solutions\.md$/i.test(fname)) continue;
      const relPath = path.relative(ACADEMICS_ROOT, fObj.full);
      const cleanMd = stripTeacherSections(body);
      const fileHash = sha24(`dikki_ws:${relPath}`);
      fs.writeFileSync(path.join(FILES_DIR, `${fileHash}.md`), cleanMd, 'utf8');

      const chapters = extractChapters(meta, body);
      const stats = extractStats(body);
      const title = inferTitle(meta, body, fname);
      const hasQuickKey = /quick answer key/i.test(cleanMd);
      const hasSolutions = /solution:|detailed.*solutions|marking scheme|<!--\s*ANS_START/i.test(body);

      // Resolve optional targeted student rolls (YAML `assigned_to` + DB `student_content_assignments`)
      const assignedSet = new Set();
      const yamlAssigned = Array.isArray(meta.assigned_to) ? meta.assigned_to : (meta.assigned_to ? [meta.assigned_to] : []);
      for (const target of yamlAssigned) {
        const tStr = String(target || '').trim();
        if (/^C\d{3,4}$/i.test(tStr)) assignedSet.add(tStr.toUpperCase());
        else {
          const rolls = nameToRolls.get(tStr.toLowerCase()) || [];
          rolls.forEach((r) => assignedSet.add(r));
        }
      }
      const dbSet = dbAssignmentsByKey.get(fname.toLowerCase()) || dbAssignmentsByKey.get(title.toLowerCase());
      if (dbSet) dbSet.forEach((r) => assignedSet.add(r));

      // Also record `requested_by` purely as display credit (does NOT restrict class-wide reuse unless `assigned_to` is set!)
      const requestedBy = String(meta.requested_by || '').trim();

      items.push({
        id: fileHash,
        title,
        classLevel,
        subject,
        date: dateStr,
        board: String(meta.board || 'CBSE'),
        sourceType: inferSourceType(meta, body),
        difficulty: inferDifficulty(meta, body),
        setLabel: inferSetLabel(meta, fname),
        layoutMode: String(meta.layout_mode || 'end').toLowerCase(),
        chapters,
        chapterCount: chapters.length,
        questionCount: Number(meta.total_questions || stats.questionCount || 0),
        totalMarks: Number(meta.total_marks || stats.totalMarks || 0),
        breakdown: stats.breakdown,
        hasQuickKey,
        hasSolutions,
        requestedBy,
        visibility: assignedSet.size > 0 ? 'assigned' : 'class',
        audience: ['OFFLINE', 'ONLINE', 'BOTH'].includes(String(meta.audience || 'OFFLINE').trim().toUpperCase())
          ? String(meta.audience || 'OFFLINE').trim().toUpperCase()
          : 'OFFLINE',
        assignedRolls: [...assignedSet],
        filePath: `/worksheets/files/${fileHash}.md`,
      });
    }
  }
}

items.sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.title.localeCompare(b.title));
fs.writeFileSync(INDEX_PATH, JSON.stringify(items, null, 2), 'utf8');
console.log(`EXPORTED WORKSHEETS: ${items.length} worksheet(s) -> public/worksheets/index.json`);
