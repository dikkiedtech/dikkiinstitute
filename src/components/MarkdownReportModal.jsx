import React, { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, ExternalLink, FileText, Printer, X } from 'lucide-react';
import MathText from './MathText.jsx';

// 2-Tab Typora-style Modal:
// - Tab 1: Student Evaluation Report (.md)
// - Tab 2: Question Paper + Answer Key & Marking Scheme (.md or .pdf)
export default function MarkdownReportModal({
  title,
  subject,
  date,
  marks,
  maxMarks,
  pct,
  content,
  loading,
  initialTab = 'report',
  answerKeyPath,
  answerKeyType,
  onClose,
}) {
  const [activeTab, setActiveTab] = useState(initialTab); // report | key
  const [keyMd, setKeyMd] = useState('');
  const [loadingKey, setLoadingKey] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab || 'report');
    setKeyMd('');
    if (answerKeyPath && answerKeyType === 'md') {
      setLoadingKey(true);
      fetch(answerKeyPath)
        .then((r) => (r.ok ? r.text() : ''))
        .then((txt) => setKeyMd(txt))
        .catch(() => setKeyMd(''))
        .finally(() => setLoadingKey(false));
    }
  }, [answerKeyPath, answerKeyType, initialTab]);

  const renderMarkdown = (rawText) => {
    const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    return lines.map((rawLine, idx) => {
      const line = rawLine.trim();
      if (!line) return <div key={idx} className="h-2" />;
      if (line === '---' || line === '***') {
        return <hr key={idx} className="border-slate-200 my-3" />;
      }
      if (line.startsWith('<svg') && line.includes('</svg>')) {
        return (
          <div
            key={idx}
            className="my-3 flex justify-center overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: line }}
          />
        );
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
    });
  };

  return (
    <div className="dikki-modal-overlay fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5">
      <div className="dikki-print-header">DIKKI Institute IITJEE NEET NDA CBSE Class 9 to 12</div>
      <div className="dikki-print-watermark">DIKKI INSTITUTE</div>
      <div className="dikki-print-footer">Shahabad Markanda +91-9466436046</div>
      <div className="dikki-modal-shell bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-900 text-white p-5 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20">
                <BookOpen className="w-3 h-3 text-indigo-300" /> DIKKI Institute IITJEE NEET NDA CBSE Class 9 to 12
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

        {/* 2-Tab Bar (Evaluation Report | Question Paper & Marking Scheme) */}
        <div className="no-print px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveTab('report')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
              activeTab === 'report'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" /> View Detailed Report
          </button>
          {answerKeyPath && (
            <button
              onClick={() => setActiveTab('key')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                activeTab === 'key'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> Question Paper &amp; Marking Scheme
            </button>
          )}
          {activeTab === 'key' && answerKeyPath && (
            <a
              href={answerKeyPath}
              target="_blank"
              rel="noreferrer"
              className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
            >
              Open Full File <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        {/* Body */}
        <div className="dikki-modal-body flex-1 overflow-y-auto bg-white">
          {activeTab === 'report' ? (
            <div className="p-5 sm:p-7 space-y-1">
              {loading ? (
                <div className="py-12 text-center text-sm text-slate-500">Loading detailed evaluation report...</div>
              ) : !content ? (
                <div className="py-12 text-center text-sm text-slate-500">Detailed report file is not available for this test yet.</div>
              ) : (
                renderMarkdown(content)
              )}
            </div>
          ) : answerKeyType === 'pdf' ? (
            <iframe
              title="Question Paper & Marking Scheme PDF"
              src={answerKeyPath}
              className="w-full h-[68vh] border-0"
            />
          ) : (
            <div className="p-5 sm:p-7 space-y-1">
              {loadingKey ? (
                <div className="py-12 text-center text-sm text-slate-500">Loading question paper &amp; marking scheme...</div>
              ) : !keyMd ? (
                <div className="py-12 text-center text-sm text-slate-500">Question paper &amp; marking scheme not available.</div>
              ) : (
                renderMarkdown(keyMd)
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="no-print px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </button>
          <span className="text-[11px] text-slate-600 font-semibold">Shahabad Markanda +91-9466436046</span>
        </div>
      </div>
    </div>
  );
}
