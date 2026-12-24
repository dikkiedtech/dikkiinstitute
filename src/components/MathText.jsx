import React from 'react';
import katex from 'katex';

// Renders Typora-style LaTeX: $$...$$ (display) and $...$ (inline) alongside plain text/Unicode.
const MATH_REGEX = /(\$\$[\s\S]+?\$\$|\$(?!\$)(?:\\.|[^$\\])+\$)/g;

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
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
}
