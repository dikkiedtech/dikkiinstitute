/**
 * autoAssembleMock.js — Client-side Instant Practice Mock Engine (JEE Main / NEET UG).
 *
 * Production Guarantees:
 *   1. Round-robin stratified chapter sampling (no fixed <= 3 cap that starves
 *      9-chapter Class 11 Chemistry needing 45 questions!).
 *   2. Separate NEET Botany (45) + Zoology (45) branch enforcement.
 *   3. Zero network waterfall: reads precomputed /tests/bank-readiness.json on
 *      mount and lazy-fetches ONLY matching subject JSONs when launching a mock.
 *   4. Exam-level purity: prioritizes JEE/NEET-tagged banks over CBSE fallback;
 *      labels fallback runs "Foundation Practice Mock" instead of "NTA-Grade Mock".
 *   5. Never pads with duplicate questions.
 */

export const NTA_BLUEPRINTS = {
  JEE_MAIN: {
    track: 'JEE_MAIN',
    label: 'IIT-JEE Main',
    shortLabel: 'JEE Main',
    totalQuestions: 75,
    maxMarks: 300,
    timeMinutes: 180,
    positiveMarks: 4,
    negativeMarks: -1,
    bannerText: '75 Compulsory Qs · 300 Marks · 180 min · +4 / -1 (MCQ & NVT)',
    targetStreams: ['PCM', 'PCMB'],
    subjects: [
      { name: 'Physics', mcq: 20, nvt: 5 },
      { name: 'Chemistry', mcq: 20, nvt: 5 },
      { name: 'Mathematics', mcq: 20, nvt: 5 },
    ],
  },
  NEET_UG: {
    track: 'NEET_UG',
    label: 'NEET UG',
    shortLabel: 'NEET UG',
    totalQuestions: 180,
    maxMarks: 720,
    timeMinutes: 180,
    positiveMarks: 4,
    negativeMarks: -1,
    bannerText: '180 Compulsory MCQs · 720 Marks · 180 min · +4 / -1 (45P / 45C / 45B / 45Z)',
    targetStreams: ['PCB', 'PCMB'],
    subjects: [
      { name: 'Physics', mcq: 45, nvt: 0 },
      { name: 'Chemistry', mcq: 45, nvt: 0 },
      { name: 'Botany', mcq: 45, nvt: 0 },
      { name: 'Zoology', mcq: 45, nvt: 0 },
    ],
  },
};

export const SCOPE_OPTIONS = [
  { id: 'CLASS_11', label: 'Class 11 Syllabus', short: 'Class 11', key: '11' },
  { id: 'CLASS_12', label: 'Class 12 Syllabus', short: 'Class 12', key: '12' },
  { id: 'FULL_11_12', label: 'Full Syllabus (11+12)', short: 'Full 11+12', key: '11-12' },
];

const BOTANY_KEYWORDS = [
  'living world', 'biological classification', 'plant kingdom',
  'morphology of flowering', 'anatomy of flowering', 'cell',
  'unit of life', 'cell cycle', 'cell division', 'photosynthesis',
  'respiration in plants', 'plant growth', 'sexual reproduction in flowering',
  'microbes in human welfare', 'organisms and populations', 'ecosystem',
  'biodiversity', 'conservation',
];

const ZOOLOGY_KEYWORDS = [
  'animal kingdom', 'structural organisation', 'frog', 'biomolecules',
  'breathing', 'exchange of gases', 'body fluids', 'circulation',
  'excretory', 'locomotion', 'movement', 'neural control',
  'chemical coordination', 'human reproduction', 'reproductive health',
  'evolution', 'human health', 'disease', 'biotechnology',
  'inheritance', 'molecular basis',
];

export function classifyBioBranch(topic, explicit = '') {
  const ex = String(explicit || '').trim().toLowerCase();
  if (ex === 'botany') return 'Botany';
  if (ex === 'zoology') return 'Zoology';
  const t = String(topic || '').trim().toLowerCase();
  if (BOTANY_KEYWORDS.some((kw) => t.includes(kw))) return 'Botany';
  if (ZOOLOGY_KEYWORDS.some((kw) => t.includes(kw))) return 'Zoology';
  return 'Botany';
}

