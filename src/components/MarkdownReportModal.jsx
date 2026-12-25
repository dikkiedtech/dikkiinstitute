import React, { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, ExternalLink, FileText, Printer, TrendingUp, X } from 'lucide-react';
import MathText from './MathText.jsx';

// 3-Tab Typora-style Modal:
// - Tab 1: Performance (Remarks, Strengths, Revise / Fix, Mapped Skills)
// - Tab 2: Student Evaluation Report (.md)
// - Tab 3: Question Paper + Answer Key & Marking Scheme (.md or .pdf)
export default function MarkdownReportModal({
  title,
  subject,
  date,
  marks,
  maxMarks,
  pct,
  remarks = '',
  strengths = [],
  improvements = [],
  mappedSkills = null,
  hasReport = true,
  extractedTextPath = '',
  content,
  loading,
  initialTab = 'report',
  answerKeyPath,
  answerKeyType,
  onClose,
}) {
  const [activeTab, setActiveTab] = useState(initialTab); // performance | report | key | extracted
  const hasPerf = Boolean(
    remarks ||
    (Array.isArray(strengths) && strengths.length > 0) ||
    (Array.isArray(improvements) && improvements.length > 0) ||
    (mappedSkills?.topSkills?.length > 0)
  );
  const [keyMd, setKeyMd] = useState('');
  const [loadingKey, setLoadingKey] = useState(false);
  const [extractedText, setExtractedText] = useState('');
  const [loadingExtracted, setLoadingExtracted] = useState(false);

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
    setExtractedText('');
    if (extractedTextPath) {
      setLoadingExtracted(true);
      fetch(extractedTextPath)
        .then((r) => (r.ok ? r.text() : ''))
        .then((txt) => setExtractedText(txt))
        .catch(() => setExtractedText(''))
        .finally(() => setLoadingExtracted(false));
    }
  }, [answerKeyPath, answerKeyType, extractedTextPath, initialTab]);

  const isPipeRow = (s) => s.startsWith('|') && s.endsWith('|') && s.length > 2;
  const isAlignRow = (s) =>
    isPipeRow(s) &&
    s
      .slice(1, -1)
      .split('|')
      .every((cell) => /^:?-{2,}:?$/.test(cell.trim()));
  const splitCells = (s) =>
    s
      .slice(1, -1)
      .split('|')
      .map((c) => c.trim());

  const formatExtractedTranscript = (raw) => {
    const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      // Promote "Question 1: ..." / "Q1: ..." / "Q. 1 ..." lines to clean Typora subheadings
      const qMatch = trimmed.match(/^(?:Question|Q\.?)\s*(\d+[a-z]?)\s*[:.)]\s*(.*)$/i);
      if (qMatch) {
        if (out.length > 0 && out[out.length - 1] !== '') out.push('');
        out.push(`### Question ${qMatch[1]}`);
        if (qMatch[2]) out.push(qMatch[2]);
        continue;
      }
      // Make [Diagram ...] placeholders clean italic notes
      if (/^\[(?:Diagram|Figure|Graph|Sketch|Cross|Table)[^\]]*\]$/i.test(trimmed)) {
        out.push(`*${trimmed}*`);
        continue;
      }
      out.push(rawLine);
    }
    return out.join('\n');
  };

  const renderMarkdown = (rawText) => {
    // Strip YAML frontmatter cleanly if present
    let cleaned = String(rawText || '').replace(/\r\n/g, '\n');
    if (cleaned.startsWith('---\n')) {
      const endFm = cleaned.indexOf('\n---', 4);
      if (endFm !== -1) cleaned = cleaned.slice(endFm + 4).replace(/^\n+/, '');
    }
    const lines = cleaned.split('\n');
    const nodes = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) {
        nodes.push(<div key={`sp-${i}`} className="h-1.5" />);
        continue;
      }

      // 1. Multi-line or single-line inline <svg>...</svg>
      if (line.startsWith('<svg')) {
        let svgBuf = lines[i];
        while (!svgBuf.includes('</svg>') && i + 1 < lines.length) {
          i++;
          svgBuf += '\n' + lines[i];
        }
        nodes.push(
          <div
            key={`svg-${i}`}
            className="my-3 flex justify-center overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: svgBuf }}
          />
        );
        continue;
      }

      // 2. Skip stray <style> blocks inside older markdown files
      if (/^<style\b/i.test(line)) {
        while (i < lines.length && !/<\/style>/i.test(lines[i])) i++;
        continue;
      }

      // 3. Markdown pipe tables (also tolerates blank lines between rows!)
      if (isPipeRow(line)) {
        const tableRows = [];
        let j = i;
        while (j < lines.length) {
          const cur = lines[j].trim();
          if (isPipeRow(cur)) {
            tableRows.push(cur);
            j++;
          } else if (!cur) {
            // peek ahead: continue table if next non-empty line is also a pipe row
            let k = j + 1;
            while (k < lines.length && !lines[k].trim()) k++;
            if (k < lines.length && isPipeRow(lines[k].trim())) {
              j = k;
            } else {
              break;
            }
          } else {
            break;
          }
        }
        if (tableRows.length >= 2) {
          const hasHeader = isAlignRow(tableRows[1]);
          const headers = hasHeader ? splitCells(tableRows[0]) : [];
          const aligns = hasHeader
            ? splitCells(tableRows[1]).map((c) =>
                c.startsWith(':') && c.endsWith(':')
                  ? 'text-center'
                  : c.endsWith(':')
                  ? 'text-right'
                  : 'text-left'
              )
            : [];
          const bodyRows = (hasHeader ? tableRows.slice(2) : tableRows).filter((r) => !isAlignRow(r));
          nodes.push(
            <div key={`tbl-${i}`} className="my-3 overflow-x-auto rounded-xl border border-slate-200 shadow-xs">
              <table className="w-full border-collapse text-xs sm:text-sm">
                {hasHeader && (
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200">
                      {headers.map((h, ci) => (
                        <th
                          key={ci}
                          className={`px-3 py-2 font-bold text-slate-800 border-r last:border-r-0 border-slate-200 ${aligns[ci] || 'text-left'}`}
                        >
                          <MathText text={h} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                )}
                <tbody>
                  {bodyRows.map((rowStr, ri) => (
                    <tr key={ri} className={ri % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                      {splitCells(rowStr).map((cell, ci) => (
                        <td
                          key={ci}
                          className={`px-3 py-2 text-slate-700 border-t border-r last:border-r-0 border-slate-200 align-top ${aligns[ci] || 'text-left'}`}
                        >
                          <MathText text={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
          i = j - 1;
          continue;
        }
      }

      if (line === '---' || line === '***') {
        nodes.push(<hr key={i} className="border-slate-200 my-3" />);
        continue;
      }
      if (line.startsWith('> ')) {
        nodes.push(
          <div key={i} className="my-1.5 pl-3.5 py-1.5 border-l-3 border-indigo-400 bg-indigo-50/50 rounded-r-lg text-sm text-slate-800 leading-relaxed">
            <MathText text={line.slice(2)} />
          </div>
        );
        continue;
      }
      if (line.startsWith('### ')) {
        nodes.push(
          <h3 key={i} className="text-base font-extrabold text-indigo-900 pt-3 pb-1 border-b border-indigo-100">
            <MathText text={line.slice(4)} />
          </h3>
        );
        continue;
      }
      if (line.startsWith('## ')) {
        nodes.push(
          <h2 key={i} className="text-lg font-extrabold text-slate-900 pt-3 pb-1 border-b border-slate-200">
            <MathText text={line.slice(3)} />
          </h2>
        );
        continue;
      }
      if (line.startsWith('# ')) {
        nodes.push(
          <h1 key={i} className="text-xl font-extrabold text-slate-900 pt-2 pb-1">
            <MathText text={line.slice(2)} />
          </h1>
        );
        continue;
      }
      if (/^\*\*Question\s+\d+[:.]?\*\*$/i.test(line) || /^Question\s+\d+[:.]?$/i.test(line)) {
        nodes.push(
          <div key={i} className="mt-4 pt-2 border-t border-slate-100 text-sm font-extrabold text-indigo-800">
            <MathText text={line} />
          </div>
        );
        continue;
      }
      if (/^[-*]\s+/.test(line)) {
        nodes.push(
          <div key={i} className="flex items-start gap-2 pl-2 text-sm text-slate-700 leading-relaxed">
            <span className="text-indigo-500 font-bold mt-0.5">•</span>
            <div className="min-w-0 flex-1">
              <MathText text={line.replace(/^[-*]\s+/, '')} />
            </div>
          </div>
        );
        continue;
      }
      if (/^\*\*Marks Awarded:\*\*/i.test(line)) {
        nodes.push(
          <div key={i} className="inline-flex items-center px-2.5 py-1 my-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
            <MathText text={line} />
          </div>
        );
        continue;
      }
      if (/^\*\*(Feedback|Mistake|Improvement|Strengths|Weakness|Remarks?):\*\*/i.test(line)) {
        nodes.push(
          <p key={i} className="text-sm text-slate-800 bg-slate-50 border border-slate-100 rounded-xl px-3.5 py-2 leading-relaxed my-1">
            <MathText text={line} />
          </p>
        );
        continue;
      }
      nodes.push(
        <p key={i} className="text-sm text-slate-800 leading-relaxed">
          <MathText text={line} />
        </p>
      );
    }
    return nodes;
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

        {/* 3-Tab Bar (Performance | Evaluation Report | Question Paper & Marking Scheme) */}
        <div className="no-print px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2">
          {hasPerf && (
            <button
              onClick={() => setActiveTab('performance')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                activeTab === 'performance'
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" /> Performance
            </button>
          )}
          {hasReport && (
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
          )}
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
          {extractedTextPath && (
            <button
              onClick={() => setActiveTab('extracted')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                activeTab === 'extracted'
                  ? 'bg-teal-600 text-white border-teal-600'
                  : 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100'
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> My Written Answers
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
          {activeTab === 'extracted' ? (
            <div className="p-5 sm:p-7 space-y-2">
              {loadingExtracted ? (
                <div className="py-12 text-center text-sm text-slate-500">Loading your extracted written answers...</div>
              ) : !extractedText ? (
                <div className="py-12 text-center text-sm text-slate-500">Extracted answer text file is not available for this test.</div>
              ) : (
                <>
                  <div className="rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2 text-xs text-teal-900 font-semibold">
                    Extracted transcript of what you wrote on your answer sheet (rendered in Typora Markdown + KaTeX):
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 space-y-1">
                    {renderMarkdown(formatExtractedTranscript(extractedText))}
                  </div>
                </>
              )}
            </div>
          ) : activeTab === 'performance' ? (
            <div className="p-5 sm:p-7 space-y-4">
              {remarks && (
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Overall Performance Summary</div>
                  <p className="text-sm text-slate-800 leading-relaxed"><MathText text={remarks} /></p>
                </div>
              )}
              {Array.isArray(strengths) && strengths.length > 0 && (
                <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-800">Strengths</div>
                  <ul className="space-y-1.5 text-sm text-emerald-900 list-disc pl-5 leading-relaxed">
                    {strengths.map((item, i) => (
                      <li key={i}><MathText text={item} /></li>
                    ))}
                  </ul>
                </div>
              )}
              {Array.isArray(improvements) && improvements.length > 0 && (
                <div className="rounded-2xl bg-rose-50/70 border border-rose-200 p-4 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-rose-800">Revise / Fix</div>
                  <ul className="space-y-1.5 text-sm text-rose-900 list-disc pl-5 leading-relaxed">
                    {improvements.map((item, i) => (
                      <li key={i}><MathText text={item} /></li>
                    ))}
                  </ul>
                </div>
              )}
              {mappedSkills?.topSkills?.length > 0 && (
                <div className="rounded-2xl bg-indigo-50/60 border border-indigo-200 p-4 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                    Skills Mapped ({mappedSkills.questionCount} Questions)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {mappedSkills.topSkills.map((sk) => (
                      <span
                        key={sk.skill}
                        className="px-3 py-1 rounded-full text-xs font-semibold bg-white text-indigo-700 border border-indigo-200"
                      >
                        {sk.skill} ({sk.count})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'report' ? (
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
