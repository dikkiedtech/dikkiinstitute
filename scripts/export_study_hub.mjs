#!/usr/bin/env node
/**
 * Class-Partitioned Study Hub Exporter for Dikki Student Portal.
 * Generates:
 *   public/study-hub/class-9.json
 *   public/study-hub/class-10.json
 *   public/study-hub/class-11.json
 *   public/study-hub/class-12.json
 *   public/study-hub/files/<sha24>.md  (only for unlocked 01_Notes/ files)
 *
 * Zero duplication: Worksheets reuse /worksheets/files/<sha24>.md directly.
 * Multi-chapter mixes automatically link into every matching canonical chapter card.
 * Notes visibility gate: status=final AND (visible_to_students: true OR unlocked in coaching_hub.db).
 * Safety: Respects iCloud st_blocks > 0 and aborts before wiping if Academics/ is unreadable.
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
const WS_INDEX_PATH = path.join(PORTAL_ROOT, 'public', 'worksheets', 'index.json');
const TEST_INDEX_PATH = path.join(PORTAL_ROOT, 'public', 'tests', 'index.json');
const OUT_DIR = path.join(PORTAL_ROOT, 'public', 'study-hub');
const FILES_DIR = path.join(OUT_DIR, 'files');

const sha24 = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 24);
const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);

// SAFETY GUARD: Never wipe public/study-hub/ if Academics/ is inaccessible.
try {
  fs.readdirSync(ACADEMICS_ROOT);
} catch {
  console.error('SAFETY ABORT: ACADEMICS_ROOT is not readable. Refusing to wipe public/study-hub/.');
  process.exit(2);
}

// Canonical CBSE 2026-27 chapter lists (matches studio.html / AGENTS.md)
const CANONICAL_CHAPTERS = {
  'Class 12': {
    Physics: [
      'Electric Charges and Fields', 'Electrostatic Potential and Capacitance', 'Current Electricity',
      'Moving Charges and Magnetism', 'Magnetism and Matter', 'Electromagnetic Induction',
      'Alternating Current', 'Electromagnetic Waves', 'Ray Optics & Optical Instruments',
      'Wave Optics', 'Dual Nature of Radiation & Matter', 'Atoms', 'Nuclei', 'Semiconductor Electronics',
    ],
    Chemistry: [
      'Solutions', 'Electrochemistry', 'Chemical Kinetics', 'd- and f-Block Elements',
      'Coordination Compounds', 'Haloalkanes and Haloarenes', 'Alcohols, Phenols and Ethers',
      'Aldehydes, Ketones and Carboxylic Acids', 'Amines', 'Biomolecules',
    ],
    Mathematics: [
      'Relations and Functions', 'Inverse Trigonometric Functions', 'Matrices', 'Determinants',
      'Continuity and Differentiability', 'Application of Derivatives', 'Integrals',
      'Application of Integrals', 'Differential Equations', 'Vector Algebra',
      'Three-Dimensional Geometry', 'Linear Programming', 'Probability',
    ],
    Biology: [
      'Sexual Reproduction in Flowering Plants', 'Human Reproduction', 'Reproductive Health',
      'Principles of Inheritance & Variation', 'Molecular Basis of Inheritance', 'Evolution',
      'Human Health and Disease', 'Microbes in Human Welfare',
      'Biotechnology: Principles & Processes', 'Biotechnology and its Applications',
      'Organisms and Populations', 'Ecosystem', 'Biodiversity and Conservation',
    ],
    English: ['Reading & Creative Writing', 'Flamingo — Prose', 'Flamingo — Poetry', 'Vistas — Supplementary'],
  },
  'Class 11': {
    Physics: [
      'Units and Measurements', 'Motion in a Straight Line', 'Motion in a Plane', 'Laws of Motion',
      'Work, Energy and Power', 'System of Particles & Rotational Motion', 'Gravitation',
      'Mechanical Properties of Solids', 'Mechanical Properties of Fluids',
      'Thermal Properties of Matter', 'Thermodynamics', 'Kinetic Theory', 'Oscillations', 'Waves',
    ],
    Chemistry: [
      'Some Basic Concepts of Chemistry', 'Structure of Atom', 'Classification of Elements',
      'Chemical Bonding', 'Thermodynamics', 'Equilibrium', 'Redox Reactions',
      'Organic Chemistry — Basic Principles & Techniques', 'Hydrocarbons',
    ],
    Mathematics: [
      'Sets', 'Relations and Functions', 'Trigonometric Functions',
      'Complex Numbers & Quadratic Equations', 'Linear Inequalities',
      'Permutations and Combinations', 'Binomial Theorem', 'Sequences and Series',
      'Straight Lines', 'Conic Sections', 'Introduction to 3D Geometry',
      'Limits and Derivatives', 'Statistics', 'Probability',
    ],
    Biology: [
      'The Living World', 'Biological Classification', 'Plant Kingdom', 'Animal Kingdom',
      'Morphology of Flowering Plants', 'Anatomy of Flowering Plants',
      'Structural Organisation in Animals (Frog)', 'Cell — The Unit of Life', 'Biomolecules',
      'Cell Cycle and Cell Division', 'Photosynthesis in Higher Plants',
      'Respiration in Plants', 'Plant Growth and Development', 'Breathing and Exchange of Gases',
      'Body Fluids and Circulation', 'Excretory Products & Elimination',
      'Locomotion and Movement', 'Neural Control and Coordination', 'Chemical Coordination & Integration',
    ],
    English: ['Reading & Grammar', 'Writing Skills', 'Hornbill — Prose & Poetry', 'Snapshots — Supplementary'],
  },
  'Class 10': {
    Mathematics: [
      'Real Numbers', 'Polynomials', 'Pair of Linear Equations', 'Quadratic Equations',
      'Arithmetic Progressions', 'Triangles', 'Coordinate Geometry', 'Introduction to Trigonometry',
      'Some Applications of Trigonometry', 'Circles', 'Areas Related to Circles',
      'Surface Areas and Volumes', 'Statistics', 'Probability',
    ],
    Science: [
      'Chemical Reactions & Equations', 'Acids, Bases and Salts', 'Metals and Non-metals',
      'Carbon and its Compounds', 'Life Processes', 'Control and Coordination',
      'How do Organisms Reproduce?', 'Heredity', 'Light: Reflection & Refraction',
      'Human Eye & Colourful World', 'Electricity', 'Magnetic Effects of Electric Current', 'Our Environment',
    ],
    'Social Science': [
      'Nationalism in Europe', 'Nationalism in India', 'Global World & Print Culture',
      'Resources & Development', 'Forest, Wildlife & Water', 'Agriculture, Minerals & Manufacturing',
      'Power-Sharing & Federalism', 'Political Parties & Democracy',
      'Development & Sectors', 'Money, Credit & Globalisation',
    ],
    English: ['Reading & Grammar', 'Writing Skills', 'First Flight — Prose', 'First Flight — Poetry', 'Footprints Without Feet'],
    'English Communicative': [
      'Reading Skills (MCB Themes)', 'Writing Skills', 'Grammar: Tenses, Modals & Concord',
      'Grammar: Reported Speech, Clauses & Determiners', 'Two Gentlemen of Verona',
      "Mrs. Packletide's Tiger", 'The Letter', 'A Shady Plot', 'Patol Babu, Film Star',
      'Virtually True', 'The Frog and the Nightingale', 'Mirror',
      'Not Marble, nor the Gilded Monuments', 'Ozymandias', 'The Rime of the Ancient Mariner',
      'Snake', 'The Dear Departed', 'Julius Caesar',
    ],
  },
  'Class 9': {
    Mathematics: [
      'Orienting Yourself', 'Linear Polynomials', 'World of Numbers', 'Algebraic Identities',
      'Circles', 'Measuring Space', 'Mathematics of Maybe (Probability)',
      'Sequences & Progressions', 'Propositions & Converses', 'Understanding Data',
      'World of Algorithms', 'Quadrilaterals', 'Two Variables, One Line', 'Surface Area & Volume',
    ],
    Science: [
      'Exploration — World of Secondary Science', 'Cell — Building Block of Life',
      'Tissues in Action', 'Describing Motion Around Us',
      'Exploring Mixtures and their Separation', 'How Forces Affect Motion',
      'Work, Energy and Simple Machines', 'Journey Inside the Atom',
      'Atomic Foundations of Matter', 'Sound Waves', 'Reproduction — How Life Continues',
      'Patterns in Life — Diversity', 'Earth as a System',
    ],
    English: ['Reading Comprehension', 'Prose / Literature Reader', 'Poetry', 'Supplementary Reader (Moments)', 'Grammar & Writing'],
    'Social Science': ['History', 'Geography', 'Political Science (Civics)', 'Economics'],
  },
};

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
  return String(s || '').trim();
};

const normClass = (c) => {
  const m = String(c || '').match(/(\d{1,2})/);
  return m ? `Class ${Number(m[1])}` : '';
};

const tokenize = (s) => {
  const stop = new Set(['ch', 'chapter', 'the', 'and', 'of', 'in', 'to', 'for', 'with', 'on', 'by', 'is', 'a', 'an', 'plus', 'mix', 'basic', 'board', 'cbse', 'part', 'unit', 'class', 'worksheet', 'notes', 'test', 'full', 'syllabus', 'learning', 'complete', 'solutions', 'practice', 'set', 'from']);
  return String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t.length >= 2 && !stop.has(t));
};

const matchCanonicalChapters = (cls, subj, rawText) => {
  const list = CANONICAL_CHAPTERS[cls]?.[subj] || [];
  if (!list.length || !rawText) return [];
  const lowRaw = String(rawText).toLowerCase();
  const rawToks = new Set(tokenize(rawText));
  const matched = [];
  for (let i = 0; i < list.length; i++) {
    const chTitle = list[i];
    const chLow = chTitle.toLowerCase();
    // Exact substring match (strongest)
    if (lowRaw.includes(chLow) || (chLow.length >= 6 && lowRaw.includes(chLow.slice(0, Math.min(chLow.length, 14))))) {
      matched.push({ id: `ch${String(i + 1).padStart(2, '0')}-${slugify(chTitle)}`, title: chTitle, index: i + 1 });
      continue;
    }
    // Special aliases
    if ((chLow.includes('rotational') && lowRaw.includes('rotational'))
      || (chLow.includes('3d geometry') && (lowRaw.includes('3d') || lowRaw.includes('three-dimensional')))
      || (chLow.includes('sequences') && (lowRaw.includes('gp') || lowRaw.includes('sequence') || lowRaw.includes('progression')))
      || (chLow.includes('complex numbers') && lowRaw.includes('complex'))
      || (chLow.includes('binomial') && lowRaw.includes('binomial'))
      || (chLow.includes('permutations') && (lowRaw.includes('permutation') || lowRaw.includes('p&c')))
      || (chLow.includes('trig') && lowRaw.includes('trig'))
      || (chLow.includes('solids') && lowRaw.includes('solid'))
      || (chLow.includes('fluids') && lowRaw.includes('fluid'))
      || (chLow.includes('thermal') && lowRaw.includes('thermal'))
      || (chLow.includes('thermodynamics') && lowRaw.includes('thermodynamic'))
      || (chLow.includes('kinetic theory') && (lowRaw.includes('kinetic theory') || lowRaw.includes('ktg')))
      || (chLow.includes('frog') && lowRaw.includes('frog'))
      || (chLow.includes('cell — the unit') && lowRaw.includes('unit of life'))
      || (chLow.includes('cell cycle') && lowRaw.includes('cell cycle'))) {
      matched.push({ id: `ch${String(i + 1).padStart(2, '0')}-${slugify(chTitle)}`, title: chTitle, index: i + 1 });
      continue;
    }
    // Token overlap fallback (>= 2 distinctive tokens or 100% of single-token chapter name)
    const chToks = tokenize(chTitle);
    const hitCount = chToks.filter((t) => rawToks.has(t)).length;
    if ((chToks.length === 1 && hitCount === 1) || (chToks.length >= 2 && hitCount >= Math.min(2, chToks.length) && hitCount / chToks.length >= 0.6)) {
      matched.push({ id: `ch${String(i + 1).padStart(2, '0')}-${slugify(chTitle)}`, title: chTitle, index: i + 1 });
    }
  }
  return matched;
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
      meta[currentListKey].push(line.replace(/^\s*-\s+/, '').trim().replace(/^["']|["']$/g, ''));
      continue;
    }
    const kv = line.match(/^([a-zA-Z0-9_]+)\s*:\s*(.*)$/);
    if (!kv) { currentListKey = null; continue; }
    const key = kv[1].trim();
    const rawVal = kv[2].trim();
    if (!rawVal) { meta[key] = []; currentListKey = key; continue; }
    currentListKey = null;
    if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      meta[key] = rawVal.slice(1, -1).split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    } else {
      meta[key] = rawVal.replace(/^["']|["']$/g, '');
    }
  }
  return { meta, body, hasFm: true };
};

// Load DB-unlocked notes & assignments from coaching_hub.db
const dbAssignments = [];
try {
  if (fs.existsSync(DB_PATH)) {
    const db = new DatabaseSync(DB_PATH, { readOnly: true });
    try {
      const rows = db.prepare(`
        SELECT a.id, a.item_kind, a.title, a.class_tab, a.subject, a.ref_url_or_path, a.note, a.assigned_at, s.roll_no
        FROM student_content_assignments a
        LEFT JOIN students s ON s.id = a.student_id
        WHERE (a.status IS NULL OR lower(a.status) != 'archived')
          AND a.item_kind IN ('notes', 'note', 'assignment', 'worksheet')
      `).all();
      for (const r of rows) dbAssignments.push(r);
    } catch {}
    db.close();
  }
} catch {}

// Prepare output folders cleanly
fs.mkdirSync(FILES_DIR, { recursive: true });
for (const f of fs.readdirSync(FILES_DIR)) {
  if (f.endsWith('.md')) fs.unlinkSync(path.join(FILES_DIR, f));
}

// Initialize per-class bucket map
const hubs = {};
for (const [cls, subjs] of Object.entries(CANONICAL_CHAPTERS)) {
  hubs[cls] = { classLevel: cls, updatedAt: new Date().toISOString().slice(0, 10), subjects: {} };
  for (const [subj, chList] of Object.entries(subjs)) {
    hubs[cls].subjects[subj] = {
      subject: subj,
      chapters: chList.map((title, idx) => ({
        id: `ch${String(idx + 1).padStart(2, '0')}-${slugify(title)}`,
        index: idx + 1,
        title,
        notes: [],
        assignments: [],
        worksheets: [],
        tests: [],
      })),
    };
  }
}

const getChapterObj = (cls, subj, chId) => hubs[cls]?.subjects?.[subj]?.chapters?.find((c) => c.id === chId) || null;

// 1. Link Worksheets from public/worksheets/index.json (zero file duplication!)
let wsLinked = 0;
if (fs.existsSync(WS_INDEX_PATH)) {
  const wsList = JSON.parse(fs.readFileSync(WS_INDEX_PATH, 'utf8'));
  for (const w of wsList) {
    const cls = w.classLevel;
    const subj = normSubj(w.subject);
    if (!hubs[cls]?.subjects?.[subj]) continue;
    const rawSearch = `${w.title} ${(w.chapters || []).join(' ')}`;
    const matched = matchCanonicalChapters(cls, subj, rawSearch);
    const entry = {
      id: w.id,
      kind: 'worksheet',
      title: w.title,
      date: w.date,
      sourceType: w.sourceType,
      difficulty: w.difficulty,
      setLabel: w.setLabel,
      questionCount: w.questionCount,
      totalMarks: w.totalMarks,
      hasQuickKey: w.hasQuickKey,
      hasSolutions: w.hasSolutions,
      filePath: w.filePath,
      visibility: w.visibility,
      audience: ['OFFLINE', 'ONLINE', 'BOTH'].includes(String(w.audience || 'OFFLINE').trim().toUpperCase())
        ? String(w.audience || 'OFFLINE').trim().toUpperCase()
        : 'OFFLINE',
      assignedRolls: w.assignedRolls || [],
      multiChapterCount: matched.length,
    };
    for (const m of matched) {
      const chObj = getChapterObj(cls, subj, m.id);
      if (chObj && !chObj.worksheets.some((x) => x.id === entry.id)) {
        chObj.worksheets.push(entry);
        wsLinked++;
      }
    }
  }
}

// 2. Link Online CBT Tests from public/tests/index.json (inspects each test's topics[]!)
let testLinked = 0;
if (fs.existsSync(TEST_INDEX_PATH)) {
  const testList = JSON.parse(fs.readFileSync(TEST_INDEX_PATH, 'utf8'));
  for (const t of testList) {
    const cls = normClass(t.classLevel);
    const subj = normSubj(t.subject);
    if (!hubs[cls]?.subjects?.[subj]) continue;
    let topicNames = [];
    try {
      const fullTest = JSON.parse(fs.readFileSync(path.join(PORTAL_ROOT, 'public', 'tests', `${t.id}.json`), 'utf8'));
      topicNames = (fullTest.topics || []).map((tp) => tp.name || '').filter(Boolean);
    } catch {}
    const rawSearch = `${t.title} ${topicNames.join(' ')}`;
    const matched = matchCanonicalChapters(cls, subj, rawSearch);
    const entry = {
      id: t.id,
      kind: 'online_test',
      title: t.title,
      date: t.createdAt || '',
      level: t.level || '',
      questionCount: t.questionCount || 0,
      timeMinutes: t.timeMinutes || 0,
      audience: ['OFFLINE', 'ONLINE', 'BOTH'].includes(String(t.audience || 'OFFLINE').trim().toUpperCase())
        ? String(t.audience || 'OFFLINE').trim().toUpperCase()
        : 'OFFLINE',
      assignedRolls: Array.isArray(t.assignedRolls) ? t.assignedRolls : [],
      multiChapterCount: matched.length,
    };
    for (const m of matched) {
      const chObj = getChapterObj(cls, subj, m.id);
      if (chObj && !chObj.tests.some((x) => x.id === entry.id)) {
        chObj.tests.push(entry);
        testLinked++;
      }
    }
  }
}

// 3. Link Gated Notes from Academics/Class <NN>/<Subject>/01_Notes/
//    Visibility rule: status=final AND (visible_to_students: true OR unlocked in coaching_hub.db)
const unlockedNoteTitles = dbAssignments
  .filter((a) => ['notes', 'note'].includes(String(a.item_kind).toLowerCase()))
  .map((a) => ({ cls: normClass(a.class_tab), subj: normSubj(a.subject), title: a.title || '', ref: a.ref_url_or_path || '' }));

let notesPublished = 0;
const walkNotes = (dir, out = []) => {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkNotes(full, out);
    else if (ent.isFile() && /\.(md|markdown)$/i.test(ent.name)) {
      try {
        const st = fs.statSync(full);
        if (st.blocks > 0 && st.size >= 250) out.push({ full, mtime: st.mtime });
      } catch {}
    }
  }
  return out;
};

for (const cls of Object.keys(CANONICAL_CHAPTERS)) {
  const clsDir = path.join(ACADEMICS_ROOT, cls.replace('Class 9', 'Class 09'));
  if (!fs.existsSync(clsDir)) continue;
  for (const subj of Object.keys(CANONICAL_CHAPTERS[cls])) {
    const notesRoot = path.join(clsDir, subj, '01_Notes');
    if (!fs.existsSync(notesRoot)) continue;
    for (const fObj of walkNotes(notesRoot)) {
      let raw = '';
      try { raw = fs.readFileSync(fObj.full, 'utf8'); } catch { continue; }
      const { meta, body, hasFm } = parseFrontmatter(raw);
      const status = String(meta.status || 'final').toLowerCase();
      if (status === 'draft' || status === 'archived') continue;
      const explicitVisible = String(meta.visible_to_students || '').toLowerCase() === 'true';
      const fname = path.basename(fObj.full);
      const dbUnlocked = unlockedNoteTitles.some((u) => u.cls === cls && u.subj === subj && (
        (u.ref && u.ref.includes(fname)) || (u.title && fname.toLowerCase().includes(u.title.toLowerCase().slice(0, 12)))
      ));
      if (!hasFm && !dbUnlocked) continue;
      if (!explicitVisible && !dbUnlocked) continue;

      const relPath = path.relative(ACADEMICS_ROOT, fObj.full);
      const fileHash = sha24(`dikki_note:${relPath}`);
      fs.writeFileSync(path.join(FILES_DIR, `${fileHash}.md`), body.trim(), 'utf8');

      const matched = matchCanonicalChapters(cls, subj, `${fname} ${meta.chapter || ''} ${meta.topic || ''}`);
      const h1 = body.match(/^#\s+(.+)$/m);
      const entry = {
        id: fileHash,
        kind: 'note',
        title: h1 ? h1[1].replace(/\*/g, '').trim() : fname.replace(/\.md$/i, '').replace(/_/g, ' '),
        date: String(meta.date || fObj.mtime.toISOString().slice(0, 10)).slice(0, 10),
        audience: ['OFFLINE', 'ONLINE', 'BOTH'].includes(String(meta.audience || 'OFFLINE').trim().toUpperCase())
          ? String(meta.audience || 'OFFLINE').trim().toUpperCase()
          : 'OFFLINE',
        filePath: `/study-hub/files/${fileHash}.md`,
      };
      for (const m of matched) {
        const chObj = getChapterObj(cls, subj, m.id);
        if (chObj && !chObj.notes.some((x) => x.id === entry.id)) {
          chObj.notes.push(entry);
          notesPublished++;
        }
      }
    }
  }
}

