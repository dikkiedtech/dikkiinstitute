import React, { useEffect, useMemo, useState } from 'react';
import StructuredSolution from './components/StructuredSolution.jsx';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudCheck,
  CloudOff,
  Eraser,
  Flag,
  GraduationCap,
  Hash,
  LayoutGrid,
  Layers,
  ListChecks,
  MessageSquare,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  User,
  X,
  XCircle,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';
import MathText from './components/MathText.jsx';
import MarkdownReportModal from './components/MarkdownReportModal.jsx';
import StudyHub from './components/StudyHub.jsx';
import AdaptivePractice from './components/AdaptivePractice.jsx';
import MistakeReview from './components/MistakeReview.jsx';
import MasteryDashboard from './components/MasteryDashboard.jsx';
import {
  NTA_BLUEPRINTS,
  SCOPE_OPTIONS,
  deriveStudentStream,
  getDefaultMockTrack,
  getDefaultMockScope,
  loadPoolForTrackScope,
  evaluateReadinessFromManifest,
  assemblePracticeMock,
} from './utils/autoAssembleMock.js';
import {
  isItemVisibleToStudent,
  isSubscriptionExpired,
  normalizeStudyMode,
} from './utils/visibility.js';

// Optional Google Apps Script Web App URL to sync student results to Google Sheets
const SHEET_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbxW4tfVcS6GV9282gDsFfnHVlnfr7biUeZ3oLOb1pa61H_Du8rNykHXhCN_QWdwePgh/exec';

const LETTERS = ['A', 'B', 'C', 'D'];

function formatTime(sec) {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function normalizeTest(raw) {
  const cfg = raw.config || {};
  const negRaw = cfg.negativeMarks ?? raw.negativeMarks ?? 0;
  const negSigned = negRaw > 0 ? -negRaw : negRaw;
  const timeMinutes = cfg.timeMinutes ?? raw.timeMinutes ?? 0;
  const positiveMarks = cfg.positiveMarks ?? raw.positiveMarks ?? 1;
  const allowInstantCheck = cfg.allowInstantCheck ?? raw.allowInstantCheck ?? false;
  const level = raw.examType || raw.level || 'CBSE Board';
  const questions = (raw.questions || []).map((q, i) => ({
    ...q,
    id: q.id ?? i + 1,
    question: q.text || q.question || '',
    pyqTag: q.pyqTag || '',
    questionType: (q.questionType || 'mcq').toLowerCase(),
    subject: q.subject || '',
  }));
  return {
    ...raw,
    level,
    timeMinutes,
    positiveMarks,
    negativeMarks: negSigned,
    allowInstantCheck,
    numericalTolerance: cfg.numericalTolerance ?? raw.numericalTolerance ?? 0.01,
    availableFrom: raw.availableFrom || cfg.availableFrom || '',
    availableUntil: raw.availableUntil || cfg.availableUntil || '',
    questions,
  };
}

function isNumericalQ(q) {
  return (q?.questionType || '').toLowerCase() === 'numerical';
}

function isQuestionAnswered(q, picked) {
  if (picked === undefined || picked === null) return false;
  if (isNumericalQ(q)) return String(picked).trim() !== '';
  return true;
}

function isQuestionCorrect(q, picked, testData) {
  if (!isQuestionAnswered(q, picked)) return false;
  if (isNumericalQ(q)) {
    const val = parseFloat(String(picked).trim());
    const expected = parseFloat(String(q.correct).trim());
    if (!Number.isFinite(val) || !Number.isFinite(expected)) return false;
    const tol = Number(q.tolerance ?? testData?.numericalTolerance ?? 0.01);
    return Math.abs(val - expected) <= tol;
  }
  return picked === q.correct;
}

function getCbtAutoSaveKey(testId, roll) {
  const r = String(roll || 'guest').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '') || 'GUEST';
  return `dikki_cbt_autosave_${testId || 'unknown'}_${r}`;
}

let __serverTimeOffsetMs = 0;

function getTestScheduleState(item, nowMs) {
  const effectiveNow = typeof nowMs === 'number' ? nowMs + __serverTimeOffsetMs : Date.now() + __serverTimeOffsetMs;
  const fromRaw = item?.availableFrom || item?.config?.availableFrom || '';
  const untilRaw = item?.availableUntil || item?.config?.availableUntil || '';
  const fromMs = fromRaw ? Date.parse(fromRaw) : NaN;
  const untilMs = untilRaw ? Date.parse(untilRaw) : NaN;
  if (Number.isFinite(fromMs) && effectiveNow < fromMs) {
    return { status: 'upcoming', fromMs, untilMs: Number.isFinite(untilMs) ? untilMs : null, remainingMs: fromMs - effectiveNow };
  }
  if (Number.isFinite(untilMs) && effectiveNow > untilMs) {
    return { status: 'closed', fromMs: Number.isFinite(fromMs) ? fromMs : null, untilMs, remainingMs: 0 };
  }
  return {
    status: 'open',
    fromMs: Number.isFinite(fromMs) ? fromMs : null,
    untilMs: Number.isFinite(untilMs) ? untilMs : null,
    remainingMs: Number.isFinite(untilMs) ? Math.max(0, untilMs - effectiveNow) : null,
  };
}

