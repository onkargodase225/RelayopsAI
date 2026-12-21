import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '../../utils/format.js';

function highlightJson(jsonText) {
  return jsonText.replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g,
    (match) => {
      let cls = 'text-amber-300';
      if (/^"/.test(match)) {
        cls = /:$/.test(match) ? 'text-sky-300' : 'text-emerald-300';
      } else if (/true|false/.test(match)) {
        cls = 'text-violet-300';
      } else if (/null/.test(match)) {
        cls = 'text-slate-400';
      }
      return `<span class="${cls}">${match}</span>`;
    },
  );
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function JsonViewer({ data, title = 'JSON', className, maxHeight = 'max-h-96' }) {
  const [copied, setCopied] = useState(false);

  const formatted = (() => {
    if (data === null || data === undefined) return 'null';
    if (typeof data === 'string') {
      try {
        return JSON.stringify(JSON.parse(data), null, 2);
      } catch {
        return data;
      }
    }
    return JSON.stringify(data, null, 2);
  })();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className={cn('overflow-hidden rounded-xl border border-surface-700 bg-surface-950', className)}>
      <div className="flex items-center justify-between border-b border-surface-800 px-3.5 py-2">
        <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">
          {title}
        </span>
        <button
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-400 hover:bg-surface-800 hover:text-slate-100"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre
        className={cn('overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200', maxHeight)}
        dangerouslySetInnerHTML={{ __html: highlightJson(escapeHtml(formatted)) }}
      />
    </div>
  );
}

