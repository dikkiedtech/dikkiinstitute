import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  Play,
  RotateCcw,
  Sparkles,
  XCircle,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import MathText from './MathText.jsx';

const API_BASE = 'http://localhost:3456/api/qb';
const LEVEL_LABELS = {
  1: 'Foundation',
  2: 'Board',
  3: 'Comp. Core',
  4: 'Rank Booster',
  5: 'Mastery',
};

export default function AdaptivePractice({
  studentId,
  classLevel,
  subjects = [],
  onOpenStudyHub,
}) {
  const classNum = (String(classLevel || '').match(/\d+/) || ['11'])[0];
  const [subject, setSubject] = useState(subjects[0] || 'Physics');
  const [level, setLevel] = useState(2);
  const [question, setQuestion] = useState(null);
  const [picked, setPicked] = useState(null);
  const [numVal, setNumVal] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [seenIds, setSeenIds] = useState([]);
  const [streakWrong, setStreakWrong] = useState(0);
  const [sessionCount, setSessionCount] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [loading, setLoading] = useState(false);
  const [offlineNote, setOfflineNote] = useState('');
  const timerRef = useRef(null);

  const storageKey = `dikki_adaptive_session_${studentId || 'guest'}_${classNum}_${subject}`;

  // Restore session progress from localStorage if present
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (saved && Number.isFinite(saved.level)) {
        setLevel(saved.level);
        setSeenIds(Array.isArray(saved.seenIds) ? saved.seenIds : []);
        setSessionCount(Number(saved.sessionCount || 0));
      }
    } catch {
      // ignore
    }
  }, [storageKey]);

  // Persist session state offline-resiliently
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ level, seenIds, sessionCount }));
    } catch {
      // ignore
    }
  }, [storageKey, level, seenIds, sessionCount]);

  // Live solve timer
  useEffect(() => {
    if (!question || feedback) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    setElapsed(0);
    timerRef.current = setInterval(() => setElapsed((t) => t + 1), 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [question?.id, feedback]);

  const fetchNextQuestion = async (curLevel, lastCorrect = true, excludeList = seenIds) => {
    setLoading(true);
    setFeedback(null);
    setPicked(null);
    setNumVal('');
    setOfflineNote('');
    try {
      const res = await fetch(`${API_BASE}/adaptive-next`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          class_num: classNum,
          subject,
          current_level: curLevel,
          last_correct: lastCorrect,
          exclude_question_ids: excludeList,
        }),
      });
      const data = await res.json();
      if (data?.ok && data.question) {
        setQuestion(data.question);
        setLevel(data.served_level || curLevel);
      } else {
        setQuestion(null);
        setOfflineNote(data?.message || 'No more unseen questions in this filter yet.');
      }
    } catch {
      setOfflineNote('Adaptive API unreachable (offline mode). Saved progress is preserved locally.');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckAnswer = async () => {
    if (!question || feedback) return;
    const isNum = question.question_type === 'NVT';
    const isCorrect = isNum
      ? Math.abs(parseFloat(numVal) - parseFloat(question.answer_key)) <= 0.01
      : String(picked) === String(question.answer_key);

    const nextSeen = [...seenIds, question.id];
    setSeenIds(nextSeen);
    setSessionCount((c) => c + 1);
    const nextWrongStreak = isCorrect ? 0 : streakWrong + 1;
    setStreakWrong(nextWrongStreak);
    const nextLv = isCorrect ? Math.min(5, level + 1) : Math.max(1, level - 1);

    const localFb = {
      isCorrect,
      nextLevel: nextLv,
      suggestNcert: nextWrongStreak >= 2,
      timeTaken: elapsed,
      expected: Number(question.expected_time_sec || 60),
    };
    setFeedback(localFb);

    try {
      const res = await fetch(`${API_BASE}/adaptive/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: studentId || 'GUEST',
          question_id: question.id,
          is_correct: isCorrect,
          time_taken_sec: elapsed,
          mode: 'ADAPTIVE',
        }),
      });
      const data = await res.json();
      if (data?.ok) {
        setLevel(data.next_level);
        setFeedback((prev) => ({
          ...prev,
          nextLevel: data.next_level,
          mastered: data.mastered,
          srqAction: data.srq_action,
          suggestNcert: data.suggest_ncert_link || nextWrongStreak >= 2,
        }));
      }
    } catch {
      // Offline fallback: queue attempt locally for later sync
      try {
        const qKey = 'dikki_adaptive_pending_sync';
        const prev = JSON.parse(localStorage.getItem(qKey) || '[]');
        prev.push({ student_id: studentId, question_id: question.id, is_correct: isCorrect, time_taken_sec: elapsed, at: new Date().toISOString() });
        localStorage.setItem(qKey, JSON.stringify(prev));
      } catch {
        // ignore
      }
    }
  };

  const targetSec = Number(question?.expected_time_sec || 60);
  const isOverTime = elapsed > targetSec;

  return (
    <div className="space-y-4">
      {/* Control Header */}
      <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-extrabold text-indigo-950">Adaptive Practice Arena</h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
              {sessionCount} solved
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setQuestion(null);
                setFeedback(null);
              }}
              className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800"
            >
              {(subjects.length ? subjects : ['Physics', 'Chemistry', 'Mathematics', 'Biology']).map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => fetchNextQuestion(level, true, seenIds)}
              disabled={loading}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> {question ? 'Skip / New' : 'Start Drill'}
            </button>
          </div>
        </div>

        {/* Live 5-Level Meter (L1 -> L5) */}
        <div className="grid grid-cols-5 gap-1.5">
          {[1, 2, 3, 4, 5].map((lv) => {
            const active = lv === level;
            const passed = lv < level;
            return (
              <div
                key={lv}
                className={`text-center py-1.5 px-1 rounded-lg border text-[10.5px] font-extrabold transition ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : passed
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-white text-slate-400 border-slate-200'
                }`}
              >
                <div>L{lv}</div>
                <div className="text-[9px] font-semibold truncate">{LEVEL_LABELS[lv]}</div>
              </div>
            );
          })}
        </div>
      </div>

      {offlineNote && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900 flex items-center justify-between gap-2">
          <span>{offlineNote}</span>
          <button
            type="button"
            onClick={() => { setSeenIds([]); fetchNextQuestion(level, true, []); }}
            className="inline-flex items-center gap-1 underline cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3 h-3" /> Reset Seen
          </button>
        </div>
      )}

      {/* Active Question Card */}
      {question && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-full bg-indigo-900 text-white font-bold">L{question.difficulty_level}</span>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">{question.chapter_name}</span>
              {question.micro_concept && (
                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-medium">{question.micro_concept}</span>
              )}
            </div>
            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold tabular-nums border ${
              isOverTime ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}>
              <Clock className="w-3 h-3" /> {elapsed}s / {targetSec}s
            </span>
          </div>

          <div className="text-sm sm:text-base font-medium text-slate-900 leading-relaxed">
            <MathText text={question.stem_md} />
          </div>

          {question.question_type === 'NVT' ? (
            <input
              type="text"
              inputMode="decimal"
              disabled={Boolean(feedback)}
              value={numVal}
              onChange={(e) => {
                if (e.target.value === '' || /^-?\d*\.?\d*$/.test(e.target.value)) setNumVal(e.target.value);
              }}
              placeholder="Enter numeric value (supports - and .)"
              className="w-full px-4 py-3 rounded-xl border-2 border-indigo-200 focus:border-indigo-600 focus:outline-none font-mono text-base font-bold"
            />
          ) : (
            <div className="space-y-2">
              {(question.options || []).map((opt, idx) => {
                const selected = picked === idx;
                const isAns = String(idx) === String(question.answer_key);
                let cls = 'border-slate-200 bg-white hover:border-indigo-300';
                if (feedback) {
                  if (isAns) cls = 'border-emerald-500 bg-emerald-50 text-emerald-900';
                  else if (selected) cls = 'border-rose-500 bg-rose-50 text-rose-900';
                } else if (selected) {
                  cls = 'border-indigo-600 bg-indigo-50';
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={Boolean(feedback)}
                    onClick={() => setPicked(idx)}
                    className={`w-full text-left flex items-center gap-3 p-3 rounded-xl border-2 text-sm transition cursor-pointer ${cls}`}
                  >
                    <span className="w-6 h-6 rounded-full bg-slate-100 border border-slate-300 text-xs font-extrabold flex items-center justify-center shrink-0">
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span><MathText text={opt} /></span>
                  </button>
                );
              })}
            </div>
          )}

          {!feedback ? (
            <button
              type="button"
              disabled={question.question_type === 'NVT' ? !numVal.trim() : picked === null}
              onClick={handleCheckAnswer}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-bold cursor-pointer"
            >
              Check Answer &amp; Step Level
            </button>
          ) : (
            <div className={`rounded-xl border p-4 space-y-2 text-xs sm:text-sm ${
              feedback.isCorrect ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-rose-50 border-rose-200 text-rose-950'
            }`}>
              <div className="flex flex-wrap items-center justify-between gap-2 font-extrabold">
                <span className="inline-flex items-center gap-1.5">
                  {feedback.isCorrect ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-rose-600" />}
                  {feedback.isCorrect ? `Correct! Escalating to L${feedback.nextLevel}` : `Incorrect — Added to Mistake Notebook (now L${feedback.nextLevel})`}
                </span>
                <span className="inline-flex items-center gap-1 text-xs">
                  <Flame className="w-3.5 h-3.5" /> {feedback.timeTaken}s vs {feedback.expected}s
                </span>
              </div>
              <div className="text-slate-800 leading-relaxed bg-white/80 rounded-lg p-2.5 border border-slate-200">
                <MathText text={question.solution_md} />
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {feedback.suggestNcert && onOpenStudyHub && (
                  <button
                    type="button"
                    onClick={() => onOpenStudyHub(question.subject, question.chapter_name)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" /> Read NCERT Concept ({question.chapter_name})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fetchNextQuestion(feedback.nextLevel, feedback.isCorrect, seenIds)}
                  className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  Next Question <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {feedback.srqAction === 'queued_slow' && (
                <div className="text-[11px] font-semibold text-amber-800 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" /> Solved slowly (&gt;1.5× target time) — queued for speed review.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