function formatIstShort(ms) {
  if (!Number.isFinite(ms)) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function formatCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${sec}s`;
}

export default function App() {
  const [catalog, setCatalog] = useState([]);
  const [assignmentsMap, setAssignmentsMap] = useState(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [testData, setTestData] = useState(null);
  const [loadingTest, setLoadingTest] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Screen & Student state
  const [studentName, setStudentName] = useState('');
  const [studentClass, setStudentClass] = useState('');
  const [rollNo, setRollNo] = useState('');
  const [started, setStarted] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Quiz workspace state
  const [currentIdx, setCurrentIdx] = useState(0);
  const [activeSubject, setActiveSubject] = useState('');
  const [resumedBanner, setResumedBanner] = useState(false);
  const [answers, setAnswers] = useState({});
  const [marked, setMarked] = useState({});
  const [visited, setVisited] = useState({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);

  // Results & Sync state
  const [syncStatus, setSyncStatus] = useState('idle'); // idle | saved | local
  const [reviewFilter, setReviewFilter] = useState('all'); // all | correct | incorrect | unattempted
  const [topicFilter, setTopicFilter] = useState('all');
  const [mockTrack, setMockTrack] = useState('JEE_MAIN'); // JEE_MAIN | NEET_UG
  const [mockScope, setMockScope] = useState('CLASS_11'); // CLASS_11 | CLASS_12 | FULL_11_12
  const [lmsSubTab, setLmsSubTab] = useState('tests'); // tests | adaptive | review | mastery
  const [bankReadinessJson, setBankReadinessJson] = useState(null);
  const [loadingMockPool, setLoadingMockPool] = useState(false);
  const [holidays, setHolidays] = useState([]);
  const isAdminView = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get('admin') === '1';
    } catch {
      return false;
    }
  }, []);
  const [rosterMap, setRosterMap] = useState(null);
  const [verifyError, setVerifyError] = useState('');
  const [verifiedStudent, setVerifiedStudent] = useState(() => {
    try {
      const saved = localStorage.getItem('dikki_verified_student');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  }); // { name, classLevel, rollNo, subjects }
  const [catalogSubject, setCatalogSubject] = useState('all');
  const [homeTab, setHomeTab] = useState('attendance'); // attendance (default Parent Update) | performance | mistakes | tests | reports
  const [attView, setAttView] = useState('remarks'); // remarks (collective parent report) | daily | weekly | monthly | yearly
  const [onlyWithRemarks, setOnlyWithRemarks] = useState(false);
  const [parentRange, setParentRange] = useState('monthly'); // weekly | monthly | yearly
  const [targetPct, setTargetPct] = useState(90);
  const [showPayModal, setShowPayModal] = useState(false);
  const [upiCopied, setUpiCopied] = useState(false);
  const UPI_ID = 'venus.wadhawan@oksbi';
  const UPI_PAYEE = 'Dikki Institute';
  const copyUpiId = async () => {
    try {
      await navigator.clipboard.writeText(UPI_ID);
      setUpiCopied(true);
      setTimeout(() => setUpiCopied(false), 2500);
    } catch {
      setUpiCopied(false);
    }
  };
  const [revisedKeys, setRevisedKeys] = useState({});

  const renderRemarkChips = (noteStr) => {
    const parts = String(noteStr || '').split(';').map((s) => s.trim()).filter(Boolean);
    if (parts.length <= 1) return <span>{String(noteStr || '').trim()}</span>;
    return (
      <span className="inline-flex flex-wrap gap-1.5 mt-0.5">
        {parts.map((p, i) => {
          const low = p.toLowerCase();
          const cls = /ok\s*report|focused|active|improvement|good|excellent|well\s*done/.test(low)
            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
            : /cheat|zero\s*attention|disturb|phone|misbehav|absent/.test(low)
              ? 'bg-rose-100 text-rose-800 border-rose-200'
              : /homework|incomplete|unprepared|no\s*notebook|concentrat|talk|late/.test(low)
                ? 'bg-amber-100 text-amber-800 border-amber-200'
                : 'bg-indigo-100 text-indigo-800 border-indigo-200';
          return (
            <span key={i} className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${cls}`}>
              {p}
            </span>
          );
        })}
      </span>
    );
  };

  const toggleRevised = (key) => {
    setRevisedKeys((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next[key]) delete next[key];
      try {
        if (verifiedStudent?.rollNo) {
          localStorage.setItem(`dikki_revised_${normRoll(verifiedStudent.rollNo)}`, JSON.stringify(next));
        }
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    if (!verifiedStudent?.rollNo) {
      setRevisedKeys({});
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(`dikki_revised_${normRoll(verifiedStudent.rollNo)}`) || '{}');
      setRevisedKeys(saved && typeof saved === 'object' ? saved : {});
    } catch {
      setRevisedKeys({});
    }
  }, [verifiedStudent?.rollNo]);
  const [reportSort, setReportSort] = useState('newest'); // newest | highest | lowest | subject
  const [statusFilter, setStatusFilter] = useState('all'); // all | attempted | skipped | pending
  const [studentReports, setStudentReports] = useState([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [hubReport, setHubReport] = useState(null);
  const [loadingHubReport, setLoadingHubReport] = useState(false);
  const [offlineModal, setOfflineModal] = useState(null); // { title, subject, date, marks, maxMarks, pct, content, loading }
  const [worksheets, setWorksheets] = useState([]);
  const [wsSubject, setWsSubject] = useState('all');
  const [wsSource, setWsSource] = useState('all');
  const [wsSearch, setWsSearch] = useState('');

  // Centralized tab switcher: keeps URL hash & React state 100% in sync (zero stale #study-hub hijack!)
  const goToTab = (tab) => {
    setHomeTab(tab);
    const curHash = String(window.location.hash || '');
    if (tab === 'study-hub') {
      if (!curHash.startsWith('#study-hub')) {
        window.history.replaceState({ tab: 'study-hub' }, '', `${window.location.pathname}${window.location.search}#study-hub`);
      }
    } else if (curHash.startsWith('#study-hub')) {
      window.history.replaceState({ tab }, '', `${window.location.pathname}${window.location.search}`);
    }
  };

  // Sync URL hash '#study-hub/...' -> open Study Hub tab cleanly & close modal on Back without exiting app
  useEffect(() => {
    const onHashOrPop = () => {
      const h = String(window.location.hash || '');
      if (offlineModal) {
        setOfflineModal(null);
        return;
      }
      if (h.startsWith('#study-hub')) {
        setHomeTab('study-hub');
      } else {
        setHomeTab((prev) => (prev === 'study-hub' ? 'attendance' : prev));
      }
    };
    if (String(window.location.hash || '').startsWith('#study-hub')) {
      setHomeTab('study-hub');
    }
    window.addEventListener('popstate', onHashOrPop);
    return () => window.removeEventListener('popstate', onHashOrPop);
  }, [offlineModal]);

  const openWorksheet = (w) => {
    setOfflineModal({
      title: w.title,
      subject: w.subject,
      date: w.date,
      marks: null,
      maxMarks: w.totalMarks || null,
      pct: null,
      remarks: '',
      strengths: [],
      improvements: [],
      mappedSkills: null,
      hasReport: true,
      extractedTextPath: '',
      initialTab: 'report',
      answerKeyPath: '',
      answerKeyType: '',
      content: '',
      loading: true,
    });
    fetch(`${w.filePath}?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((txt) => {
        setOfflineModal((prev) => (prev ? { ...prev, content: txt, loading: false } : null));
      })
      .catch(() => {
        setOfflineModal((prev) => (prev ? { ...prev, content: '', loading: false } : null));
      });
  };

  const openOfflineReport = (t, startTab = 'report') => {
    const hasPerf = Boolean(
      t?.remarks ||
      (Array.isArray(t?.strengths) && t.strengths.length > 0) ||
      (Array.isArray(t?.improvements) && t.improvements.length > 0) ||
      (t?.mappedSkills?.topSkills?.length > 0)
    );
    if (!t?.reportDetailKey && !t?.answerKeyPath && !t?.extractedTextPath && !hasPerf) return;
    setOfflineModal({
      title: t.title,
      subject: t.subject,
      date: t.date,
      marks: t.marks,
      maxMarks: t.maxMarks,
      pct: t.pct,
      remarks: t.remarks || '',
      strengths: Array.isArray(t.strengths) ? t.strengths : [],
      improvements: Array.isArray(t.improvements) ? t.improvements : [],
      mappedSkills: t.mappedSkills || null,
      hasReport: Boolean(t.reportDetailKey),
      extractedTextPath: t.extractedTextPath || '',
      content: '',
      loading: Boolean(t.reportDetailKey),
      initialTab: startTab,
      answerKeyPath: t.answerKeyPath || '',
      answerKeyType: t.answerKeyType || '',
    });
    if (t.reportDetailKey) {
      fetch(`/reports/detail/${t.reportDetailKey}.md`)
        .then((r) => (r.ok ? r.text() : ''))
        .then((txt) => setOfflineModal((prev) => (prev ? { ...prev, content: txt, loading: false } : null)))
        .catch(() => setOfflineModal((prev) => (prev ? { ...prev, content: '', loading: false } : null)));
    }
  };

  useEffect(() => {
    if (!verifiedStudent) {
      setStudentReports([]);
      setHubReport(null);
      return;
    }
    setStudentName(verifiedStudent.name || '');
    setStudentClass(verifiedStudent.classLevel || '');
    setRollNo(verifiedStudent.rollNo || '');
    const key = `dikki_test_history_${verifiedStudent.rollNo}`;
    let localList = [];
    try {
      const raw = localStorage.getItem(key);
      if (raw) localList = JSON.parse(raw);
    } catch {}
    setStudentReports(Array.isArray(localList) ? localList : []);

    // Load Coaching Hub Subjective Reports, Weekly Plan & Complete Analysis
    // Always resolve the latest reportKey from live rosterMap so cached localStorage logins NEVER go stale!
    const liveRec = rosterMap ? rosterMap[normRoll(verifiedStudent.rollNo)] : null;
    const activeReportKey = (liveRec && liveRec.r) ? liveRec.r : verifiedStudent.reportKey;
    if (liveRec && Array.isArray(liveRec.s) && liveRec.r && liveRec.r !== verifiedStudent.reportKey) {
      const refreshed = {
        ...verifiedStudent,
        classLevel: liveRec.c || verifiedStudent.classLevel,
        subjects: liveRec.s.map(normSubj),
        reportKey: liveRec.r,
      };
      try { localStorage.setItem('dikki_verified_student', JSON.stringify(refreshed)); } catch {}
    }
    if (activeReportKey) {
      setLoadingHubReport(true);
      fetch(`/reports/${activeReportKey}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => setHubReport(data))
        .catch(() => setHubReport(null))
        .finally(() => setLoadingHubReport(false));
    }

    if (SHEET_WEBHOOK_URL) {
      setLoadingReports(true);
      fetch(SHEET_WEBHOOK_URL)
        .then((r) => r.json())
        .then((data) => {
          const remote = Array.isArray(data.reports) ? data.reports : [];
          const mine = remote.filter((rep) => normRoll(rep.rollNo) === normRoll(verifiedStudent.rollNo));
          const mergedMap = new Map();
          [...localList, ...mine].forEach((rep) => {
            const sig = `${rep.testId}::${String(rep.submittedAt || '').slice(0, 19)}`;
            mergedMap.set(sig, rep);
          });
          const merged = Array.from(mergedMap.values()).sort((a, b) =>
            String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''))
          );
          setStudentReports(merged);
          try { localStorage.setItem(key, JSON.stringify(merged)); } catch {}
        })
        .catch(() => {})
        .finally(() => setLoadingReports(false));
    }
  }, [verifiedStudent, rosterMap]);

  const refreshLiveData = () => {
    const bust = Date.now();
    fetch(`/tests/roster-verify.json?t=${bust}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data) setRosterMap(data); })
      .catch(() => {});
    fetch(`/tests/assignments.json?t=${bust}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') setAssignmentsMap(data);
      })
      .catch(() => {});

    fetch(`/tests/index.json?t=${bust}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((list) => {
        if (Array.isArray(list)) setCatalog(list);
      })
      .catch(() => {});
    fetch(`/worksheets/index.json?t=${bust}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((list) => {
        if (Array.isArray(list)) setWorksheets(list);
      })
      .catch(() => {});
  };

  useEffect(() => {
    const bust = Date.now();
    fetch(`/tests/roster-verify.json?t=${bust}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data) setRosterMap(data); })
      .catch(() => {});
    fetch(`/worksheets/index.json?t=${bust}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((list) => {
        if (Array.isArray(list)) setWorksheets(list);
      })
      .catch(() => {});
  }, []);

  const normText = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const normRoll = (s) => String(s || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const normSubj = (s) => {
    const low = String(s || '').toLowerCase().trim();
    if (low.includes('math')) return 'Mathematics';
    if (low.includes('phys')) return 'Physics';
    if (low.includes('chem')) return 'Chemistry';
    if (low.includes('bio')) return 'Biology';
    if (low.includes('sci')) return 'Science';
    if (low.includes('communicative') || low.includes('eng comm') || low.includes('eng_comm')) return 'English Communicative';
    if (low.includes('eng')) return 'English';
    if (low.includes('sst') || low.includes('social')) return 'Social Science';
    return String(s || '').trim();
  };

  const verifyStudentIdentity = async () => {
    setVerifyError('');
    const nNorm = studentName.trim().toLowerCase().replace(/\s+/g, ' ');
    const cTrim = studentClass.trim();
    const rNorm = normRoll(rollNo);
    if (!nNorm || !cTrim || !rNorm) {
      setVerifyError('Please enter your Full Name, Class, and Roll Number.');
      return null;
    }
    const assignRec = assignmentsMap ? assignmentsMap[rNorm] : null;
    const rec = rosterMap ? rosterMap[rNorm] : null;
    if (!assignRec && !rec && (assignmentsMap || rosterMap)) {
      setVerifyError('Details did not match Dikki Institute records. Please check your entries or contact your teacher.');
      return null;
    }
    const recClass = assignRec?.classLevel || rec?.c || '';
    if (recClass && recClass !== cTrim) {
      setVerifyError('Details did not match Dikki Institute records. Please check your entries or contact your teacher.');
      return null;
    }
    const recName = String(assignRec?.firstName || '').trim().toLowerCase();
    const recFull = String(rec?.n || '').trim().toLowerCase();
    if ((recName || recFull) && !(nNorm === recName || nNorm === recFull || (recName && nNorm.startsWith(recName)) || (recFull && recFull.includes(nNorm)))) {
      setVerifyError('Details did not match Dikki Institute records. Please check your entries or contact your teacher.');
      return null;
    }
    const cls = recClass || cTrim;
    const subjects = Array.isArray(rec?.s) ? rec.s.map(normSubj) : [];
    const verified = {
      name: assignRec?.firstName || studentName.trim() || rNorm,
      classLevel: cls,
      rollNo: rNorm,
      studyMode: assignRec?.studyMode || 'OFFLINE_CLASS',
      assignedSlugs: Array.isArray(assignRec?.assignedSlugs) ? assignRec.assignedSlugs : [],
      customWindows: assignRec?.customWindows || {},
      subjects,
      stream: deriveStudentStream(cls, subjects, rec?.st || null),
      reportKey: rec?.r || '',
    };
    setStudentName(verified.name);
    setStudentClass(verified.classLevel);
    setVerifiedStudent(verified);
    try { localStorage.setItem('dikki_verified_student', JSON.stringify(verified)); } catch {}
    setCatalogSubject('all');
    return verified;
  };

  useEffect(() => {
    const bust = Date.now();
    fetch(`/tests/assignments.json?t=${bust}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') setAssignmentsMap(data);
      })
      .catch(() => {});

    fetch(`/tests/index.json?t=${bust}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((list) => {
        setCatalog(Array.isArray(list) ? list : []);
        const param = new URLSearchParams(window.location.search).get('test');
        if (param) loadTest(param);
      })
      .catch(() => setCatalog([]))
      .finally(() => setLoadingCatalog(false));

    // Auto-refresh test catalog & roster whenever the student returns to the app (zero manual refresh!)
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshLiveData();
    };
    const onFocus = () => refreshLiveData();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    const poll = setInterval(refreshLiveData, 120000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    if (!started || submitted || !testData) return;
    const t = setInterval(() => {
      setElapsedSeconds((e) => e + 1);
      if (testData.timeMinutes > 0) {
        setSecondsLeft((s) => {
          if (s <= 1) {
            clearInterval(t);
            handleFinalSubmit();
            return 0;
          }
          return s - 1;
        });
      }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, submitted, testData]);

  // Anti-cheat Fisher-Yates shuffle: randomizes question order inside each section
  // and shuffles options (skipping Assertion-Reason & "All/None/Both" items so meaning stays exact).
  const fisherYates = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const canShuffleOptions = (q) => {
    if (isNumericalQ(q)) return false;
    if (!Array.isArray(q.options) || q.options.length !== 4) return false;
    const joined = q.options.join(' ').toLowerCase();
    if (
      joined.includes('both a and r') ||
      joined.includes('both a and b') ||
      joined.includes('all of the above') ||
      joined.includes('none of the above') ||
      joined.includes('neither a nor b') ||
      joined.includes('both cis and trans') ||
      joined.includes('both (a) and (b)')
    ) {
      return false;
    }
    return true;
  };

  const shuffleExam = (data) => {
    const groups = new Map();
    data.questions.forEach((origQ) => {
      let q = origQ;
      if (canShuffleOptions(origQ)) {
        const indexed = origQ.options.map((text, idx) => ({ text, origIdx: idx, isCorrect: idx === origQ.correct }));
        const mixed = fisherYates(indexed);
        q = {
          ...origQ,
          options: mixed.map((o) => o.text),
          optionOrigIndex: mixed.map((o) => o.origIdx),
          origCorrect: origQ.correct,
          correct: mixed.findIndex((o) => o.isCorrect),
        };
      }
      const key = q.topic || 'General';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(q);
    });
    const shuffledQuestions = [];
    groups.forEach((list) => {
      shuffledQuestions.push(...fisherYates(list));
    });
    return { ...data, questions: shuffledQuestions };
  };

  useEffect(() => {
    let active = true;
    fetch('/tests/index.json', { method: 'HEAD', cache: 'no-store' })
      .then((res) => {
        const hdr = res.headers.get('Date');
        const srvMs = hdr ? Date.parse(hdr) : NaN;
        if (active && Number.isFinite(srvMs)) {
          __serverTimeOffsetMs = srvMs - Date.now();
          setNowMs(Date.now());
        }
      })
      .catch(() => {
        // Offline or missing header: safe fallback to 0 offset
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const hasUpcoming =
      (testData && getTestScheduleState(testData, nowMs).status === 'upcoming') ||
      catalog.some((c) => getTestScheduleState(c, nowMs).status === 'upcoming');
    if (!hasUpcoming) return undefined;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [catalog, testData, nowMs]);

  const loadTest = (id) => {
    setLoadingTest(true);
    fetch(`/tests/${id}.json`)
      .then((r) => {
        if (!r.ok) throw new Error('Test not found');
        return r.json();
      })
      .then((raw) => {
        const data = shuffleExam(normalizeTest(raw));
        setTestData(data);
        resetExamState(data, false);
        const url = new URL(window.location.href);
        url.searchParams.set('test', id);
        window.history.replaceState({}, '', url);
      })
      .catch(() => setTestData(null))
      .finally(() => setLoadingTest(false));
  };

  const resetExamState = (data, reshuffle = true) => {
    const activeData = reshuffle && data ? shuffleExam(data) : data;
    if (reshuffle && activeData) setTestData(activeData);
    setAnswers({});
    setMarked({});
    setVisited(activeData?.questions?.length ? { [activeData.questions[0].id]: true } : {});
    setCurrentIdx(0);
    setActiveSubject(activeData?.questions?.[0]?.subject || '');
    setResumedBanner(false);
    setStarted(false);
    setSubmitted(false);
    setSecondsLeft((activeData?.timeMinutes || 0) * 60);
    setElapsedSeconds(0);
    setPaletteOpen(false);
    setShowSubmitModal(false);
    setSyncStatus('idle');
    setReviewFilter('all');
    setTopicFilter('all');
  };

  // 3-Hour Crash-Safe Auto-Save: persist exam state to localStorage on every change
  useEffect(() => {
    if (!started || submitted || !testData) return;
    const key = getCbtAutoSaveKey(testData.id, rollNo);
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          answers,
          marked,
          visited,
          remainingSeconds: secondsLeft,
          elapsedSeconds,
          activeSubject,
          currentIndex: currentIdx,
          savedAt: Date.now(),
        })
      );
    } catch {
      // Ignore quota / privacy errors
    }
  }, [started, submitted, testData, rollNo, answers, marked, visited, secondsLeft, elapsedSeconds, activeSubject, currentIdx]);

  const subjectOrder = useMemo(() => {
    if (!testData?.questions?.length) return [];
    const seen = [];
    testData.questions.forEach((q) => {
      const s = (q.subject || '').trim();
      if (s && !seen.includes(s)) seen.push(s);
    });
    return seen.length >= 2 ? seen : [];
  }, [testData]);

  const goToQuestion = (idx) => {
    if (!testData) return;
    const clamped = Math.max(0, Math.min(testData.questions.length - 1, idx));
    setCurrentIdx(clamped);
    const targetQ = testData.questions[clamped];
    if (targetQ?.subject && subjectOrder.length >= 2) {
      setActiveSubject(targetQ.subject);
    }
    const qid = targetQ.id;
    setVisited((prev) => ({ ...prev, [qid]: true }));
    setPaletteOpen(false);
  };

  const topicBreakdown = useMemo(() => {
    if (!testData) return [];
    const map = new Map();
    testData.questions.forEach((q) => {
      map.set(q.topic, (map.get(q.topic) || 0) + 1);
    });
    return Array.from(map.entries()).map(([topic, count]) => ({ topic, count }));
  }, [testData]);

  const liveCounts = useMemo(() => {
    if (!testData) return { answered: 0, markedCount: 0, notVisited: 0, visitedUnanswered: 0, unanswered: 0 };
    let answered = 0;
    let markedCount = 0;
    let notVisited = 0;
    let visitedUnanswered = 0;
    testData.questions.forEach((q) => {
      const isAns = isQuestionAnswered(q, answers[q.id]);
      const isMark = Boolean(marked[q.id]);
      const isVis = Boolean(visited[q.id]);
      if (isAns) answered += 1;
      if (isMark) markedCount += 1;
      if (!isVis && !isAns) notVisited += 1;
      if (isVis && !isAns && !isMark) visitedUnanswered += 1;
    });
    return {
      answered,
      markedCount,
      notVisited,
      visitedUnanswered,
      unanswered: testData.questions.length - answered,
    };
  }, [testData, answers, marked, visited]);

  const results = useMemo(() => {
    if (!testData) return null;
    let correct = 0;
    let wrong = 0;
    let unattempted = 0;
    const byTopic = new Map();
    const bySubject = new Map();
    const wrongQuestions = [];
    const unattemptedQuestions = [];
    const OPT_LABELS = ['A', 'B', 'C', 'D'];

    testData.questions.forEach((q) => {
      const entry = byTopic.get(q.topic) || { topic: q.topic, total: 0, correct: 0, wrong: 0, skipped: 0 };
      entry.total += 1;
      const sKey = (q.subject || '').trim() || 'General';
      const sEntry = bySubject.get(sKey) || { subject: sKey, total: 0, correct: 0, wrong: 0, skipped: 0 };
      sEntry.total += 1;
      const picked = answers[q.id];
      const isAns = isQuestionAnswered(q, picked);
      const isNum = isNumericalQ(q);
      if (!isAns) {
        unattempted += 1;
        entry.skipped += 1;
        sEntry.skipped += 1;
        if (isNum) {
          unattemptedQuestions.push({
            id: q.id,
            topic: q.topic,
            pyqTag: q.pyqTag || '',
            correct: String(q.correct),
            correctText: String(q.correct),
          });
        } else {
          const origCorrectIdx = Array.isArray(q.optionOrigIndex)
            ? q.optionOrigIndex[q.correct] ?? q.origCorrect ?? q.correct
            : q.correct;
          unattemptedQuestions.push({
            id: q.id,
            topic: q.topic,
            pyqTag: q.pyqTag || '',
            correct: OPT_LABELS[origCorrectIdx] || String(origCorrectIdx),
            correctText: q.options?.[q.correct] || '',
          });
        }
      } else if (isQuestionCorrect(q, picked, testData)) {
        correct += 1;
        entry.correct += 1;
        sEntry.correct += 1;
      } else {
        wrong += 1;
        entry.wrong += 1;
        sEntry.wrong += 1;
        if (isNum) {
          wrongQuestions.push({
            id: q.id,
            topic: q.topic,
            pyqTag: q.pyqTag || '',
            chosen: String(picked).trim(),
            correct: String(q.correct),
            chosenText: String(picked).trim(),
            correctText: String(q.correct),
          });
        } else {
          const origPickedIdx = Array.isArray(q.optionOrigIndex) ? q.optionOrigIndex[picked] ?? picked : picked;
          const origCorrectIdx = Array.isArray(q.optionOrigIndex)
            ? q.optionOrigIndex[q.correct] ?? q.origCorrect ?? q.correct
            : q.correct;
          wrongQuestions.push({
            id: q.id,
            topic: q.topic,
            pyqTag: q.pyqTag || '',
            chosen: OPT_LABELS[origPickedIdx] || String(origPickedIdx),
            correct: OPT_LABELS[origCorrectIdx] || String(origCorrectIdx),
            chosenText: q.options?.[picked] || '',
            correctText: q.options?.[q.correct] || '',
          });
        }
      }
      byTopic.set(q.topic, entry);
      bySubject.set(sKey, sEntry);
    });

    const attempted = correct + wrong;
    const maxMarks = testData.questions.length * testData.positiveMarks;
    const negativeMarksLost = Math.abs(wrong * testData.negativeMarks);
    const score = correct * testData.positiveMarks + wrong * testData.negativeMarks;
    const percentage = maxMarks > 0 ? Math.max(0, Math.round((score / maxMarks) * 1000) / 10) : 0;
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 1000) / 10 : 0;
    const topicStats = Array.from(byTopic.values()).map((t) => ({
      ...t,
      accuracy: t.correct + t.wrong > 0 ? Math.round((t.correct / (t.correct + t.wrong)) * 100) : 0,
    }));
    const subjectStats = Array.from(bySubject.values()).map((s) => ({
      ...s,
      score: s.correct * testData.positiveMarks + s.wrong * testData.negativeMarks,
      maxMarks: s.total * testData.positiveMarks,
      accuracy: s.correct + s.wrong > 0 ? Math.round((s.correct / (s.correct + s.wrong)) * 100) : 0,
    }));

    return {
      correct,
      wrong,
      unattempted,
      attempted,
      score,
      maxMarks,
      negativeMarksLost,
      percentage,
      accuracy,
      topicStats,
      subjectStats,
      wrongQuestions,
      unattemptedQuestions,
    };
  }, [testData, answers]);

  // Auto-default Full-Length Mock track & scope on login / student change
  useEffect(() => {
    if (!verifiedStudent) return;
    const st = deriveStudentStream(verifiedStudent.classLevel, verifiedStudent.subjects, verifiedStudent.stream || null);
    setMockTrack(getDefaultMockTrack(st));
    setMockScope(getDefaultMockScope(verifiedStudent.classLevel));
  }, [verifiedStudent?.rollNo, verifiedStudent?.classLevel]);

  // Zero-waterfall: fetch ONLY the tiny precomputed bank-readiness.json (~3 KB) on login
  useEffect(() => {
    if (!verifiedStudent || !/11|12/.test(String(verifiedStudent.classLevel || ''))) return;
    if (bankReadinessJson !== null) return;
    fetch(`/tests/bank-readiness.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setBankReadinessJson(data || { sources: [], counts: {} }))
      .catch(() => setBankReadinessJson({ sources: [], counts: {} }));
  }, [verifiedStudent, bankReadinessJson]);

  // Fetch institute holidays for live student notification banner
  useEffect(() => {
    const bust = Date.now();
    fetch(`/tests/holidays.json?t=${bust}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setHolidays(Array.isArray(data) ? data : []))
      .catch(() => setHolidays([]));
  }, []);

  const handleStartInstantMock = async (onlySubject = null) => {
    if (!bankReadinessJson || !verifiedStudent) return;
    setLoadingMockPool(true);
    try {
      const pool = await loadPoolForTrackScope(bankReadinessJson, mockTrack, mockScope, onlySubject);
      const assembled = assemblePracticeMock(pool, mockTrack, mockScope, new Set(), onlySubject);
      if (!assembled) return;
      const data = shuffleExam(normalizeTest(assembled));
      setTestData(data);
      resetExamState(data, false);
    } finally {
      setLoadingMockPool(false);
    }
  };

  const handleFinalSubmit = () => {
    setShowSubmitModal(false);
    setSubmitted(true);
    if (testData) {
      try {
        localStorage.removeItem(getCbtAutoSaveKey(testData.id, rollNo));
      } catch {
        // ignore
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const reportPayload = testData && results ? {
      testId: testData.id,
      testTitle: testData.title,
      subject: testData.subject,
      examType: testData.examType || testData.level || '',
      test_category: testData.test_category || 'REGULAR',
      exam_track: testData.exam_track || '',
      syllabus_scope: testData.syllabus_scope || '',
      is_auto_assembled: Boolean(testData.is_auto_assembled),
      is_challenge_mode: Boolean(
        testData.test_category === 'COMPETITIVE_FULL_MOCK' &&
        /11/.test(String(studentClass || '')) &&
        (testData.syllabus_scope === 'CLASS_12' || testData.syllabus_scope === 'FULL_11_12')
      ),
      studentName: studentName.trim(),
      studentClass: studentClass.trim(),
      rollNo: rollNo.trim() || 'Not assigned',
      score: results.score,
      max: results.maxMarks,
      percentage: results.percentage,
      accuracy: results.accuracy,
      correct: results.correct,
      wrong: results.wrong,
      unattempted: results.unattempted,
      unanswered: results.unattempted,
      totalQuestions: testData.questions.length,
      timeTakenSeconds: elapsedSeconds,
      topicStats: results.topicStats,
      wrongQuestions: results.wrongQuestions,
      unattemptedQuestions: results.unattemptedQuestions,
      submittedAt: new Date().toISOString(),
    } : null;

    if (testData?.is_auto_assembled) {
      try {
        localStorage.setItem(`dikki_auto_snap_${testData.id}`, JSON.stringify(testData));
      } catch {
        // Ignore quota errors on very large mocks
      }
    }
    if (reportPayload) {
      const rKey = `dikki_test_history_${normRoll(reportPayload.rollNo)}`;
      try {
        const prev = JSON.parse(localStorage.getItem(rKey) || '[]');
        const next = [reportPayload, ...(Array.isArray(prev) ? prev : [])];
        localStorage.setItem(rKey, JSON.stringify(next));
        setStudentReports(next);
      } catch {}
    }

    if (SHEET_WEBHOOK_URL && reportPayload) {
      fetch(SHEET_WEBHOOK_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reportPayload),
      })
        .then(() => setSyncStatus('saved'))
        .catch(() => setSyncStatus('local'));
    } else {
      setSyncStatus('local');
    }
  };

  const openPastReport = (rep) => {
    if (!rep?.testId) return;
    setLoadingTest(true);
    const loadRaw = (() => {
      if (rep.is_auto_assembled || String(rep.testId).startsWith('auto-')) {
        try {
          const snap = localStorage.getItem(`dikki_auto_snap_${rep.testId}`);
          if (snap) return Promise.resolve(JSON.parse(snap));
        } catch {
          // fall through to fetch
        }
      }
      return fetch(`/tests/${rep.testId}.json`).then((r) => {
        if (!r.ok) throw new Error('Test file not found');
        return r.json();
      });
    })();
    loadRaw
      .then((raw) => {
        const data = normalizeTest(raw);
        const OPT = { A: 0, B: 1, C: 2, D: 3 };
        const wrongEntryMap = new Map((rep.wrongQuestions || []).map((w) => [w.id, w]));
        const skipSet = new Set((rep.unattemptedQuestions || []).map((u) => u.id));
        const reconstructed = {};
        data.questions.forEach((q) => {
          if (wrongEntryMap.has(q.id)) {
            const w = wrongEntryMap.get(q.id);
            let pickedIdx = w.chosenText && Array.isArray(q.options) ? q.options.indexOf(w.chosenText) : -1;
            if (pickedIdx < 0 && OPT[w.chosen] !== undefined) pickedIdx = OPT[w.chosen];
            // Legacy safety: never let a wrong question collide with q.correct and inflate the Review score
            if (pickedIdx < 0 || pickedIdx === q.correct) {
              reconstructed[q.id] = -1;
            } else {
              reconstructed[q.id] = pickedIdx;
            }
          } else if (!skipSet.has(q.id)) {
            reconstructed[q.id] = q.correct;
          }
        });
        setTestData(data);
        setAnswers(reconstructed);
        setMarked({});
        setElapsedSeconds(Number(rep.timeTakenSeconds || 0));
        setStarted(true);
        setSubmitted(true);
        setSyncStatus('saved');
        setReviewFilter((rep.wrongQuestions || []).length > 0 ? 'incorrect' : 'all');
        setTopicFilter('all');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      })
      .catch(() => {})
      .finally(() => setLoadingTest(false));
  };

  const handleBackHome = () => {
    setTestData(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('test');
    window.history.replaceState({}, '', url);
  };

  // ==================== CATALOG HOME ====================
  if (!testData) {
    const canVerifyHome =
      studentName.trim().length > 0 &&
      studentClass.trim().length > 0 &&
      rollNo.trim().length > 0;

    const activeStudent = verifiedStudent
      ? {
          ...verifiedStudent,
          studyMode: hubReport?.studyMode || verifiedStudent.studyMode || 'OFFLINE',
          doj: hubReport?.doj || verifiedStudent.doj || '',
          accessFromDate: hubReport?.accessFromDate || verifiedStudent.accessFromDate || '',
          accessUntil: hubReport?.accessUntil || verifiedStudent.accessUntil || '',
          accessStatus: hubReport?.accessStatus || verifiedStudent.accessStatus || 'ACTIVE',
        }
      : null;

    const studentTests = activeStudent
      ? catalog.filter((t) => {
          if (t.test_category === 'COMPETITIVE_FULL_MOCK') return false;
          if (t.classLevel !== activeStudent.classLevel) return false;
          if (!isItemVisibleToStudent(t, activeStudent)) return false;
          if (activeStudent.subjects.length > 0) {
            const tSubj = normSubj(t.subject);
            if (activeStudent.subjects.includes(tSubj)) return true;
            if (tSubj === 'English Communicative' && activeStudent.subjects.includes('English')) return true;
            return false;
          }
          return true;
        })
      : [];

    const isSeniorStudent = activeStudent && /11|12/.test(String(activeStudent.classLevel || ''));
    const studentStream = isSeniorStudent
      ? deriveStudentStream(activeStudent.classLevel, activeStudent.subjects, activeStudent.stream || null)
      : null;
    const curatedFullMocks = isSeniorStudent
      ? catalog.filter((t) => {
          if (t.test_category !== 'COMPETITIVE_FULL_MOCK') return false;
          if (!isItemVisibleToStudent(t, activeStudent)) return false;
          if (t.exam_track && t.exam_track !== mockTrack) return false;
          if (t.syllabus_scope && t.syllabus_scope !== mockScope) return false;
          return true;
        })
      : [];
    const mockBlueprint = NTA_BLUEPRINTS[mockTrack] || NTA_BLUEPRINTS.JEE_MAIN;
    const isChallengeMode =
      isSeniorStudent &&
      /11/.test(String(activeStudent.classLevel || '')) &&
      (mockScope === 'CLASS_12' || mockScope === 'FULL_11_12');
    const mockReadiness =
      isSeniorStudent && bankReadinessJson !== null
        ? evaluateReadinessFromManifest(bankReadinessJson, mockTrack, mockScope)
        : null;

    const studentWorksheets = activeStudent
      ? worksheets.filter((w) => {
          if (w.classLevel !== activeStudent.classLevel) return false;
          if (!isItemVisibleToStudent(w, activeStudent)) return false;
          if (w.visibility === 'assigned' && Array.isArray(w.assignedRolls) && w.assignedRolls.length > 0) {
            return w.assignedRolls.includes(normRoll(activeStudent.rollNo));
          }
          if (activeStudent.subjects.length > 0) {
            const wSubj = normSubj(w.subject);
            if (activeStudent.subjects.includes(wSubj)) return true;
            if (wSubj === 'English Communicative' && activeStudent.subjects.includes('English')) return true;
            return false;
          }
          return true;
        })
      : [];

    const visibleTests = verifiedStudent
      ? studentTests.filter((t) => {
          const tSubj = normSubj(t.subject);
          return (
            catalogSubject === 'all' ||
            tSubj === catalogSubject ||
            (catalogSubject === 'English' && tSubj === 'English Communicative')
          );
        })
      : [];

    return (
      <div className="min-h-screen bg-slate-50 py-0 px-0 sm:py-6 sm:px-6">
        <div className="max-w-4xl mx-auto">
          <div className="bg-white sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-xl overflow-hidden min-h-screen sm:min-h-0">
            <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-900 text-white px-4 py-5 sm:p-8">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <GraduationCap className="w-6 h-6 sm:w-8 sm:h-8 text-indigo-300 shrink-0" />
                  <span className="text-lg sm:text-2xl font-black tracking-wider uppercase text-white truncate">
                    DIKKI INSTITUTE
                  </span>
                </div>
                {verifiedStudent && (
                  <button
                    type="button"
                    onClick={() => {
                      setVerifiedStudent(null);
                      setVerifyError('');
                      goToTab('attendance');
                      try { localStorage.removeItem('dikki_verified_student'); } catch {}
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11.5px] font-bold transition cursor-pointer shrink-0"
                  >
                    Logout
                  </button>
                )}
              </div>
              <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight leading-snug">
                {verifiedStudent?.name
                  ? `${verifiedStudent.name} Performance Dashboard`
                  : 'Student Performance Dashboard'}
              </h1>
              <p className="text-slate-300 text-xs sm:text-sm mt-1">
                {verifiedStudent
                  ? `${verifiedStudent.classLevel} · Roll No ${verifiedStudent.rollNo}`
                  : 'Enter your Full Name, Class, and Roll Number to access your portal.'}
              </p>
            </div>

            <div className="p-3.5 sm:p-7 space-y-4 sm:space-y-6">
              {!verifiedStudent ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 sm:p-6 space-y-4 max-w-xl mx-auto">
                  <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-indigo-600" />
                    Student Verification
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                        <User className="w-3.5 h-3.5 text-slate-400" /> Full Name <span className="text-rose-500">*</span>
                      </span>
                      <input
                        type="text"
                        value={studentName}
                        onChange={(e) => { setStudentName(e.target.value); setVerifyError(''); }}
                        placeholder="Enter full name"
                        autoComplete="off"
                        className="w-full px-3.5 py-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                        <GraduationCap className="w-3.5 h-3.5 text-slate-400" /> Class <span className="text-rose-500">*</span>
                      </span>
                      <select
                        value={studentClass}
                        onChange={(e) => { setStudentClass(e.target.value); setVerifyError(''); }}
                        className="w-full px-3.5 py-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="">Select Class</option>
                        <option value="Class 9">Class 9</option>
                        <option value="Class 10">Class 10</option>
                        <option value="Class 11">Class 11</option>
                        <option value="Class 12">Class 12</option>
                      </select>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                        <Hash className="w-3.5 h-3.5 text-slate-400" /> Roll Number <span className="text-rose-500">*</span>
                      </span>
                      <input
                        type="text"
                        value={rollNo}
                        onChange={(e) => { setRollNo(e.target.value.toUpperCase()); setVerifyError(''); }}
                        onKeyDown={(e) => { if (e.key === 'Enter' && canVerifyHome) verifyStudentIdentity(); }}
                        placeholder="Enter roll number"
                        autoComplete="off"
                        className="w-full px-3.5 py-3 rounded-xl border border-slate-300 bg-white text-sm font-mono font-bold text-slate-900 uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </label>
                  </div>
                  {verifyError && (
                    <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                      <span>{verifyError}</span>
                    </div>
                  )}
                  <button
                    disabled={!canVerifyHome}
                    onClick={verifyStudentIdentity}
                    className="w-full inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-base py-3.5 rounded-2xl shadow-lg transition cursor-pointer"
                  >
                    <ShieldCheck className="w-5 h-5" />
                    {canVerifyHome ? 'View My Portal' : 'Enter Name, Class & Roll Number'}
                  </button>
                </div>
              ) : (
                <>
                  {/* Instant Opening Snapshot Strip: Weekly Attendance · Class Rank · Score Meter · Pending Fees + Today Status & Daily Comment */}
                  {(() => {
                    const attLog = (Array.isArray(hubReport?.attendance?.records) && hubReport.attendance.records.length > 0
                      ? hubReport.attendance.records
                      : (Array.isArray(hubReport?.attendanceLog) ? hubReport.attendanceLog : []))
                      .slice()
                      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
                    const weeklyArr = hubReport?.attendance?.weekly || [];
                    const thisWeek = weeklyArr[0] || hubReport?.attendanceSummary || hubReport?.attendance?.overall || null;
                    const todayIso = new Date().toISOString().slice(0, 10);
                    const todayEntry = attLog.find((r) => String(r.date || '').slice(0, 10) === todayIso) || attLog[0] || null;
                    const isActualToday = Boolean(todayEntry && String(todayEntry.date || '').slice(0, 10) === todayIso);
                    const dailyCommentEntry = (todayEntry?.note && String(todayEntry.note).trim())
                      ? todayEntry
                      : (attLog.find((r) => r.note && String(r.note).trim()) || null);
                    const cRank = hubReport?.classRank || null;
                    const graded = (hubReport?.subjectiveTests || []).filter((t) => !t.isAbsent && t.pct !== null && t.pct !== undefined);
                    const avgPct = graded.length > 0
                      ? Math.round((graded.reduce((a, t) => a + Number(t.pct || 0), 0) / graded.length) * 10) / 10
                      : (hubReport?.analysis?.overallAvg ?? null);

                    const fmtShortDate = (iso) => {
                      const p = String(iso || '').slice(0, 10).split('-');
                      return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : iso;
                    };

                    const fee = hubReport?.feeSummary || null;
                    const pendingFee = fee ? Number(fee.pendingAmount || 0) : 0;

                    return (
                      <div className="space-y-2.5 sm:space-y-3 pb-2.5 sm:pb-4 border-b border-slate-100">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
                          <button
                            type="button"
                            onClick={() => goToTab('attendance')}
                            className="group text-left rounded-xl sm:rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-50 via-white to-teal-50/40 hover:border-teal-300 hover:shadow-md p-2.5 sm:p-4 transition-all cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[10px] sm:text-[10.5px] font-extrabold uppercase tracking-wider text-teal-700">This Week</span>
                              <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                                <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                              </span>
                            </div>
                            <div className="flex items-baseline gap-1 mt-1 sm:mt-1.5">
                              <span className="text-lg sm:text-2xl font-black text-teal-950 leading-none">
                                {thisWeek && thisWeek.total > 0 ? `${thisWeek.attended ?? (Number(thisWeek.present || 0) + Number(thisWeek.late || 0))}/${thisWeek.total}` : '—'}
                              </span>
                              {thisWeek && thisWeek.total > 0 && (
                                <span className="text-[10.5px] sm:text-xs font-extrabold text-teal-700">({thisWeek.pct ?? 0}%)</span>
                              )}
                            </div>
                            <div className="w-full h-1 sm:h-1.5 rounded-full bg-teal-100 overflow-hidden mt-1.5 sm:mt-2">
                              <div
                                className="h-full rounded-full bg-teal-600 transition-all"
                                style={{ width: `${thisWeek && thisWeek.total > 0 ? Math.min(100, thisWeek.pct ?? 0) : 0}%` }}
                              />
                            </div>
                            <div className="text-[10px] sm:text-[10.5px] font-semibold text-teal-800 mt-1 sm:mt-1.5 truncate">
                              {thisWeek && thisWeek.total > 0
                                ? `A: ${thisWeek.absent || 0} · Late: ${thisWeek.late || 0} · Left Early: ${thisWeek.leftEarly || 0}`
                                : 'No records yet'}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => goToTab('performance')}
                            className="group text-left rounded-xl sm:rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50 via-white to-orange-50/40 hover:border-amber-300 hover:shadow-md p-2.5 sm:p-4 transition-all cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[10px] sm:text-[10.5px] font-extrabold uppercase tracking-wider text-amber-800">Class Rank</span>
                              <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                                <Award className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                              </span>
                            </div>
                            <div className="flex items-baseline gap-1 mt-1 sm:mt-1.5">
                              <span className="text-lg sm:text-2xl font-black text-slate-900 leading-none">
                                {cRank ? `#${cRank.rank}` : '—'}
                              </span>
                              {cRank && (
                                <span className="text-[10.5px] sm:text-xs font-bold text-slate-500">of {cRank.totalStudents}</span>
                              )}
                            </div>
                            <div className="text-[10px] sm:text-[10.5px] font-semibold text-amber-900 mt-1.5 sm:mt-3 truncate">
                              {cRank ? `Top ${Math.max(1, 100 - cRank.percentile)}% in ${hubReport.classLevel}` : 'Across graded tests'}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => goToTab('performance')}
                            className="group text-left rounded-xl sm:rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50 via-white to-blue-50/40 hover:border-indigo-300 hover:shadow-md p-2.5 sm:p-4 transition-all cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[10px] sm:text-[10.5px] font-extrabold uppercase tracking-wider text-indigo-700">Score Meter</span>
                              <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                                <Target className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                              </span>
                            </div>
                            <div className="flex items-baseline gap-1 mt-1 sm:mt-1.5">
                              <span className="text-lg sm:text-2xl font-black text-slate-900 leading-none">{avgPct !== null ? `${avgPct}%` : '—'}</span>
                              <span className="text-[10px] sm:text-[10.5px] font-bold text-indigo-700">/ {targetPct}%</span>
                            </div>
                            <div className="w-full h-1 sm:h-1.5 rounded-full bg-indigo-100 overflow-hidden mt-1.5 sm:mt-2">
                              <div
                                className={`h-full rounded-full transition-all ${avgPct !== null && avgPct >= targetPct ? 'bg-emerald-500' : 'bg-indigo-600'}`}
                                style={{ width: `${avgPct !== null ? Math.min(100, (avgPct / targetPct) * 100) : 0}%` }}
                              />
                            </div>
                            <div className="text-[10px] sm:text-[10.5px] font-semibold text-indigo-800 mt-1 sm:mt-1.5 truncate">
                              {avgPct !== null ? (avgPct >= targetPct ? 'Target achieved!' : `${Math.round((targetPct - avgPct) * 10) / 10}% to target`) : 'No graded tests yet'}
                            </div>
                          </button>

                          <div
                            className={`text-left rounded-xl sm:rounded-2xl border p-2.5 sm:p-4 shadow-xs ${
                              pendingFee > 0
                                ? 'border-rose-200/80 bg-gradient-to-br from-rose-50 via-white to-rose-50/40'
                                : 'border-emerald-200/80 bg-gradient-to-br from-emerald-50 via-white to-emerald-50/40'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className={`text-[10px] sm:text-[10.5px] font-extrabold uppercase tracking-wider ${pendingFee > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                Pending Fees
                              </span>
                              <span className={`px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[9.5px] font-extrabold ${pendingFee > 0 ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
                                {pendingFee > 0 ? 'DUE' : 'PAID'}
                              </span>
                            </div>
                            <div className={`text-lg sm:text-2xl font-black leading-none mt-1 sm:mt-1.5 ${pendingFee > 0 ? 'text-rose-900' : 'text-emerald-900'}`}>
                              ₹{pendingFee.toLocaleString('en-IN')}
                            </div>
                            <div className="mt-1.5 sm:mt-2.5 space-y-1.5 sm:space-y-2">
                              {pendingFee > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    copyUpiId();
                                    setShowPayModal(true);
                                  }}
                                  className="w-full px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-extrabold shadow-xs transition cursor-pointer text-center"
                                >
                                  Pay Now
                                </button>
                              )}
                              <div className={`text-xs sm:text-sm font-black leading-tight ${pendingFee > 0 ? 'text-rose-900' : 'text-emerald-800'}`}>
                                {pendingFee > 0
                                  ? (fee?.nextDueDate ? `Due: ${fmtShortDate(fee.nextDueDate)}` : `${fee?.pendingCount || 1} installment(s) due`)
                                  : 'All fees cleared'}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Pay Fee via UPI / GPay Modal (rendered inside dashboard view) */}
                        {showPayModal && verifiedStudent && (() => {
                          const amt = Number(hubReport?.feeSummary?.pendingAmount || 0);
                          const amtStr = amt > 0 ? String(amt) : '';
                          const roll = String(verifiedStudent.rollNo || '').trim();
                          const note = `Fee ${roll}`.trim();
                          const upiUrl = `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent(UPI_PAYEE)}${amtStr ? `&am=${encodeURIComponent(amtStr)}` : ''}&cu=INR&tn=${encodeURIComponent(note)}`;
                          const waText = `Hello Dikki Institute, I have paid ₹${amt.toLocaleString('en-IN')} fee for ${verifiedStudent.name} (${roll}, ${verifiedStudent.classLevel}) via UPI (${UPI_ID}). Sharing payment screenshot for confirmation.`;
                          const waUrl = `https://wa.me/919466436046?text=${encodeURIComponent(waText)}`;
                          const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(upiUrl)}`;

                          return (
                            <div
                              className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
                              onClick={() => setShowPayModal(false)}
                            >
                              <div
                                className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 p-5 space-y-4"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <h3 className="text-base font-extrabold text-slate-900">Pay Fees via UPI / GPay</h3>
                                    <p className="text-[11.5px] text-slate-500 mt-0.5">
                                      {verifiedStudent.name} · {verifiedStudent.classLevel} ({roll})
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setShowPayModal(false)}
                                    className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                                    aria-label="Close"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>

                                <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 flex items-center justify-between">
                                  <span className="text-xs font-bold text-rose-800 uppercase tracking-wide">Amount Due</span>
                                  <span className="text-2xl font-black text-rose-900">₹{amt.toLocaleString('en-IN')}</span>
                                </div>

                                <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                                  <img
                                    src={qrUrl}
                                    alt="UPI QR Code for Dikki Institute"
                                    className="w-36 h-36 rounded-lg bg-white p-1.5 border border-slate-200"
                                  />
                                  <span className="text-[10.5px] font-semibold text-slate-500">Scan with GPay / PhonePe / Paytm</span>
                                </div>

                                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">UPI ID (Auto-copied)</div>
                                    <div className="text-xs font-extrabold text-slate-900 truncate">{UPI_ID}</div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={copyUpiId}
                                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer shrink-0 ${
                                      upiCopied
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                                    }`}
                                  >
                                    {upiCopied ? '✓ Copied' : 'Copy'}
                                  </button>
                                </div>

                                <div className="space-y-2">
                                  <a
                                    href={upiUrl}
                                    onClick={copyUpiId}
                                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-xs transition"
                                  >
                                    Open Google Pay / UPI App
                                  </a>
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                                  >
                                    Send Payment Screenshot on WhatsApp
                                  </a>
                                </div>

                                <p className="text-[10.5px] text-slate-500 text-center leading-relaxed">
                                  UPI ID is copied automatically. After paying, share the screenshot on WhatsApp — your dashboard updates to <strong>PAID</strong> once verified.
                                </p>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Institute Holiday Notification Banner (Today & Upcoming 14 Days) */}
                        {(() => {
                          if (!Array.isArray(holidays) || holidays.length === 0) return null;
                          const nowD = new Date();
                          const todayIso = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;
                          const stuClsNum = (String(verifiedStudent?.classLevel || '').match(/\d+/) || [''])[0];
                          const matchCls = (h) => {
                            const target = String(h.appliesToClass || 'ALL').trim().toUpperCase();
                            if (!target || target === 'ALL') return true;
                            if (!stuClsNum) return false;
                            return target.split(/[,/\s]+/).some((tok) => tok.replace(/[^0-9]/g, '') === stuClsNum);
                          };
                          const relevant = holidays.filter((h) => h.date && matchCls(h));
                          const todayHol = relevant.filter((h) => h.date === todayIso);
                          const cutoff = new Date(nowD.getTime() + 14 * 86400000);
                          const cutoffIso = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
                          const upcomingHol = relevant
                            .filter((h) => h.date > todayIso && h.date <= cutoffIso)
                            .sort((a, b) => a.date.localeCompare(b.date));
                          if (todayHol.length === 0 && upcomingHol.length === 0) return null;
                          return (
                            <div className="space-y-2">
                              {todayHol.map((h) => (
                                <div
                                  key={`hol-today-${h.id || h.date}`}
                                  className="w-full rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-orange-50/70 to-amber-50 px-4 py-3 flex items-start gap-3 shadow-xs"
                                >
                                  <span className="mt-0.5 p-1.5 rounded-xl bg-amber-200/80 text-amber-900 shrink-0">
                                    <Calendar className="w-4 h-4" />
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-xs sm:text-sm font-black text-amber-950">
                                        Holiday Today — {h.title || 'Institute Holiday'}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-extrabold bg-amber-200 text-amber-900 uppercase tracking-wide">
                                        {fmtShortDate(h.date)}
                                      </span>
                                    </div>
                                    <p className="text-[11.5px] text-amber-900/90 mt-0.5 leading-snug">
                                      No regular offline classes today. Online tests, worksheets &amp; Study Hub remain open!
                                    </p>
                                  </div>
                                </div>
                              ))}
                              {upcomingHol.map((h) => (
                                <div
                                  key={`hol-up-${h.id || h.date}`}
                                  className="w-full rounded-xl border border-sky-200 bg-sky-50/80 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-sky-900"
                                >
                                  <span className="flex items-center gap-2 font-semibold truncate">
                                    <Calendar className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                    <span className="truncate">Upcoming Holiday: <strong>{h.title || 'Institute Holiday'}</strong></span>
                                  </span>
                                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-white border border-sky-200 text-[10.5px] font-bold text-sky-800">
                                    {fmtShortDate(h.date)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          );
                        })()}

                        {/* Daily Live Card: Topic Discussed · Attendance (Present / Absent / Arrived Late / Left Early) · Teacher Comment */}
                        {todayEntry && (
                          <button
                            type="button"
                            onClick={() => setHomeTab('attendance')}
                            className="w-full text-left rounded-2xl border border-slate-200 bg-slate-50/80 hover:bg-slate-50 px-4 py-3 flex flex-col gap-2 transition cursor-pointer"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                                  {isActualToday ? `Today (${fmtShortDate(todayEntry.date)})` : `Latest Class (${fmtShortDate(todayEntry.date)})`}
                                </span>
                                {todayEntry.subject && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-indigo-700 border border-indigo-200">
                                    {todayEntry.subject}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border ${
                                  todayEntry.status === 'present' ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                    : todayEntry.status === 'late' ? 'bg-amber-100 text-amber-800 border-amber-200'
                                      : 'bg-rose-100 text-rose-800 border-rose-200'
                                }`}>
                                  {todayEntry.status === 'late' ? 'Arrived Late' : todayEntry.status === 'absent' ? 'Absent' : 'Present'}
                                </span>
                                {(todayEntry.leftEarly === true || todayEntry.leftEarly === 1) && (
                                  <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold bg-orange-100 text-orange-800 border border-orange-200">
                                    Left Early
                                  </span>
                                )}
                              </div>
                            </div>

                            {todayEntry.topic && (
                              <div className="flex items-start gap-2 text-xs text-slate-800 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5">
                                <BookOpen className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                                <span className="leading-snug">
                                  <strong className="text-slate-900">Topic Discussed:</strong> {todayEntry.topic}
                                </span>
                              </div>
                            )}

                            {dailyCommentEntry ? (
                              <div className="flex items-start gap-2 text-xs text-indigo-950 bg-indigo-50/80 border border-indigo-200/80 rounded-xl px-3 py-2">
                                <MessageSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                                <span className="leading-snug">
                                  <strong className="text-indigo-900">
                                    Teacher&apos;s Daily Comment ({fmtShortDate(dailyCommentEntry.date)}):
                                  </strong>{' '}
                                  {renderRemarkChips(dailyCommentEntry.note)}
                                </span>
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-500 flex items-center gap-1.5 px-0.5">
                                <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                                No teacher comment added yet for this class.
                              </div>
                            )}
                          </button>
                        )}

                        {/* Today's Test & Upcoming Tests (Synced from Schedule Test) */}
                        {(() => {
                          const nowD = new Date();
                          const todayKey = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;
                          const enrolled = Array.isArray(hubReport?.subjects)
                            ? hubReport.subjects.map((x) => String(x || '').toLowerCase())
                            : [];
                          const schedList = (Array.isArray(hubReport?.scheduledTests) ? hubReport.scheduledTests : [])
                            .filter((t) => {
                              const st = String(t.status || 'scheduled').toLowerCase();
                              if (st === 'cancelled' || st === 'completed') return false;
                              if (!t.date || t.date < todayKey) return false;
                              if (enrolled.length > 0 && t.subject) {
                                const tSub = String(t.subject).toLowerCase();
                                const isGenericSubj = /all|mixed|full|combined|general|online/.test(tSub);
                                const matches = isGenericSubj || enrolled.some((es) => es === tSub || es.includes(tSub) || tSub.includes(es));
                                if (!matches) return false;
                              }
                              return true;
                            })
                            .sort((a, b) => String(a.date).localeCompare(String(b.date)));

                          if (schedList.length === 0) return null;
                          const todaysTests = schedList.filter((t) => t.date === todayKey);
                          const upcomingTests = schedList.filter((t) => t.date > todayKey);

                          const openScheduledOnlineTest = (t) => {
                            if (verifiedStudent) {
                              setStudentName(verifiedStudent.name || '');
                              setRollNo(verifiedStudent.rollNo || '');
                            }
                            const tTitle = String(t.title || '').toLowerCase();
                            const tSub = String(t.subject || '').toLowerCase();
                            const matched = (studentTests || []).find((st) => {
                              const sTitle = String(st.title || '').toLowerCase();
                              const sSub = String(st.subject || '').toLowerCase();
                              const idMatch = st.id && (String(st.id) === String(t.linkedTestId || '') || sTitle === tTitle);
                              const subMatch = tSub && sSub && (sSub.includes(tSub) || tSub.includes(sSub));
                              return idMatch || (subMatch && tTitle.split(/\s+/).some((w) => w.length > 3 && sTitle.includes(w)));
                            });
                            if (matched) {
                              loadTest(matched.id);
                            } else {
                              setHomeTab('tests');
                            }
                          };

                          const renderSchedCard = (t, isToday) => {
                            const isOnline = String(t.mode || '').toLowerCase().includes('online');
                            return (
                              <div
                                key={`st-${t.id || `${t.date}-${t.title}`}`}
                                onClick={isOnline ? () => openScheduledOnlineTest(t) : undefined}
                                role={isOnline ? 'button' : undefined}
                                tabIndex={isOnline ? 0 : undefined}
                                onKeyDown={isOnline ? (e) => { if (e.key === 'Enter' || e.key === ' ') openScheduledOnlineTest(t); } : undefined}
                                className={`rounded-2xl border p-3 sm:p-3.5 space-y-1.5 transition ${
                                  isOnline ? 'cursor-pointer hover:shadow-md hover:border-indigo-400 active:scale-[0.99]' : ''
                                } ${
                                  isToday
                                    ? 'bg-gradient-to-br from-amber-50 to-orange-50/60 border-amber-300 shadow-xs'
                                    : isOnline
                                      ? 'bg-gradient-to-br from-white to-indigo-50/40 border-indigo-200'
                                      : 'bg-white border-indigo-200/80'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide ${
                                      isToday ? 'bg-amber-600 text-white' : 'bg-indigo-100 text-indigo-800'
                                    }`}>
                                      {isToday ? "Today's Test" : fmtShortDate(t.date)}
                                    </span>
                                    {t.subject && (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200 text-slate-700">
                                        {t.subject}
                                      </span>
                                    )}
                                    {t.mode && (
                                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        isOnline ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-slate-100 text-slate-600'
                                      }`}>
                                        {t.mode}
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10.5px] font-extrabold text-slate-700 tabular-nums">
                                    {t.time ? `${t.time} · ` : ''}{t.maxMarks ? `${t.maxMarks} Marks` : ''}
                                  </span>
                                </div>
                                <div className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug">
                                  {t.title}
                                </div>
                                {Array.isArray(t.chapters) && t.chapters.length > 0 && (
                                  <div className="text-[11px] text-slate-600 leading-snug">
                                    <strong className="text-slate-800">Chapters:</strong> {t.chapters.join(', ')}
                                  </div>
                                )}
                                {t.notes && (
                                  <div className="text-[11px] text-indigo-900 bg-indigo-50/70 border border-indigo-100 rounded-lg px-2.5 py-1 leading-snug">
                                    {t.notes}
                                  </div>
                                )}
                                {isOnline && (() => {
                                  const tId = String(t.linkedTestId || '');
                                  const linkedCat = catalog.find((c) => c.id === tId);
                                  const sc = linkedCat ? getTestScheduleState(linkedCat, nowMs) : { status: 'open' };
                                  return (
                                    <div className="pt-1 flex items-center justify-end">
                                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold ${
                                        sc.status === 'upcoming'
                                          ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                          : sc.status === 'closed'
                                            ? 'bg-slate-200 text-slate-600'
                                            : 'bg-indigo-600 text-white'
                                      }`}>
                                        {sc.status === 'upcoming'
                                          ? `Opens ${formatIstShort(sc.fromMs)} · ${formatCountdown(sc.remainingMs)}`
                                          : sc.status === 'closed'
                                            ? 'Closed'
                                            : 'Attempt Online →'}
                                      </span>
                                    </div>
                                  );
                                })()}
                              </div>
                            );
                          };

                          return (
                            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:p-4 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-800">
                                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                                  {todaysTests.length > 0 ? "Today's Test & Upcoming Tests" : 'Upcoming Tests'}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200 text-slate-600">
                                  {schedList.length} Scheduled
                                </span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {todaysTests.map((t) => renderSchedCard(t, true))}
                                {upcomingTests.map((t) => renderSchedCard(t, false))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}

                  {/* 4 Clean Primary Tabs (Parent-First Order): Attendance & Report · Performance · Mistakes · Test Reports */}
                  {(() => {
                    const onlineCount = studentTests.length + studentReports.length;
                    const offlinePendingCount = hubReport?.assignedSubjectiveTests?.filter((a) => {
                      const st = String(a.status || '').toLowerCase();
                      return !a.completed && !a.isAbsent && st !== 'attempted' && st !== 'graded' && st !== 'skipped' && st !== 'absent';
                    }).length || 0;
                    const offlineCount = offlinePendingCount + (hubReport?.subjectiveTests?.length || 0);
                    const isTestReportsTab = homeTab === 'tests' || homeTab === 'reports';

                    return (
                      <div className="space-y-2.5 pb-3 border-b border-slate-100">
                        <div className="relative">
                          <div className="flex items-center gap-1 p-1 rounded-2xl bg-slate-100 border border-slate-200/80 overflow-x-auto whitespace-nowrap w-full sm:w-auto sm:inline-flex [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pr-6 sm:pr-1">
                            <button
                              type="button"
                              onClick={() => goToTab('attendance')}
                              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs transition-all cursor-pointer shrink-0 ${
                                homeTab === 'attendance'
                                  ? 'bg-white text-slate-900 font-semibold shadow-sm'
                                  : 'text-slate-600 font-medium hover:text-slate-900'
                              }`}
                            >
                              <Calendar className="w-3.5 h-3.5 shrink-0" />
                              <span>Attendance</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => goToTab('study-hub')}
                              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs transition-all cursor-pointer shrink-0 ${
                                homeTab === 'study-hub'
                                  ? 'bg-white text-slate-900 font-semibold shadow-sm'
                                  : 'text-slate-600 font-medium hover:text-slate-900'
                              }`}
                            >
                              <BookOpen className="w-3.5 h-3.5 shrink-0" />
                              <span>Study Hub</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => goToTab(isTestReportsTab ? homeTab : 'tests')}
                              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs transition-all cursor-pointer shrink-0 ${
                                isTestReportsTab
                                  ? 'bg-white text-slate-900 font-semibold shadow-sm'
                                  : 'text-slate-600 font-medium hover:text-slate-900'
                              }`}
                            >
                              <Target className="w-3.5 h-3.5 shrink-0" />
                              <span>Tests</span>
                              <span className="text-[10.5px] text-slate-400">{onlineCount + offlineCount}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => goToTab('worksheets')}
                              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs transition-all cursor-pointer shrink-0 ${
                                homeTab === 'worksheets'
                                  ? 'bg-white text-slate-900 font-semibold shadow-sm'
                                  : 'text-slate-600 font-medium hover:text-slate-900'
                              }`}
                            >
                              <Layers className="w-3.5 h-3.5 shrink-0" />
                              <span>Worksheets</span>
                              <span className="text-[10.5px] text-slate-400">{studentWorksheets.length}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => goToTab('performance')}
                              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs transition-all cursor-pointer shrink-0 ${
                                homeTab === 'performance'
                                  ? 'bg-white text-slate-900 font-semibold shadow-sm'
                                  : 'text-slate-600 font-medium hover:text-slate-900'
                              }`}
                            >
                              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                              <span>Performance</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => goToTab('mistakes')}
                              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs transition-all cursor-pointer shrink-0 ${
                                homeTab === 'mistakes'
                                  ? 'bg-white text-slate-900 font-semibold shadow-sm'
                                  : 'text-slate-600 font-medium hover:text-slate-900'
                              }`}
                            >
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>Mistakes</span>
                            </button>
                          </div>
                          <div className="sm:hidden pointer-events-none absolute inset-y-1 right-0 w-8 rounded-r-2xl bg-gradient-to-l from-slate-100 to-transparent" />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Unified Filter Bar: Test Reports (Online/Offline + Subject + Status) */}
                  {(homeTab === 'tests' || homeTab === 'reports') ? (() => {
                    const onlineCount = visibleTests.length + studentReports.filter((r) => !visibleTests.some((t) => t.id === r.testId) && (catalogSubject === 'all' || normSubj(r.subject) === catalogSubject)).length;
                    const offlineCount = (hubReport?.subjectiveTests || []).filter((t) => catalogSubject === 'all' || normSubj(t.subject) === catalogSubject).length + (hubReport?.assignedSubjectiveTests || []).filter((a) => {
                      const st = String(a.status || '').toLowerCase();
                      const isAtt = a.completed || st === 'attempted' || st === 'graded';
                      const isSkip = Boolean(a.isAbsent) || st === 'skipped' || st === 'absent';
                      return !isAtt && !isSkip && (catalogSubject === 'all' || normSubj(a.subject) === catalogSubject);
                    }).length;
                    const onlineSubj = visibleTests;
                    const onlineAtt = onlineSubj.filter((t) => studentReports.some((r) => r.testId === t.id)).length;
                    const onlinePend = Math.max(0, onlineSubj.length - onlineAtt);
                    const offSubjAll = (hubReport?.subjectiveTests || []).filter((t) => catalogSubject === 'all' || normSubj(t.subject) === catalogSubject);
                    const offAtt = offSubjAll.filter((t) => !t.isAbsent && t.marks !== null && t.marks !== undefined).length;
                    const offSkip = offSubjAll.filter((t) => t.isAbsent).length;
                    const offPend = (hubReport?.assignedSubjectiveTests || []).filter((a) => {
                      const st = String(a.status || '').toLowerCase();
                      const isAtt = a.completed || st === 'attempted' || st === 'graded';
                      const isSkip = Boolean(a.isAbsent) || st === 'skipped' || st === 'absent';
                      return !isAtt && !isSkip && (catalogSubject === 'all' || normSubj(a.subject) === catalogSubject);
                    }).length;
                    const counts = homeTab === 'tests'
                      ? { all: onlineSubj.length, attempted: onlineAtt, skipped: 0, pending: onlinePend }
                      : { all: offAtt + offSkip + offPend, attempted: offAtt, skipped: offSkip, pending: offPend };

                    return (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                        {/* Row 1: Mode (Online / Offline) + Subjects */}
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200 shadow-xs">
                            <button
                              type="button"
                              onClick={() => setHomeTab('tests')}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                homeTab === 'tests'
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                              }`}
                            >
                              <ListChecks className="w-3.5 h-3.5" /> Online ({onlineCount})
                            </button>
                            <button
                              type="button"
                              onClick={() => setHomeTab('reports')}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                homeTab === 'reports'
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                              }`}
                            >
                              <BookOpen className="w-3.5 h-3.5" /> Offline ({offlineCount})
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCatalogSubject('all')}
                              className={`px-3 py-1.5 rounded-xl text-[11.5px] font-bold border transition cursor-pointer ${
                                catalogSubject === 'all'
                                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              All Subjects
                            </button>
                            {verifiedStudent.subjects.map((sub) => (
                              <button
                                key={sub}
                                type="button"
                                onClick={() => setCatalogSubject(sub)}
                                className={`px-3 py-1.5 rounded-xl text-[11.5px] font-bold border transition cursor-pointer ${
                                  catalogSubject === sub
                                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {sub}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Row 2: Status Filter inside the same bar */}
                        <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center gap-1.5">
                          <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">
                            Status:
                          </span>
                          {[
                            { id: 'all', label: 'All', activeCls: 'bg-slate-800 text-white border-slate-800' },
                            { id: 'attempted', label: 'Attempted', activeCls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
                            { id: 'skipped', label: 'Skipped', activeCls: 'bg-amber-50 text-amber-800 border-amber-300' },
                            { id: 'pending', label: 'Pending', activeCls: 'bg-indigo-50 text-indigo-800 border-indigo-300' },
                          ].map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setStatusFilter(st.id)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                statusFilter === st.id
                                  ? st.activeCls
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {st.label} ({counts[st.id]})
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })() : (homeTab !== 'attendance' && homeTab !== 'study-hub' && homeTab !== 'worksheets') ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCatalogSubject('all')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          catalogSubject === 'all'
                            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        All Subjects
                      </button>
                      {verifiedStudent.subjects.map((sub) => (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => setCatalogSubject(sub)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            catalogSubject === sub
                              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {sub}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {homeTab === 'study-hub' ? (
                    <StudyHub
                      verifiedStudent={verifiedStudent}
                      studentProfile={activeStudent}
                      onlineReports={studentReports}
                      offlineTests={hubReport?.subjectiveTests || []}
                      normSubj={normSubj}
                      normRoll={normRoll}
                      onOpenMarkdown={(payload) => {
                        setOfflineModal({
                          remarks: '',
                          strengths: [],
                          improvements: [],
                          mappedSkills: null,
                          hasReport: true,
                          extractedTextPath: '',
                          initialTab: 'report',
                          answerKeyPath: '',
                          answerKeyType: '',
                          ...payload,
                        });
                      }}
                      onStartOnlineTest={(id) => loadTest(id)}
                      onOpenOfflineReport={(t) => openOfflineReport(t, 'report')}
                    />
                  ) : homeTab === 'worksheets' ? (() => {
                    const wsSubjects = [...new Set(studentWorksheets.map((w) => normSubj(w.subject)))].sort();
                    const wsSources = [...new Set(studentWorksheets.map((w) => w.sourceType).filter(Boolean))].sort();
                    const qLow = wsSearch.trim().toLowerCase();
                    const filteredWs = studentWorksheets.filter((w) => {
                      if (wsSubject !== 'all' && normSubj(w.subject) !== wsSubject) return false;
                      if (wsSource !== 'all' && w.sourceType !== wsSource) return false;
                      if (qLow) {
                        const hay = `${w.title} ${w.subject} ${w.sourceType} ${(w.chapters || []).join(' ')}`.toLowerCase();
                        if (!hay.includes(qLow)) return false;
                      }
                      return true;
                    });
                    const todayIso = new Date().toISOString().slice(0, 10);
                    const yestIso = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
                    const weekIso = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
                    const groups = [
                      { key: 'today', label: 'Today', items: [] },
                      { key: 'yesterday', label: 'Yesterday', items: [] },
                      { key: 'week', label: 'This Week', items: [] },
                      { key: 'earlier', label: 'Earlier', items: [] },
                    ];
                    filteredWs.forEach((w) => {
                      const d = String(w.date || '');
                      if (d === todayIso) groups[0].items.push(w);
                      else if (d === yestIso) groups[1].items.push(w);
                      else if (d >= weekIso) groups[2].items.push(w);
                      else groups[3].items.push(w);
                    });
                    const fmtMix = (bd) => {
                      if (!bd) return '';
                      const parts = [];
                      if (bd.vsa1) parts.push(`${bd.vsa1}×1M`);
                      if (bd.sa2) parts.push(`${bd.sa2}×2M`);
                      if (bd.sa3) parts.push(`${bd.sa3}×3M`);
                      if (bd.case4) parts.push(`${bd.case4}×4M`);
                      if (bd.la5) parts.push(`${bd.la5}×5M`);
                      return parts.join(' · ');
                    };
                    return (
                      <div className="space-y-4">
                        <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-extrabold text-indigo-950">
                              Class Worksheets — Sorted Date-Wise ({filteredWs.length} of {studentWorksheets.length})
                            </div>
                            <input
                              type="text"
                              value={wsSearch}
                              onChange={(e) => setWsSearch(e.target.value)}
                              placeholder="Search chapter or topic..."
                              className="w-full sm:w-56 px-3 py-1.5 rounded-xl border border-indigo-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setWsSubject('all')}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                                wsSubject === 'all' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              All Subjects
                            </button>
                            {wsSubjects.map((sb) => (
                              <button
                                key={sb}
                                type="button"
                                onClick={() => setWsSubject(sb)}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                                  wsSubject === sb ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                                }`}
                              >
                                {sb}
                              </button>
                            ))}
                            {wsSources.length > 1 && (
                              <span className="mx-1 text-slate-300">|</span>
                            )}
                            {wsSources.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setWsSource('all')}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                                  wsSource === 'all' ? 'bg-teal-700 text-white border-teal-700' : 'bg-white text-teal-700 border-teal-200 hover:bg-teal-50'
                                }`}
                              >
                                All Sources
                              </button>
                            )}
                            {wsSources.length > 1 && wsSources.map((src) => (
                              <button
                                key={src}
                                type="button"
                                onClick={() => setWsSource(src)}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                                  wsSource === src ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-teal-700 border-teal-200 hover:bg-teal-50'
                                }`}
                              >
                                {src}
                              </button>
                            ))}
                          </div>
                        </div>

                        {filteredWs.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
                            No worksheets match this filter yet.
                          </div>
                        ) : (
                          groups.filter((g) => g.items.length > 0).map((grp) => (
                            <div key={grp.key} className="space-y-2.5">
                              <div className="flex items-center gap-2">
                                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">{grp.label}</h3>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">{grp.items.length}</span>
                                <div className="flex-1 h-px bg-slate-200" />
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {grp.items.map((w) => {
                                  const mix = fmtMix(w.breakdown);
                                  const shownCh = (w.chapters || []).slice(0, 4);
                                  const extraCh = Math.max(0, (w.chapters || []).length - shownCh.length);
                                  return (
                                    <div
                                      key={w.id}
                                      className="rounded-2xl border border-slate-200 bg-white hover:border-indigo-300 hover:shadow-md transition p-4 flex flex-col justify-between gap-3"
                                    >
                                      <div className="space-y-2">
                                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">{w.subject}</span>
                                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">{w.date}</span>
                                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">{w.sourceType}</span>
                                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">{w.difficulty}</span>
                                          {w.visibility === 'assigned' && (
                                            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200">For You</span>
                                          )}
                                        </div>
                                        <div className="text-sm font-extrabold text-slate-900 leading-snug">{w.title}</div>
                                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-700">
                                          <span className="px-2 py-0.5 rounded-lg bg-slate-100">{w.chapterCount} {w.chapterCount === 1 ? 'Chapter' : 'Chapters'}</span>
                                          <span className="px-2 py-0.5 rounded-lg bg-slate-100">{w.questionCount} Qs</span>
                                          {w.totalMarks > 0 && <span className="px-2 py-0.5 rounded-lg bg-slate-100">{w.totalMarks} Marks</span>}
                                          {w.setLabel && <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700">{w.setLabel}</span>}
                                        </div>
                                        {mix && (
                                          <div className="text-[11px] font-semibold text-slate-500">{mix}</div>
                                        )}
                                        {shownCh.length > 0 && (
                                          <div className="flex flex-wrap gap-1 pt-0.5">
                                            {shownCh.map((ch, idx) => (
                                              <span key={idx} className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-[10.5px] font-medium text-slate-600">
                                                {ch}
                                              </span>
                                            ))}
                                            {extraCh > 0 && (
                                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[10.5px] font-bold text-slate-600">
                                                +{extraCh} more
                                              </span>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                                        <div className="text-[10.5px] font-semibold text-slate-500">
                                          {w.hasQuickKey ? 'Quick Key + Solutions' : (w.hasSolutions ? 'Includes Solutions' : 'Practice Sheet')}
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => openWorksheet(w)}
                                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer"
                                        >
                                          <BookOpen className="w-3.5 h-3.5" /> Open Worksheet
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    );
                  })() : homeTab === 'tests' ? (
                    <div className="space-y-6">
                      {/* Adaptive LMS Sub-Switcher (Tests | Adaptive Drill | Mistake Review | Mastery) */}
                      <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit">
                        {[
                          ['tests', 'Tests & Mocks'],
                          ['adaptive', 'Adaptive Arena'],
                          ['review', 'Mistake Review'],
                          ['mastery', 'Mastery'],
                        ].map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setLmsSubTab(id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                              lmsSubTab === id ? 'bg-white text-indigo-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {lmsSubTab === 'adaptive' ? (
                        <AdaptivePractice
                          studentId={verifiedStudent?.rollNo || 'GUEST'}
                          classLevel={verifiedStudent?.classLevel || 'Class 11'}
                          subjects={verifiedStudent?.subjects || []}
                          onOpenStudyHub={() => setHomeTab('study-hub')}
                        />
                      ) : lmsSubTab === 'review' ? (
                        <MistakeReview studentId={verifiedStudent?.rollNo || 'GUEST'} />
                      ) : lmsSubTab === 'mastery' ? (
                        <MasteryDashboard studentId={verifiedStudent?.rollNo || 'GUEST'} />
                      ) : (
                        <>
                      {/* Full-Length Competitive Mocks (JEE Main / NEET UG) — Class 11 & 12 ONLY */}
                      {isSeniorStudent && (
                        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 p-4 sm:p-5 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Sparkles className="w-4 h-4 text-indigo-600" />
                              <h3 className="text-sm font-extrabold text-indigo-950">Full-Length Mocks (JEE Main / NEET UG)</h3>
                              {studentStream && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                                  {studentStream}
                                </span>
                              )}
                            </div>
                            <span className="px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-slate-900 text-white">
                              {mockBlueprint.shortLabel}: {mockBlueprint.bannerText}
                            </span>
                          </div>

                          {/* Track Switcher + 3-Scope Pills */}
                          <div className="flex flex-wrap items-center justify-between gap-2.5">
                            <div className="inline-flex rounded-xl bg-slate-200/70 p-1 gap-1">
                              {['JEE_MAIN', 'NEET_UG'].map((trk) => (
                                <button
                                  key={trk}
                                  type="button"
                                  onClick={() => setMockTrack(trk)}
                                  className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                                    mockTrack === trk
                                      ? 'bg-indigo-600 text-white shadow-sm'
                                      : 'text-slate-700 hover:bg-white/70'
                                  }`}
                                >
                                  {trk === 'JEE_MAIN' ? 'JEE Main' : 'NEET UG'}
                                </button>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {SCOPE_OPTIONS.map((sc) => (
                                <button
                                  key={sc.id}
                                  type="button"
                                  onClick={() => setMockScope(sc.id)}
                                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                                    mockScope === sc.id
                                      ? 'bg-slate-900 text-white border-slate-900'
                                      : 'bg-white text-slate-700 border-slate-300 hover:border-indigo-400'
                                  }`}
                                >
                                  {sc.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {isChallengeMode && (
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                              Challenge Mode · Includes Class 12 (tracked separately from Class 11 mastery)
                            </div>
                          )}

                          {/* Generate Instant Practice Mock (Zero-Waterfall + Clean Student UX) */}
                          <div className="rounded-xl border border-indigo-200 bg-white p-3.5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-xs font-extrabold text-slate-900">
                                  {mockReadiness?.ready
                                    ? (mockReadiness.isNtaGrade ? 'Start NTA-Grade Instant Mock' : 'Start Foundation Practice Mock')
                                    : 'Curated Full Mock Coming Soon'}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {mockReadiness?.ready
                                    ? 'Round-robin balanced across chapters · saved locally for full solution review'
                                    : 'Our faculty is completing the full-syllabus bank for this track. Practice available Subject Mocks below.'}
                                </div>
                              </div>
                              {mockReadiness?.ready && (
                                <button
                                  type="button"
                                  disabled={loadingMockPool}
                                  onClick={() => handleStartInstantMock(null)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-bold transition cursor-pointer"
                                >
                                  <Play className="w-3.5 h-3.5" /> {loadingMockPool ? 'Assembling...' : 'Start Instant Mock'}
                                </button>
                              )}
                            </div>

                            {mockReadiness && mockReadiness.summary.some((r) => r.ready) && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <span className="text-[10.5px] font-bold text-slate-500 mr-1">Ready Subject Mocks:</span>
                                {mockReadiness.summary.filter((r) => r.ready).map((row) => (
                                  <button
                                    key={`subj-mock-${row.subject}`}
                                    type="button"
                                    disabled={loadingMockPool}
                                    onClick={() => handleStartInstantMock(row.subject)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition cursor-pointer"
                                  >
                                    <Play className="w-3 h-3" /> {row.subject} ({row.mcqReq + row.nvtReq}Q{row.compReady ? '' : ' · Foundation'})
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* Admin-Only Bank Deficit Diagnostics (?admin=1) */}
                            {isAdminView && mockReadiness && (
                              <div className="pt-2 border-t border-dashed border-slate-200 space-y-1.5">
                                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Admin Diagnostics (?admin=1)</div>
                                <div className="flex flex-wrap gap-1.5">
                                  {mockReadiness.summary.map((row) => (
                                    <span
                                      key={row.subject}
                                      className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                                        row.ready
                                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                          : 'bg-rose-50 text-rose-800 border-rose-200'
                                      }`}
                                    >
                                      {row.subject}: {row.mcqHave}/{row.mcqReq} MCQ
                                      {row.nvtReq > 0 ? ` · ${row.nvtHave}/${row.nvtReq} NVT` : ''}
                                      {` (comp: ${row.compMcqHave}M+${row.compNvtHave}N)`}
                                    </span>
                                  ))}
                                </div>
                                {!mockReadiness.ready && (
                                  <div className="text-[11px] text-rose-700 font-semibold">
                                    {mockReadiness.deficits.join(' · ')}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Curated Full-Length Mocks */}
                          {curatedFullMocks.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {curatedFullMocks.map((t) => (
                                <button
                                  key={t.id}
                                  onClick={() => loadTest(t.id)}
                                  className="text-left p-4 rounded-xl border border-indigo-200 bg-white hover:border-indigo-500 hover:shadow-sm transition cursor-pointer"
                                >
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                                      Curated Full Mock
                                    </span>
                                    <span className="text-[11px] font-semibold text-slate-500">{t.questionCount} Qs · {t.timeMinutes} min</span>
                                  </div>
                                  <div className="font-bold text-sm text-slate-900">{t.title}</div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Upcoming / Available Online Tests */}
                      <div className="space-y-3">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <Play className="w-3.5 h-3.5 text-indigo-600" />
                          Upcoming &amp; Available Online Tests ({visibleTests.length})
                        </h3>
                        {loadingCatalog || loadingTest ? (
                          <div className="py-8 text-center text-slate-500 text-sm">Loading your online tests...</div>
                        ) : visibleTests.length === 0 ? (
                          <div className="py-8 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-slate-500 text-sm">
                            No online tests assigned yet for <strong>{verifiedStudent.classLevel}</strong>
                            {catalogSubject !== 'all' ? ` · ${catalogSubject}` : ' in your enrolled subjects'}.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {visibleTests
                              .filter((t) => {
                                const hasAttempt = studentReports.some((r) => r.testId === t.id);
                                if (statusFilter === 'attempted') return hasAttempt;
                                if (statusFilter === 'pending') return !hasAttempt;
                                if (statusFilter === 'skipped') return false;
                                return true;
                              })
                              .map((t) => {
                              const prevAttempt = studentReports.find((r) => r.testId === t.id);
                              return (
                                <button
                                  key={t.id}
                                  onClick={() => loadTest(t.id)}
                                  className="group text-left p-5 rounded-2xl border border-slate-200 bg-white hover:border-indigo-500 hover:shadow-md transition cursor-pointer"
                                >
                                  <div className="flex items-start justify-between gap-2 mb-2">
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100">
                                      {t.level}
                                    </span>
                                    {prevAttempt ? (
                                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        Done · {prevAttempt.percentage}%
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                        Upcoming
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-bold text-slate-900 group-hover:text-indigo-700 transition leading-snug">
                                    {t.title}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-3 mt-3 text-xs text-slate-500 font-medium">
                                    <span className="inline-flex items-center gap-1">
                                      <BookOpen className="w-3.5 h-3.5" /> {t.classLevel} · {t.subject}
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                      <Target className="w-3.5 h-3.5" /> {t.questionCount} Qs
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                      <Clock className="w-3.5 h-3.5" /> {t.timeMinutes > 0 ? `${t.timeMinutes} min` : 'Untimed'}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Past Online Test Reports */}
                      <div className="space-y-3 pt-3 border-t border-slate-100">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <Award className="w-4 h-4 text-indigo-600" />
                          Past Online Test Reports ({studentReports.filter((r) => catalogSubject === 'all' || normSubj(r.subject) === catalogSubject).length})
                        </h3>
                        {loadingReports ? (
                          <div className="py-6 text-center text-xs text-slate-500">Syncing your latest online reports...</div>
                        ) : (() => {
                          const filteredReps = studentReports.filter(
                            (r) => catalogSubject === 'all' || normSubj(r.subject) === catalogSubject
                          );
                          if (filteredReps.length === 0) {
                            return (
                              <div className="py-6 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-slate-500 text-xs">
                                No completed online tests yet{catalogSubject !== 'all' ? ` for ${catalogSubject}` : ''}. Start an upcoming test above!
                              </div>
                            );
                          }
                          return (
                            <div className="space-y-2.5">
                              {filteredReps.map((r, idx) => (
                                <div key={`online-rep-${r.testId}-${idx}`} className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                                        {r.subject}
                                      </span>
                                      <span className="text-[11px] text-slate-400">{String(r.submittedAt || '').slice(0, 10)}</span>
                                    </div>
                                    <div className="text-sm font-bold text-slate-900">{r.testTitle || r.testId}</div>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                    <div className="text-right mr-1">
                                      <div className="text-sm font-extrabold text-indigo-700">{r.score} / {r.max}</div>
                                      <div className="text-[10.5px] font-semibold text-slate-500">{r.percentage}% · Acc {r.accuracy}%</div>
                                    </div>
                                    <button
                                      onClick={() => openPastReport(r)}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer"
                                    >
                                      <BookOpen className="w-3.5 h-3.5" /> Review
                                    </button>
                                    <button
                                      onClick={() => loadTest(r.testId)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" /> Retake
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                      </>
                      )}
                    </div>
                  ) : (
                    /* OFFLINE TESTS & PERFORMANCE VIEW (split cleanly so Offline Tests never shows long reports above it!) */
                    <div className="space-y-5">
                      {homeTab === 'mistakes' && (() => {
                        const onlineMistakes = studentReports
                          .filter((r) => catalogSubject === 'all' || normSubj(r.subject) === catalogSubject);
                        const offlineMistakes = (hubReport?.subjectiveTests || [])
                          .filter((t) => !t.isAbsent && (catalogSubject === 'all' || normSubj(t.subject) === catalogSubject));

                        const totalWrong =
                          onlineMistakes.reduce((a, r) => a + Number(r.wrong || 0), 0) +
                          offlineMistakes.reduce((a, t) => a + Number(t.wrong || 0), 0);
                        const totalSkipped =
                          onlineMistakes.reduce((a, r) => a + Number(r.unattempted ?? r.unanswered ?? 0), 0) +
                          offlineMistakes.reduce((a, t) => a + Number(t.unattempted || 0), 0);
                        const testsAnalyzed = onlineMistakes.length + offlineMistakes.length;

                        // Error-type buckets + recurring habit clustering (zero AI cost)
                        let errConcept = 0, errCalc = 0, errKeyword = 0;
                        const habitCounts = new Map();
                        const bumpHabit = (label, category) => {
                          const cur = habitCounts.get(label) || { label, category, count: 0 };
                          cur.count += 1;
                          habitCounts.set(label, cur);
                        };

                        for (const t of offlineMistakes) {
                          const imps = Array.isArray(t.improvements) ? t.improvements : [];
                          const seenInTest = new Set();
                          for (const imp of imps) {
                            const low = String(imp).toLowerCase();
                            if (/calc|sign|arith|substitut|algebra|integer|decimal/.test(low)) {
                              errCalc++;
                              if (!seenInTest.has('calc')) { bumpHabit('Calculation & sign convention slips', 'calc'); seenInTest.add('calc'); }
                            } else if (/unit|si\s*unit|state\s*symbol/.test(low)) {
                              errKeyword++;
                              if (!seenInTest.has('unit')) { bumpHabit('Missing SI units or state symbols', 'keyword'); seenInTest.add('unit'); }
                            } else if (/diagram|label|sketch|figure|graph/.test(low)) {
                              errKeyword++;
                              if (!seenInTest.has('diag')) { bumpHabit('Missing or incomplete diagrams / labels', 'keyword'); seenInTest.add('diag'); }
                            } else if (/keyword|term|phrasing|definition|condition/.test(low)) {
                              errKeyword++;
                              if (!seenInTest.has('kw')) { bumpHabit('Missing textbook / CBSE marking keywords', 'keyword'); seenInTest.add('kw'); }
                            } else if (/step|derivation|incomplete|present|balanced|equation/.test(low)) {
                              errKeyword++;
                              if (!seenInTest.has('step')) { bumpHabit('Incomplete steps or unbalanced equations', 'keyword'); seenInTest.add('step'); }
                            } else if (/unattempt|time|leave|blank|incomplete\s*paper/.test(low)) {
                              if (!seenInTest.has('time')) { bumpHabit('Running out of time / leaving questions skipped', 'skip'); seenInTest.add('time'); }
                            } else {
                              errConcept++;
                              if (!seenInTest.has('concept')) { bumpHabit('Conceptual or formula application gaps', 'concept'); seenInTest.add('concept'); }
                            }
                          }
                          if (Number(t.unattempted || 0) > 0 && !seenInTest.has('time')) {
                            bumpHabit('Questions left skipped on papers', 'skip');
                          }
                        }

                        const habits = Array.from(habitCounts.values())
                          .sort((a, b) => b.count - a.count)
                          .slice(0, 6);

                        const errTotal = errConcept + errCalc + errKeyword + totalSkipped;
                        const biggestBucket = [
                          { key: 'Concept', label: 'Conceptual Gaps', val: errConcept, tip: 'Revise core formulas & NCERT concepts before practicing new papers.' },
                          { key: 'Calc', label: 'Calculation / Sign Slips', val: errCalc, tip: 'Double-check signs, substitutions, and final arithmetic before moving on.' },
                          { key: 'Keyword', label: 'Keywords / Units / Steps', val: errKeyword, tip: 'Easiest marks to recover: write given data, steps, SI units, and CBSE keywords.' },
                          { key: 'Skip', label: 'Skipped Questions', val: totalSkipped, tip: 'Practice timed full-syllabus papers so no easy questions are left skipped.' },
                        ].sort((a, b) => b.val - a.val)[0];

                        // Subject-wise mistake split (combined Online + Offline)
                        const subjMistakes = new Map();
                        const addSubjMistake = (subj, wrong, skipped) => {
                          const s = normSubj(subj) || 'General';
                          const cur = subjMistakes.get(s) || { subject: s, wrong: 0, skipped: 0, tests: 0 };
                          cur.wrong += Number(wrong || 0);
                          cur.skipped += Number(skipped || 0);
                          cur.tests += 1;
                          subjMistakes.set(s, cur);
                        };
                        onlineMistakes.forEach((r) => addSubjMistake(r.subject, r.wrong, r.unattempted ?? r.unanswered));
                        offlineMistakes.forEach((t) => addSubjMistake(t.subject, t.wrong, t.unattempted));
                        const subjRows = Array.from(subjMistakes.values())
                          .filter((x) => x.wrong > 0 || x.skipped > 0)
                          .sort((a, b) => (b.wrong + b.skipped) - (a.wrong + a.skipped));
                        const maxSubjErr = Math.max(1, ...subjRows.map((x) => x.wrong + x.skipped));

                        // Problem chapters/topics (from skillIssues — grouped, never per-test spam)
                        const problemTopics = (hubReport?.skillIssues || [])
                          .filter((sk) => catalogSubject === 'all' || normSubj(sk.subject) === catalogSubject)
                          .slice(0, 8);

                        return (
                          <div className="space-y-4">
                            {/* Row 1: 4 Summary KPIs */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4">
                                <div className="text-[10.5px] font-bold uppercase text-rose-700">Total Wrong Qs</div>
                                <div className="text-2xl font-extrabold text-rose-900 mt-0.5">{totalWrong}</div>
                              </div>
                              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4">
                                <div className="text-[10.5px] font-bold uppercase text-amber-800">Total Skipped Qs</div>
                                <div className="text-2xl font-extrabold text-amber-900 mt-0.5">{totalSkipped}</div>
                              </div>
                              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
                                <div className="text-[10.5px] font-bold uppercase text-slate-600">Tests Analyzed</div>
                                <div className="text-2xl font-extrabold text-slate-900 mt-0.5">{testsAnalyzed}</div>
                              </div>
                              <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-4">
                                <div className="text-[10.5px] font-bold uppercase text-indigo-700">Recurring Habits</div>
                                <div className="text-2xl font-extrabold text-indigo-900 mt-0.5">{habits.length}</div>
                              </div>
                            </div>

                            {/* Row 2: Error-Type Breakdown + Quick-Win Tip */}
                            {errTotal > 0 ? (
                              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                                    How Marks Were Lost (Overall Pattern)
                                  </div>
                                  <span className="text-[10.5px] font-semibold text-slate-400">Across {testsAnalyzed} test(s)</span>
                                </div>
                                <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex">
                                  {errConcept > 0 && <div className="bg-rose-500 h-full" style={{ width: `${(errConcept / errTotal) * 100}%` }} title="Conceptual Gaps" />}
                                  {errCalc > 0 && <div className="bg-amber-500 h-full" style={{ width: `${(errCalc / errTotal) * 100}%` }} title="Calculation / Sign Slips" />}
                                  {errKeyword > 0 && <div className="bg-indigo-500 h-full" style={{ width: `${(errKeyword / errTotal) * 100}%` }} title="Keywords / Units / Steps" />}
                                  {totalSkipped > 0 && <div className="bg-slate-400 h-full" style={{ width: `${(totalSkipped / errTotal) * 100}%` }} title="Skipped Questions" />}
                                </div>
                                <div className="flex flex-wrap gap-3 text-[11px] font-semibold text-slate-700">
                                  <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-500" />Conceptual: {errConcept}</span>
                                  <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" />Calculation/Sign: {errCalc}</span>
                                  <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />Keywords/Units/Steps: {errKeyword}</span>
                                  <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-slate-400" />Skipped: {totalSkipped}</span>
                                </div>
                                {biggestBucket && biggestBucket.val > 0 && (
                                  <div className="rounded-xl bg-indigo-50/70 border border-indigo-200/80 px-3 py-2 text-xs text-indigo-950">
                                    <strong>Biggest Quick Win ({biggestBucket.label}):</strong> {biggestBucket.tip}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="py-10 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-slate-500 text-sm">
                                No mistake patterns found{catalogSubject !== 'all' ? ` for ${catalogSubject}` : ''} yet!
                              </div>
                            )}

                            {/* Row 3: Recurring Habits + Repeat Problem Chapters */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">Recurring Mistake Habits</h3>
                                  <span className="text-[10.5px] font-semibold text-slate-400">Grouped across tests</span>
                                </div>
                                {habits.length === 0 ? (
                                  <div className="text-xs text-slate-400 italic py-4 text-center">No repeated habits detected yet.</div>
                                ) : (
                                  <div className="space-y-2">
                                    {habits.map((h) => {
                                      const pillTone = h.category === 'concept'
                                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                                        : h.category === 'calc'
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : h.category === 'skip'
                                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                                            : 'bg-indigo-50 text-indigo-800 border-indigo-200';
                                      return (
                                        <div key={h.label} className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 flex items-center justify-between gap-2">
                                          <span className="text-xs font-bold text-slate-800">{h.label}</span>
                                          <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-extrabold border shrink-0 ${pillTone}`}>
                                            {h.count} test{h.count === 1 ? '' : 's'}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>

                              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">Problem Chapters &amp; Skills</h3>
                                  <span className="text-[10.5px] font-semibold text-slate-400">Check off once revised</span>
                                </div>
                                {problemTopics.length === 0 ? (
                                  <div className="text-xs text-slate-400 italic py-4 text-center">No weak chapters or skills flagged right now.</div>
                                ) : (
                                  <div className="space-y-2">
                                    {problemTopics.map((sk, idx) => {
                                      const tKey = `topic:${sk.subject}:${sk.name}`;
                                      const isRev = Boolean(revisedKeys[tKey]);
                                      return (
                                        <div key={idx} className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 transition ${isRev ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200/80 bg-slate-50/70'}`}>
                                          <div className="min-w-0">
                                            <div className="text-[10px] font-bold text-indigo-700">{sk.subject} · {sk.kind}</div>
                                            <div className={`text-xs font-bold truncate ${isRev ? 'text-slate-500 line-through' : 'text-slate-900'}`}>{sk.name}</div>
                                          </div>
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${sk.status === 'weak' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                                              {sk.avgPct !== null ? `${Math.round(sk.avgPct)}%` : sk.status}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => toggleRevised(tKey)}
                                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${isRev ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-50'}`}
                                            >
                                              {isRev ? 'Done' : 'Revise'}
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Row 4: Subject-Wise Mistake Split + clean link to individual papers */}
                            {subjRows.length > 0 && (
                              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">Mistakes by Subject</h3>
                                  <button
                                    type="button"
                                    onClick={() => setHomeTab('reports')}
                                    className="text-[11px] font-bold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                                  >
                                    Inspect individual papers in Test Reports →
                                  </button>
                                </div>
                                <div className="space-y-2.5">
                                  {subjRows.map((s) => {
                                    const total = s.wrong + s.skipped;
                                    const wPct = (s.wrong / maxSubjErr) * 100;
                                    const skPct = (s.skipped / maxSubjErr) * 100;
                                    return (
                                      <div key={s.subject} className="space-y-1">
                                        <div className="flex items-center justify-between text-xs">
                                          <span className="font-bold text-slate-900">{s.subject}</span>
                                          <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                                            <span className="text-rose-700">{s.wrong} wrong</span> · <span className="text-amber-700">{s.skipped} skipped</span> ({total})
                                          </span>
                                        </div>
                                        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden flex">
                                          <div className="bg-rose-500 h-full" style={{ width: `${wPct}%` }} />
                                          <div className="bg-amber-400 h-full" style={{ width: `${skPct}%` }} />
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {homeTab === 'attendance' && (() => {
                        if (normalizeStudyMode(activeStudent) === 'ONLINE') {
                          const dojStr = activeStudent?.doj || activeStudent?.accessFromDate || '';
                          const postDojTests = studentReports.filter((r) => !dojStr || String(r.date || '').slice(0, 10) >= dojStr);
                          const C = postDojTests.reduce((a, r) => a + Number(r.correct || 0), 0);
                          const W = postDojTests.reduce((a, r) => a + Number(r.wrong || 0), 0);
                          const S = postDojTests.reduce((a, r) => a + Number(r.unattempted || 0), 0);
                          const masteryPct = C + W + S > 0 ? Math.round((C / (C + W + S)) * 100) : null;
                          const expired = isSubscriptionExpired(activeStudent);
                          return (
                            <div className="space-y-4">
                              {expired && (
                                <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
                                  Your Online plan expired{activeStudent?.accessUntil ? ` on ${activeStudent.accessUntil}` : ''} — contact Dikki Institute on WhatsApp (+91-9468114036) to renew for new tests &amp; worksheets.
                                </div>
                              )}
                              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <h3 className="text-sm font-extrabold text-indigo-950">Online Consistency</h3>
                                    <p className="text-xs text-indigo-700">
                                      Online batch tracker{dojStr ? ` · Active since ${dojStr}` : ''}{activeStudent?.accessUntil ? ` · Valid until ${activeStudent.accessUntil}` : ''}
                                    </p>
                                  </div>
                                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-600 text-white">
                                    ONLINE
                                  </span>
                                </div>
                                <div className="grid grid-cols-3 gap-3">
                                  <div className="bg-white rounded-xl border border-indigo-100 p-3 text-center">
                                    <div className="text-xl font-extrabold text-slate-900 tabular-nums">{postDojTests.length}</div>
                                    <div className="text-[11px] font-semibold text-slate-500">Tests Attempted</div>
                                  </div>
                                  <div className="bg-white rounded-xl border border-indigo-100 p-3 text-center">
                                    <div className="text-xl font-extrabold text-slate-900 tabular-nums">{studentWorksheets.length}</div>
                                    <div className="text-[11px] font-semibold text-slate-500">Worksheets Available</div>
                                  </div>
                                  <div className="bg-white rounded-xl border border-indigo-100 p-3 text-center">
                                    <div className="text-xl font-extrabold text-indigo-700 tabular-nums">{masteryPct !== null ? `${masteryPct}%` : '—'}</div>
                                    <div className="text-[11px] font-semibold text-slate-500">True Mastery</div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        }
                        const att = hubReport?.attendance;
                        const summary = hubReport?.attendanceSummary || att?.overall || {
                          total: 0, present: 0, absent: 0, late: 0, leftEarly: 0, pct: 0,
                        };
                        const rawLog = Array.isArray(att?.records) && att.records.length > 0
                          ? att.records
                          : (Array.isArray(hubReport?.attendanceLog) ? hubReport.attendanceLog : []);
                        const records = rawLog.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
                        const weekly = att?.weekly || [];
                        const monthly = att?.monthly || [];
                        const yearly = att?.yearly || (records.length > 0 ? [{ year: String(records[0]?.date || '').slice(0, 4) || 'This Year', ...summary, attended: (summary.present || 0) + (summary.late || 0) }] : []);

                        const fmtDMY = (iso) => {
                          const p = String(iso || '').slice(0, 10).split('-');
                          return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : iso;
                        };
                        const getMonday = (d) => {
                          const dt = new Date(d.getTime());
                          const day = dt.getDay();
                          const diff = day === 0 ? -6 : 1 - day;
                          dt.setDate(dt.getDate() + diff);
                          return dt.toISOString().slice(0, 10);
                        };
                        const thisWeekStart = getMonday(new Date());
                        const latestWeekStart = weekly[0]?.weekStart || thisWeekStart;
                        const activeWeekStart = records.some((r) => String(r.date || '') >= thisWeekStart) ? thisWeekStart : latestWeekStart;
                        const weekRemarks = records.filter((r) => r.note && String(r.note).trim() && String(r.date || '') >= activeWeekStart);

                        return (
                          <div className="space-y-4">
                            {/* Top KPI Strip: Present %, Total Classes, Absent, Late, Left Early */}
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                              <div className="rounded-2xl bg-teal-50 border border-teal-200 p-4">
                                <div className="text-[10.5px] font-bold uppercase text-teal-700">Present %</div>
                                <div className="text-2xl font-extrabold text-teal-900 mt-0.5">
                                  {summary.total > 0 ? `${summary.pct ?? 0}%` : '—'}
                                </div>
                              </div>
                              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
                                <div className="text-[10.5px] font-bold uppercase text-slate-600">Total Classes</div>
                                <div className="text-2xl font-extrabold text-slate-900 mt-0.5">{summary.total || 0}</div>
                              </div>
                              <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4">
                                <div className="text-[10.5px] font-bold uppercase text-rose-700">Absent</div>
                                <div className="text-2xl font-extrabold text-rose-900 mt-0.5">{summary.absent || 0}</div>
                              </div>
                              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4">
                                <div className="text-[10.5px] font-bold uppercase text-amber-800">Late</div>
                                <div className="text-2xl font-extrabold text-amber-900 mt-0.5">{summary.late || 0}</div>
                              </div>
                              <div className="rounded-2xl bg-orange-50 border border-orange-200 p-4 col-span-2 sm:col-span-1">
                                <div className="text-[10.5px] font-bold uppercase text-orange-800">Left Early</div>
                                <div className="text-2xl font-extrabold text-orange-900 mt-0.5">{summary.leftEarly || 0}</div>
                              </div>
                            </div>

                            {/* Compact "Teacher Remarks This Week" Callout */}
                            {weekRemarks.length > 0 && (
                              <div className="rounded-2xl bg-indigo-50/80 border border-indigo-200 p-4 space-y-1.5">
                                <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                                  <MessageSquare className="w-4 h-4 text-indigo-600" />
                                  Daily Teacher Comments This Week ({weekRemarks.length})
                                </div>
                                {weekRemarks.map((c, idx) => (
                                  <div key={idx} className="text-xs text-indigo-950 leading-relaxed">
                                    <span className="font-bold">{fmtDMY(c.date)}:</span> {c.note}
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Two Clean Sections: Parent Report | Attendance (Daily, Weekly, Monthly, Yearly) */}
                            <div className="space-y-2.5">
                              <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
                                <button
                                  onClick={() => setAttView('remarks')}
                                  className={`px-4 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                                    attView === 'remarks'
                                      ? 'bg-indigo-600 text-white shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Parent Section
                                </button>
                                <button
                                  onClick={() => setAttView(attView === 'remarks' ? 'daily' : attView)}
                                  className={`px-4 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                                    attView !== 'remarks'
                                      ? 'bg-teal-600 text-white shadow-xs'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  Attendance &amp; Daily Remarks
                                </button>
                              </div>

                              {/* Sub-toggle strictly inside Attendance */}
                              {attView !== 'remarks' && (
                                <div className="flex flex-wrap items-center gap-2">
                                  {[
                                    { id: 'daily', label: 'Daily' },
                                    { id: 'weekly', label: 'Weekly' },
                                    { id: 'monthly', label: 'Monthly' },
                                    { id: 'yearly', label: 'Yearly' },
                                  ].map((v) => (
                                    <button
                                      key={v.id}
                                      onClick={() => setAttView(v.id)}
                                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                        attView === v.id
                                          ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                      }`}
                                    >
                                      {v.label}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            {summary.total === 0 ? (
                              <div className="py-10 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-slate-500 text-sm">
                                No attendance records marked yet for this student.
                              </div>
                            ) : attView === 'weekly' ? (
                              <div className="space-y-3">
                                {weekly.map((w) => (
                                  <div key={w.weekStart} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div>
                                        <div className="text-sm font-bold text-slate-900">Week: {fmtDMY(w.weekStart)} → {fmtDMY(w.weekEnd)}</div>
                                        <div className="text-[11px] text-slate-500">Attended <strong>{w.attended}/{w.total}</strong> working days</div>
                                      </div>
                                      <span className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                                        (w.pct ?? 0) >= 85 ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                          : (w.pct ?? 0) >= 65 ? 'bg-amber-50 text-amber-800 border-amber-200'
                                            : 'bg-rose-50 text-rose-800 border-rose-200'
                                      }`}>
                                        {w.attended}/{w.total} · {w.pct ?? 0}%
                                      </span>
                                    </div>
                                    <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                                      <div className="h-full bg-teal-600 rounded-full" style={{ width: `${w.pct ?? 0}%` }} />
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Present: {w.present}</span>
                                      <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">Absent: {w.absent}</span>
                                      {w.late > 0 && <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Late: {w.late}</span>}
                                      {w.leftEarly > 0 && <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-800 border border-orange-200">Left Early: {w.leftEarly}</span>}
                                    </div>
                                    {Array.isArray(w.comments) && w.comments.length > 0 && (
                                      <div className="rounded-xl bg-indigo-50/60 border border-indigo-200 p-3 space-y-1.5">
                                        {w.comments.map((c, idx) => (
                                          <div key={idx} className="text-xs text-slate-800 leading-relaxed">
                                            <span className="font-bold text-indigo-900">{fmtDMY(c.date)}:</span> {c.note}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : attView === 'monthly' ? (
                              <div className="space-y-3">
                                {monthly.map((m) => (
                                  <div key={m.month} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div>
                                        <div className="text-sm font-bold text-slate-900">{m.month}</div>
                                        <div className="text-[11px] text-slate-500">Attended <strong>{m.attended}/{m.total}</strong> working days</div>
                                      </div>
                                      <span className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                                        (m.pct ?? 0) >= 85 ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                          : (m.pct ?? 0) >= 65 ? 'bg-amber-50 text-amber-800 border-amber-200'
                                            : 'bg-rose-50 text-rose-800 border-rose-200'
                                      }`}>
                                        {m.attended}/{m.total} · {m.pct ?? 0}%
                                      </span>
                                    </div>
                                    <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                                      <div className="h-full bg-teal-600 rounded-full" style={{ width: `${m.pct ?? 0}%` }} />
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Present: {m.present}</span>
                                      <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">Absent: {m.absent}</span>
                                      {m.late > 0 && <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Late: {m.late}</span>}
                                      {m.leftEarly > 0 && <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-800 border border-orange-200">Left Early: {m.leftEarly}</span>}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : attView === 'yearly' ? (
                              <div className="space-y-3">
                                {yearly.map((y) => (
                                  <div key={y.year} className="rounded-2xl border border-teal-200 bg-white p-4 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div>
                                        <div className="text-base font-extrabold text-slate-900">Year {y.year}</div>
                                        <div className="text-xs text-slate-500">Attended <strong>{y.attended}/{y.total}</strong> working days</div>
                                      </div>
                                      <span className={`px-3.5 py-1 rounded-full text-sm font-extrabold border ${
                                        (y.pct ?? 0) >= 85 ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                          : (y.pct ?? 0) >= 65 ? 'bg-amber-50 text-amber-800 border-amber-200'
                                            : 'bg-rose-50 text-rose-800 border-rose-200'
                                      }`}>
                                        {y.attended}/{y.total} · {y.pct ?? 0}%
                                      </span>
                                    </div>
                                    <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                                      <div className="h-full bg-teal-600 rounded-full" style={{ width: `${y.pct ?? 0}%` }} />
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Present: {y.present}</span>
                                      <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">Absent: {y.absent}</span>
                                      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Late: {y.late}</span>
                                      <span className="px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-800 border border-orange-200">Left Early: {y.leftEarly}</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : attView === 'remarks' ? (
                              (() => {
                                const nowMs = Date.now();
                                const cutoff7 = new Date(nowMs - 7 * 86400000).toISOString().slice(0, 10);
                                const cutoff14 = new Date(nowMs - 14 * 86400000).toISOString().slice(0, 10);
                                const cutoff30 = new Date(nowMs - 30 * 86400000).toISOString().slice(0, 10);
                                const cutoff60 = new Date(nowMs - 60 * 86400000).toISOString().slice(0, 10);
                                const seenTestKeys = new Set();
                                const normKey = (title, date) => `${String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '')}|${String(date || '').slice(0, 10)}`;
                                const offlineItems = (hubReport?.subjectiveTests || []).map((t) => {
                                  const isOnline = /online|mcq|cbt/i.test(String(t.source || ''));
                                  seenTestKeys.add(normKey(t.title, t.date));
                                  return { ...t, mode: isOnline ? 'Online' : 'Offline' };
                                });
                                const onlineItems = (studentReports || []).reduce((acc, r) => {
                                  const d = String(r.submittedAt || '').slice(0, 10);
                                  const title = r.testTitle || r.testId || 'Online Test';
                                  const k = normKey(title, d);
                                  if (seenTestKeys.has(k)) return acc;
                                  seenTestKeys.add(k);
                                  acc.push({
                                    testId: r.testId,
                                    title,
                                    subject: normSubj(r.subject) || r.subject || 'General',
                                    date: d,
                                    marks: r.score,
                                    maxMarks: r.max,
                                    pct: r.percentage !== undefined && r.percentage !== null ? Math.round(Number(r.percentage) * 10) / 10 : null,
                                    isAbsent: false,
                                    unattempted: Number(r.unanswered || 0),
                                    mode: 'Online',
                                  });
                                  return acc;
                                }, []);
                                const allSubjTests = [...offlineItems, ...onlineItems]
                                  .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
                                const tests7 = allSubjTests.filter((t) => String(t.date || '').slice(0, 10) >= cutoff7);
                                const testsPrev7 = allSubjTests.filter((t) => {
                                  const d = String(t.date || '').slice(0, 10);
                                  return d >= cutoff14 && d < cutoff7;
                                });
                                const tests30 = allSubjTests.filter((t) => String(t.date || '').slice(0, 10) >= cutoff30);
                                const testsPrev30 = allSubjTests.filter((t) => {
                                  const d = String(t.date || '').slice(0, 10);
                                  return d >= cutoff60 && d < cutoff30;
                                });
                                const avgOf = (list) => {
                                  const scored = list.filter((t) => !t.isAbsent && t.pct !== null && t.pct !== undefined);
                                  if (!scored.length) return null;
                                  return Math.round((scored.reduce((a, t) => a + Number(t.pct || 0), 0) / scored.length) * 10) / 10;
                                };
                                const att7 = records.filter((r) => String(r.date || '').slice(0, 10) >= cutoff7);
                                const attPrev7 = records.filter((r) => {
                                  const d = String(r.date || '').slice(0, 10);
                                  return d >= cutoff14 && d < cutoff7;
                                });
                                const att30 = records.filter((r) => String(r.date || '').slice(0, 10) >= cutoff30);
                                const attPrev30 = records.filter((r) => {
                                  const d = String(r.date || '').slice(0, 10);
                                  return d >= cutoff60 && d < cutoff30;
                                });
                                const attRate = (list) => {
                                  if (!list.length) return null;
                                  const ok = list.filter((r) => r.status === 'present' || r.status === 'late').length;
                                  return { ok, total: list.length, pct: Math.round((ok / list.length) * 100) };
                                };

                                // Selected period (Weekly / Monthly / Overall Yearly)
                                const activeTests = parentRange === 'weekly' ? tests7 : parentRange === 'monthly' ? tests30 : allSubjTests;
                                const prevTests = parentRange === 'weekly' ? testsPrev7 : parentRange === 'monthly' ? testsPrev30 : [];
                                const activeAtt = parentRange === 'weekly' ? att7 : parentRange === 'monthly' ? att30 : records;
                                const prevAtt = parentRange === 'weekly' ? attPrev7 : parentRange === 'monthly' ? attPrev30 : [];
                                const periodLabel = parentRange === 'weekly' ? '7 Days' : parentRange === 'monthly' ? '30 Days' : 'Overall (Yearly)';
                                const periodShort = parentRange === 'weekly' ? 'Weekly' : parentRange === 'monthly' ? 'Monthly' : 'Overall';
                                const prevLabel = parentRange === 'weekly' ? 'vs prev 7d' : parentRange === 'monthly' ? 'vs prev 30d' : 'full year';

                                const activeAvg = avgOf(activeTests);
                                const prevAvg = avgOf(prevTests);
                                const testDelta = parentRange !== 'yearly' && activeAvg !== null && prevAvg !== null
                                  ? Math.round((activeAvg - prevAvg) * 10) / 10
                                  : null;

                                const activeAttRate = attRate(activeAtt);
                                const prevAttRate = attRate(prevAtt);
                                const attDelta = parentRange !== 'yearly' && activeAttRate && prevAttRate
                                  ? activeAttRate.pct - prevAttRate.pct
                                  : null;

                                // Remark pattern tally for selected period
                                let posTags = 0;
                                let warnTags = 0;
                                let urgTags = 0;
                                const tagFreq = new Map();
                                activeAtt.forEach((r) => {
                                  if (!r.note || !String(r.note).trim()) return;
                                  String(r.note).split(';').map((s) => s.trim()).filter(Boolean).forEach((p) => {
                                    const low = p.toLowerCase();
                                    let kind = 'neutral';
                                    if (/ok\s*report|focused|active|improvement|good|excellent|well\s*done/.test(low)) {
                                      posTags += 1;
                                      kind = 'pos';
                                    } else if (/cheat|zero\s*attention|disturb|phone|misbehav|absent/.test(low)) {
                                      urgTags += 1;
                                      kind = 'urg';
                                    } else if (/homework|incomplete|unprepared|no\s*notebook|concentrat|talk|late/.test(low)) {
                                      warnTags += 1;
                                      kind = 'warn';
                                    }
                                    if (kind !== 'neutral') {
                                      const prev = tagFreq.get(p) || { label: p, count: 0, kind };
                                      prev.count += 1;
                                      tagFreq.set(p, prev);
                                    }
                                  });
                                });
                                const totalRemarkTags = posTags + warnTags + urgTags;
                                const topConcernTags = Array.from(tagFreq.values())
                                  .filter((t) => t.kind === 'urg' || t.kind === 'warn')
                                  .sort((a, b) => (a.kind === 'urg' ? -1 : 0) - (b.kind === 'urg' ? -1 : 0) || b.count - a.count)
                                  .slice(0, 3);

                                // Test discipline metrics for selected period
                                const attemptedActive = activeTests.filter((t) => !t.isAbsent).length;
                                const skippedTestsActive = activeTests.filter((t) => t.isAbsent).length;
                                const skippedQsActive = activeTests.reduce((sum, t) => sum + (t.isAbsent ? 0 : Number(t.unattempted || 0)), 0);

                                // Subject pulse for selected period (use precomputed subjectStats for yearly, else compute from activeTests)
                                const subjectStats = parentRange === 'yearly' && Array.isArray(hubReport?.analysis?.subjectStats) && hubReport.analysis.subjectStats.length > 0
                                  ? hubReport.analysis.subjectStats
                                  : (() => {
                                      const map = new Map();
                                      activeTests.filter((t) => !t.isAbsent && t.pct !== null && t.pct !== undefined).forEach((t) => {
                                        const s = t.subject || 'General';
                                        const cur = map.get(s) || { subject: s, scores: [], latest: t.pct };
                                        cur.scores.push(Number(t.pct));
                                        map.set(s, cur);
                                      });
                                      return Array.from(map.values()).map((x) => {
                                        const avg = Math.round(x.scores.reduce((a, b) => a + b, 0) / x.scores.length);
                                        return { subject: x.subject, tests: x.scores.length, avgPct: avg, lastPct: x.latest, trend: 'steady', status: avg >= 80 ? 'Strong' : avg >= 60 ? 'Steady' : 'Focus' };
                                      });
                                    })();

                                // Overall Verdict Badge
                                const attPctCheck = activeAttRate ? activeAttRate.pct : summary.pct ?? 100;
                                let verdict = { label: 'On Track', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500' };
                                if (attPctCheck < 75 || urgTags >= 2 || (activeAvg !== null && activeAvg < 50) || skippedTestsActive >= 2) {
                                  verdict = { label: 'Action Required', tone: 'bg-rose-50 text-rose-800 border-rose-200', dot: 'bg-rose-500' };
                                } else if (attPctCheck < 85 || warnTags >= 2 || urgTags >= 1 || skippedTestsActive >= 1 || (testDelta !== null && testDelta <= -5) || (activeAvg !== null && activeAvg < 65)) {
                                  verdict = { label: 'Needs Attention', tone: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500' };
                                }

                                // Auto-generated parent action plan (max 3 concise items)
                                const actionItems = [];
                                const focusTopic = hubReport?.weeklyFunnels?.[0]?.focusTopic;
                                const weakestSubj = hubReport?.analysis?.weakestSubject;
                                if (focusTopic) {
                                  actionItems.push(`Revise this week's priority topic: ${focusTopic}.`);
                                } else if (weakestSubj) {
                                  actionItems.push(`Give extra practice time to ${weakestSubj} (lowest subject average).`);
                                }
                                if (skippedQsActive > 0) {
                                  actionItems.push(`Practice full-paper timing — ${skippedQsActive} question(s) skipped in ${periodShort.toLowerCase()} tests.`);
                                } else if (skippedTestsActive > 0) {
                                  actionItems.push(`Ensure no missed tests — ${skippedTestsActive} test(s) skipped in ${periodLabel.toLowerCase()}.`);
                                }
                                if (topConcernTags.length > 0) {
                                  actionItems.push(`Monitor daily habit at home: ${topConcernTags.slice(0, 2).map((t) => `${t.label}${t.count > 1 ? ` (${t.count}×)` : ''}`).join(', ')}.`);
                                }
                                if (actionItems.length === 0) {
                                  actionItems.push('Maintain current attendance and revision consistency for the upcoming tests.');
                                }

                                const deltaPill = (val, suffix = '%') => {
                                  if (parentRange === 'yearly') return <span className="text-[10.5px] font-medium text-slate-400">Cumulative ({prevLabel})</span>;
                                  if (val === null || val === undefined) return <span className="text-[10.5px] font-medium text-slate-400">{prevLabel}: —</span>;
                                  if (val > 0) return <span className="text-[10.5px] font-bold text-emerald-700">↑ +{val}{suffix} {prevLabel}</span>;
                                  if (val < 0) return <span className="text-[10.5px] font-bold text-rose-700">↓ {val}{suffix} {prevLabel}</span>;
                                  return <span className="text-[10.5px] font-medium text-slate-500">→ 0{suffix} {prevLabel}</span>;
                                };

                                const allTimeline = records.filter((r) => (r.note && String(r.note).trim()) || (r.topic && String(r.topic).trim()) || (r.summary && String(r.summary).trim()));
                                const remarksOnlyCount = records.filter((r) => r.note && String(r.note).trim()).length;
                                const timeline = onlyWithRemarks
                                  ? records.filter((r) => r.note && String(r.note).trim())
                                  : allTimeline;

                                const renderMiniTests = (heading, list) => (
                                  <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">{heading}</div>
                                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                        {list.length} test(s){avgOf(list) !== null ? ` · Avg ${avgOf(list)}%` : ''}
                                      </span>
                                    </div>
                                    {list.length === 0 ? (
                                      <div className="text-xs text-slate-500 italic">No tests recorded in this period.</div>
                                    ) : (
                                      <div className="space-y-2">
                                        {list.map((t, i) => (
                                          <div key={`${t.testId || t.title}-${i}`} className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                                            <div className="min-w-0">
                                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                                                <span className={`px-2 py-0.5 rounded-full border ${
                                                  t.mode === 'Online'
                                                    ? 'bg-teal-50 text-teal-800 border-teal-200'
                                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                                }`}>{t.mode || 'Offline'}</span>
                                                <span className="px-2 py-0.5 rounded-full bg-white text-indigo-700 border border-indigo-200">{t.subject}</span>
                                                <span className="text-slate-400">{fmtDMY(t.date)}</span>
                                                {t.testRank && !t.isAbsent && (
                                                  <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                                    Rank {t.testRank.rank}/{t.testRank.totalStudents}
                                                  </span>
                                                )}
                                              </div>
                                              <div className="text-xs font-bold text-slate-900 mt-0.5">{t.title}</div>
                                            </div>
                                            <div className="text-right shrink-0">
                                              {t.isAbsent ? (
                                                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-rose-100 text-rose-800">Absent / Skipped</span>
                                              ) : (
                                                <span className="text-xs font-extrabold text-slate-900">
                                                  {t.marks ?? '—'}/{t.maxMarks || '—'} {t.pct !== null ? `(${t.pct}%)` : ''}
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );

                                return (
                                  <div className="space-y-4">
                                    {/* CARD 1: Executive Health Verdict + Direction Strip */}
                                    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
                                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                                        <div>
                                          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                                            Collective Report for Parents
                                          </div>
                                          <div className="text-[11px] text-slate-500 mt-0.5">
                                            {periodLabel} progress snapshot for {verifiedStudent?.name || 'your child'}
                                          </div>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 border border-slate-200">
                                            {[
                                              { id: 'weekly', label: 'Weekly' },
                                              { id: 'monthly', label: 'Monthly' },
                                              { id: 'yearly', label: 'Overall (Yearly)' },
                                            ].map((opt) => (
                                              <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => setParentRange(opt.id)}
                                                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold transition cursor-pointer ${
                                                  parentRange === opt.id
                                                    ? 'bg-indigo-600 text-white shadow-xs'
                                                    : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                              >
                                                {opt.label}
                                              </button>
                                            ))}
                                          </div>
                                          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${verdict.tone}`}>
                                            <span className={`w-2 h-2 rounded-full ${verdict.dot}`} />
                                            {verdict.label}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-1">
                                          <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">Attendance ({periodLabel})</div>
                                          <div className="text-2xl font-extrabold text-slate-900 leading-none">
                                            {activeAttRate ? `${activeAttRate.pct}%` : '—'}
                                          </div>
                                          <div className="text-[11px] text-slate-600">
                                            {activeAttRate ? `${activeAttRate.ok}/${activeAttRate.total} classes` : 'No data yet'}
                                          </div>
                                          <div>{deltaPill(attDelta)}</div>
                                        </div>

                                        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-1">
                                          <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">Test Average ({periodLabel})</div>
                                          <div className="text-2xl font-extrabold text-slate-900 leading-none">
                                            {activeAvg !== null ? `${activeAvg}%` : '—'}
                                          </div>
                                          <div className="text-[11px] text-slate-600">
                                            {attemptedActive}/{activeTests.length} attempted
                                          </div>
                                          <div>{deltaPill(testDelta)}</div>
                                        </div>

                                        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-1">
                                          {(() => {
                                            const rp = hubReport?.classRankPeriod || {};
                                            const activeRank = parentRange === 'weekly'
                                              ? rp.weekly
                                              : parentRange === 'monthly'
                                                ? rp.monthly
                                                : (rp.overall || hubReport?.classRank);
                                            const prevRank = parentRange === 'weekly'
                                              ? rp.prevWeekly
                                              : parentRange === 'monthly'
                                                ? rp.prevMonthly
                                                : null;
                                            const moved = activeRank && prevRank ? prevRank.rank - activeRank.rank : null;
                                            return (
                                              <>
                                                <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                                                  Class Rank ({periodShort})
                                                </div>
                                                <div className="text-2xl font-extrabold text-slate-900 leading-none">
                                                  {activeRank ? `#${activeRank.rank}` : '—'}
                                                </div>
                                                <div className="text-[11px] text-slate-600">
                                                  {activeRank
                                                    ? `of ${activeRank.totalStudents} students · ${activeRank.pct}%`
                                                    : 'No ranked tests in period'}
                                                </div>
                                                {moved !== null ? (
                                                  <div className={`text-[10.5px] font-bold ${moved > 0 ? 'text-emerald-700' : moved < 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                                                    {moved > 0 ? `↑ Up ${moved} ${prevLabel}` : moved < 0 ? `↓ Down ${Math.abs(moved)} ${prevLabel}` : `→ Same rank ${prevLabel}`}
                                                  </div>
                                                ) : (
                                                  <div className="text-[10.5px] font-medium text-indigo-700">
                                                    {rp.weekly ? `W: #${rp.weekly.rank}` : 'W: —'} · {rp.monthly ? `M: #${rp.monthly.rank}` : 'M: —'} · {(rp.overall || hubReport?.classRank) ? `All: #${(rp.overall || hubReport?.classRank).rank}` : 'All: —'}
                                                  </div>
                                                )}
                                              </>
                                            );
                                          })()}
                                        </div>
                                      </div>
                                    </div>

                                    {/* CARD 2: Subject Pulse + Behaviour & Test Discipline (2 clean columns) */}
                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                      {/* Subject Pulse */}
                                      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-800">Subject Pulse</div>
                                          <span className="text-[10.5px] font-semibold text-slate-400">{periodShort} · Avg / Latest</span>
                                        </div>
                                        {subjectStats.length === 0 ? (
                                          <div className="text-xs text-slate-500 italic py-2">No graded subject tests in this period.</div>
                                        ) : (
                                          <div className="space-y-3">
                                            {subjectStats.map((s) => {
                                              const pct = Math.max(0, Math.min(100, Number(s.avgPct || 0)));
                                              const barTone = pct >= 80 ? 'bg-emerald-500' : pct >= 60 ? 'bg-indigo-500' : 'bg-rose-500';
                                              const trendArrow = s.trend === 'improving'
                                                ? <span className="text-emerald-700 font-bold">↑</span>
                                                : s.trend === 'declining'
                                                  ? <span className="text-rose-700 font-bold">↓</span>
                                                  : <span className="text-slate-400">→</span>;
                                              return (
                                                <div key={s.subject} className="space-y-1">
                                                  <div className="flex items-center justify-between text-xs">
                                                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                                                      {s.subject} {trendArrow}
                                                      {pct < 60 && (
                                                        <span className="px-1.5 py-0.2 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[9.5px] font-extrabold">Focus</span>
                                                      )}
                                                    </span>
                                                    <span className="text-slate-600 tabular-nums">
                                                      <strong className="text-slate-900">{pct}%</strong>
                                                      {s.lastPct !== undefined && s.lastPct !== null ? <span className="text-slate-400"> · Last {s.lastPct}%</span> : null}
                                                    </span>
                                                  </div>
                                                  <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                                    <div className={`h-full rounded-full ${barTone}`} style={{ width: `${pct}%` }} />
                                                  </div>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>

                                      {/* Behaviour & Test Discipline */}
                                      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-800">Behaviour &amp; Test Discipline</div>
                                          <span className="text-[10.5px] font-semibold text-slate-400">{periodLabel}</span>
                                        </div>

                                        {/* Remark chip tally */}
                                        {totalRemarkTags > 0 ? (
                                          <div className="space-y-2">
                                            <div className="grid grid-cols-3 gap-2 text-center">
                                              <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 py-2">
                                                <div className="text-lg font-extrabold text-emerald-800 leading-none">{posTags}</div>
                                                <div className="text-[10px] font-bold text-emerald-700 mt-1">Positive</div>
                                              </div>
                                              <div className="rounded-xl bg-amber-50 border border-amber-200/80 py-2">
                                                <div className="text-lg font-extrabold text-amber-800 leading-none">{warnTags}</div>
                                                <div className="text-[10px] font-bold text-amber-700 mt-1">Warnings</div>
                                              </div>
                                              <div className="rounded-xl bg-rose-50 border border-rose-200/80 py-2">
                                                <div className="text-lg font-extrabold text-rose-800 leading-none">{urgTags}</div>
                                                <div className="text-[10px] font-bold text-rose-700 mt-1">Urgent</div>
                                              </div>
                                            </div>
                                            {topConcernTags.length > 0 && (
                                              <div className="flex flex-wrap gap-1.5">
                                                {topConcernTags.map((t) => (
                                                  <span
                                                    key={t.label}
                                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                      t.kind === 'urg'
                                                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                                    }`}
                                                  >
                                                    {t.label}{t.count > 1 ? ` ×${t.count}` : ''}
                                                  </span>
                                                ))}
                                              </div>
                                            )}
                                          </div>
                                        ) : (
                                          <div className="text-xs text-slate-500 italic">No teacher remark tags logged in this period.</div>
                                        )}

                                        {/* Test discipline row */}
                                        <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2 text-[11px] font-semibold">
                                          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                                            Tests: <strong className="text-slate-900">{attemptedActive}/{activeTests.length}</strong>
                                          </span>
                                          {skippedTestsActive > 0 && (
                                            <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-800 border border-rose-200">
                                              Tests Skipped: {skippedTestsActive}
                                            </span>
                                          )}
                                          <span className={`px-2.5 py-1 rounded-full border ${
                                            skippedQsActive > 0
                                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                                              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                          }`}>
                                            {skippedQsActive > 0 ? `Questions Skipped: ${skippedQsActive}` : 'No skipped Qs'}
                                          </span>
                                        </div>
                                      </div>
                                    </div>

                                    {/* CARD 3: Action Plan for Next 7 Days */}
                                    <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 px-4 py-3.5 space-y-2">
                                      <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-900">
                                        Action Plan · Next 7 Days
                                      </div>
                                      <ul className="space-y-1.5 text-xs text-slate-800">
                                        {actionItems.slice(0, 3).map((item, idx) => (
                                          <li key={idx} className="flex items-start gap-2">
                                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 mt-1.5 shrink-0" />
                                            <span className="leading-snug">{item}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>

                                    {/* Tests filtered strictly by selected period (Weekly / Monthly / Overall) */}
                                    <div>
                                      {parentRange === 'weekly'
                                        ? renderMiniTests('Tests in Last 1 Week', tests7)
                                        : parentRange === 'monthly'
                                          ? renderMiniTests('Tests in Last 1 Month', tests30)
                                          : renderMiniTests('All Tests (Overall / Yearly)', allSubjTests)}
                                    </div>

                                    {/* Link to unified Attendance, Classwork & Teacher Remarks log (zero duplication) */}
                                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                                      <div className="text-xs text-slate-600">
                                        Daily attendance, work done in class &amp; teacher remarks ({records.length} day{records.length === 1 ? '' : 's'}
                                        {remarksOnlyCount > 0 ? ` · ${remarksOnlyCount} remark${remarksOnlyCount === 1 ? '' : 's'}` : ''})
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => setAttView('daily')}
                                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold transition cursor-pointer shrink-0"
                                      >
                                        Open Attendance &amp; Remarks →
                                      </button>
                                    </div>
                                  </div>
                                );
                              })()
                            ) : (
                              (() => {
                                const remarksOnlyCount = records.filter((r) => r.note && String(r.note).trim()).length;
                                const dailyList = onlyWithRemarks
                                  ? records.filter((r) => r.note && String(r.note).trim())
                                  : records;
                                return (
                                  <div className="space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                                        Attendance, Classwork &amp; Teacher Remarks ({dailyList.length})
                                      </div>
                                      <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200">
                                        <button
                                          type="button"
                                          onClick={() => setOnlyWithRemarks(false)}
                                          className={`px-2.5 py-1 rounded-md text-[10.5px] font-bold transition cursor-pointer ${!onlyWithRemarks ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                                        >
                                          All Days ({records.length})
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setOnlyWithRemarks(true)}
                                          className={`px-2.5 py-1 rounded-md text-[10.5px] font-bold transition cursor-pointer ${onlyWithRemarks ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-indigo-800'}`}
                                        >
                                          Teacher Remarks ({remarksOnlyCount})
                                        </button>
                                      </div>
                                    </div>
                                    {dailyList.length === 0 ? (
                                      <div className="py-8 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-slate-500 text-sm">
                                        No teacher remarks recorded yet.
                                      </div>
                                    ) : (
                                      <div className="space-y-2.5">
                                        {dailyList.map((r, idx) => {
                                          const st = String(r.status || 'present').toLowerCase();
                                          const isLeftEarly = r.leftEarly === true || r.leftEarly === 1;
                                          return (
                                            <div key={`${r.date}-${idx}`} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
                                              <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                  <span className="text-xs sm:text-sm font-extrabold text-slate-900">{fmtDMY(r.date)}</span>
                                                  {r.subject && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                                      {r.subject}
                                                    </span>
                                                  )}
                                                </div>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                  {r.checkInTime && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                                                      In: {r.checkInTime}
                                                    </span>
                                                  )}
                                                  {r.checkOutTime && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
                                                      Out: {r.checkOutTime}
                                                    </span>
                                                  )}
                                                  <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                                                    st === 'present' ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                      : st === 'late' ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                        : st === 'leave' ? 'bg-sky-50 text-sky-800 border-sky-200'
                                                          : 'bg-rose-50 text-rose-800 border-rose-200'
                                                  }`}>
                                                    {st === 'late' ? 'Arrived Late' : st === 'leave' ? 'Leave' : st === 'absent' ? 'Absent' : 'Present'}
                                                  </span>
                                                  {isLeftEarly && (
                                                    <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-orange-50 text-orange-800 border border-orange-200">
                                                      Left Early
                                                    </span>
                                                  )}
                                                </div>
                                              </div>
                                              {(r.topic || r.summary) && (
                                                <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs text-slate-800 space-y-0.5">
                                                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                                    <BookOpen className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                                    Work Done in Class
                                                  </div>
                                                  {r.topic && <div className="font-semibold text-slate-800">{r.topic}</div>}
                                                  {r.summary && <div className="text-slate-600 leading-relaxed">{r.summary}</div>}
                                                </div>
                                              )}
                                              {r.note && String(r.note).trim() ? (
                                                <div className="rounded-xl bg-indigo-50/80 border border-indigo-200/80 px-3 py-2 text-xs text-indigo-950 flex items-start gap-2">
                                                  <MessageSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                                                  <span className="leading-snug">
                                                    <strong className="text-indigo-900">Teacher Remark:</strong> {renderRemarkChips(r.note)}
                                                  </span>
                                                </div>
                                              ) : (
                                                <div className="text-[11px] text-slate-400 italic pl-0.5">
                                                  No teacher comment for this day.
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()
                            )}
                          </div>
                        );
                      })()}

                      {homeTab === 'performance' && (
                        <>
                      {/* 1. Score Trend Line Chart + Target Score Meter (Live, Zero AI Cost) */}
                      {(() => {
                        const graded = (hubReport?.subjectiveTests || [])
                          .filter((t) => !t.isAbsent && t.pct !== null && t.pct !== undefined && (catalogSubject === 'all' || normSubj(t.subject) === catalogSubject))
                          .slice()
                          .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
                        const trendPts = graded.slice(-12);
                        const avgPct = graded.length > 0
                          ? Math.round((graded.reduce((acc, t) => acc + Number(t.pct || 0), 0) / graded.length) * 10) / 10
                          : (hubReport?.analysis?.overallAvg ?? null);
                        const bestPct = graded.length > 0 ? Math.max(...graded.map((t) => Number(t.pct || 0))) : null;
                        const cr = hubReport?.classRank || hubReport?.classRankPeriod?.overall || null;
                        const crPct = cr ? (cr.pct ?? cr.cumulativePct ?? avgPct) : avgPct;
                        const rp = hubReport?.classRankPeriod || {};

                        // Live subject breakdown computed from ALL graded tests (always accurate!)
                        const subjMap = new Map();
                        (hubReport?.subjectiveTests || [])
                          .filter((t) => !t.isAbsent && t.pct !== null && t.pct !== undefined)
                          .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
                          .forEach((t) => {
                            const s = normSubj(t.subject) || 'General';
                            const cur = subjMap.get(s) || { subject: s, scores: [], best: 0, latest: 0 };
                            const p = Number(t.pct || 0);
                            cur.scores.push(p);
                            cur.best = Math.max(cur.best, p);
                            cur.latest = p;
                            subjMap.set(s, cur);
                          });
                        const liveSubjects = Array.from(subjMap.values())
                          .map((x) => ({
                            subject: x.subject,
                            count: x.scores.length,
                            avg: Math.round((x.scores.reduce((a, b) => a + b, 0) / x.scores.length) * 10) / 10,
                            best: Math.round(x.best * 10) / 10,
                            latest: Math.round(x.latest * 10) / 10,
                          }))
                          .sort((a, b) => b.avg - a.avg);

                        const gap = avgPct !== null ? Math.max(0, Math.round((targetPct - avgPct) * 10) / 10) : 0;
                        const W = 560, H = 148, padX = 28, padY = 18;
                        const plotW = W - padX * 2, plotH = H - padY * 2;
                        const coords = trendPts.map((pt, idx) => {
                          const x = trendPts.length === 1 ? W / 2 : padX + (idx / (trendPts.length - 1)) * plotW;
                          const y = padY + plotH - (Math.max(0, Math.min(100, Number(pt.pct))) / 100) * plotH;
                          return { x, y, pct: Number(pt.pct), label: String(pt.date || '').slice(5) };
                        });
                        const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
                        const targetY = padY + plotH - (targetPct / 100) * plotH;

                        const filteredIssues = (hubReport?.skillIssues || []).filter(
                          (it) => catalogSubject === 'all' || normSubj(it.subject) === catalogSubject
                        );

                        return (
                          <div className="space-y-4">
                            {/* Top Row: Score Trend + Target Score Meter */}
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                              <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                                    Score Trend · {catalogSubject === 'all' ? 'All Subjects' : catalogSubject}
                                  </div>
                                  <span className="text-[11px] font-semibold text-indigo-700">
                                    {trendPts.length > 0 ? `Last ${trendPts.length} graded tests` : 'No graded tests yet'}
                                  </span>
                                </div>
                                {trendPts.length >= 2 ? (
                                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="Score trend chart">
                                    {[25, 50, 75, 100].map((v) => {
                                      const gy = padY + plotH - (v / 100) * plotH;
                                      return (
                                        <g key={v}>
                                          <line x1={padX} y1={gy} x2={W - padX} y2={gy} stroke="#e2e8f0" strokeWidth="1" />
                                          <text x="4" y={gy + 3} fontSize="9.5" fill="#64748b">{v}%</text>
                                        </g>
                                      );
                                    })}
                                    <line x1={padX} y1={targetY} x2={W - padX} y2={targetY} stroke="#10b981" strokeWidth="1.2" strokeDasharray="4 4" />
                                    <polyline points={polyline} fill="none" stroke="#4f46e5" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                                    {coords.map((c, idx) => (
                                      <g key={idx}>
                                        <circle cx={c.x} cy={c.y} r="3.6" fill="#ffffff" stroke="#4f46e5" strokeWidth="2.2" />
                                        <text x={c.x} y={c.y - 7} fontSize="8.8" fontWeight="700" textAnchor="middle" fill="#1e293b">{Math.round(c.pct)}%</text>
                                        <text x={c.x} y={H - 3} fontSize="8.2" textAnchor="middle" fill="#64748b">{c.label}</text>
                                      </g>
                                    ))}
                                  </svg>
                                ) : (
                                  <div className="py-10 text-center text-xs text-slate-400">
                                    Attempt at least 2 graded tests to display the score trend chart.
                                  </div>
                                )}
                              </div>

                              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col justify-between space-y-3">
                                <div>
                                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">Target Score Meter</div>
                                  <div className="mt-1 flex items-baseline gap-2">
                                    <span className="text-3xl font-black text-slate-900">{avgPct !== null ? `${avgPct}%` : '—'}</span>
                                    <span className="text-xs font-semibold text-slate-500">→ {targetPct}% goal</span>
                                  </div>
                                  {bestPct !== null && (
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      Best: <strong className="text-emerald-700">{bestPct}%</strong> · {graded.length} graded test{graded.length === 1 ? '' : 's'}
                                    </div>
                                  )}
                                  <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden mt-3">
                                    <div
                                      className={`h-full rounded-full transition-all ${avgPct !== null && avgPct >= targetPct ? 'bg-emerald-500' : 'bg-indigo-600'}`}
                                      style={{ width: `${Math.min(100, avgPct !== null ? (avgPct / targetPct) * 100 : 0)}%` }}
                                    />
                                  </div>
                                  <div className="mt-1.5 text-[11.5px] font-semibold text-slate-600">
                                    {avgPct === null ? 'No scores yet.' : gap === 0 ? 'Goal achieved! Keep going!' : `${gap}% away from ${targetPct}% target`}
                                  </div>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {[80, 85, 90, 95].map((tVal) => (
                                    <button
                                      key={tVal}
                                      type="button"
                                      onClick={() => setTargetPct(tVal)}
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                        targetPct === tVal ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                      }`}
                                    >
                                      {tVal}%
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>

                            {/* Middle Row: Clean Cumulative Class Standing Strip (fixed pct field) */}
                            {cr && (
                              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
                                      <Award className="w-5 h-5" />
                                    </div>
                                    <div>
                                      <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500">
                                        Cumulative Class Rank · {hubReport.classLevel}
                                      </div>
                                      <div className="flex items-baseline gap-2 flex-wrap">
                                        <span className="text-xl font-extrabold text-slate-900">Rank #{cr.rank}</span>
                                        <span className="text-xs font-semibold text-slate-500">of {cr.totalStudents} students</span>
                                        {cr.rank === 1 && (
                                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white">Topper</span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                                    <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                                      Cumulative: {crPct !== null ? `${crPct}%` : '—'}
                                    </span>
                                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                                      {cr.totalScored} / {cr.totalMax}
                                    </span>
                                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                                      {cr.percentile}th %ile
                                    </span>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-2 border-t border-slate-100">
                                  <div className="flex flex-wrap gap-2 font-semibold">
                                    <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200">
                                      Weekly: <strong className="text-slate-900">{rp.weekly ? `#${rp.weekly.rank}/${rp.weekly.totalStudents}` : '—'}</strong>
                                    </span>
                                    <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200">
                                      Monthly: <strong className="text-slate-900">{rp.monthly ? `#${rp.monthly.rank}/${rp.monthly.totalStudents}` : '—'}</strong>
                                    </span>
                                    <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200">
                                      Overall: <strong className="text-slate-900">#{cr.rank}/{cr.totalStudents}</strong>
                                    </span>
                                  </div>
                                  <span className="text-slate-500">
                                    {cr.gapToFirst === 0 ? 'Leading your class!' : `${cr.gapToFirst}% behind #1 (${cr.topPct}%)`}
                                  </span>
                                </div>
                              </div>
                            )}

                            {/* Bottom Row: Subject Breakdown + Priority Focus Areas */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                                <div className="flex items-center justify-between">
                                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">Subject Breakdown</h3>
                                  <span className="text-[10.5px] font-semibold text-slate-400">Live from graded tests</span>
                                </div>
                                {liveSubjects.length === 0 ? (
                                  <div className="text-xs text-slate-400 italic py-4 text-center">No graded tests recorded yet.</div>
                                ) : (
                                  <div className="space-y-3">
                                    {liveSubjects.map((s) => {
                                      const barCls = s.avg >= 80 ? 'bg-emerald-500' : s.avg >= 60 ? 'bg-indigo-500' : 'bg-rose-500';
                                      return (
                                        <div key={s.subject} className="space-y-1">
                                          <div className="flex items-center justify-between text-xs">
                                            <span className="font-bold text-slate-900">{s.subject} <span className="text-[10.5px] font-medium text-slate-400">({s.count} tests)</span></span>
                                            <span className="tabular-nums text-slate-600">
                                              <strong className="text-slate-900">{s.avg}%</strong>
                                              <span className="text-slate-400"> · Best {s.best}% · Last {s.latest}%</span>
                                            </span>
                                          </div>
                                          <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                            <div className={`h-full rounded-full ${barCls}`} style={{ width: `${Math.min(100, s.avg)}%` }} />
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>

                              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
                                <div className="flex items-center justify-between">
                                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">Priority Focus Areas</h3>
                                  <span className="text-[10.5px] font-semibold text-rose-700">{filteredIssues.length} flagged</span>
                                </div>
                                {filteredIssues.length === 0 ? (
                                  <div className="text-xs text-slate-500 italic py-4 text-center">No weak chapters or skills flagged right now.</div>
                                ) : (
                                  <div className="space-y-2">
                                    {filteredIssues.slice(0, 6).map((sk, idx) => (
                                      <div key={idx} className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <div className="text-[10px] font-bold text-indigo-700">{sk.subject} · {sk.kind}</div>
                                          <div className="text-xs font-bold text-slate-900 truncate">{sk.name}</div>
                                        </div>
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${sk.status === 'weak' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                                          {sk.avgPct !== null ? `${Math.round(sk.avgPct)}%` : sk.status}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Compact Weekly Study Focus (only if assigned) */}
                            {hubReport?.weeklyFunnels?.[0]?.focusTopic && (
                              <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 px-4 py-3.5 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                    Weekly Focus · {hubReport.weeklyFunnels[0].weekLabel}
                                  </div>
                                  {hubReport.weeklyFunnels[0].priority && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-amber-800 border border-amber-200">
                                      Priority: {hubReport.weeklyFunnels[0].priority}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs font-bold text-slate-900">{hubReport.weeklyFunnels[0].focusTopic}</div>
                                {Array.isArray(hubReport.weeklyFunnels[0].tasks) && hubReport.weeklyFunnels[0].tasks.length > 0 && (
                                  <ul className="space-y-1 text-xs text-slate-700 pt-0.5">
                                    {hubReport.weeklyFunnels[0].tasks.slice(0, 4).map((tk, idx) => {
                                      const label = tk && typeof tk === 'object' ? (tk.label || tk.task || tk.title || '') : String(tk || '');
                                      if (!label) return null;
                                      return (
                                        <li key={idx} className="flex items-start gap-2">
                                          <CheckCircle2 className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                                          <span>{label}</span>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                        </>
                      )}

                      {homeTab === 'reports' && (
                        <>
                      {/* 4. Upcoming / Pending Assigned Subjective & Full Syllabus Tests (attempted & skipped tests move directly into Subjective & Graded Test Reports below with full Performance & 4 buttons!) */}
                      {(statusFilter === 'all' || statusFilter === 'pending') && hubReport?.assignedSubjectiveTests?.length > 0 && (() => {
                        const getAssignedStatus = (a) => {
                          const st = String(a.status || '').toLowerCase();
                          if (a.completed || st === 'attempted' || st === 'graded') return 'Attempted';
                          if (a.isAbsent || st === 'skipped' || st === 'absent') return 'Skipped';
                          return 'Pending';
                        };
                        const filteredAssigned = hubReport.assignedSubjectiveTests.filter((a) => {
                          if (catalogSubject !== 'all' && normSubj(a.subject) !== catalogSubject) return false;
                          return getAssignedStatus(a) === 'Pending';
                        });
                        if (filteredAssigned.length === 0) return null;
                        return (
                          <div className="space-y-3">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <ListChecks className="w-4 h-4 text-amber-600" />
                              Upcoming Assigned Tests ({filteredAssigned.length})
                            </h3>
                            <div className="space-y-2.5">
                              {filteredAssigned.map((a, idx) => (
                                <div key={a.id || idx} className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 flex flex-wrap items-center justify-between gap-3">
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-indigo-700 border border-indigo-200">
                                        {a.subject}
                                      </span>
                                      {a.itemKind === 'full_syllabus' && (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                                          Full Syllabus
                                        </span>
                                      )}
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                        Pending
                                      </span>
                                      {a.assignedAt && <span className="text-[10.5px] text-slate-400">{a.assignedAt}</span>}
                                    </div>
                                    <div className="text-sm font-bold text-slate-900">{a.title}</div>
                                    {a.note && <div className="text-[11px] text-slate-600">{a.note}</div>}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    {a.answerKeyPath && (
                                      <button
                                        type="button"
                                        onClick={() => openOfflineReport({
                                          title: a.title,
                                          subject: a.subject,
                                          date: a.assignedAt,
                                          marks: null,
                                          maxMarks: null,
                                          pct: null,
                                          reportDetailKey: '',
                                          extractedTextPath: '',
                                          answerKeyPath: a.answerKeyPath || '',
                                          answerKeyType: a.answerKeyType || '',
                                        }, 'key')}
                                        className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer"
                                      >
                                        Open Question Paper
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}

                      {/* 5. Subjective Test Reports (from Coaching Hub) with Subject Filter, Status Filter & Sorting */}
                      {statusFilter !== 'pending' && hubReport?.subjectiveTests?.length > 0 && (() => {
                        const filteredSubj = hubReport.subjectiveTests
                          .filter((t) => {
                            const subjOk = catalogSubject === 'all' || normSubj(t.subject) === catalogSubject;
                            if (!subjOk) return false;
                            if (statusFilter === 'attempted') return !t.isAbsent && t.marks !== null && t.marks !== undefined;
                            if (statusFilter === 'skipped') return Boolean(t.isAbsent);
                            return true;
                          })
                          .slice()
                          .sort((a, b) => {
                            if (reportSort === 'highest') return (b.pct ?? -1) - (a.pct ?? -1);
                            if (reportSort === 'lowest') return (a.pct ?? 999) - (b.pct ?? 999);
                            if (reportSort === 'subject') {
                              const cmp = String(a.subject || '').localeCompare(String(b.subject || ''));
                              return cmp !== 0 ? cmp : String(b.date || '').localeCompare(String(a.date || ''));
                            }
                            return String(b.date || '').localeCompare(String(a.date || ''));
                          });
                        if (filteredSubj.length === 0) return null;
                        return (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                                <BookOpen className="w-4 h-4 text-indigo-600" />
                                Subjective &amp; Graded Test Reports ({filteredSubj.length})
                              </h3>
                              <select
                                value={reportSort}
                                onChange={(e) => setReportSort(e.target.value)}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              >
                                <option value="newest">Sort: Newest First</option>
                                <option value="highest">Sort: Highest Score (%)</option>
                                <option value="lowest">Sort: Lowest Score (%)</option>
                                <option value="subject">Sort: Subject (A–Z)</option>
                              </select>
                            </div>
                            <div className="space-y-2.5">
                              {filteredSubj.map((t, idx) => (
                                <div key={idx} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                          {t.subject}
                                        </span>
                                        {(hubReport?.assignedSubjectiveTests || []).some((a) => a.testId && t.testId && Number(a.testId) === Number(t.testId) && a.itemKind === 'full_syllabus') && (
                                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                            Full Syllabus
                                          </span>
                                        )}
                                        <span className="text-[11px] text-slate-400">{t.date}</span>
                                        {t.isAbsent ? (
                                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">Skipped</span>
                                        ) : (
                                          t.marks !== null && t.marks !== undefined && (
                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">Attempted</span>
                                          )
                                        )}
                                        {!t.isAbsent && t.testRank && t.testRank.totalStudents > 0 && (
                                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                            t.testRank.rank <= 3
                                              ? 'bg-amber-50 text-amber-800 border-amber-300'
                                              : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                          }`}>
                                            <Award className="w-3 h-3" />
                                            Rank in Class {t.testRank.rank}/{t.testRank.totalStudents}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-sm font-bold text-slate-900">{t.title}</div>
                                    </div>
                                    {!t.isAbsent && (
                                      <div className="text-right shrink-0">
                                        <div className="text-base font-extrabold text-slate-900">
                                          {t.marks ?? '—'} / {t.maxMarks || '—'}
                                        </div>
                                        <div className="text-[11px] font-semibold text-indigo-700">
                                          {t.pct !== null ? `${t.pct}%` : ''}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                  {(t.wrong > 0 || t.unattempted > 0) && (
                                    <div className="flex flex-wrap gap-1.5 text-[10.5px] font-semibold">
                                      {t.wrong > 0 && <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700">Wrong: {t.wrong}</span>}
                                      {t.unattempted > 0 && <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">Skipped: {t.unattempted}</span>}
                                    </div>
                                  )}
                                  {(() => {
                                    const hasPerf = Boolean(
                                      t.remarks ||
                                      (Array.isArray(t.strengths) && t.strengths.length > 0) ||
                                      (Array.isArray(t.improvements) && t.improvements.length > 0) ||
                                      (t.mappedSkills?.topSkills?.length > 0)
                                    );
                                    if (!hasPerf && !t.reportDetailKey && !t.answerKeyPath && !t.extractedTextPath) return null;
                                    return (
                                      <div className="pt-1 flex flex-wrap gap-2">
                                        {hasPerf && (
                                          <button
                                            onClick={() => openOfflineReport(t, 'performance')}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition cursor-pointer"
                                          >
                                            <TrendingUp className="w-3.5 h-3.5" /> Performance
                                          </button>
                                        )}
                                        {t.reportDetailKey && (
                                          <button
                                            onClick={() => openOfflineReport(t, 'report')}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
                                          >
                                            <BookOpen className="w-3.5 h-3.5" /> View Detailed Report
                                          </button>
                                        )}
                                        {t.answerKeyPath && (
                                          <button
                                            onClick={() => openOfflineReport(t, 'key')}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition cursor-pointer"
                                          >
                                            <BookOpen className="w-3.5 h-3.5" /> Question Paper &amp; Marking Scheme
                                          </button>
                                        )}
                                        {t.extractedTextPath && (
                                          <button
                                            onClick={() => openOfflineReport(t, 'extracted')}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold transition cursor-pointer"
                                          >
                                            <BookOpen className="w-3.5 h-3.5" /> My Written Answers
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}
                        </>
                      )}


                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
        {offlineModal && (
          <MarkdownReportModal
            {...offlineModal}
            onClose={() => setOfflineModal(null)}
          />
        )}
      </div>
    );
  }

  // ==================== SCREEN 1: START & STUDENT LOGIN ====================
  if (!started) {
    const maxMarks = testData.questions.length * testData.positiveMarks;
    const scheme = `+${testData.positiveMarks} / ${testData.negativeMarks}`;
    const canStart =
      studentName.trim().length > 0 &&
      studentClass.trim().length > 0 &&
      rollNo.trim().length > 0;

    const activeSched = getTestScheduleState(
      testData?.availableFrom || testData?.availableUntil
        ? testData
        : catalog.find((c) => c.id === testData?.id) || testData,
      nowMs
    );
    const isSchedLocked = activeSched.status === 'upcoming' || activeSched.status === 'closed';

    const verifyAndStart = async () => {
      const liveSched = getTestScheduleState(
        testData?.availableFrom || testData?.availableUntil
          ? testData
          : catalog.find((c) => c.id === testData?.id) || testData,
        Date.now()
      );
      if (liveSched.status === 'upcoming') {
        setVerifyError(`This test opens on ${formatIstShort(liveSched.fromMs)} IST.`);
        return;
      }
      if (liveSched.status === 'closed') {
        setVerifyError(`This test closed on ${formatIstShort(liveSched.untilMs)} IST.`);
        return;
      }
      const verified = await verifyStudentIdentity();
      if (!verified) return;
      if (verified.classLevel !== testData.classLevel) {
        setVerifyError(`This test is for ${testData.classLevel} only. Your Roll Number "${verified.rollNo}" is registered in ${verified.classLevel}.`);
        return;
      }
      const testSubjNorm = normSubj(testData.subject);
      const isAllowedSubject =
        verified.subjects.includes(testSubjNorm) ||
        (testSubjNorm === 'English Communicative' && verified.subjects.includes('English'));
      if (verified.subjects.length > 0 && !isAllowedSubject) {
        setVerifyError(`You are not enrolled in ${testData.subject} (your subjects: ${verified.subjects.join(', ')}).`);
        return;
      }
      // Resume crash-saved attempt if present
      let restored = false;
      try {
        const savedRaw = localStorage.getItem(getCbtAutoSaveKey(testData.id, verified.rollNo));
        if (savedRaw) {
          const saved = JSON.parse(savedRaw);
          const hasValidTime = testData.timeMinutes === 0 || (Number(saved?.remainingSeconds) > 0);
          if (saved && typeof saved === 'object' && hasValidTime) {
            setAnswers(saved.answers || {});
            setMarked(saved.marked || {});
            setVisited(saved.visited || { [testData.questions[0].id]: true });
            if (testData.timeMinutes > 0 && Number.isFinite(Number(saved.remainingSeconds))) {
              setSecondsLeft(Number(saved.remainingSeconds));
            }
            if (Number.isFinite(Number(saved.elapsedSeconds))) {
              setElapsedSeconds(Number(saved.elapsedSeconds));
            }
            const safeIdx = Math.max(0, Math.min(testData.questions.length - 1, Number(saved.currentIndex) || 0));
            setCurrentIdx(safeIdx);
            setActiveSubject(saved.activeSubject || testData.questions[safeIdx]?.subject || '');
            setResumedBanner(true);
            restored = true;
          }
        }
      } catch {
        // ignore malformed cache
      }
      if (!restored) {
        setVisited({ [testData.questions[0].id]: true });
        setActiveSubject(testData.questions[0]?.subject || '');
        setResumedBanner(false);
      }
      setStarted(true);
    };

    return (
      <div className="min-h-screen bg-slate-50 py-6 sm:py-10 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto">
          <button
            onClick={handleBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600 mb-3 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> All Tests
          </button>

          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
            {/* Hero Banner */}
            <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-900 text-white p-7 sm:p-10">
              <div className="flex flex-wrap items-center gap-2 mb-4">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-bold tracking-wide">
                  <GraduationCap className="w-3.5 h-3.5 text-indigo-300" />
                  DIKKI INSTITUTE
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/35 border border-indigo-300/30 text-xs font-semibold">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  {testData.level} · {testData.classLevel}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                {testData.title}
              </h1>
              <p className="text-slate-300 text-sm mt-2">
                {testData.subject} · Read the overview carefully and enter your details to begin.
              </p>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              {/* 4-Column Stat Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <ListChecks className="w-3.5 h-3.5 text-indigo-600" /> Total MCQs
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">{testData.questions.length}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <Clock className="w-3.5 h-3.5 text-indigo-600" /> Duration
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">
                    {testData.timeMinutes > 0 ? `${testData.timeMinutes}m` : 'Untimed'}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <Award className="w-3.5 h-3.5 text-indigo-600" /> Max Marks
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">{maxMarks}</div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <Target className="w-3.5 h-3.5 text-indigo-600" /> Scheme
                  </div>
                  <div className="text-2xl font-extrabold text-indigo-700 mt-1">{scheme}</div>
                </div>
              </div>

              {/* Topic Breakdown */}
              <div className="bg-indigo-50/50 border border-indigo-100 rounded-2xl p-5">
                <div className="text-xs font-bold uppercase tracking-wider text-indigo-900 mb-3 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-indigo-600" /> Topic / Chapter Breakdown
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {topicBreakdown.map((item) => (
                    <div
                      key={item.topic}
                      className="flex items-center justify-between bg-white border border-indigo-100/80 rounded-xl px-3.5 py-2.5 text-sm shadow-sm"
                    >
                      <span className="font-medium text-slate-800 truncate pr-2">{item.topic}</span>
                      <span className="shrink-0 px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700">
                        {item.count} Qs
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Student Details */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="text-sm font-bold text-slate-900">Student Details</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-slate-400" /> Student Full Name <span className="text-rose-500">*</span>
                    </span>
                    <input
                      type="text"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="Enter full name"
                      className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                      <GraduationCap className="w-3.5 h-3.5 text-slate-400" /> Class <span className="text-rose-500">*</span>
                    </span>
                    <select
                      value={studentClass}
                      onChange={(e) => setStudentClass(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                    >
                      <option value="">Select Class</option>
                      <option value="Class 9">Class 9</option>
                      <option value="Class 10">Class 10</option>
                      <option value="Class 11">Class 11</option>
                      <option value="Class 12">Class 12</option>
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                      <Hash className="w-3.5 h-3.5 text-slate-400" /> Roll Number <span className="text-rose-500">*</span>
                    </span>
                    <input
                      type="text"
                      value={rollNo}
                      onChange={(e) => { setRollNo(e.target.value); setVerifyError(''); }}
                      placeholder="Enter roll number"
                      className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 uppercase"
                    />
                  </label>
                </div>
                {verifyError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                    <span>{verifyError}</span>
                  </div>
                )}
              </div>

              {/* Schedule Window Banner (if scheduled) */}
              {activeSched.status === 'upcoming' && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-amber-800">Scheduled Test — Not Open Yet</div>
                    <div className="text-sm font-semibold text-amber-950">Opens on {formatIstShort(activeSched.fromMs)} IST</div>
                  </div>
                  <div className="px-3.5 py-2 rounded-xl bg-amber-600 text-white text-sm font-extrabold tabular-nums text-center shrink-0">
                    Starts in {formatCountdown(activeSched.remainingMs)}
                  </div>
                </div>
              )}
              {activeSched.status === 'closed' && (
                <div className="rounded-2xl border border-slate-300 bg-slate-100 p-4">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600">Test Window Closed</div>
                  <div className="text-sm font-semibold text-slate-800">Closed on {formatIstShort(activeSched.untilMs)} IST</div>
                </div>
              )}
              {activeSched.status === 'open' && activeSched.untilMs && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
                  Live now · Closes on {formatIstShort(activeSched.untilMs)} IST
                </div>
              )}

              {/* Start Button */}
              <button
                disabled={!canStart || isSchedLocked}
                onClick={verifyAndStart}
                className="w-full inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-lg py-4 rounded-2xl shadow-lg transition cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                {activeSched.status === 'upcoming'
                  ? `Opens ${formatIstShort(activeSched.fromMs)} IST`
                  : activeSched.status === 'closed'
                    ? 'Test Window Closed'
                    : canStart
                      ? 'Verify & Start Examination'
                      : 'Enter Name, Class & Roll Number to Start'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== SCREEN 3: RESULTS & ANALYTICS REPORT CARD ====================
  if (submitted && results) {
    const filteredQuestions = testData.questions.filter((q) => {
      if (topicFilter !== 'all' && q.topic !== topicFilter) return false;
      const picked = answers[q.id];
      const isAns = isQuestionAnswered(q, picked);
      const isCorr = isQuestionCorrect(q, picked, testData);
      if (reviewFilter === 'correct') return isCorr;
      if (reviewFilter === 'incorrect') return isAns && !isCorr;
      if (reviewFilter === 'unattempted') return !isAns;
      return true;
    });

    return (
      <div className="min-h-screen bg-slate-50 py-6 sm:py-8 px-4 sm:px-6">
        <div className="dikki-print-header">DIKKI Institute IITJEE NEET NDA CBSE Class 9 to 12</div>
        <div className="dikki-print-watermark">DIKKI INSTITUTE</div>
        <div className="dikki-print-footer">Shahabad Markanda +91-9466436046</div>
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Top Report Card */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-900 text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-bold">
                    <GraduationCap className="w-3.5 h-3.5 text-indigo-300" />
                    DIKKI INSTITUTE • Report Card
                  </span>
                  {syncStatus === 'saved' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/25 border border-emerald-300/30 text-emerald-200 text-xs font-semibold">
                      <CloudCheck className="w-3.5 h-3.5" /> Saved to Sheet
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/20 text-slate-200 text-xs font-semibold">
                      <CloudOff className="w-3.5 h-3.5" /> Result Ready
                    </span>
                  )}
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">{testData.title}</h1>
                <p className="text-slate-300 text-sm">
                  Student: <strong className="text-white">{studentName}</strong>
                  {studentClass ? (
                    <> &nbsp;·&nbsp; <strong className="text-white">{studentClass}</strong></>
                  ) : null}
                  {rollNo.trim() ? (
                    <> &nbsp;·&nbsp; Roll No: <strong className="text-white">{rollNo.trim()}</strong></>
                  ) : null}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={() => {
                    setSubmitted(false);
                    setStarted(false);
                    setHomeTab('reports');
                    handleBackHome();
                  }}
                  className="inline-flex items-center justify-center gap-2 bg-white/15 hover:bg-white/25 border border-white/25 text-white font-bold text-sm px-4 py-3 rounded-xl transition cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" /> Dashboard
                </button>
                <button
                  onClick={() => resetExamState(testData)}
                  className="inline-flex items-center justify-center gap-2 bg-white hover:bg-slate-100 text-slate-900 font-bold text-sm px-5 py-3 rounded-xl shadow transition cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" /> Restart / Retake
                </button>
              </div>
            </div>

            {/* 6-Column KPI Grid */}
            <div className="p-6 sm:p-8 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 sm:gap-4">
                <div className="col-span-2 rounded-2xl bg-indigo-50 border border-indigo-100 p-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-indigo-700">Total Score</div>
                  <div className="text-3xl font-extrabold text-indigo-900 mt-1">
                    {results.score}
                    <span className="text-base font-semibold text-indigo-500"> / {results.maxMarks}</span>
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-4">
                  <div className="text-xs font-semibold text-slate-500">Percentage</div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">{results.percentage}%</div>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-4">
                  <div className="text-xs font-semibold text-slate-500">Accuracy</div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">{results.accuracy}%</div>
                </div>
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4">
                  <div className="text-xs font-semibold text-emerald-700">Correct</div>
                  <div className="text-2xl font-extrabold text-emerald-800 mt-1">{results.correct}</div>
                </div>
                <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4">
                  <div className="text-xs font-semibold text-rose-700">Incorrect</div>
                  <div className="text-2xl font-extrabold text-rose-800 mt-1">{results.wrong}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-600 font-medium">
                <span>Attempted: <strong className="text-slate-900">{results.attempted}</strong></span>
                <span>Unattempted: <strong className="text-slate-900">{results.unattempted}</strong></span>
                <span>Time Taken: <strong className="text-slate-900">{formatTime(elapsedSeconds)}</strong></span>
                {results.negativeMarksLost > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 font-bold">
                    Marks Lost to Negative Marking: −{results.negativeMarksLost}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Subject-Wise Score Breakdown (Full-Length & Multi-Subject Tests) */}
          {results.subjectStats && results.subjectStats.length >= 2 && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-4">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Award className="w-5 h-5 text-indigo-600" /> Subject-Wise Score Breakdown
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {results.subjectStats.map((s) => (
                  <div key={s.subject} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-indigo-800">{s.subject}</div>
                    <div className="text-2xl font-extrabold text-slate-900">
                      {s.score}
                      <span className="text-sm font-semibold text-slate-500"> / {s.maxMarks}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                      <span className="text-emerald-700">{s.correct}C</span>
                      <span className="text-rose-700">{s.wrong}W</span>
                      <span className="text-slate-500">{s.skipped}S</span>
                      <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">{s.accuracy}% acc</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Topic-Wise Performance Breakdown */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-indigo-600" /> Topic-Wise Performance Breakdown
            </h2>
            <div className="space-y-4">
              {results.topicStats.map((t) => {
                const cPct = (t.correct / t.total) * 100;
                const wPct = (t.wrong / t.total) * 100;
                const tAcc = t.correct + t.wrong > 0 ? Math.round((t.correct / (t.correct + t.wrong)) * 100) : 0;
                return (
                  <div key={t.topic} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="font-semibold text-slate-800">{t.topic}</span>
                      <div className="flex items-center gap-3 text-xs font-semibold">
                        <span className="text-emerald-700">{t.correct} Correct</span>
                        <span className="text-rose-700">{t.wrong} Wrong</span>
                        <span className="text-slate-500">{t.skipped} Skipped</span>
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">
                          {tAcc}% acc
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                      <div style={{ width: `${cPct}%` }} className="bg-emerald-500 h-full" />
                      <div style={{ width: `${wPct}%` }} className="bg-rose-500 h-full" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Filterable Detailed Solution Review */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-900">Detailed Solution Review</h2>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: `All (${testData.questions.length})` },
                  { id: 'correct', label: `Correct (${results.correct})` },
                  { id: 'incorrect', label: `Incorrect (${results.wrong})` },
                  { id: 'unattempted', label: `Unattempted (${results.unattempted})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setReviewFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                      reviewFilter === tab.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Topic Pills */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                onClick={() => setTopicFilter('all')}
                className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                  topicFilter === 'all' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                All Topics
              </button>
              {topicBreakdown.map((t) => (
                <button
                  key={t.topic}
                  onClick={() => setTopicFilter(t.topic)}
                  className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                    topicFilter === t.topic ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {t.topic}
                </button>
              ))}
            </div>

            <div className="space-y-4">
              {filteredQuestions.map((q) => {
                const picked = answers[q.id];
                const isUn = !isQuestionAnswered(q, picked);
                const isCorr = isQuestionCorrect(q, picked, testData);
                const statusBadge = isUn
                  ? { text: 'Unattempted 0', cls: 'bg-slate-100 text-slate-600 border-slate-200' }
                  : isCorr
                    ? { text: `Correct +${testData.positiveMarks}`, cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
                    : { text: `Incorrect ${testData.negativeMarks}`, cls: 'bg-rose-50 text-rose-800 border-rose-200' };

                return (
                  <article key={q.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 bg-slate-50 border-b border-slate-200">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-indigo-900 text-white text-xs font-bold">Q{q.id}</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 text-xs font-medium">{q.topic}</span>
                        {q.pyqTag && (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">{q.pyqTag}</span>
                        )}
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full border text-xs font-bold ${statusBadge.cls}`}>
                        {statusBadge.text}
                      </span>
                    </div>

                    <div className="p-5 space-y-4">
                      <div className="text-base sm:text-lg font-medium text-slate-900 leading-relaxed"><MathText text={q.question} /></div>
                      {(q.svg || q.image) && (
                        <div className="flex flex-col items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                          {q.svg && (
                            <div
                              className="w-full max-w-md flex justify-center [&>svg]:max-w-full [&>svg]:h-auto"
                              dangerouslySetInnerHTML={{ __html: q.svg }}
                            />
                          )}
                          {q.image && (
                            <img src={q.image} alt={`Diagram for Q${q.id}`} className="max-w-full max-h-64 rounded-lg object-contain" />
                          )}
                        </div>
                      )}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          {isNumericalQ(q) ? (
                            <div className="space-y-2.5">
                              <div className={`px-4 py-3 rounded-xl border text-sm flex items-center justify-between ${
                                isUn
                                  ? 'bg-slate-50 border-slate-200 text-slate-600'
                                  : isCorr
                                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                                    : 'bg-rose-50 border-rose-400 text-rose-900 font-semibold'
                              }`}>
                                <span>Your Numerical Answer:</span>
                                <span className="font-mono text-base font-extrabold">{isUn ? '—' : String(picked).trim()}</span>
                              </div>
                              <div className="px-4 py-3 rounded-xl border border-emerald-300 bg-emerald-50/70 text-emerald-900 text-sm flex items-center justify-between">
                                <span className="font-semibold">Correct Value (±{q.tolerance ?? testData.numericalTolerance ?? 0.01}):</span>
                                <span className="font-mono text-base font-extrabold">{String(q.correct)}</span>
                              </div>
                            </div>
                          ) : q.options.map((opt, idx) => {
                            const rightOpt = idx === q.correct;
                            const wrongPicked = picked === idx && idx !== q.correct;
                            return (
                              <div
                                key={idx}
                                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-sm ${
                                  rightOpt
                                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                                    : wrongPicked
                                      ? 'bg-rose-50 border-rose-400 text-rose-900 font-semibold'
                                      : 'bg-slate-50/70 border-slate-200 text-slate-700'
                                }`}
                              >
                                <span className="flex items-center gap-2.5">
                                  <span className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                                    rightOpt ? 'bg-emerald-500 text-white' : wrongPicked ? 'bg-rose-500 text-white' : 'bg-white border border-slate-300 text-slate-600'
                                  }`}>
                                    {LETTERS[idx]}
                                  </span>
                                  <MathText text={opt} />
                                </span>
                                {rightOpt && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                                {wrongPicked && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
                              </div>
                            );
                          })}
                        </div>

                        <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl p-4 flex flex-col">
                          <div className="text-xs font-bold uppercase tracking-wider text-indigo-800 mb-2 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> Step-by-Step Explanation
                          </div>
                          <div className="bg-white border border-indigo-100 rounded-lg p-3.5 text-sm text-slate-700 leading-relaxed flex-1">
                            <StructuredSolution question={q} MathText={MathText} />
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}

              {filteredQuestions.length === 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
                  No questions match the selected filters.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== SCREEN 2: 70/30 CBT QUIZ WORKSPACE ====================
  const q = testData.questions[currentIdx];
  const picked = answers[q.id];
  const isNumQ = isNumericalQ(q);
  const isPickedAns = isQuestionAnswered(q, picked);
  const isMarked = Boolean(marked[q.id]);
  const currentSubjectTab = subjectOrder.length >= 2 ? (activeSubject || q.subject || subjectOrder[0]) : '';
  const lowTime = testData.timeMinutes > 0 && secondsLeft < 600;
  const overallPct = testData.questions.length > 0
    ? Math.round((liveCounts.answered / testData.questions.length) * 100)
    : 0;

  const sectionStats = (() => {
    const map = new Map();
    testData.questions.forEach((item, idx) => {
      const key = item.topic || 'General';
      if (!map.has(key)) {
        map.set(key, {
          topic: key,
          short: `S${map.size + 1}`,
          firstIdx: idx,
          total: 0,
          done: 0,
        });
      }
      const s = map.get(key);
      s.total += 1;
      if (answers[item.id] !== undefined) s.done += 1;
    });
    return Array.from(map.values());
  })();

  const subjectTabStats = (() => {
    if (subjectOrder.length < 2) return [];
    const map = new Map();
    subjectOrder.forEach((s) => map.set(s, { subject: s, firstIdx: -1, total: 0, done: 0 }));
    testData.questions.forEach((item, idx) => {
      const k = (item.subject || '').trim();
      const s = map.get(k);
      if (!s) return;
      if (s.firstIdx < 0) s.firstIdx = idx;
      s.total += 1;
      if (isQuestionAnswered(item, answers[item.id])) s.done += 1;
    });
    return Array.from(map.values());
  })();

  const paletteQuestions = testData.questions
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => !currentSubjectTab || (item.subject || '').trim() === currentSubjectTab);

  const paletteContent = (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <LayoutGrid className="w-4 h-4 text-indigo-600" />
          {currentSubjectTab ? `${currentSubjectTab} Palette` : 'Question Palette'}
        </h3>
        <button
          onClick={() => setPaletteOpen(false)}
          className="lg:hidden p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
          aria-label="Close palette"
        >
          <X className="w-4 h-4 text-slate-500" />
        </button>
      </div>

      <div className="grid grid-cols-5 gap-2">
        {paletteQuestions.map(({ item, idx }) => {
          const isCurr = idx === currentIdx;
          const isAns = isQuestionAnswered(item, answers[item.id]);
          const isM = Boolean(marked[item.id]);
          const isVis = Boolean(visited[item.id]);

          let style = 'bg-slate-100 text-slate-600 border-slate-200';
          if (isM) style = 'bg-purple-100 text-purple-800 border-purple-400';
          else if (isAns) style = 'bg-emerald-500 text-white border-emerald-600';
          else if (isVis) style = 'bg-rose-50 text-rose-800 border-rose-300';

          return (
            <button
              key={item.id}
              onClick={() => goToQuestion(idx)}
              className={`relative h-10 rounded-lg border text-xs font-bold transition cursor-pointer ${style} ${
                isCurr ? 'ring-2 ring-blue-600 ring-offset-1 scale-105 z-10' : 'hover:opacity-90'
              }`}
            >
              {idx + 1}
              {isM && isAns && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-white" />
              )}
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-200 text-xs font-medium text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> Answered ({liveCounts.answered})
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-purple-400 inline-block" /> Marked ({liveCounts.markedCount})
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-rose-200 border border-rose-400 inline-block" /> Unanswered ({liveCounts.visitedUnanswered})
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-slate-200 inline-block" /> Not Visited ({liveCounts.notVisited})
        </span>
      </div>

      <button
        onClick={() => setShowSubmitModal(true)}
        className="w-full inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm py-3 rounded-xl shadow transition cursor-pointer"
      >
        <Send className="w-4 h-4" /> Submit Test
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <span className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-extrabold tracking-wide">
            DIKKI INSTITUTE
          </span>
          <div className="min-w-0 hidden sm:block">
            <div className="text-sm font-bold text-slate-900 truncate">{testData.title}</div>
            <div className="text-xs text-slate-500 truncate">{q.topic}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {testData.timeMinutes > 0 && (
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs sm:text-sm font-bold tabular-nums border ${
                lowTime
                  ? 'bg-rose-600 text-white border-rose-700 animate-pulse'
                  : 'bg-slate-50 text-slate-900 border-slate-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5" /> {formatTime(secondsLeft)}
            </div>
          )}
          <button
            onClick={() => setPaletteOpen(true)}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Palette
          </button>
          <button
            onClick={() => setShowSubmitModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" /> Submit
          </button>
        </div>
      </header>

      {/* Thin Live Progress Bar */}
      <div className="w-full h-1 bg-slate-200 overflow-hidden">
        <div
          style={{ width: `${overallPct}%` }}
          className="h-full bg-emerald-500 transition-all duration-300 ease-out"
        />
      </div>

      {/* NTA Subject Switcher Tabs (Auto-shown when test has >= 2 subjects) */}
      {subjectTabStats.length >= 2 && (
        <div className="bg-indigo-950 text-white border-b border-indigo-900">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto">
            {subjectTabStats.map((st) => {
              const active = currentSubjectTab === st.subject;
              return (
                <button
                  key={st.subject}
                  onClick={() => {
                    setActiveSubject(st.subject);
                    if (st.firstIdx >= 0) goToQuestion(st.firstIdx);
                  }}
                  className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
                    active
                      ? 'bg-white text-indigo-950 shadow-sm'
                      : 'bg-indigo-900/70 text-indigo-100 hover:bg-indigo-800'
                  }`}
                >
                  <span>{st.subject}</span>
                  <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                    active ? 'bg-indigo-100 text-indigo-900' : 'bg-white/15 text-white'
                  }`}>
                    {st.done}/{st.total}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {resumedBanner && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-1.5 text-xs font-semibold text-emerald-800 flex items-center justify-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5" /> Resumed your auto-saved attempt. Answers &amp; timer are backed up continuously.
          <button onClick={() => setResumedBanner(false)} className="ml-2 underline cursor-pointer">Dismiss</button>
        </div>
      )}

      {/* Section / Topic Progress Strip (Jump Between Sections & See Done/Total) */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center gap-2 overflow-x-auto">
          <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Sections ({liveCounts.answered}/{testData.questions.length}):
          </span>
          {sectionStats.map((sec) => {
            const isActive = q.topic === sec.topic;
            const isComplete = sec.done === sec.total && sec.total > 0;
            return (
              <button
                key={sec.topic}
                onClick={() => goToQuestion(sec.firstIdx)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all duration-200 cursor-pointer ${
                  isActive
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm scale-[1.02]'
                    : isComplete
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
                title={`Jump to ${sec.topic}`}
              >
                <span className="truncate max-w-[140px]">{sec.topic}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : isComplete
                      ? 'bg-emerald-200/70 text-emerald-900'
                      : 'bg-slate-200/80 text-slate-700'
                  }`}
                >
                  {sec.done}/{sec.total}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 70/30 CBT Grid */}
      <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-10 gap-6 items-start">
        {/* Left Panel (70%) */}
        <section
          key={q.id}
          className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col transition-all duration-200"
        >
          {/* Sub-header */}
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-indigo-900 text-white text-xs font-bold">
                Q{currentIdx + 1} of {testData.questions.length}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 text-xs font-semibold">
                {q.topic}
              </span>
              {q.pyqTag && (
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                  {q.pyqTag}
                </span>
              )}
            </div>
            <span className="px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-xs font-bold">
              +{testData.positiveMarks} / {testData.negativeMarks}
            </span>
          </div>

          {/* Question & Options */}
          <div className="p-5 sm:p-7 space-y-6 flex-1">
            <div className="text-base sm:text-lg font-medium text-slate-900 leading-relaxed">
              <MathText text={q.question} />
            </div>
            {(q.svg || q.image) && (
              <div className="flex flex-col items-center gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                {q.svg && (
                  <div
                    className="w-full max-w-lg flex justify-center [&>svg]:max-w-full [&>svg]:h-auto"
                    dangerouslySetInnerHTML={{ __html: q.svg }}
                  />
                )}
                {q.image && (
                  <img src={q.image} alt={`Diagram for Q${q.id}`} className="max-w-full max-h-72 rounded-lg object-contain" />
                )}
              </div>
            )}

            <div className="space-y-3">
              {isNumQ ? (
                <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/40 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                      Section B · Numerical Value Type (Mandatory)
                    </span>
                    <span className="text-[11px] font-semibold text-slate-600">
                      Supports negative &amp; decimal values (tolerance ±{q.tolerance ?? testData.numericalTolerance ?? 0.01})
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={picked ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '' || /^-?\d*\.?\d*$/.test(raw)) {
                          setAnswers((prev) => ({ ...prev, [q.id]: raw }));
                        }
                      }}
                      placeholder="Enter answer (e.g. -2.5 or 42)"
                      className="flex-1 px-4 py-3.5 rounded-xl border-2 border-indigo-300 bg-white focus:border-indigo-600 focus:outline-none text-lg font-mono font-bold text-slate-900"
                    />
                    <button
                      type="button"
                      disabled={!isPickedAns}
                      onClick={() =>
                        setAnswers((prev) => {
                          const next = { ...prev };
                          delete next[q.id];
                          return next;
                        })
                      }
                      className="px-4 py-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              ) : q.options.map((opt, idx) => {
                const selected = picked === idx;
                return (
                  <button
                    key={idx}
                    onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: idx }))}
                    className={`w-full text-left flex items-center gap-4 p-4 rounded-xl border-2 transition cursor-pointer ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50/80 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 transition ${
                        selected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {LETTERS[idx]}
                    </span>
                    <span className={`text-sm sm:text-base ${selected ? 'font-semibold text-indigo-950' : 'text-slate-800'}`}>
                      <MathText text={opt} />
                    </span>
                  </button>
                );
              })}
            </div>

            {testData.allowInstantCheck && isPickedAns && (
              <div
                className={`rounded-xl border p-4 text-sm ${
                  isQuestionCorrect(q, picked, testData)
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="font-bold mb-1 flex items-center gap-1.5">
                  {isQuestionCorrect(q, picked, testData) ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                  {isQuestionCorrect(q, picked, testData)
                    ? 'Correct Answer!'
                    : isNumQ
                      ? `Incorrect — Correct Value: ${q.correct}`
                      : `Incorrect — Correct Option: ${LETTERS[q.correct]}`}
                </div>
                <div className="text-slate-700 leading-relaxed"><StructuredSolution question={q} MathText={MathText} /></div>
              </div>
            )}
          </div>

          {/* Bottom Action Bar */}
          <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                disabled={currentIdx === 0}
                onClick={() => goToQuestion(currentIdx - 1)}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" /> Previous
              </button>
              <button
                disabled={!isPickedAns}
                onClick={() =>
                  setAnswers((prev) => {
                    const next = { ...prev };
                    delete next[q.id];
                    return next;
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-600 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" /> Clear
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setMarked((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition cursor-pointer ${
                  isMarked
                    ? 'bg-purple-600 text-white border-purple-700'
                    : 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100'
                }`}
              >
                <Flag className="w-3.5 h-3.5" /> {isMarked ? 'Unmark' : 'Mark for Review'}
              </button>

              {currentIdx < testData.questions.length - 1 ? (
                <button
                  onClick={() => goToQuestion(currentIdx + 1)}
                  className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-sm transition cursor-pointer"
                >
                  Save &amp; Next <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  onClick={() => setShowSubmitModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm transition cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" /> Finish
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right Sticky Sidebar (30% Desktop) */}
        <aside className="hidden lg:block lg:col-span-3 sticky top-20">{paletteContent}</aside>
      </main>

      {/* Mobile Slide-Over Palette Drawer */}
      {paletteOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex justify-end bg-slate-900/50 backdrop-blur-sm">
          <div className="w-80 max-w-full bg-slate-100 h-full p-4 overflow-y-auto shadow-2xl">
            {paletteContent}
          </div>
        </div>
      )}

      {/* Custom Submit Confirmation Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 space-y-5">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Submit Your Test?</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Please review your progress before final submission. You cannot edit answers afterwards.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-center">
              {testData.timeMinutes > 0 && (
                <div className="col-span-2 rounded-xl bg-slate-50 border border-slate-200 py-2.5 px-3 flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-600">Remaining Time</span>
                  <span className={`font-extrabold tabular-nums ${lowTime ? 'text-rose-600' : 'text-slate-900'}`}>
                    {formatTime(secondsLeft)}
                  </span>
                </div>
              )}
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                <div className="text-xl font-extrabold text-emerald-800">{liveCounts.answered}</div>
                <div className="text-xs font-semibold text-emerald-700">Answered</div>
              </div>
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
                <div className="text-xl font-extrabold text-rose-800">{liveCounts.unanswered}</div>
                <div className="text-xs font-semibold text-rose-700">Unanswered</div>
              </div>
              <div className="col-span-2 rounded-xl bg-purple-50 border border-purple-200 py-2 px-3 flex items-center justify-between text-sm">
                <span className="font-semibold text-purple-700">Marked for Review</span>
                <span className="font-extrabold text-purple-900">{liveCounts.markedCount}</span>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                onClick={() => setShowSubmitModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
              >
                Keep Attempting
              </button>
              <button
                onClick={handleFinalSubmit}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow cursor-pointer"
              >
                Confirm Submit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
