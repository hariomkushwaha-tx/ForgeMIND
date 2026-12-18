import React, { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, Send, Trash2 } from 'lucide-react';
import type { CopilotMessage, Engineer, JiraBug, TriageRule } from '../types/forgemind';

interface RovoAgentViewProps {
  bugs: JiraBug[];
  engineers: Engineer[];
  rules: TriageRule[];
  onOpenIssue: (key: string) => void;
}

const ROVO_STARTERS = [
  'Which P0 blockers or untriaged bugs pose the biggest release risk right now?',
  'Check which engineers have capacity to take on urgent auth or billing bugs.',
  'Find potential duplicate bug pairs across the open backlog and suggest JQL to audit them.',
  'Summarize the current sprint bug health in 4 crisp bullet points for a standup update.',
];

export function RovoAgentView({
  bugs,
  engineers,
  rules,
  onOpenIssue,
}: RovoAgentViewProps) {
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;
    setError(null);

    const userMsg: CopilotMessage = {
      id: `rovo-u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const assistantId = `rovo-a-${Date.now()}`;
    const nextHistory = [...messages, userMsg];

    setMessages([...nextHistory, { id: assistantId, role: 'assistant', content: '' }]);
    setInput('');
    setStreaming(true);

    try {
      const res = await fetch('/api/rovo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bugs,
          engineers,
          rules,
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Failed to reach ForgeMIND Rovo Agent.');
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Streaming unavailable.');

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';

        for (const chunk of chunks) {
          const line = chunk.trim();
          if (!line.startsWith('data:')) continue;
          const payload = JSON.parse(line.slice(5).trim());
          if (payload.error) throw new Error(payload.error);
          if (payload.text) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + payload.text } : m
              )
            );
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rovo Agent request failed.');
      setMessages((prev) =>
        prev.filter((m) => m.id !== assistantId || m.content.length > 0)
      );
    } finally {
      setStreaming(false);
    }
  };

  // Extract mentioned Jira keys (e.g., FM-108) for quick navigation
  const renderMessageWithKeys = (content: string) => {
    const parts = content.split(/(FM-\d+)/g);
    const validKeys = new Set(bugs.map((b) => b.key));
    return parts.map((part, i) => {
      if (validKeys.has(part)) {
        return (
          <button
            key={`${part}-${i}`}
            type="button"
            onClick={() => onOpenIssue(part)}
            className="font-mono font-semibold text-blue-600 dark:text-blue-400 underline underline-offset-2 hover:opacity-80 cursor-pointer mx-0.5"
          >
            {part}
          </button>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
            ForgeMIND Rovo Agent
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Query your entire Jira backlog, inspect team capacity, surface release blockers, and jump straight to referenced issues.
          </p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Chat</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 flex flex-col overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-2 font-mono font-semibold text-blue-600 dark:text-blue-400">
              <Bot className="h-4 w-4" />
              <span>rovo:agent · forgemind-triage-agent</span>
            </span>
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              {bugs.length} issues · {engineers.length} engineers in context
            </span>
          </div>

          <div className="h-[440px] overflow-y-auto p-5 space-y-4 bg-slate-50/60 dark:bg-slate-950/40">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-2">
                <Bot className="h-8 w-8 text-blue-600" />
                <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  Ask ForgeMIND Rovo Agent Anything
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Select one of the conversation starters on the right or ask your own question about open Jira bugs, duplicates, JQL filters, or workload balance.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {msg.role === 'assistant'
                      ? msg.content
                        ? renderMessageWithKeys(msg.content)
                        : streaming
                          ? 'Analyzing backlog...'
                          : ''
                      : msg.content}
                  </div>
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>

          {error && (
            <div className="mx-5 mt-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5 bg-white dark:bg-slate-900"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={streaming}
              placeholder="Ask about blockers, duplicates, engineer load, or JQL..."
              className="flex-1 px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium cursor-pointer whitespace-nowrap"
            >
              {streaming ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>Ask Rovo</span>
            </button>
          </form>
        </div>

        <div className="xl:col-span-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
            Rovo Conversation Starters
          </h2>
          <div className="space-y-2">
            {ROVO_STARTERS.map((starter) => (
              <button
                key={starter}
                type="button"
                disabled={streaming}
                onClick={() => void sendMessage(starter)}
                className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 disabled:opacity-50 transition-colors cursor-pointer leading-relaxed"
              >
                {starter}
              </button>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
            <div className="font-medium text-slate-700 dark:text-slate-300">
              Registered Forge Rovo Actions
            </div>
            <div className="font-mono">triage-jira-bug · UPDATE</div>
            <div className="font-mono">generate-hotfix-plan · CREATE</div>
          </div>
        </div>
      </div>
    </div>
  );
}