export function deriveStudentStream(classLevel, subjects = [], explicitStream = null) {
  if (explicitStream && ['PCM', 'PCB', 'PCMB'].includes(explicitStream)) return explicitStream;
  if (!/11|12/.test(String(classLevel || ''))) return null;
  const list = Array.isArray(subjects) ? subjects : [];
  const hasMath = list.some((x) => /math/i.test(String(x || '')));
  const hasBio = list.some((x) => /bio|botan|zool/i.test(String(x || '')));
  if (hasMath && hasBio) return 'PCMB';
  if (hasMath) return 'PCM';
  if (hasBio) return 'PCB';
  return null;
}

export function getDefaultMockTrack(stream) {
  return stream === 'PCB' ? 'NEET_UG' : 'JEE_MAIN';
}

export function getDefaultMockScope(classLevel) {
  return /12/.test(String(classLevel || '')) ? 'FULL_11_12' : 'CLASS_11';
}

export function scopeToKey(scope) {
  if (scope === 'CLASS_11') return '11';
  if (scope === 'CLASS_12') return '12';
  return '11-12';
}

export function normalizeClassTag(clsStr) {
  const s = String(clsStr || '');
  if (/\b11\b/.test(s) && /\b12\b/.test(s)) return 'FULL_11_12';
  if (/\b12\b/.test(s)) return 'CLASS_12';
  if (/\b11\b/.test(s)) return 'CLASS_11';
  return '';
}

export function scopeMatchesClass(itemScope, targetScope) {
  if (targetScope === 'FULL_11_12') {
    return itemScope === 'CLASS_11' || itemScope === 'CLASS_12' || itemScope === 'FULL_11_12';
  }
  return itemScope === targetScope;
}

export function normSubjectName(subj) {
  const s = String(subj || '').trim().toLowerCase();
  if (s.includes('phys')) return 'Physics';
  if (s.includes('chem')) return 'Chemistry';
  if (s.includes('math')) return 'Mathematics';
  if (s.includes('botan')) return 'Botany';
  if (s.includes('zool')) return 'Zoology';
  if (s.includes('bio')) return 'Biology';
  return String(subj || '').trim();
}

