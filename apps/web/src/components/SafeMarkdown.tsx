import React from 'react';

/**
 * Pure React safe Markdown renderer (zero dangerouslySetInnerHTML).
 * Supports headings (### / ## / #), bullet lists (- / *), **bold**, _italic_, and `inline code`.
 */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-navy-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[12px] text-emerald-800 dark:bg-navy-800 dark:text-emerald-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('_') && token.endsWith('_')) {
      parts.push(
        <em key={`${keyPrefix}-i-${idx}`} className="italic opacity-90">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
    idx += 1;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function SafeMarkdown({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyBase: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyBase}`} className="my-1.5 list-disc space-y-1 pl-5">
        {listItems.map((item, i) => (
          <li key={`li-${keyBase}-${i}`}>{renderInline(item, `li-${keyBase}-${i}`)}</li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(String(idx));
      blocks.push(<div key={`sp-${idx}`} className="h-1.5" />);
      return;
    }

    if (line.startsWith('### ')) {
      flushList(String(idx));
      blocks.push(
        <h4 key={`h4-${idx}`} className="mt-2 mb-1 text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
          {renderInline(line.slice(4), `h4-${idx}`)}
        </h4>
      );
      return;
    }
    if (line.startsWith('## ')) {
      flushList(String(idx));
      blocks.push(
        <h3 key={`h3-${idx}`} className="mt-2 mb-1 text-sm font-bold text-navy-800 dark:text-white">
          {renderInline(line.slice(3), `h3-${idx}`)}
        </h3>
      );
      return;
    }
    if (line.startsWith('# ')) {
      flushList(String(idx));
      blocks.push(
        <h2 key={`h2-${idx}`} className="mt-2 mb-1 text-base font-bold text-navy-900 dark:text-white">
          {renderInline(line.slice(2), `h2-${idx}`)}
        </h2>
      );
      return;
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      listItems.push(line.slice(2));
      return;
    }

    flushList(String(idx));
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInline(line, `p-${idx}`)}
      </p>
    );
  });

  flushList('end');
  return <div className="space-y-0.5">{blocks}</div>;
}
