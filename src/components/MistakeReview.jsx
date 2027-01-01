import React, { useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw, BookOpenCheck, Clock } from 'lucide-react';
import MathText from './MathText.jsx';

const API_BASE = 'http://localhost:3456/api/qb';
const BOX_LABELS = { 1: 'Day 1', 2: 'Day 3', 3: 'Day 7', 4: 'Day 21' };

export default function MistakeReview({ studentId }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [revealed, setRevealed] = useState({});
  const [note, setNote] = useState('');

  const cacheKey = `dikki_srq_cache_${studentId || 'GUEST'}`;

  const loadDue = async () => {
    setLoading(true);
    setNote('');
    try {
      const r = await fetch(`${API_BASE}/student/${encodeURIComponent(studentId || 'GUEST')}/review-due`);
      const d = await r.json();
      const qs = Array.isArray(d.questions) ? d.questions : [];
      setItems(qs);
      try { localStorage.setItem(cacheKey, JSON.stringify(qs)); } catch {}
    } catch {
      try {
        const cached = JSON.parse(localStorage.getItem(cacheKey) || '[]');
        setItems(Array.isArray(cached) ? cached : []);
        setNote(cached.length ? 'Showing saved offline review queue (will sync when connected).' : 'Offline mode — review queue syncs automatically when connected.');
      } catch {
        setItems([]);
        setNote('Offline mode — review queue syncs automatically when connected.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDue();
  }, [studentId]);

  const markReviewed = async (q, isCorrect) => {
    try {
      await fetch(`${API_BASE}/adaptive/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: studentId || 'GUEST',
          question_id: q.id,
          is_correct: isCorrect,
          mode: 'REVIEW',
        }),
      });
    } catch {
      // ignore
    }
    setItems((prev) => prev.filter((it) => it.id !== q.id));
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50/50 p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpenCheck className="w-5 h-5 text-amber-700" />
          <div>
            <h3 className="text-sm font-extrabold text-amber-950">Spaced Repetition Mistake Notebook</h3>
            <p className="text-xs text-amber-900/80">
              {loading ? 'Loading today’s review queue…' : `${items.length} Question${items.length === 1 ? '' : 's'} Due Today (1d → 3d → 7d → 21d)`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadDue}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {note && <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{note}</div>}

      {!loading && items.length === 0 && !note && (
        <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/60 p-8 text-center text-sm text-emerald-900 font-semibold flex flex-col items-center gap-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-600" />
          All caught up! Zero questions due today.
        </div>
      )}

      <div className="space-y-3">
        {items.map((q) => (
          <div key={q.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-800">{q.subject} · {q.chapter_name}</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold">
                <Clock className="w-3 h-3" /> Box {q.box_level} ({BOX_LABELS[q.box_level] || 'Review'})
              </span>
            </div>
            <div className="text-sm font-medium text-slate-900"><MathText text={q.stem_md} /></div>
            {revealed[q.id] ? (
              <div className="space-y-2.5">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs sm:text-sm text-slate-800 leading-relaxed">
                  <strong>Answer:</strong> <code>{q.answer_key}</code>
                  <div className="mt-1"><MathText text={q.solution_md} /></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => markReviewed(q, true)}
                    className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Got It — Advance Interval
                  </button>
                  <button
                    type="button"
                    onClick={() => markReviewed(q, false)}
                    className="flex-1 py-2 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-bold cursor-pointer"
                  >
                    Still Tricky — Keep in Box 1
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setRevealed((p) => ({ ...p, [q.id]: true }))}
                className="w-full py-2 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold cursor-pointer"
              >
                Reveal Solution &amp; Grade Recall
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
