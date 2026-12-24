import React from 'react';
import { ArrowLeft, BookOpen, Printer, X } from 'lucide-react';
import MathText from './MathText.jsx';

// Renders Typora-style Markdown + KaTeX LaTeX evaluation reports inside the Student Dashboard.
export default function MarkdownReportModal({ title, subject, date, marks, maxMarks, pct, content, loading, onClose }) {
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');

  const renderLine = (rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return <div key={idx} className="h-2" />;
    if (line === '---' || line === '***') {
      return <hr key={idx} className="border-slate-200 my-3" />;
    }
    if (line.startsWith('### ')) {
      return (
        <h3 key={idx} className="text-base font-extrabold text-indigo-900 pt-3 pb-1 border-b border-indigo-100">
          <MathText text={line.slice(4)} />
        </h3>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h2 key={idx} className="text-lg font-extrabold text-slate-900 pt-3 pb-1 border-b border-slate-200">
          <MathText text={line.slice(3)} />
        </h2>
      );
    }
    if (line.startsWith('# ')) {
      return (
        <h1 key={idx} className="text-xl font-extrabold text-slate-900 pt-2 pb-1">
          <MathText text={line.slice(2)} />
        </h1>
      );
    }
    if (/^\*\*Question\s+\d+[:.]?\*\*$/i.test(line) || /^Question\s+\d+[:.]?$/i.test(line)) {
      return (
        <div key={idx} className="mt-4 pt-2 border-t border-slate-100 text-sm font-extrabold text-indigo-800">
          <MathText text={line} />
        </div>
      );
    }
    if (/^[-*]\s+/.test(line)) {
      return (
        <div key={idx} className="flex items-start gap-2 pl-2 text-sm text-slate-700 leading-relaxed">
          <span className="text-indigo-500 font-bold mt-0.5">•</span>
          <div className="min-w-0 flex-1">
            <MathText text={line.replace(/^[-*]\s+/, '')} />
          </div>
        </div>
      );
    }
    if (/^\*\*Marks Awarded:\*\*/i.test(line)) {
      return (
        <div key={idx} className="inline-flex items-center px-2.5 py-1 my-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
          <MathText text={line} />
        </div>
      );
    }
    if (/^\*\*(Feedback|Mistake|Improvement|Strengths|Weakness|Remarks?):\*\*/i.test(line)) {
      return (
        <p key={idx} className="text-sm text-slate-800 bg-slate-50 border border-slate-100 rounded-xl px-3.5 py-2 leading-relaxed my-1">
          <MathText text={line} />
        </p>
      );
    }
    return (
      <p key={idx} className="text-sm text-slate-800 leading-relaxed">
        <MathText text={line} />
      </p>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-6">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-900 text-white p-5 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20">
                <BookOpen className="w-3 h-3 text-indigo-300" /> Detailed Offline Report
              </span>
              {subject && <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/30 text-emerald-100">{subject}</span>}
              {date && <span className="text-slate-300">{date}</span>}
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold leading-snug truncate">{title}</h2>
            {(marks !== null && marks !== undefined) && (
              <p className="text-xs text-indigo-200 font-semibold">
                Marks Scored: <strong className="text-white">{marks} / {maxMarks || '—'}</strong>
                {pct !== null && pct !== undefined ? ` (${pct}%)` : ''}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold border border-white/20 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              aria-label="Close report"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body (Typora Markdown + KaTeX) */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-1 bg-white">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">Loading detailed evaluation report...</div>
          ) : !content ? (
            <div className="py-12 text-center text-sm text-slate-500">Detailed report file is not available for this test yet.</div>
          ) : (
            lines.map(renderLine)
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </button>
          <span className="text-[11px] text-slate-400 font-medium">Dikki Institute • Typora Markdown View</span>
        </div>
      </div>
    </div>
  );
}
