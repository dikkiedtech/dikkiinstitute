import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FileText,
  Layers,
  Play,
  Target,
} from 'lucide-react';
import { isItemVisibleToStudent, isDirectOverrideItem } from '../utils/visibility.js';

const DONE_KEY = 'dikki_study_hub_done_v1';
const LAST_KEY = 'dikki_study_hub_last_v1';
const CACHE_PREFIX = 'dikki_md_cache_';

const getDoubtCount = (docTitle) => {
  try {
    const raw = localStorage.getItem(`dikki_doubts_v1::${String(docTitle || '').trim().toLowerCase()}`);
    if (!raw) return 0;
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? Object.keys(obj).length : 0;
  } catch {
    return 0;
  }
};

const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const readJsonLS = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeJsonLS = (key, val) => {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
};

// Subject-specific soft accent tints (Linear/Apple calm palette)
const getSubjectAccent = (subj) => {
  const low = String(subj || '').toLowerCase();
  if (low.includes('math')) return { tile: 'bg-indigo-50 text-indigo-700 border-indigo-100', bar: 'bg-indigo-600' };
  if (low.includes('phys')) return { tile: 'bg-blue-50 text-blue-700 border-blue-100', bar: 'bg-blue-600' };
  if (low.includes('chem')) return { tile: 'bg-emerald-50 text-emerald-700 border-emerald-100', bar: 'bg-emerald-600' };
  if (low.includes('bio')) return { tile: 'bg-violet-50 text-violet-700 border-violet-100', bar: 'bg-violet-600' };
  if (low.includes('eng')) return { tile: 'bg-amber-50 text-amber-700 border-amber-100', bar: 'bg-amber-500' };
  return { tile: 'bg-slate-100 text-slate-700 border-slate-200', bar: 'bg-slate-700' };
};

// Format short human date: "2026-12-31" -> "31 Dec"
const formatShortDate = (iso) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(String(iso))) return '';
  const dt = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

// True Mastery = C / (C + W + S) strictly across matching tests for a chapter
function computeChapterMastery(chTitle, subjectName, onlineReports, offlineTests, normSubj) {
  const chToks = slugify(chTitle)
    .split('-')
    .filter((t) => t.length >= 3 && !['and', 'the', 'for', 'with', 'from', 'ch0', 'unit', 'part'].includes(t));
  const matches = (str) => {
    const low = String(str || '').toLowerCase();
    if (!low) return false;
    if (low.includes(chTitle.toLowerCase())) return true;
    const hit = chToks.filter((t) => low.includes(t)).length;
    return chToks.length === 1 ? hit === 1 : hit >= Math.min(2, chToks.length);
  };

  let C = 0;
  let W = 0;
  let S = 0;

  for (const r of onlineReports || []) {
    if (normSubj(r.subject) !== subjectName) continue;
    if (Array.isArray(r.topicBreakdown) && r.topicBreakdown.length > 0) {
      for (const tb of r.topicBreakdown) {
        if (matches(tb.topic)) {
          C += Number(tb.correct || 0);
          W += Number(tb.wrong || 0);
          S += Number(tb.skipped || 0);
        }
      }
    } else if (matches(r.testTitle)) {
      C += Number(r.correct || 0);
      W += Number(r.wrong || 0);
      S += Number(r.unattempted || 0);
    }
  }

  for (const t of offlineTests || []) {
    if (t.isAbsent || normSubj(t.subject) !== subjectName) continue;
    if (matches(t.title)) {
      const tot = Number(t.totalQuestions || 0);
      const wr = Number(t.wrong || 0);
      const sk = Number(t.unattempted || 0);
      if (tot > 0) {
        C += Math.max(0, tot - wr - sk);
        W += wr;
        S += sk;
      }
    }
  }

  const denom = C + W + S;
  if (denom <= 0) return { tested: false, pct: null, pill: 'New', tone: 'neutral', C: 0, W: 0, S: 0 };
  const pct = Math.round((C / denom) * 100);
  if (pct < 60) return { tested: true, pct, pill: `${pct}% Focus`, tone: 'amber', C, W, S };
  if (pct < 80) return { tested: true, pct, pill: `${pct}% Building`, tone: 'blue', C, W, S };
  return { tested: true, pct, pill: `${pct}% Mastered`, tone: 'green', C, W, S };
}

