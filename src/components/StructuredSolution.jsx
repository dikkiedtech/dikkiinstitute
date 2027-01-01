import React, { useState } from 'react';
import { ChevronDown, ChevronUp, AlertTriangle, Lightbulb, Layers } from 'lucide-react';

/**
 * Renders a structured `question.solution` object (core_concept, numbered steps[],
 * optional resolved `solutionSvg` / `diagram_ref`, collapsible why_others_wrong{},
 * and exam_trap alert box) with full backward compatibility for legacy string explanations.
 */
export default function StructuredSolution({ question, MathText }) {
  const [showWrong, setShowWrong] = useState(false);
  const sol = question?.solution;

  if (!sol || typeof sol !== 'object') {
    return <MathText text={question?.explanation || ''} />;
  }

  const wrongEntries =
    sol.why_others_wrong && typeof sol.why_others_wrong === 'object'
      ? Object.entries(sol.why_others_wrong).filter(([, v]) => String(v || '').trim())
      : [];

  return (
    <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
      {/* Core Concept */}
      {sol.core_concept && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-800 mb-0.5 flex items-center gap-1">
            <Lightbulb className="w-3.5 h-3.5" /> Core Concept
          </div>
          <div className="text-slate-800">
            <MathText text={sol.core_concept} />
          </div>
        </div>
      )}

      {/* Numbered Zero-Skip Steps */}
      {Array.isArray(sol.steps) && sol.steps.length > 0 && (
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5" /> Step-by-Step Solution
          </div>
          <ol className="space-y-1.5 pl-4 list-decimal">
            {sol.steps.map((step, i) => (
              <li key={i} className="pl-1">
                <MathText text={step} />
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Resolved Solution Diagram (inline SVG from diagram_ref or explicit solutionSvg) */}
      {(question.solutionSvg || (typeof sol.diagram_ref === 'string' && sol.diagram_ref.trim().startsWith('<svg'))) && (
        <div
          className="bg-white border border-slate-200 rounded-lg p-2 text-center overflow-x-auto"
          dangerouslySetInnerHTML={{ __html: question.solutionSvg || sol.diagram_ref }}
        />
      )}

      {/* Collapsible Why Other Options Are Wrong */}
      {wrongEntries.length > 0 && (
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setShowWrong((v) => !v)}
            className="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 text-left text-xs font-semibold text-slate-700 flex items-center justify-between"
          >
            <span>Why Other Options Are Wrong ({wrongEntries.length})</span>
            {showWrong ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {showWrong && (
            <ul className="divide-y divide-slate-100 bg-white">
              {wrongEntries.map(([letter, reason]) => (
                <li key={letter} className="px-3 py-2 text-xs text-slate-700">
                  <span className="inline-block font-bold text-rose-700 mr-1.5">Option {letter}:</span>
                  <MathText text={String(reason)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Exam Trap Alert */}
      {sol.exam_trap && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 mb-0.5 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" /> Exam Trap Alert
          </div>
          <div className="text-amber-950 text-xs">
            <MathText text={sol.exam_trap} />
          </div>
        </div>
      )}
    </div>
  );
}