// 4. Link DB Assignments (notes/assignment records from coaching_hub.db)
let assignmentsLinked = 0;
for (const a of dbAssignments) {
  const cls = normClass(a.class_tab);
  const subj = normSubj(a.subject);
  if (!hubs[cls]?.subjects?.[subj]) continue;
  const matched = matchCanonicalChapters(cls, subj, `${a.title || ''} ${a.note || ''}`);
  const entry = {
    id: `asgn-${a.id}`,
    kind: a.item_kind || 'assignment',
    title: a.title || 'Assigned Task',
    date: String(a.assigned_at || '').slice(0, 10),
    note: a.note || '',
    audience: ['OFFLINE', 'ONLINE', 'BOTH'].includes(String(a.audience || 'OFFLINE').trim().toUpperCase())
      ? String(a.audience || 'OFFLINE').trim().toUpperCase()
      : 'OFFLINE',
    assignedRoll: a.roll_no ? String(a.roll_no).toUpperCase() : '',
    assignedRolls: a.roll_no ? [String(a.roll_no).toUpperCase()] : [],
  };
  for (const m of matched) {
    const chObj = getChapterObj(cls, subj, m.id);
    if (chObj && !chObj.assignments.some((x) => x.id === entry.id)) {
      chObj.assignments.push(entry);
      assignmentsLinked++;
    }
  }
}

// Write class-partitioned JSON payloads
const summary = [];
for (const [cls, payload] of Object.entries(hubs)) {
  const num = cls.replace(/\D+/g, '');
  const outPath = path.join(OUT_DIR, `class-${num}.json`);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
  let activeCh = 0;
  let totalCh = 0;
  for (const s of Object.values(payload.subjects)) {
    for (const ch of s.chapters) {
      totalCh++;
      if (ch.notes.length + ch.assignments.length + ch.worksheets.length + ch.tests.length > 0) activeCh++;
    }
  }
  summary.push(`${cls}: ${activeCh}/${totalCh} active chapters (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB)`);
}

console.log(`EXPORTED STUDY HUB -> wsLinks=${wsLinked} | testLinks=${testLinked} | notes=${notesPublished} | assignments=${assignmentsLinked}`);
for (const line of summary) console.log('  ' + line);