const MASTERY_PILL = {
  amber: 'bg-amber-50 text-amber-700 border-amber-200/80',
  blue: 'bg-sky-50 text-sky-700 border-sky-200/80',
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  neutral: 'bg-slate-100 text-slate-500 border-slate-200/70',
};

const MASTERY_BAR = {
  amber: 'bg-amber-500',
  blue: 'bg-sky-500',
  green: 'bg-emerald-500',
  neutral: 'bg-slate-200',
};

export default function StudyHub({
  verifiedStudent,
  studentProfile = null,
  onlineReports = [],
  offlineTests = [],
  normSubj,
  normRoll,
  onOpenMarkdown,
  onStartOnlineTest,
}) {
  const effectiveStudent = studentProfile || verifiedStudent;
  const [hubData, setHubData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeSubject, setActiveSubject] = useState('');
  const [activeChapterId, setActiveChapterId] = useState('');
  const [laneFilter, setLaneFilter] = useState('all');
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [doneMap, setDoneMap] = useState(() => readJsonLS(DONE_KEY, {}));
  const [lastOpened, setLastOpened] = useState(() => readJsonLS(LAST_KEY, null));

  const classNum = String(verifiedStudent?.classLevel || '').replace(/\D+/g, '');

  useEffect(() => {
    if (!classNum) return;
    setLoading(true);
    fetch(`/study-hub/class-${classNum}.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setHubData(json))
      .catch(() => setHubData(null))
      .finally(() => setLoading(false));
  }, [classNum]);

  const subjectList = useMemo(() => {
    if (!hubData?.subjects) return [];
    const all = Object.keys(hubData.subjects);
    const enrolled = verifiedStudent?.subjects || [];
    if (!enrolled.length) return all;
    return all.filter((s) => {
      const ns = normSubj(s);
      if (enrolled.includes(ns)) return true;
      if (ns === 'English Communicative' && enrolled.includes('English')) return true;
      return false;
    });
  }, [hubData, verifiedStudent, normSubj]);

  useEffect(() => {
    if (!subjectList.length) return;
    const applyHash = () => {
      const hash = window.location.hash || '';
      if (!hash.startsWith('#study-hub')) return;
      const parts = hash.replace(/^#study-hub\/?/, '').split('/').filter(Boolean);
      const subjSlug = parts[0] || '';
      const chId = parts[1] || '';
      const foundSubj = subjectList.find((s) => slugify(s) === subjSlug);
      if (foundSubj) {
        setActiveSubject(foundSubj);
        setActiveChapterId(chId || '');
      } else {
        setActiveSubject((prev) => prev || subjectList[0]);
      }
    };
    applyHash();
    window.addEventListener('popstate', applyHash);
    return () => window.removeEventListener('popstate', applyHash);
  }, [subjectList]);

  useEffect(() => {
    if (subjectList.length > 0 && (!activeSubject || !subjectList.includes(activeSubject))) {
      setActiveSubject(subjectList[0]);
      setActiveChapterId('');
    }
  }, [subjectList, activeSubject]);

  const setNavHash = (subj, chId = '') => {
    const target = chId ? `#study-hub/${slugify(subj)}/${chId}` : `#study-hub/${slugify(subj)}`;
    const nextUrl = `${window.location.pathname}${window.location.search}${target}`;
    if (window.location.hash !== target) {
      window.history.replaceState({ tab: 'study-hub', subj, chId }, '', nextUrl);
    }
  };

  const handleSelectSubject = (subj) => {
    setActiveSubject(subj);
    setActiveChapterId('');
    setLaneFilter('all');
    setShowUpcoming(false);
    setNavHash(subj, '');
  };

  const handleOpenChapter = (chId) => {
    setActiveChapterId(chId);
    setLaneFilter('all');
    setNavHash(activeSubject, chId);
  };

  const handleBackToChapters = () => {
    setActiveChapterId('');
    setLaneFilter('all');
    setNavHash(activeSubject, '');
  };

  const toggleDone = (itemId) => {
    setDoneMap((prev) => {
      const next = { ...prev, [itemId]: !prev[itemId] };
      if (!next[itemId]) delete next[itemId];
      writeJsonLS(DONE_KEY, next);
      return next;
    });
  };

  const openCachedDoc = (item, subjectName, chTitle) => {
    const record = {
      id: item.id,
      kind: item.kind,
      title: item.title,
      subject: subjectName,
      chapterTitle: chTitle,
      filePath: item.filePath,
      date: item.date || '',
      totalMarks: item.totalMarks || null,
    };
    setLastOpened(record);
    writeJsonLS(LAST_KEY, record);

    const cacheKey = `${CACHE_PREFIX}${item.id}`;
    let cached = '';
    try { cached = localStorage.getItem(cacheKey) || ''; } catch {}

    onOpenMarkdown?.({
      title: item.title,
      subject: subjectName,
      date: item.date || '',
      marks: null,
      maxMarks: item.totalMarks || null,
      pct: null,
      content: cached,
      loading: !cached,
    });

    fetch(`${item.filePath}?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((txt) => {
        if (txt) {
          try { localStorage.setItem(cacheKey, txt); } catch {}
          onOpenMarkdown?.({
            title: item.title,
            subject: subjectName,
            date: item.date || '',
            marks: null,
            maxMarks: item.totalMarks || null,
            pct: null,
            content: txt,
            loading: false,
          });
        }
      })
      .catch(() => {
        if (!cached) {
          onOpenMarkdown?.({
            title: item.title,
            subject: subjectName,
            date: item.date || '',
            content: '',
            loading: false,
          });
        }
      });
  };

  const myRoll = normRoll(verifiedStudent?.rollNo || '');

  const visibleChapters = useMemo(() => {
    const rawChs = hubData?.subjects?.[activeSubject]?.chapters || [];
    return rawChs.map((ch) => {
      const notes = (ch.notes || []).filter((n) => isItemVisibleToStudent(n, effectiveStudent));
      const tests = (ch.tests || []).filter((t) => isItemVisibleToStudent(t, effectiveStudent));
      const ws = (ch.worksheets || []).filter((w) => {
        if (!isItemVisibleToStudent(w, effectiveStudent)) return false;
        if (w.visibility === 'assigned' && Array.isArray(w.assignedRolls) && w.assignedRolls.length > 0 && !isDirectOverrideItem(w, effectiveStudent)) {
          return w.assignedRolls.includes(myRoll);
        }
        return true;
      });
      const asgn = (ch.assignments || []).filter((a) => {
        if (!isItemVisibleToStudent(a, effectiveStudent)) return false;
        return !a.assignedRoll || a.assignedRoll === myRoll;
      });
      const mastery = computeChapterMastery(ch.title, normSubj(activeSubject), onlineReports, offlineTests, normSubj);
      const itemCount = notes.length + asgn.length + ws.length + tests.length;
      const metaParts = [];
      if (notes.length) metaParts.push(`${notes.length} ${notes.length === 1 ? 'Note' : 'Notes'}`);
      if (asgn.length) metaParts.push(`${asgn.length} ${asgn.length === 1 ? 'Task' : 'Tasks'}`);
      if (ws.length) metaParts.push(`${ws.length} ${ws.length === 1 ? 'Worksheet' : 'Worksheets'}`);
      if (tests.length) metaParts.push(`${tests.length} ${tests.length === 1 ? 'Test' : 'Tests'}`);
      const metaLine = metaParts.join(' · ') || 'No materials yet';
      return { ...ch, notes, tests, worksheets: ws, assignments: asgn, mastery, itemCount, metaLine, isActive: itemCount > 0 || mastery.tested };
    });
  }, [hubData, activeSubject, myRoll, effectiveStudent, onlineReports, offlineTests, normSubj]);

  const activeChapters = visibleChapters.filter((c) => c.isActive);
  const upcomingChapters = visibleChapters.filter((c) => !c.isActive);
  const selectedChapter = visibleChapters.find((c) => c.id === activeChapterId) || null;
  const accent = getSubjectAccent(activeSubject);

  // Single smart banner (merges Continue Studying + Focus Today — max 72px tall)
  const smartBanner = useMemo(() => {
    if (lastOpened && lastOpened.filePath) {
      return {
        eyebrow: 'Continue Studying',
        title: lastOpened.title,
        cta: 'Resume',
        onClick: () => openCachedDoc(lastOpened, lastOpened.subject, lastOpened.chapterTitle),
      };
    }
    const weakest = activeChapters
      .filter((c) => c.mastery.tested && c.mastery.pct !== null)
      .sort((a, b) => a.mastery.pct - b.mastery.pct)[0];
    if (weakest) {
      return {
        eyebrow: `Focus Today · ${weakest.mastery.pct}%`,
        title: weakest.title,
        cta: 'Practice Now',
        onClick: () => handleOpenChapter(weakest.id),
      };
    }
    if (activeChapters.length > 0) {
      const first = activeChapters[0];
      return {
        eyebrow: 'Ready to Start',
        title: first.title,
        cta: 'Open Chapter',
        onClick: () => handleOpenChapter(first.id),
      };
    }
    return null;
  }, [lastOpened, activeChapters]);

  if (loading) {
    return (
      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-10 text-center text-sm text-slate-500">
        Loading Class {classNum} Study Hub…
      </div>
    );
  }

  if (!hubData || !subjectList.length) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
        Study Hub content is not available for your enrolled subjects yet.
      </div>
    );
  }

  // ==================== LEVEL 3: POLISHED CHAPTER VIEW ====================
  if (selectedChapter) {
    const ch = selectedChapter;
    const m = ch.mastery;
    const availableTabs = [
      { key: 'all', label: `All`, count: ch.itemCount },
      { key: 'notes', label: `Notes`, count: ch.notes.length },
      { key: 'assignments', label: `Tasks`, count: ch.assignments.length },
      { key: 'worksheets', label: `Worksheets`, count: ch.worksheets.length },
      { key: 'tests', label: `Tests`, count: ch.tests.length },
    ].filter((t) => t.key === 'all' || t.count > 0);

    const showLane = (k) => laneFilter === 'all' || laneFilter === k;

    const nextStep = (() => {
      if (m.tested && m.pct < 60 && ch.notes.length > 0) return { text: 'Start by reviewing core chapter notes.', cta: 'Open Notes', fn: () => openCachedDoc(ch.notes[0], activeSubject, ch.title), tone: 'border-amber-500' };
      if (m.tested && m.pct < 60 && ch.worksheets.length > 0) return { text: 'Strengthen weak concepts with targeted practice.', cta: 'Open Worksheet', fn: () => openCachedDoc(ch.worksheets[0], activeSubject, ch.title), tone: 'border-amber-500' };
      if (ch.worksheets.length > 0 && !doneMap[ch.worksheets[0].id]) return { text: 'Complete the latest practice worksheet for this chapter.', cta: 'Open Worksheet', fn: () => openCachedDoc(ch.worksheets[0], activeSubject, ch.title), tone: 'border-indigo-500' };
      if (ch.tests.length > 0) return { text: 'Test your readiness with a timed online CBT.', cta: 'Start Test', fn: () => onStartOnlineTest?.(ch.tests[0].id), tone: 'border-emerald-500' };
      return null;
    })();

    const renderActionRow = ({ key, id, icon: Icon, iconCls, title, subtitle, tag, isDone, onToggleDone, ctaLabel, onOpen, primary = false }) => (
      <div
        key={key}
        className="rounded-2xl bg-white border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-300 hover:shadow-sm transition-all p-4 min-h-[64px] flex items-center gap-3.5"
      >
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconCls}`}>
          <Icon className="w-[18px] h-[18px]" strokeWidth={2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2 min-w-0">
            <span className={`text-[14px] font-semibold leading-snug line-clamp-2 ${isDone ? 'line-through text-slate-400' : 'text-slate-900'}`}>
              {title}
            </span>
            {tag && (
              <span className="text-[10.5px] font-semibold text-indigo-600 shrink-0 hidden sm:inline pt-0.5">
                {tag}
              </span>
            )}
          </div>
          <div className="text-xs text-slate-500 truncate mt-0.5">{subtitle}</div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onToggleDone && (
            <button
              type="button"
              onClick={() => onToggleDone(id)}
              aria-label={isDone ? 'Mark incomplete' : 'Mark complete'}
              className={`w-7 h-7 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isDone
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white border-slate-300 text-slate-300 hover:border-emerald-500 hover:text-emerald-500'
              }`}
            >
              <Check className="w-3.5 h-3.5" strokeWidth={3} />
            </button>
          )}
          <button
            type="button"
            onClick={onOpen}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              primary
                ? 'bg-slate-900 hover:bg-slate-800 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
            }`}
          >
            {ctaLabel}
          </button>
        </div>
      </div>
    );

    return (
      <div className="rounded-2xl bg-slate-50 -mx-1 sm:mx-0 p-1 sm:p-4 space-y-4">
        {/* Sticky Frosted Header */}
        <div className="sticky top-0 z-20 -mx-1 sm:-mx-4 px-3 sm:px-4 py-3 backdrop-blur-md bg-white/90 border-b border-slate-200/80 rounded-t-2xl space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleBackToChapters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${MASTERY_PILL[m.tone]}`}>
              {m.pill}
            </span>
          </div>
          <div>
            <div className="text-[11px] font-medium text-slate-500">{activeSubject} · Chapter {String(ch.index).padStart(2, '0')}</div>
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 leading-snug tracking-tight">{ch.title}</h2>
          </div>
          <div className="h-1 w-full rounded-full bg-slate-200/80 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${MASTERY_BAR[m.tone]}`}
              style={{ width: m.tested ? `${Math.max(4, m.pct)}%` : '0%' }}
            />
          </div>
        </div>

        {/* Recommended Next Step — single calm callout with 3px left accent */}
        {nextStep && (
          <div className={`rounded-xl bg-white border border-slate-200/80 border-l-[3px] ${nextStep.tone} px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]`}>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500">Recommended Next Step</div>
              <div className="text-sm font-medium text-slate-800">{nextStep.text}</div>
            </div>
            <button
              type="button"
              onClick={nextStep.fn}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer shrink-0"
            >
              {nextStep.cta} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Segmented Filter — hides empty tabs automatically */}
        {availableTabs.length > 2 && (
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/60 overflow-x-auto max-w-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {availableTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setLaneFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  laneFilter === tab.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {/* Spacious Action Rows */}
        <div className="space-y-2.5">
          {showLane('notes') && ch.notes.map((n) => renderActionRow({
            key: n.id,
            id: n.id,
            icon: FileText,
            iconCls: 'bg-blue-50 text-blue-600',
            title: n.title,
            subtitle: ['Notes', formatShortDate(n.date)].filter(Boolean).join(' · '),
            isDone: Boolean(doneMap[n.id]),
            onToggleDone: toggleDone,
            ctaLabel: 'Open',
            onOpen: () => openCachedDoc(n, activeSubject, ch.title),
          }))}

          {showLane('assignments') && ch.assignments.map((a) => renderActionRow({
            key: a.id,
            id: a.id,
            icon: ClipboardList,
            iconCls: 'bg-amber-50 text-amber-600',
            title: a.title,
            subtitle: [a.note || 'Assigned Task', formatShortDate(a.date)].filter(Boolean).join(' · '),
            isDone: false,
            ctaLabel: 'View',
            onOpen: () => onOpenMarkdown?.({
              title: a.title,
              subject: activeSubject,
              date: a.date || '',
              content: `# ${a.title}\n\n**Subject:** ${activeSubject}  \n**Chapter:** ${ch.title}  \n**Assigned Date:** ${formatShortDate(a.date) || a.date || '—'}\n\n---\n\n${a.note || 'No additional teacher instructions provided.'}`,
              loading: false,
            }),
          }))}

          {showLane('worksheets') && ch.worksheets.map((w) => {
            const sub = [
              w.questionCount ? `${w.questionCount} Qs` : '',
              w.totalMarks ? `${w.totalMarks} Marks` : '',
              w.sourceType || '',
              formatShortDate(w.date),
            ].filter(Boolean).join(' · ');
            const dCnt = getDoubtCount(w.title);
            const tag = [
              w.visibility === 'assigned'
                ? 'For You'
                : (w.multiChapterCount > 1 ? `${w.multiChapterCount}-Ch Mix` : ''),
              dCnt > 0 ? `${dCnt} Doubt${dCnt > 1 ? 's' : ''}` : '',
            ].filter(Boolean).join(' · ');
            return renderActionRow({
              key: w.id,
              id: w.id,
              icon: Layers,
              iconCls: 'bg-indigo-50 text-indigo-600',
              title: w.title,
              subtitle: sub,
              tag,
              isDone: Boolean(doneMap[w.id]),
              onToggleDone: toggleDone,
              ctaLabel: 'Open',
              onOpen: () => openCachedDoc(w, activeSubject, ch.title),
              primary: true,
            });
          })}

          {showLane('tests') && ch.tests.map((t) => renderActionRow({
            key: t.id,
            id: t.id,
            icon: Target,
            iconCls: 'bg-emerald-50 text-emerald-600',
            title: t.title,
            subtitle: [`${t.questionCount} Qs`, `${t.timeMinutes} min`, t.level].filter(Boolean).join(' · '),
            tag: t.multiChapterCount > 1 ? `${t.multiChapterCount}-Ch Mix` : '',
            isDone: false,
            ctaLabel: 'Start',
            onOpen: () => onStartOnlineTest?.(t.id),
            primary: true,
          }))}

          {ch.itemCount === 0 && (
            <div className="rounded-2xl bg-white border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
              No study materials published for this chapter yet.
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== LEVEL 1 & 2: CALM, SPACIOUS STUDY HUB ====================
  return (
    <div className="rounded-2xl bg-slate-50 -mx-1 sm:mx-0 p-2 sm:p-4 space-y-4">
      {/* Single Compact Smart Banner (max 72px tall) */}
      {smartBanner && (
        <div className="max-h-[72px] rounded-2xl bg-gradient-to-r from-indigo-50/80 to-white border border-indigo-100 px-4 py-3 flex items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="min-w-0 flex-1 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-100/80 text-indigo-700 flex items-center justify-center shrink-0">
              <BookOpen className="w-[18px] h-[18px]" strokeWidth={2} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold text-indigo-600 leading-tight">{smartBanner.eyebrow}</div>
              <div className="text-[14px] font-semibold text-slate-900 truncate leading-snug">{smartBanner.title}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={smartBanner.onClick}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer shrink-0 whitespace-nowrap"
          >
            {smartBanner.cta} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Clean Subject Segmented Strip */}
      <div className="bg-slate-100 p-1 rounded-xl flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {subjectList.map((subj) => {
          const isAct = activeSubject === subj;
          const actCount = (hubData?.subjects?.[subj]?.chapters || []).filter(
            (c) => (c.notes?.length || 0) + (c.assignments?.length || 0) + (c.worksheets?.length || 0) + (c.tests?.length || 0) > 0
          ).length;
          return (
            <button
              key={subj}
              type="button"
              onClick={() => handleSelectSubject(subj)}
              className={`flex-1 justify-center sm:flex-none px-3.5 py-1.5 rounded-lg text-xs transition cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                isAct
                  ? 'bg-white shadow-sm font-semibold text-slate-900'
                  : 'text-slate-600 font-medium hover:text-slate-900'
              }`}
            >
              <span>{subj}</span>
              <span className={`text-[10.5px] ${isAct ? 'text-slate-500' : 'text-slate-400'}`}>{actCount}</span>
            </button>
          );
        })}
      </div>

      {/* Active Chapters Grid — Max 1 Pill per Card */}
      {activeChapters.length === 0 ? (
        <div className="rounded-2xl bg-white border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
          No active chapters published for {activeSubject} yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {activeChapters.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => handleOpenChapter(ch.id)}
              className="group text-left rounded-2xl bg-white border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-300 hover:shadow-sm transition-all p-4 flex items-center gap-3.5 cursor-pointer"
            >
              {/* Left: 40x40 Chapter Number Tile */}
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center text-sm font-bold shrink-0 ${accent.tile}`}>
                {String(ch.index).padStart(2, '0')}
              </div>

              {/* Middle: Title + 1 Quiet Meta Line + Sleek 4px Progress Bar */}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="text-[15px] font-semibold text-slate-900 leading-snug line-clamp-2">
                  {ch.title}
                </div>
                <div className="text-xs text-slate-500 truncate">{ch.metaLine}</div>
                <div className="h-1 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${ch.mastery.tested ? MASTERY_BAR[ch.mastery.tone] : accent.bar}`}
                    style={{ width: ch.mastery.tested ? `${Math.max(5, ch.mastery.pct)}%` : '0%' }}
                  />
                </div>
              </div>

              {/* Right: ONE Clean Pill + ChevronRight */}
              <div className="flex items-center gap-2 shrink-0">
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${MASTERY_PILL[ch.mastery.tone]}`}>
                  {ch.mastery.pill}
                </span>
                <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-500 transition" />
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Minimal Disclosure Bar for Upcoming Syllabus */}
      {upcomingChapters.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowUpcoming((s) => !s)}
            className="w-full px-2 py-2 flex items-center justify-between text-sm text-slate-500 hover:text-slate-800 transition cursor-pointer"
          >
            <span className="font-medium">Upcoming Syllabus ({upcomingChapters.length} chapters)</span>
            <ChevronDown className={`w-4 h-4 transition-transform ${showUpcoming ? 'rotate-180' : ''}`} />
          </button>
          {showUpcoming && (
            <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {upcomingChapters.map((ch) => (
                <div key={ch.id} className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200/70 text-xs font-medium text-slate-500 flex items-center gap-2.5">
                  <span className="text-[11px] font-semibold text-slate-400">{String(ch.index).padStart(2, '0')}</span>
                  <span className="truncate">{ch.title}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
