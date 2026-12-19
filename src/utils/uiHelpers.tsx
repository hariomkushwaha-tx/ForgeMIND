import React from 'react';

export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for iframe or restricted browser contexts
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export interface SsePayload {
  text?: string;
  error?: string;
  done?: boolean;
}

export function extractSseEvents(rawBuffer: string): {
  events: SsePayload[];
  remainder: string;
} {
  const normalized = rawBuffer.replace(/\r\n/g, '\n');
  const chunks = normalized.split('\n\n');
  const remainder = chunks.pop() ?? '';
  const events: SsePayload[] = [];

  for (const chunk of chunks) {
    const lines = chunk.split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(jsonStr) as SsePayload;
        if (parsed && typeof parsed === 'object') {
          events.push(parsed);
        }
      } catch {
        // Ignore malformed SSE fragments gracefully
      }
    }
  }

  return { events, remainder };
}

function renderInlineTokens(
  text: string,
  validKeys?: Set<string>,
  onOpenIssue?: (key: string) => void
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*\n]+\*\*|`[^`\n]+`|FM-\d+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b-${match.index}`} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${match.index}`}
          className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[0.9em]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (validKeys?.has(token) && onOpenIssue) {
      nodes.push(
        <button
          key={`k-${match.index}`}
          type="button"
          onClick={() => onOpenIssue(token)}
          className="font-mono font-semibold text-blue-600 dark:text-blue-400 underline underline-offset-2 hover:opacity-80 cursor-pointer"
        >
          {token}
        </button>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function renderFormattedMessage(
  content: string,
  validKeys?: Set<string>,
  onOpenIssue?: (key: string) => void
): React.ReactNode {
  const segments = content.split(/(```[\s\S]*?```)/g);

  return segments.map((segment, index) => {
    if (segment.startsWith('```') && segment.endsWith('```')) {
      const inner = segment.slice(3, -3);
      const firstNewline = inner.indexOf('\n');
      const code =
        firstNewline !== -1 && /^[a-zA-Z0-9_-]{1,20}$/.test(inner.slice(0, firstNewline).trim())
          ? inner.slice(firstNewline + 1)
          : inner;
      return (
        <pre
          key={`code-${index}`}
          className="my-2 p-3 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto"
        >
          <code>{code.replace(/\n$/, '')}</code>
        </pre>
      );
    }

    if (!segment) return null;

    return (
      <span key={`txt-${index}`} className="whitespace-pre-wrap break-words">
        {renderInlineTokens(segment, validKeys, onOpenIssue)}
      </span>
    );
  });
}