export function normStem(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function isCompetitiveLevel(lvl) {
  const low = String(lvl || '').toLowerCase();
  return (low.includes('jee') || low.includes('neet')) && !low.includes('cbse');
}

/**
 * Zero-waterfall readiness check using precomputed /tests/bank-readiness.json.
 */
export function evaluateReadinessFromManifest(readinessJson, track, scope) {
  const bp = NTA_BLUEPRINTS[track] || NTA_BLUEPRINTS.JEE_MAIN;
  const scKey = scopeToKey(scope);
  const bucket = readinessJson?.counts?.[scKey] || {};
  const deficits = [];

  const summary = bp.subjects.map((req) => {
    const info = bucket[req.name] || { mcq: 0, nvt: 0, competitive_mcq: 0, competitive_nvt: 0 };
    const mcqShort = Math.max(0, req.mcq - (info.mcq || 0));
    const nvtShort = Math.max(0, req.nvt - (info.nvt || 0));
    const compReady = (info.competitive_mcq || 0) >= req.mcq && (info.competitive_nvt || 0) >= req.nvt;
    if (mcqShort > 0 || nvtShort > 0) {
      const parts = [];
      if (mcqShort > 0) parts.push(`${mcqShort} more MCQ${mcqShort > 1 ? 's' : ''}`);
      if (nvtShort > 0) parts.push(`${nvtShort} more NVT${nvtShort > 1 ? 's' : ''}`);
      deficits.push(`Need ${parts.join(' and ')} in ${req.name}`);
    }
    return {
      subject: req.name,
      mcqReq: req.mcq,
      mcqHave: info.mcq || 0,
      nvtReq: req.nvt,
      nvtHave: info.nvt || 0,
      compMcqHave: info.competitive_mcq || 0,
      compNvtHave: info.competitive_nvt || 0,
      compReady,
      ready: mcqShort === 0 && nvtShort === 0,
    };
  });

  const allCompReady = summary.every((s) => s.compReady);
  return {
    ready: deficits.length === 0,
    isNtaGrade: deficits.length === 0 && allCompReady,
    deficits,
    summary,
  };
}

/**
 * Pool-based readiness check (used during assembly & Node verification).
 */
export function evaluateBankReadiness(poolQuestions, track, scope) {
  const bp = NTA_BLUEPRINTS[track] || NTA_BLUEPRINTS.JEE_MAIN;
  const bySubj = new Map();
  bp.subjects.forEach((s) => bySubj.set(s.name, { mcq: [], nvt: [] }));

  const seenStems = new Set();
  for (const q of poolQuestions) {
    const qScope = q._scope || normalizeClassTag(q.classLevel);
    if (!scopeMatchesClass(qScope, scope)) continue;
    let subj = normSubjectName(q.subject);
    if (subj === 'Biology') {
      subj = classifyBioBranch(q.topic, q.bioBranch);
    }
    if (!bySubj.has(subj)) continue;
    const stemKey = normStem(q.text || q.question || '');
    if (!stemKey || seenStems.has(stemKey)) continue;
    seenStems.add(stemKey);
    const type = (q.questionType || 'mcq').toLowerCase() === 'numerical' ? 'nvt' : 'mcq';
    bySubj.get(subj)[type].push(q);
  }

  const deficits = [];
  const summary = bp.subjects.map((req) => {
    const bucket = bySubj.get(req.name) || { mcq: [], nvt: [] };
    const mcqShort = Math.max(0, req.mcq - bucket.mcq.length);
    const nvtShort = Math.max(0, req.nvt - bucket.nvt.length);
    const compMcq = bucket.mcq.filter((q) => q._isCompetitive).length;
    const compNvt = bucket.nvt.filter((q) => q._isCompetitive).length;
    if (mcqShort > 0 || nvtShort > 0) {
      const parts = [];
      if (mcqShort > 0) parts.push(`${mcqShort} more MCQ${mcqShort > 1 ? 's' : ''}`);
      if (nvtShort > 0) parts.push(`${nvtShort} more NVT${nvtShort > 1 ? 's' : ''}`);
      deficits.push(`Need ${parts.join(' and ')} in ${req.name}`);
    }
    return {
      subject: req.name,
      mcqReq: req.mcq,
      mcqHave: bucket.mcq.length,
      nvtReq: req.nvt,
      nvtHave: bucket.nvt.length,
      compReady: compMcq >= req.mcq && compNvt >= req.nvt,
      ready: mcqShort === 0 && nvtShort === 0,
      mcqPool: bucket.mcq,
      nvtPool: bucket.nvt,
    };
  });

  return {
    ready: deficits.length === 0,
    isNtaGrade: deficits.length === 0 && summary.every((s) => s.compReady),
    deficits,
    summary,
  };
}

function shuffleArr(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Round-robin stratified chapter sampling:
 *   - Prioritizes competitive (JEE/NEET) items over CBSE fallback.
 *   - Prioritizes unseen questions over previously attempted ones.
 *   - Cycles through chapters in shuffled order picking 1 Q per chapter per pass
 *     until `need` is met -> guarantees maximum spread & ZERO quota starvation!
 */
export function pickRoundRobin(pool, need, seenIds = new Set()) {
  if (need <= 0) return [];
  const byChapter = new Map();
  for (const q of pool) {
    const ch = String(q.topic || 'General').trim();
    if (!byChapter.has(ch)) byChapter.set(ch, []);
    byChapter.get(ch).push(q);
  }

  // Order within each chapter: competitive unseen -> competitive seen -> fallback unseen -> fallback seen
  const queues = [];
  for (const ch of shuffleArr(Array.from(byChapter.keys()))) {
    const items = byChapter.get(ch);
    const compUnseen = shuffleArr(items.filter((q) => q._isCompetitive && !seenIds.has(q._uid)));
    const compSeen = shuffleArr(items.filter((q) => q._isCompetitive && seenIds.has(q._uid)));
    const fbUnseen = shuffleArr(items.filter((q) => !q._isCompetitive && !seenIds.has(q._uid)));
    const fbSeen = shuffleArr(items.filter((q) => !q._isCompetitive && seenIds.has(q._uid)));
    queues.push([...compUnseen, ...compSeen, ...fbUnseen, ...fbSeen]);
  }

  const chosen = [];
  let madeProgress = true;
  while (chosen.length < need && madeProgress) {
    madeProgress = false;
    for (const qList of queues) {
      if (chosen.length >= need) break;
      if (qList.length > 0) {
        chosen.push(qList.shift());
        madeProgress = true;
      }
    }
  }
  return chosen;
}

/**
 * Lazy-fetch ONLY the matching subject JSONs for the chosen track + scope
 * when the student clicks "Start Instant Mock" (or a ready Subject Mock).
 */
export async function loadPoolForTrackScope(readinessJson, track, scope, onlySubject = null) {
  const bp = NTA_BLUEPRINTS[track] || NTA_BLUEPRINTS.JEE_MAIN;
  const scKey = scopeToKey(scope);
  const allowedSubjects = onlySubject
    ? new Set([onlySubject])
    : new Set(bp.subjects.map((s) => s.name));

  const sources = (readinessJson?.sources || []).filter((src) => {
    const scopeOk = scKey === '11-12' ? ['11', '12', '11-12'].includes(src.class_num) : src.class_num === scKey;
    if (!scopeOk) return false;
    if (allowedSubjects.has(src.subject)) return true;
    if (src.subject === 'Biology' && (allowedSubjects.has('Botany') || allowedSubjects.has('Zoology'))) return true;
    return false;
  });

  const chunks = await Promise.all(
    sources.map(async (src) => {
      try {
        const res = await fetch(`/tests/${src.id}.json`);
        if (!res.ok) return [];
        const raw = await res.json();
        const clsScope = normalizeClassTag(raw.classLevel || `Class ${src.class_num}`);
        const baseSubj = normSubjectName(raw.subject || src.subject);
        const comp = Boolean(src.is_competitive ?? isCompetitiveLevel(raw.examType || raw.level));
        return (raw.questions || []).map((q) => {
          let qs = normSubjectName(q.subject || baseSubj);
          if (qs === 'Biology') qs = classifyBioBranch(q.topic, q.bioBranch);
          return {
            ...q,
            subject: qs,
            _scope: q.syllabus_scope || clsScope,
            _isCompetitive: comp,
            _sourceTestId: src.id,
            _uid: `${src.id}::${q.id}`,
            question: q.text || q.question || '',
          };
        });
      } catch {
        return [];
      }
    })
  );
  return chunks.flat();
}

/**
 * Assemble a full-length mock (or single-subject mock when onlySubject is set).
 * Returns null if the bank cannot meet exact quotas without duplicating stems.
 */
export function assemblePracticeMock(poolQuestions, track, scope, seenIds = new Set(), onlySubject = null) {
  const bp = NTA_BLUEPRINTS[track] || NTA_BLUEPRINTS.JEE_MAIN;
  const readiness = evaluateBankReadiness(poolQuestions, track, scope);
  const rows = onlySubject ? readiness.summary.filter((r) => r.subject === onlySubject) : readiness.summary;
  if (rows.length === 0 || rows.some((r) => !r.ready)) return null;

  const questions = [];
  let seq = 1;
  let usedFallback = false;

  for (const row of rows) {
    const pickedMcq = pickRoundRobin(row.mcqPool, row.mcqReq, seenIds);
    const pickedNvt = pickRoundRobin(row.nvtPool, row.nvtReq, seenIds);
    for (const q of pickedMcq) {
      if (!q._isCompetitive) usedFallback = true;
      questions.push({ ...q, id: seq++, section: `${row.subject} — Sec A (MCQ)`, questionType: 'mcq' });
    }
    for (const q of pickedNvt) {
      if (!q._isCompetitive) usedFallback = true;
      questions.push({ ...q, id: seq++, section: `${row.subject} — Sec B (NVT)`, questionType: 'numerical' });
    }
  }

  const scopeMeta = SCOPE_OPTIONS.find((s) => s.id === scope) || SCOPE_OPTIONS[2];
  const qualityTag = usedFallback ? 'Foundation Practice Mock' : 'NTA-Grade Mock';
  const titleCore = onlySubject ? `${onlySubject} Subject Mock` : `${qualityTag}`;

  return {
    id: `auto-${track.toLowerCase()}-${scope.toLowerCase()}${onlySubject ? '-' + onlySubject.toLowerCase() : ''}-${Date.now()}`,
    title: `${bp.label} — ${titleCore} (${scopeMeta.label})`,
    subject: onlySubject || 'Full Syllabus',
    subjects: rows.map((r) => r.subject),
    classLevel: scope === 'CLASS_11' ? 'Class 11' : scope === 'CLASS_12' ? 'Class 12' : 'Class 11 & 12',
    examType: usedFallback ? `${bp.label} (Foundation)` : bp.label,
    level: qualityTag,
    test_category: 'COMPETITIVE_FULL_MOCK',
    exam_track: track,
    syllabus_scope: scope,
    is_auto_assembled: true,
    has_foundation_fallback: usedFallback,
    timeMinutes: onlySubject ? Math.round((questions.length / bp.totalQuestions) * bp.timeMinutes) || 60 : bp.timeMinutes,
    positiveMarks: bp.positiveMarks,
    negativeMarks: bp.negativeMarks,
    allowInstantCheck: false,
    numericalTolerance: 0.01,
    questions,
  };
}
