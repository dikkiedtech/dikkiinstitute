import React, { useEffect, useState } from 'react';
import { Award, Clock, Flame, TrendingDown, RefreshCw } from 'lucide-react';

const API_BASE = 'http://localhost:3456/api/qb';

export default function MasteryDashboard({ studentId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const cacheKey = `dikki_mastery_cache_${studentId || 'GUEST'}`;

  const loadMastery = async () => {
    setLoading(true);
    setErr('');
    try {
      const r = await fetch(`${API_BASE}/student/${encodeURIComponent(studentId || 'GUEST')}/mastery`);
      const d = await r.json();
      setData(d);
      try { localStorage.setItem(cacheKey, JSON.stringify(d)); } catch {}
    } catch {
      try {
        const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
        if (cached) {
          setData(cached);
          setErr('Showing saved offline mastery snapshot (will refresh when connected).');
        } else {
          setData({ mastery: [], due_review_count: 0, weak_micro_concepts: [] });
          setErr('Offline mode — start practicing to build your mastery snapshot.');
        }
      } catch {
        setData({ mastery: [], due_review_count: 0, weak_micro_concepts: [] });
        setErr('Offline mode — start practicing to build your mastery snapshot.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMastery();
  }, [studentId]);

  const rows = data?.mastery || [];
  const weak = data?.weak_micro_concepts || [];
  const avgAcc = rows.length
    ? Math.round(rows.reduce((a, r) => a + Number(r.accuracy_pct || 0), 0) / rows.length)
    : 0;
  const masteredCount = rows.filter((r) => r.mastered).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
          <Award className="w-4 h-4 text-indigo-600" /> Personal Mastery Dashboard
        </h3>
        <button
          type="button"
          onClick={loadMastery}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" /> Refresh
        </button>
      </div>

      {err && <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{err}</div>}

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5">
          <div className="text-[10.5px] font-bold uppercase text-indigo-700">Avg Accuracy</div>
          <div className="text-2xl font-black text-indigo-950 mt-0.5">{avgAcc}%</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
          <div className="text-[10.5px] font-bold uppercase text-emerald-700">Mastered Topics</div>
          <div className="text-2xl font-black text-emerald-900 mt-0.5">{masteredCount}</div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
          <div className="text-[10.5px] font-bold uppercase text-amber-700">Due Reviews</div>
          <div className="text-2xl font-black text-amber-900 mt-0.5">{data?.due_review_count || 0}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
          <div className="text-[10.5px] font-bold uppercase text-slate-500">Tracked Topics</div>
          <div className="text-2xl font-black text-slate-900 mt-0.5">{rows.length}</div>
        </div>
      </div>

      {/* Chapter x Topic L1-L5 Progress Bars */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Chapter &amp; Topic Mastery (L1–L5)</div>
        {loading ? (
          <div className="text-xs text-slate-500">Loading mastery heatmap…</div>
        ) : rows.length === 0 ? (
          <div className="text-xs text-slate-500">Start an Adaptive Practice drill to populate your mastery heatmap.</div>
        ) : (
          <div className="space-y-3">
            {rows.map((r) => (
              <div key={`${r.chapter_id}-${r.topic}`} className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-800">
                    {r.subject} · {r.topic || r.chapter_id}
                  </span>
                  <div className="flex items-center gap-2 font-semibold">
                    <span className={`px-2 py-0.5 rounded-full border text-[10.5px] font-extrabold ${
                      r.current_level >= 4 ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                    }`}>
                      L{r.current_level}
                    </span>
                    <span className="text-slate-600">{r.accuracy_pct}% acc</span>
                    {r.avg_time_sec !== null && (
                      <span className="inline-flex items-center gap-0.5 text-slate-500">
                        <Clock className="w-3 h-3" /> {r.avg_time_sec}s/{r.avg_expected_sec}s
                      </span>
                    )}
                    {r.streak_correct > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-amber-700">
                        <Flame className="w-3 h-3" /> {r.streak_correct}
                      </span>
                    )}
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    style={{ width: `${(Number(r.current_level) / 5) * 100}%` }}
                    className={`h-full rounded-full ${r.current_level >= 4 ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Weakest Micro-Concepts */}
      {weak.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 space-y-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-rose-800 flex items-center gap-1.5">
            <TrendingDown className="w-3.5 h-3.5" /> Weakest Micro-Concepts to Revise
          </div>
          <div className="flex flex-wrap gap-1.5">
            {weak.map((w) => (
              <span
                key={w.micro_concept}
                className="px-2.5 py-1 rounded-full bg-white border border-rose-200 text-rose-900 text-xs font-semibold"
              >
                {w.micro_concept} ({w.wrong_cnt}/{w.attempts} missed)
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
