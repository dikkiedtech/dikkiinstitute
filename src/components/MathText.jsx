import React from 'react';
import katex from 'katex';
import 'katex/dist/contrib/mhchem.mjs';

// Renders Typora-style LaTeX ($$...$$ and $...$) plus **bold**, *italic*, and `code` cleanly.
const MATH_REGEX = /(\$\$[\s\S]+?\$\$|\$(?!\$)(?:\\.|[^$\\])+\$)/g;
const INLINE_MD_REGEX = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g;

function renderFormula(expr, displayMode) {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
    });
  } catch {
    return expr;
  }
}

function renderPlainWithMarkdown(segment, keyPrefix) {
  const chunks = segment.split(INLINE_MD_REGEX);
  return chunks.map((chunk, i) => {
    const key = `${keyPrefix}-${i}`;
    if (chunk.startsWith('**') && chunk.endsWith('**') && chunk.length > 4) {
      return <strong key={key} className="font-bold text-slate-900">{chunk.slice(2, -2)}</strong>;
    }
    if (chunk.startsWith('*') && chunk.endsWith('*') && chunk.length > 2) {
      return <em key={key} className="italic">{chunk.slice(1, -1)}</em>;
    }
    if (chunk.startsWith('`') && chunk.endsWith('`') && chunk.length > 2) {
      return (
        <code key={key} className="px-1 py-0.5 rounded bg-slate-100 text-slate-800 text-[0.92em] font-mono">
          {chunk.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={key}>{chunk}</React.Fragment>;
  });
}

export default function MathText({ text, className = '' }) {
  if (!text) return null;
  const str = String(text);
  const parts = str.split(MATH_REGEX);

  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
          return (
            <span
              key={idx}
              className="block my-2 overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: renderFormula(part.slice(2, -2), true) }}
            />
          );
        }
        if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
          return (
            <span
              key={idx}
              dangerouslySetInnerHTML={{ __html: renderFormula(part.slice(1, -1), false) }}
            />
          );
        }
        return (
          <React.Fragment key={idx}>
            {renderPlainWithMarkdown(part, idx)}
          </React.Fragment>
        );
      })}
    </span>
  );
}
