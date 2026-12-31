import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  Flag,
  Lightbulb,
  Moon,
  Printer,
  Sigma,
  Sun,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import MathText from './MathText.jsx';

const READER_PREFS_KEY = 'dikki_reader_prefs_v1';
const DOUBTS_PREFIX = 'dikki_doubts_v1::';

const readJsonLS = (k, fallback) => {
  try {
    const raw = localStorage.getItem(k);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeJsonLS = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch {}
};

const CALLOUT_STYLES = {
  FORMULA: {
    label: 'Formula Vault',
    Icon: Sigma,
    box: 'border-indigo-300 bg-indigo-50/80 text-indigo-950',
    head: 'text-indigo-800',
    darkBox: 'border-indigo-700/70 bg-indigo-950/60 text-indigo-100',
    darkHead: 'text-indigo-300',
  },
  TRAP: {
    label: 'Exam Trap Alert',
    Icon: AlertTriangle,
    box: 'border-amber-300 bg-amber-50/85 text-amber-950',
    head: 'text-amber-800',
    darkBox: 'border-amber-700/70 bg-amber-950/50 text-amber-100',
    darkHead: 'text-amber-300',
  },
  EXAMPLE: {
    label: 'Worked Example',
    Icon: Lightbulb,
    box: 'border-emerald-300 bg-emerald-50/80 text-emerald-950',
    head: 'text-emerald-800',
    darkBox: 'border-emerald-700/70 bg-emerald-950/50 text-emerald-100',
    darkHead: 'text-emerald-300',
  },
  SHORTCUT: {
    label: '1-Line Memory Hook',
    Icon: Zap,
    box: 'border-violet-300 bg-violet-50/80 text-violet-950',
    head: 'text-violet-800',
    darkBox: 'border-violet-700/70 bg-violet-950/55 text-violet-100',
    darkHead: 'text-violet-300',
  },
};

const slugHeading = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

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
  const [activeJumpQ, setActiveJumpQ] = useState('');
  const [readerPrefs, setReaderPrefs] = useState(() => readJsonLS(READER_PREFS_KEY, { size: 'sm', theme: 'light' }));
  const doubtStorageKey = `${DOUBTS_PREFIX}${String(title || 'doc').trim().toLowerCase()}`;
  const [flaggedDoubts, setFlaggedDoubts] = useState(() => readJsonLS(doubtStorageKey, {}));
  const [onlyDoubts, setOnlyDoubts] = useState(false);
  const [revealedAns, setRevealedAns] = useState({});
  const scrollBodyRef = useRef(null);

  useEffect(() => {
    setFlaggedDoubts(readJsonLS(doubtStorageKey, {}));
    setOnlyDoubts(false);
    setRevealedAns({});
  }, [doubtStorageKey]);

  const updateReaderPref = (patch) => {
    setReaderPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeJsonLS(READER_PREFS_KEY, next);
      return next;
    });
  };

  const toggleDoubt = (qKey) => {
    const k = String(qKey);
    setFlaggedDoubts((prev) => {
      const next = { ...prev };
      if (next[k]) delete next[k];
      else next[k] = true;
      writeJsonLS(doubtStorageKey, next);
      return next;
    });
  };

  const toggleReveal = (ansKey) => {
    setRevealedAns((prev) => ({ ...prev, [ansKey]: !prev[ansKey] }));
  };

  const doubtCount = Object.keys(flaggedDoubts).length;
  const isDark = readerPrefs.theme === 'dark';
  const isWarm = readerPrefs.theme === 'warm';
  const surfaceCls = isDark
    ? 'bg-slate-950 text-slate-100'
    : isWarm
      ? 'bg-[#fbf6ec] text-stone-900'
      : 'bg-white text-slate-900';
  const bodyTextCls = readerPrefs.size === 'lg' ? 'text-[16px]' : readerPrefs.size === 'base' ? 'text-[15px]' : 'text-sm';
  const headingTextCls = isDark ? 'text-slate-100 border-slate-700' : 'text-slate-900 border-slate-200';
  const subTextCls = isDark ? 'text-slate-200' : 'text-slate-800';

  const jumpToQuestion = (qNum) => {
    setActiveJumpQ(String(qNum));
    const el = document.getElementById(`report-q-${qNum}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const jumpToTop = () => {
    setActiveJumpQ('');
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const jumpToSummary = () => {
    setActiveJumpQ('summary');
    const el = document.getElementById('report-summary-card');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.touchAction = prevTouchAction;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    setActiveTab(initialTab || 'report');
    setActiveJumpQ('');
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

  const parseQuestionSections = (raw, preferSolutions = false) => {
    let text = String(raw || '').replace(/\r\n/g, '\n');
    let summary = '';

    // For Evaluation Reports: cleanly separate trailing FINAL TALLY & SUMMARY / Overall Remarks
    // so it renders in its own summary card instead of getting stuffed inside Question 39!
    if (!preferSolutions) {
      const sumIdx = text.search(/\n\s*(?:#{1,4}\s*)?\*{0,2}(?:FINAL\s*TALLY|Marks\s*Tally\s*for\s*Spreadsheet|Overall\s*Grade\s*:|---\s*FINAL\s*SCORE|Final\s*Score\s*:|Key\s*Weak\s*Concepts\s*:|Key\s*Strengths\s*:|Areas\s*for\s*Improvement\s*:|Overall\s*Remarks\s*:)/i);
      if (sumIdx !== -1) {
        summary = text.slice(sumIdx).trim();
        text = text.slice(0, sumIdx);
      }
    }

    // For combined Question Paper + Marking Scheme markdown files, jump straight to the Answer Key / Marking Scheme section
    if (preferSolutions) {
      const splitMatch = text.search(/^#{1,4}\s*[\*_\s]*(?:answer\s*key|marking\s*scheme|detailed\s*solutions|solutions\s*&|step[- ]wise\s*marking)/im);
      if (splitMatch !== -1) text = text.slice(splitMatch);
    }

    const lines = text.split('\n');
    const intro = [];
    const map = new Map();
    const order = [];
    const tableFallback = new Map();
    let currentNum = null;
    let maxSeenNum = 0;
    let buf = [];

    // Strip ONLY dangling unmatched ** markers at the start of a trimmed question rest
    const cleanRest = (s) => {
      let out = String(s || '').trim();
      const stars = (out.match(/\*\*/g) || []).length;
      if (stars % 2 === 1 && out.endsWith('**')) out = out.slice(0, -2).trim();
      if (stars % 2 === 1 && out.startsWith('**')) out = out.slice(2).trim();
      // Remove stray inline backticks around mark tags like `[+1.0]` / `2 Marks`
      out = out.replace(/`(\[?[+\-\d.]+\s*M?(?:arks?)?\]?)`/gi, '$1');
      return out.replace(/^[:—–-]\s*/, '').trim();
    };

    const setEntry = (qNum, body) => {
      let cleanBody = String(body || '')
        .replace(/&amp;/g, '&')
        .replace(/`(\[?[+\-\d.]+\s*M?(?:arks?)?\]?)`/gi, '$1')
        .trim();
      if (!cleanBody) return;
      if (!map.has(qNum)) order.push(qNum);
      map.set(qNum, map.has(qNum) ? `${map.get(qNum)}\n\n${cleanBody}` : cleanBody);
    };

    const flush = () => {
      if (currentNum !== null) {
        setEntry(currentNum, buf.join('\n'));
      }
      buf = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();

      // Skip markdown section headers & horizontal rules once inside solutions
      if (preferSolutions && (/^#{1,4}\s*[\*_\s]*section\b/i.test(trimmed) || /^-{3,}$/.test(trimmed))) {
        flush();
        currentNum = null;
        continue;
      }
      if (preferSolutions && /^Deduction\s*\/\s*Partial\s*Credit/i.test(trimmed.replace(/\*/g, ''))) {
        flush();
        currentNum = null;
        continue;
      }

      // Parse horizontal MCQ answer key tables (| Q1 | Q2 | ... | Q20 |)
      if (preferSolutions && isPipeRow(trimmed) && i + 2 < lines.length && isAlignRow(lines[i + 1].trim()) && isPipeRow(lines[i + 2].trim())) {
        const heads = splitCells(trimmed);
        const vals = splitCells(lines[i + 2].trim());
        const qHeads = heads.map((h) => h.replace(/\*/g, '').trim().match(/^Q\.?\s*(\d+)$/i));
        if (qHeads.filter(Boolean).length >= 2) {
          flush();
          currentNum = null;
          qHeads.forEach((qh, idx) => {
            if (qh && vals[idx]) {
              tableFallback.set(String(Number(qh[1])), `**Correct Answer:** ${vals[idx].trim()}`);
            }
          });
          i += 2;
          continue;
        }
      }

      // Parse vertical MCQ answer key tables (supports BOTH 1-pair AND paired 2-column tables!)
      // e.g. | **1** | **(c)** | H₂ gas | **11** | **(d)** | Pollen grains |
      if (preferSolutions && isPipeRow(trimmed) && !isAlignRow(trimmed)) {
        const cells = splitCells(trimmed);
        if (cells.length === 6) {
          const leftQ = (cells[0] || '').replace(/\*/g, '').trim().match(/^(?:Q\.?\s*)?(\d+)$/i);
          const rightQ = (cells[3] || '').replace(/\*/g, '').trim().match(/^(?:Q\.?\s*)?(\d+)$/i);
          if (leftQ && rightQ) {
            tableFallback.set(String(Number(leftQ[1])), `**${cells[1]}** — ${cells[2]}`.replace(/—\s*$/, '').trim());
            tableFallback.set(String(Number(rightQ[1])), `**${cells[4]}** — ${cells[5]}`.replace(/—\s*$/, '').trim());
            continue;
          }
        }
        if (cells.length >= 2 && cells.length <= 4) {
          const qCell = (cells[0] || '').replace(/\*/g, '').trim().match(/^(?:Q\.?\s*)?(\d+)$/i);
          if (qCell && !/^(?:ans|answer|key|correct)/i.test(cells[1])) {
            const rest = cells.slice(1).filter(Boolean).join(' — ');
            if (rest) {
              tableFallback.set(String(Number(qCell[1])), `**Correct Answer:** ${rest}`);
              continue;
            }
          }
        }
      }

      // Match explicit Q<N> / Question <N> headers
      const plain = trimmed.replace(/^[-*•]\s+/, '').replace(/^#{1,4}\s*/, '').replace(/^\*{1,2}/, '').trim();
      const qMatch = plain.match(/^(?:Question|Q\.?)\s*(\d+)\s*(?:\*{0,2})\s*(?:[:.)—–-]|\*{1,2}|$)\s*(.*)$/i);
      // In solutions mode, bare numbered items ("**21.** ...") ONLY match if strictly > maxSeenNum
      // so numbered sub-lists ("1. ...", "2. ...") inside Q21-Q39 NEVER hijack Question 1/2/3!
      let bareNumMatch = null;
      if (preferSolutions && !qMatch) {
        const bm = plain.match(/^(\d{1,3})\s*(?:\.|\)|:)\s*\*{0,2}\s*(.+)$/);
        if (bm && Number(bm[1]) > maxSeenNum && Number(bm[1]) <= 120) {
          bareNumMatch = bm;
        }
      }
      const m = qMatch || bareNumMatch;
      if (m) {
        const n = Number(m[1]);
        // Also guard explicit Q<N> inside solutions against accidental duplicate backwards jumps inside prose
        if (preferSolutions && currentNum !== null && n < Number(currentNum) && !/^[-*•]?\s*(?:#{1,4}\s*)?\*{0,2}(?:Question|Q\.?)\s*\d+/i.test(trimmed)) {
          buf.push(rawLine);
          continue;
        }
        const qNum = String(n);
        if (n > maxSeenNum) maxSeenNum = n;
        flush();
        currentNum = qNum;
        // For bullet-style "- **Q8. (b) Mitochondria:** explanation...", keep the bold answer cleanly
        let rest = qMatch ? trimmed.replace(/^[-*•]\s+/, '').replace(/^#{1,4}\s*/, '').replace(/^\*{0,2}(?:Question|Q\.?)\s*\d+\s*[.):—–-]?\s*/i, '') : m[2];
        rest = cleanRest(rest);
        if (rest) buf.push(rest);
        continue;
      }

      if (currentNum === null) {
        intro.push(rawLine);
      } else {
        buf.push(rawLine);
      }
    }
    flush();

    // Fill any question that only had a table entry (no detailed explanation line)
    for (const [qNum, val] of tableFallback.entries()) {
      if (!map.has(qNum)) {
        map.set(qNum, val);
        order.push(qNum);
      }
    }

    return { intro: intro.join('\n').trim(), summary, map, order };
  };

  // Extract actual Question Paper stems (before the Answer Key / Marking Scheme split)
  const parseQuestionPaperSections = (rawMd) => {
    const map = new Map();
    if (!rawMd) return map;
    let text = String(rawMd).replace(/\r\n/g, '\n');
    const splitMatch = text.search(/^#{1,4}\s*[\*_\s]*(?:answer\s*key|marking\s*scheme|detailed\s*solutions|solutions\s*&|step[- ]wise\s*marking)/im);
    if (splitMatch !== -1) text = text.slice(0, splitMatch);

    const lines = text.split('\n');
    let currentNum = null;
    let buf = [];
    const flush = () => {
      if (currentNum !== null) {
        const body = buf.join('\n').trim();
        if (body) {
          map.set(currentNum, map.has(currentNum) ? `${map.get(currentNum)}\n\n${body}` : body);
        }
      }
      buf = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const trimmed = raw.trim();
      if (!trimmed) {
        if (currentNum !== null && buf.length > 0) buf.push('');
        continue;
      }
      if (/^#{1,4}\s*[\*_\s]*(?:section|general\s*instructions|blueprint|chapter[- ]wise|exclusion\s*audit)/i.test(trimmed) || /^-{3,}$/.test(trimmed)) {
        flush();
        currentNum = null;
        continue;
      }
      // Match "**Q1.** ...", "Q1: ...", "Question 1.", "**1.** ...", "1. ..."
      const plain = trimmed.replace(/^#{1,4}\s*/, '').replace(/^\*{1,2}/, '').trim();
      const qm = plain.match(/^(?:(?:Question|Q\.?)\s*(\d+)|(\d+)\s*[.)])\s*(?:\*{0,2})\s*(?:[:.)—–-]|\*{1,2}|$)\s*(.*)$/i);
      if (qm) {
        const n = Number(qm[1] || qm[2]);
        // Only treat realistic sequential question numbers (1..60) and ignore tiny inline list items like "(a)"
        const isExplicitQ = Boolean(qm[1]);
        const looksLikeQuestion = isExplicitQ || trimmed.startsWith('**') || /^\d+[.)]\s+[A-Z"“‘'(]/.test(trimmed);
        if (n >= 1 && n <= 60 && looksLikeQuestion) {
          // Ignore blueprint/instruction bullets before Section A unless explicit Q<N>
          if (currentNum !== null && !isExplicitQ && Number(currentNum) >= n && n <= 5 && buf.join(' ').length < 220) {
            buf.push(raw);
            continue;
          }
          flush();
          currentNum = String(n);
          let rest = String(qm[3] || '').replace(/^\*{1,2}/, '').replace(/^[:—–-]\s*/, '').trim();
          const stars = (rest.match(/\*\*/g) || []).length;
          if (stars % 2 === 1 && rest.endsWith('**')) rest = rest.slice(0, -2).trim();
          if (rest) buf.push(rest);
          continue;
        }
      }
      if (currentNum !== null) {
        buf.push(raw);
      }
    }
    flush();
    return map;
  };

  const getScoreBadge = (evalBody) => {
    const m = String(evalBody || '').match(/Marks\s*Awarded\*{0,2}\s*:\s*\*{0,2}\s*([\d.]+)\s*\/\s*([\d.]+)/i);
    if (!m) return null;
    const got = Number(m[1]);
    const max = Number(m[2]);
    let cls = 'bg-slate-100 text-slate-700 border-slate-200';
    if (Number.isFinite(got) && Number.isFinite(max) && max > 0) {
      if (got >= max) cls = 'bg-emerald-100 text-emerald-800 border-emerald-200';
      else if (got > 0) cls = 'bg-amber-100 text-amber-800 border-amber-200';
      else cls = 'bg-rose-100 text-rose-800 border-rose-200';
    }
    return { label: `${m[1]} / ${m[2]}`, cls };
  };

  const formatExtractedTranscript = (raw) => {
    // Collapse multi-line single-$ LaTeX blocks (like $\left.\begin{aligned}\n...\n\end{aligned}\right\}$)
    // so the line-by-line renderer parses them cleanly with KaTeX!
    const collapsed = String(raw || '')
      .replace(/\r\n/g, '\n')
      .replace(/\$([^$]*\n[^$]*)\$/g, (_, inner) => `$$${inner.replace(/\n+/g, ' ').trim()}$$`);
    const lines = collapsed.split('\n');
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

      // 0. Tap-to-Reveal Solution Block (<!-- ANS_START --> ... <!-- ANS_END -->)
      if (line === '<!-- ANS_START -->') {
        const ansLines = [];
        let j = i + 1;
        while (j < lines.length && lines[j].trim() !== '<!-- ANS_END -->') {
          ansLines.push(lines[j]);
          j++;
        }
        const ansKey = `ans-${i}`;
        const isOpen = Boolean(revealedAns[ansKey]);
        const innerMd = ansLines.join('\n').trim();
        nodes.push(
          <div key={ansKey} className="my-2">
            <button
              type="button"
              onClick={() => toggleReveal(ansKey)}
              className={`no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                isOpen
                  ? isDark
                    ? 'bg-slate-800 border-slate-600 text-slate-200'
                    : 'bg-slate-100 border-slate-300 text-slate-700'
                  : 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700'
              }`}
            >
              {isOpen ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {isOpen ? 'Hide Answer' : 'Reveal Answer'}
            </button>
            <div
              className={`${isOpen ? 'block' : 'hidden'} print:block mt-1.5 pl-3.5 pr-3 py-2 border-l-3 rounded-r-xl ${
                isDark
                  ? 'border-indigo-400 bg-slate-900/90 text-slate-100'
                  : isWarm
                    ? 'border-indigo-500 bg-[#f5efe2] text-stone-900'
                    : 'border-indigo-400 bg-indigo-50/50 text-slate-800'
              }`}
            >
              {renderMarkdown(innerMd)}
            </div>
          </div>
        );
        i = j;
        continue;
      }
      if (line === '<!-- ANS_END -->') continue;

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
            className="my-3 flex justify-center overflow-x-auto [&>svg]:max-w-[420px] [&>svg]:max-h-[240px] [&>svg]:w-full [&>svg]:h-auto"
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
      // 4. Standardized Callout Blockquotes: > [!FORMULA], > [!TRAP], > [!EXAMPLE], > [!SHORTCUT]
      const calloutMatch = line.match(/^>\s*\[!(FORMULA|TRAP|EXAMPLE|SHORTCUT)\]\s*(.*)$/i);
      if (calloutMatch) {
        const kind = calloutMatch[1].toUpperCase();
        const meta = CALLOUT_STYLES[kind];
        const Icon = meta.Icon;
        const bodyLines = [];
        if (calloutMatch[2].trim()) bodyLines.push(calloutMatch[2].trim());
        let j = i + 1;
        while (j < lines.length && lines[j].trim().startsWith('>')) {
          bodyLines.push(lines[j].trim().replace(/^>\s?/, ''));
          j++;
        }
        nodes.push(
          <div
            key={`co-${i}`}
            className={`my-2.5 rounded-xl border border-l-4 px-3.5 py-2.5 break-inside-avoid ${
              isDark ? meta.darkBox : meta.box
            }`}
          >
            <div className={`flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider mb-1 ${isDark ? meta.darkHead : meta.head}`}>
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{meta.label}</span>
            </div>
            <div className={`${bodyTextCls} leading-relaxed space-y-1`}>
              {bodyLines.map((bl, bi) =>
                bl ? (
                  <p key={bi}><MathText text={bl} /></p>
                ) : (
                  <div key={bi} className="h-1" />
                )
              )}
            </div>
          </div>
        );
        i = j - 1;
        continue;
      }
      if (line.startsWith('> ')) {
        nodes.push(
          <div
            key={i}
            className={`my-1.5 pl-3.5 py-1.5 border-l-3 rounded-r-lg ${bodyTextCls} leading-relaxed ${
              isDark
                ? 'border-indigo-400 bg-slate-900/70 text-slate-200'
                : 'border-indigo-400 bg-indigo-50/50 text-slate-800'
            }`}
          >
            <MathText text={line.slice(2)} />
          </div>
        );
        continue;
      }
      if (line.startsWith('### ')) {
        const hText = line.slice(4);
        nodes.push(
          <h3 key={i} id={`note-sec-${slugHeading(hText)}`} className={`scroll-mt-24 text-base font-extrabold pt-3 pb-1 border-b ${isDark ? 'text-indigo-300 border-slate-700' : 'text-indigo-900 border-indigo-100'}`}>
            <MathText text={hText} />
          </h3>
        );
        continue;
      }
      if (line.startsWith('## ')) {
        const hText = line.slice(3);
        nodes.push(
          <h2 key={i} id={`note-sec-${slugHeading(hText)}`} className={`scroll-mt-24 text-lg font-extrabold pt-3 pb-1 border-b ${headingTextCls}`}>
            <MathText text={hText} />
          </h2>
        );
        continue;
      }
      if (line.startsWith('# ')) {
        nodes.push(
          <h1 key={i} className={`text-xl font-extrabold pt-2 pb-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
            <MathText text={line.slice(2)} />
          </h1>
        );
        continue;
      }
      // Inline **Q<N>.** question row with Flag Doubt toggle
      const inlineQm = line.match(/^\*\*Q(\d+)\.\*\*\s*(.*)$/);
      if (inlineQm) {
        const qNum = inlineQm[1];
        const isFlagged = Boolean(flaggedDoubts[qNum]);
        nodes.push(
          <div key={i} id={`report-q-${qNum}`} className="scroll-mt-24 mt-3.5 pt-2 border-t border-slate-200/70 flex items-start justify-between gap-2">
            <div className={`${bodyTextCls} ${subTextCls} leading-relaxed flex-1 min-w-0`}>
              <MathText text={line} />
            </div>
            <button
              type="button"
              onClick={() => toggleDoubt(qNum)}
              title={isFlagged ? 'Remove doubt flag' : 'Flag as doubt'}
              className={`no-print shrink-0 p-1.5 rounded-lg border transition cursor-pointer ${
                isFlagged
                  ? 'bg-amber-100 border-amber-400 text-amber-700'
                  : isDark
                    ? 'bg-slate-900 border-slate-700 text-slate-400 hover:text-amber-300'
                    : 'bg-white border-slate-200 text-slate-400 hover:text-amber-600'
              }`}
              aria-label={`Flag Q${qNum} as doubt`}
            >
              <Flag className={`w-3.5 h-3.5 ${isFlagged ? 'fill-current' : ''}`} />
            </button>
          </div>
        );
        continue;
      }
      if (/^\*\*Question\s+\d+[:.]?\*\*$/i.test(line) || /^Question\s+\d+[:.]?$/i.test(line)) {
        const qm = line.match(/Question\s+(\d+)/i);
        const qAnchor = qm ? `report-q-${qm[1]}` : undefined;
        nodes.push(
          <div key={i} id={qAnchor} className="scroll-mt-20 mt-4 pt-2 border-t border-slate-100 text-sm font-extrabold text-indigo-800">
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
        <p key={i} className={`${bodyTextCls} ${subTextCls} leading-relaxed`}>
          <MathText text={line} />
        </p>
      );
    }
    return nodes;
  };

  return (
    <div
      className="dikki-modal-overlay fixed inset-0 z-[100] bg-white w-screen h-[100dvh] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="dikki-print-header">DIKKI Institute IITJEE NEET NDA CBSE Class 9 to 12</div>
      <div className="dikki-print-watermark">DIKKI INSTITUTE</div>
      <div className="dikki-print-footer">Shahabad Markanda +91-9466436046</div>
      <div className="dikki-modal-shell bg-white w-full h-full flex flex-col overflow-hidden">
        {/* Sticky Full-Page Header */}
        <div className="no-print bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-900 text-white px-3 py-3 sm:px-6 sm:py-4 flex items-center justify-between gap-2.5 shrink-0 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-2 sm:px-3.5 sm:py-2 rounded-xl bg-white/15 hover:bg-white/25 active:bg-white/30 text-white text-xs font-bold border border-white/20 cursor-pointer shrink-0"
              aria-label="Back to Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Back</span>
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                {subject && <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/30 text-emerald-100">{subject}</span>}
                {date && <span className="text-slate-300">{date}</span>}
                {(marks !== null && marks !== undefined) && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/35 border border-indigo-300/30 text-white">
                    {marks}/{maxMarks || '—'}{pct !== null && pct !== undefined ? ` (${pct}%)` : ''}
                  </span>
                )}
              </div>
              <h2 className="text-sm sm:text-lg font-extrabold leading-tight truncate mt-0.5">{title}</h2>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold border border-white/20 cursor-pointer"
              aria-label="Print report"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="hidden sm:inline-flex p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              aria-label="Close report"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Single-Line Swipeable Tab Bar */}
        <div className="no-print px-3 sm:px-6 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-2 overflow-x-auto whitespace-nowrap shrink-0">
          {hasPerf && (
            <button
              type="button"
              onClick={() => setActiveTab('performance')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer shrink-0 ${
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
              type="button"
              onClick={() => setActiveTab('report')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer shrink-0 ${
                activeTab === 'report'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" /> Detailed Report
            </button>
          )}
          {answerKeyPath && (
            <button
              type="button"
              onClick={() => setActiveTab('key')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer shrink-0 ${
                activeTab === 'key'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> Question Paper &amp; Key
            </button>
          )}
          {extractedTextPath && (
            <button
              type="button"
              onClick={() => setActiveTab('extracted')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer shrink-0 ${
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
              className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-indigo-600 hover:underline shrink-0"
            >
              Open File <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        {/* Full-Page Scrollable Body */}
        <div ref={scrollBodyRef} className={`dikki-modal-body flex-1 overflow-y-auto overscroll-contain touch-pan-y transition-colors ${surfaceCls}`}>
          {/* Slim Comfort Reader Toolbar (A-/A+, Light/Warm/Dark, Flagged Doubts) */}
          {(activeTab === 'report' || activeTab === 'key') && (
            <div className={`no-print px-3 sm:px-6 py-1.5 border-b flex items-center justify-between gap-2 overflow-x-auto whitespace-nowrap ${
              isDark ? 'bg-slate-900 border-slate-800 text-slate-300' : isWarm ? 'bg-[#f4ecdc] border-[#e2d6be] text-stone-700' : 'bg-slate-50/90 border-slate-200 text-slate-600'
            }`}>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => updateReaderPref({ size: readerPrefs.size === 'lg' ? 'base' : 'sm' })}
                  className="px-2 py-0.5 rounded-md text-[11px] font-bold border border-current/20 hover:bg-black/5 cursor-pointer"
                  aria-label="Decrease font size"
                >
                  A-
                </button>
                <button
                  type="button"
                  onClick={() => updateReaderPref({ size: readerPrefs.size === 'sm' ? 'base' : 'lg' })}
                  className="px-2 py-0.5 rounded-md text-[11px] font-bold border border-current/20 hover:bg-black/5 cursor-pointer"
                  aria-label="Increase font size"
                >
                  A+
                </button>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => updateReaderPref({ theme: 'light' })}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${readerPrefs.theme === 'light' ? 'bg-white text-slate-900 border-slate-400' : 'border-current/20'}`}
                >
                  <Sun className="w-3 h-3" /> Light
                </button>
                <button
                  type="button"
                  onClick={() => updateReaderPref({ theme: 'warm' })}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${readerPrefs.theme === 'warm' ? 'bg-[#fbf6ec] text-stone-900 border-amber-500' : 'border-current/20'}`}
                >
                  Warm
                </button>
                <button
                  type="button"
                  onClick={() => updateReaderPref({ theme: 'dark' })}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer ${readerPrefs.theme === 'dark' ? 'bg-slate-800 text-white border-slate-500' : 'border-current/20'}`}
                >
                  <Moon className="w-3 h-3" /> Dark
                </button>
              </div>
              {doubtCount > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyDoubts((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border cursor-pointer shrink-0 ${
                    onlyDoubts
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-amber-50 text-amber-800 border-amber-300'
                  }`}
                >
                  <Flag className="w-3 h-3 fill-current" /> Doubts ({doubtCount})
                </button>
              )}
            </div>
          )}
          {activeTab === 'extracted' ? (
            <div className="max-w-5xl mx-auto p-3 sm:p-6 lg:p-8 space-y-2">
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
            <div className="max-w-5xl mx-auto p-3 sm:p-6 lg:p-8 space-y-4">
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
            <div className="max-w-5xl mx-auto p-3 sm:p-6 lg:p-8 space-y-3">
              {loading ? (
                <div className="py-12 text-center text-sm text-slate-500">Loading detailed evaluation report...</div>
              ) : !content ? (
                <div className="py-12 text-center text-sm text-slate-500">Detailed report file is not available for this test yet.</div>
              ) : (() => {
                const evalParsed = parseQuestionSections(content, false);
                const stuParsed = extractedText ? parseQuestionSections(extractedText, false) : { map: new Map() };
                const keyParsed = (keyMd && answerKeyType === 'md') ? parseQuestionSections(keyMd, true) : { map: new Map() };
                const qPaperMap = (keyMd && answerKeyType === 'md') ? parseQuestionPaperSections(keyMd) : new Map();
                const useUnified = evalParsed.order.length >= 2 && (stuParsed.map.size > 0 || keyParsed.map.size > 0 || qPaperMap.size > 0 || answerKeyPath);
                const getPillCls = (evalBody, qNum) => {
                  const isAct = activeJumpQ === String(qNum);
                  const base = 'px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer shrink-0 ';
                  if (isAct) return base + 'bg-slate-900 text-white border-slate-900 shadow-xs';
                  const m = String(evalBody || '').match(/Marks\s*Awarded\*{0,2}\s*:\s*\*{0,2}\s*([\d.]+)\s*\/\s*([\d.]+)/i);
                  if (m) {
                    const got = Number(m[1]);
                    const max = Number(m[2]);
                    if (Number.isFinite(got) && Number.isFinite(max) && max > 0) {
                      if (got >= max) return base + 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100';
                      if (got > 0) return base + 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100';
                      return base + 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100';
                    }
                  }
                  return base + 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100';
                };
                const jumpBar = evalParsed.order.length >= 2 ? (
                  <div className="no-print sticky top-0 z-20 -mx-3 sm:-mx-6 lg:-mx-8 px-3 sm:px-6 lg:px-8 py-2 bg-white/95 backdrop-blur border-b border-slate-200 shadow-2xs flex items-center gap-1.5 overflow-x-auto whitespace-nowrap">
                    <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 mr-1 shrink-0">Jump:</span>
                    {evalParsed.order.map((qNum) => (
                      <button
                        key={`jmp-${qNum}`}
                        type="button"
                        onClick={() => jumpToQuestion(qNum)}
                        className={getPillCls(evalParsed.map.get(qNum), qNum)}
                        title={`Jump to Question ${qNum}`}
                      >
                        Q{qNum}
                      </button>
                    ))}
                    {evalParsed.summary && (
                      <button
                        type="button"
                        onClick={jumpToSummary}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer shrink-0 ${
                          activeJumpQ === 'summary'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                        }`}
                      >
                        Summary
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={jumpToTop}
                      className="ml-auto px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 cursor-pointer shrink-0"
                    >
                      ↑ Top
                    </button>
                  </div>
                ) : null;
                if (!useUnified) {
                  // Auto-generate sticky section jump strip for Notes/Worksheets when headings exist
                  const secHeadings = String(content || '')
                    .replace(/\r\n/g, '\n')
                    .split('\n')
                    .map((l) => l.trim().match(/^##\s+(.+)$/))
                    .filter(Boolean)
                    .map((m) => m[1].replace(/\*+/g, '').trim())
                    .filter((h) => h.length > 0 && h.length <= 42)
                    .slice(0, 8);
                  const noteJumpBar = secHeadings.length >= 2 ? (
                    <div className={`no-print sticky top-0 z-20 -mx-3 sm:-mx-6 lg:-mx-8 px-3 sm:px-6 lg:px-8 py-2 backdrop-blur border-b flex items-center gap-1.5 overflow-x-auto whitespace-nowrap ${
                      isDark ? 'bg-slate-900/95 border-slate-800' : isWarm ? 'bg-[#fbf6ec]/95 border-[#e2d6be]' : 'bg-white/95 border-slate-200'
                    }`}>
                      <span className="text-[10.5px] font-extrabold uppercase tracking-wider opacity-60 mr-1 shrink-0">Jump:</span>
                      {secHeadings.map((h) => (
                        <button
                          key={`nh-${h}`}
                          type="button"
                          onClick={() => {
                            const el = document.getElementById(`note-sec-${slugHeading(h)}`);
                            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer shrink-0 ${
                            isDark ? 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700' : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {h.length > 18 ? `${h.slice(0, 17)}…` : h}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={jumpToTop}
                        className={`ml-auto px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer shrink-0 ${
                          isDark ? 'bg-slate-800 text-slate-200 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        Top
                      </button>
                    </div>
                  ) : null;
                  return (
                    <div className="space-y-2">
                      {jumpBar || noteJumpBar}
                      <div className="space-y-1">{renderMarkdown(content)}</div>
                    </div>
                  );
                }
                return (
                  <div className="space-y-4">
                    {jumpBar}
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-700">
                      <span className="text-slate-900 font-bold">Unified Question View:</span>
                      {qPaperMap.size > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900">1. Question</span>
                      )}
                      <span className="px-2 py-0.5 rounded-full bg-white border border-slate-300 text-slate-700">{qPaperMap.size > 0 ? '2.' : '1.'} Feedback &amp; Evaluation</span>
                      <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800">{qPaperMap.size > 0 ? '3.' : '2.'} What You Wrote</span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800">{qPaperMap.size > 0 ? '4.' : '3.'} Correct Answer &amp; Marking Scheme</span>
                    </div>
                    {evalParsed.intro && (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1 text-xs sm:text-sm">
                        {renderMarkdown(evalParsed.intro)}
                      </div>
                    )}
                    {evalParsed.order
                      .filter((qNum) => !onlyDoubts || Boolean(flaggedDoubts[String(qNum)]))
                      .map((qNum) => {
                      const qText = qPaperMap.get(qNum) || '';
                      const evalBody = evalParsed.map.get(qNum) || '';
                      const stuBody = stuParsed.map.get(qNum) || '';
                      const keyBody = keyParsed.map.get(qNum) || '';
                      const badge = getScoreBadge(evalBody);
                      const isFlagged = Boolean(flaggedDoubts[String(qNum)]);
                      return (
                        <div
                          key={`uq-${qNum}`}
                          id={`report-q-${qNum}`}
                          className={`scroll-mt-16 rounded-2xl border bg-white overflow-hidden shadow-xs transition ${
                            activeJumpQ === String(qNum)
                              ? 'border-indigo-500 ring-2 ring-indigo-300'
                              : isFlagged
                                ? 'border-amber-400'
                                : 'border-slate-200'
                          }`}
                        >
                          <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2">
                            <span className="text-sm font-extrabold tracking-tight">Question {qNum}</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => toggleDoubt(qNum)}
                                className={`no-print inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold border transition cursor-pointer ${
                                  isFlagged
                                    ? 'bg-amber-500 text-white border-amber-400'
                                    : 'bg-white/10 text-slate-200 border-white/20 hover:bg-white/20'
                                }`}
                                aria-label={`Flag Question ${qNum} as doubt`}
                              >
                                <Flag className={`w-3 h-3 ${isFlagged ? 'fill-current' : ''}`} />
                                {isFlagged ? 'Flagged' : 'Doubt'}
                              </button>
                              {badge && (
                                <span className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${badge.cls}`}>
                                  {badge.label}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="divide-y divide-slate-200">
                            {qText && (
                              <div className="p-4 space-y-1 bg-amber-50/60">
                                <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-amber-900 mb-1">
                                  Question
                                </div>
                                {renderMarkdown(qText)}
                              </div>
                            )}
                            <div className="p-4 space-y-1 bg-white">
                              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                                Evaluation &amp; Feedback
                              </div>
                              {renderMarkdown(evalBody)}
                            </div>
                            {stuBody && (
                              <div className="p-4 space-y-1 bg-teal-50/40">
                                <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-teal-800 mb-1">
                                  What You Wrote (Extracted Answer)
                                </div>
                                {renderMarkdown(formatExtractedTranscript(stuBody))}
                              </div>
                            )}
                            {keyBody ? (
                              <div className="p-4 space-y-1 bg-indigo-50/40">
                                <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-indigo-800 mb-1">
                                  Correct Answer &amp; Marking Scheme
                                </div>
                                {renderMarkdown(keyBody)}
                              </div>
                            ) : answerKeyPath && answerKeyType === 'pdf' ? (
                              <div className="px-4 py-2.5 bg-indigo-50/30 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-indigo-800">
                                  Answer Key &amp; Marking Scheme is attached as a PDF.
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveTab('key')}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Open Marking Scheme PDF
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                    {evalParsed.summary && (
                      <div id="report-summary-card" className="scroll-mt-16 rounded-2xl border border-slate-300 bg-slate-50/90 p-5 space-y-1.5 shadow-xs">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                          Final Tally &amp; Overall Summary
                        </div>
                        {renderMarkdown(evalParsed.summary)}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : answerKeyType === 'pdf' ? (
            <iframe
              title="Question Paper & Marking Scheme PDF"
              src={answerKeyPath}
              className="w-full h-full min-h-[calc(100dvh-135px)] border-0"
            />
          ) : (
            <div className="max-w-5xl mx-auto p-3 sm:p-6 lg:p-8 space-y-1">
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

        {/* Compact Sticky Footer */}
        <div className="no-print px-3 sm:px-6 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
          </button>
          <span className="text-[10.5px] sm:text-[11px] text-slate-600 font-semibold truncate">Shahabad Markanda +91-9466436046</span>
        </div>
      </div>
    </div>
  );
}
