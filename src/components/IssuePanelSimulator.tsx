import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCode2,
  GitMerge,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  Terminal,
  Webhook,
  Wrench,
} from 'lucide-react';
import type {
  CopilotMessage,
  Engineer,
  JiraBug,
  ReasoningDepth,
} from '../types/forgemind';
import {
  copyToClipboard,
  extractSseEvents,
  renderFormattedMessage,
} from '../utils/uiHelpers';

interface IssuePanelSimulatorProps {
  bugs: JiraBug[];
  selectedKey: string;
  engineers: Engineer[];
  triagingKey: string | null;
  autofixingKey: string | null;
  onSelectBug: (key: string) => void;
  onRunTriage: (key: string, depth?: ReasoningDepth) => Promise<void>;
  onGenerateAutofix: (key: string) => Promise<void>;
  onApplyTriage: (key: string, commentOverride?: string) => void;
  onLinkDuplicate: (bugKey: string, parentKey: string) => void;
  onToggleResolve: (bugKey: string) => void;
  onSimulateWebhook: (key: string, depth?: ReasoningDepth) => Promise<{
    forgeEvent: unknown;
    jiraRestMutation: unknown;
  }>;
}

type PanelMode = 'diagnosis' | 'autofix' | 'copilot';

const COPILOT_QUICK_PROMPTS = [
  'Explain the exact race condition or failure sequence',
  'Draft a concise customer-facing incident update',
  'List edge cases QA should verify before closing',
];

export function IssuePanelSimulator({
  bugs,
  selectedKey,
  engineers,
  triagingKey,
  autofixingKey,
  onSelectBug,
  onRunTriage,
  onGenerateAutofix,
  onApplyTriage,
  onLinkDuplicate,
  onToggleResolve,
  onSimulateWebhook,
}: IssuePanelSimulatorProps) {
  const bug = bugs.find((b) => b.key === selectedKey) ?? bugs[0];
  const [panelMode, setPanelMode] = useState<PanelMode>('diagnosis');
  const [reasoningDepth, setReasoningDepth] = useState<ReasoningDepth>('high');
  const [showThoughts, setShowThoughts] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [simulatingWebhook, setSimulatingWebhook] = useState(false);
  const [webhookTrace, setWebhookTrace] = useState<{
    forgeEvent: unknown;
    jiraRestMutation: unknown;
  } | null>(null);
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);

  // Streaming AI Copilot state per issue
  const [copilotByBug, setCopilotByBug] = useState<Record<string, CopilotMessage[]>>({});
  const [copilotInput, setCopilotInput] = useState('');
  const [streamingCopilot, setStreamingCopilot] = useState(false);
  const [copilotError, setCopilotError] = useState<string | null>(null);
  const chatContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCommentDraft(bug?.triage?.suggestedJiraComment ?? '');
    setWebhookTrace(null);
    setAppliedBanner(null);
    setCopilotError(null);
  }, [bug?.key, bug?.triage?.suggestedJiraComment]);

  const activeMessageCount = bug ? (copilotByBug[bug.key] ?? []).length : 0;
  const activeLastLength = bug
    ? (copilotByBug[bug.key]?.[activeMessageCount - 1]?.content.length ?? 0)
    : 0;

  useEffect(() => {
    if (panelMode !== 'copilot' || activeMessageCount === 0) return;
    const container = chatContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [panelMode, activeMessageCount, activeLastLength, bug?.key]);

  if (!bug) {
    return null;
  }

  const assignedEngineer = engineers.find((e) => e.id === bug.assigneeId);
  const recommendedEngineer = bug.triage
    ? engineers.find((e) => e.id === bug.triage?.recommendedAssigneeId)
    : null;
  const isTriaging = triagingKey === bug.key;
  const isAutofixing = autofixingKey === bug.key;
  const messages = copilotByBug[bug.key] ?? [];

  const validBugKeys = new Set(bugs.map((item) => item.key));

  const copyValue = async (field: string, value: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    }
  };

  const handleWebhookTest = async () => {
    setSimulatingWebhook(true);
    try {
      const result = await onSimulateWebhook(bug.key, reasoningDepth);
      setWebhookTrace(result);
    } catch {
      // Error banner is handled in parent App state
    } finally {
      setSimulatingWebhook(false);
    }
  };

  const handleApply = () => {
    onApplyTriage(bug.key, commentDraft);
    setAppliedBanner(`Applied triage updates and posted comment to ${bug.key}.`);
    setTimeout(() => setAppliedBanner(null), 3500);
  };

  const handleSendCopilot = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || streamingCopilot) return;

    setCopilotError(null);
    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const assistantId = `a-${Date.now()}`;
    const nextHistory = [...messages, userMsg];

    setCopilotByBug((prev) => ({
      ...prev,
      [bug.key]: [
        ...nextHistory,
        { id: assistantId, role: 'assistant', content: '' },
      ],
    }));
    setCopilotInput('');
    setStreamingCopilot(true);

    try {
      const res = await fetch('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bug,
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Failed to stream copilot response.');
      }

      const reader = res.body?.getReader();
      if (!reader) {
        throw new Error('Streaming response body is unavailable.');
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { events, remainder } = extractSseEvents(buffer);
        buffer = remainder;

        for (const parsed of events) {
          if (parsed.error) {
            throw new Error(parsed.error);
          }
          if (parsed.text) {
            setCopilotByBug((prev) => ({
              ...prev,
              [bug.key]: (prev[bug.key] ?? []).map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + parsed.text }
                  : m
              ),
            }));
          }
        }
      }
    } catch (err) {
      setCopilotError(err instanceof Error ? err.message : 'Copilot stream failed.');
      setCopilotByBug((prev) => ({
        ...prev,
        [bug.key]: (prev[bug.key] ?? []).filter(
          (m) => m.id !== assistantId || m.content.length > 0
        ),
      }));
    } finally {
      setStreamingCopilot(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Atlassian Forge Issue Panel Simulator
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Inspect deep Gemini diagnosis, generate hotfix code patches + unit tests, or chat with the streaming Copilot inside <span className="font-mono text-xs">jira:issuePanel</span>.
          </p>
        </div>

        <div className="flex items-center gap-2.5 w-full md:w-auto min-w-0">
          <label htmlFor="issue-selector" className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Active Issue
          </label>
          <select
            id="issue-selector"
            value={bug.key}
            onChange={(e) => onSelectBug(e.target.value)}
            className="flex-1 md:w-72 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 truncate"
          >
            {bugs.map((item) => (
              <option key={item.key} value={item.key}>
                {item.key} — {item.summary.slice(0, 48)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Simulated Jira Cloud Issue View */}
        <div className="xl:col-span-6 space-y-6">
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Projects</span>
                <span aria-hidden="true">/</span>
                <span>ForgeMIND (FM)</span>
                <span aria-hidden="true">/</span>
                <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                  {bug.key}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums hidden sm:block">
                  Reported {new Date(bug.createdAt).toLocaleString()}
                </div>
                <button
                  type="button"
                  onClick={() => onToggleResolve(bug.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    bug.status === 'Resolved'
                      ? 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      : 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70'
                  }`}
                >
                  {bug.status === 'Resolved' ? (
                    <RotateCcw className="h-3.5 w-3.5" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>{bug.status === 'Resolved' ? 'Reopen Issue' : 'Mark Resolved'}</span>
                </button>
              </div>
            </div>

            <div>
              <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100 leading-snug">
                {bug.summary}
              </h2>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>Reporter: {bug.reporter}</span>
                <span aria-hidden="true">·</span>
                <span>Environment: {bug.environment}</span>
                <span aria-hidden="true">·</span>
                <span>Status: {bug.status}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Priority</div>
                <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">
                  {bug.severity}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Component</div>
                <div className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
                  {bug.component}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Assignee</div>
                <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {assignedEngineer ? assignedEngineer.name : 'Unassigned'}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Duplicate Link</div>
                <div className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
                  {bug.duplicateOf || 'None'}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Description
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {bug.description}
              </p>
            </div>

            {bug.screenshotDataUrl && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Attached Screenshot
                </div>
                <img
                  src={bug.screenshotDataUrl}
                  alt={`Screenshot attached to ${bug.key}`}
                  referrerPolicy="no-referrer"
                  className="max-h-64 rounded-lg border border-slate-200 dark:border-slate-700 object-contain bg-slate-950"
                />
              </div>
            )}

            {bug.stackTrace && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Stack Trace
                </div>
                <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-200 font-mono text-xs overflow-x-auto leading-relaxed">
                  {bug.stackTrace}
                </pre>
              </div>
            )}

            <div className="space-y-2 pt-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Jira Activity & Forge Audit Trail
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {bug.auditTrail.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-3.5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {ev.actor}
                      </span>{' '}
                      <span className="text-slate-600 dark:text-slate-300">
                        — {ev.action}: {ev.detail}
                      </span>
                    </div>
                    <span className="font-mono text-slate-400 tabular-nums shrink-0">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Forge Trigger & Jira REST Payload Trace */}
          {webhookTrace && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                  <Terminal className="h-4 w-4 text-blue-600" />
                  <span>Forge Trigger Execution Trace</span>
                </div>
                <span className="font-mono text-xs text-emerald-700 dark:text-emerald-400">
                  200 OK · asApp()
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    1. Inbound Forge Event
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-44">
                    {JSON.stringify(webhookTrace.forgeEvent, null, 2)}
                  </pre>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    2. Outbound Jira Cloud REST Mutation
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-44">
                    {JSON.stringify(webhookTrace.jiraRestMutation, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: ForgeMIND Native Issue Panel Extension */}
        <div className="xl:col-span-6 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="min-w-0">
              <div className="text-xs font-mono text-blue-600 dark:text-blue-400 truncate">
                jira:issuePanel · forgemind-issue-panel
              </div>
              <h3 className="mt-0.5 text-base font-display font-bold text-slate-900 dark:text-slate-100">
                ForgeMIND AI Workbench
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setReasoningDepth('low')}
                  className={`px-2 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    reasoningDepth === 'low'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Fast
                </button>
                <button
                  type="button"
                  onClick={() => setReasoningDepth('high')}
                  className={`px-2 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    reasoningDepth === 'high'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Deep
                </button>
              </div>

              <button
                type="button"
                onClick={handleWebhookTest}
                disabled={simulatingWebhook || isTriaging}
                title="Simulate Forge avi:jira:created:issue trigger"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {simulatingWebhook ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Webhook className="h-3.5 w-3.5" />
                )}
                <span>Test Trigger</span>
              </button>

              <button
                type="button"
                onClick={() => void onRunTriage(bug.key, reasoningDepth)}
                disabled={isTriaging || simulatingWebhook}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                {isTriaging && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{bug.triage ? 'Re-Analyze' : 'Run AI Triage'}</span>
              </button>
            </div>
          </div>

          {/* Panel Mode Segmented Navigation */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg w-full">
            {(
              [
                { id: 'diagnosis', label: 'Diagnosis & Routing', shortLabel: 'Diagnosis' },
                { id: 'autofix', label: 'Hotfix & Tests', shortLabel: 'Hotfix' },
                { id: 'copilot', label: 'AI Copilot', shortLabel: 'Copilot' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPanelMode(tab.id)}
                className={`min-w-0 px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                  panelMode === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            ))}
          </div>

          {appliedBanner && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{appliedBanner}</span>
            </div>
          )}

          {/* TAB 1: DIAGNOSIS & ROUTING */}
          {panelMode === 'diagnosis' && (
            <>
              {!bug.triage ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    No AI triage analysis cached for {bug.key}.
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Click Run AI Triage to classify severity, evaluate blast radius and security risk, detect duplicates, and match the right engineer.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Enriched Risk & Impact Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Severity</div>
                      <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                        {bug.triage.severity}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Target SLA</div>
                      <div className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {bug.triage.slaTarget}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Subsystem</div>
                      <div className="mt-0.5 font-mono font-medium text-blue-600 dark:text-blue-400 truncate">
                        {bug.triage.component}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Blast Radius</div>
                      <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                        {bug.triage.blastRadius ?? 'Localized'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Security Risk</div>
                      <div
                        className={`mt-0.5 font-semibold inline-flex items-center gap-1 ${
                          bug.triage.securityRisk === 'Critical' ||
                          bug.triage.securityRisk === 'Elevated'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {(bug.triage.securityRisk === 'Critical' ||
                          bug.triage.securityRisk === 'Elevated') && (
                          <ShieldAlert className="h-3.5 w-3.5" />
                        )}
                        <span>{bug.triage.securityRisk ?? 'None'}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Est. Fix Effort</div>
                      <div className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                        {bug.triage.estimatedFixHours ?? 2} hrs
                      </div>
                    </div>
                  </div>

                  {/* Duplicate Warning */}
                  {bug.triage.duplicateMatchKey && bug.triage.duplicateConfidence >= 50 && (
                    <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                        <span className="flex items-center gap-1.5">
                          <GitMerge className="h-3.5 w-3.5" />
                          <span>Semantic Duplicate Match: {bug.triage.duplicateMatchKey}</span>
                        </span>
                        <span className="font-mono tabular-nums">
                          {bug.triage.duplicateConfidence}% confidence
                        </span>
                      </div>
                      {bug.triage.duplicateReason && (
                        <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                          {bug.triage.duplicateReason}
                        </p>
                      )}
                      {bug.duplicateOf === bug.triage.duplicateMatchKey ? (
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Linked as duplicate of {bug.duplicateOf}</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            bug.triage?.duplicateMatchKey &&
                            onLinkDuplicate(bug.key, bug.triage.duplicateMatchKey)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/70 cursor-pointer"
                        >
                          <GitMerge className="h-3.5 w-3.5" />
                          <span>Confirm & Link Duplicate to {bug.triage.duplicateMatchKey}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Root Cause & Suspected Files */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Root Cause Hypothesis
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {bug.triage.rootCauseHypothesis}
                    </p>
                    {bug.triage.suspectedFiles.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {bug.triage.suspectedFiles.map((file) => (
                          <span
                            key={file}
                            className="inline-flex items-center gap-1 font-mono text-xs text-slate-600 dark:text-slate-300"
                          >
                            <FileCode2 className="h-3.5 w-3.5 text-slate-400" />
                            <span>{file}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Collapsible Gemini Thought Summary */}
                  {bug.triage.reasoningNotes && (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowThoughts((v) => !v)}
                        className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/50 hover:bg-slate-100 dark:hover:bg-slate-800/60 cursor-pointer"
                      >
                        <span>Inspect Gemini Reasoning Trace</span>
                        {showThoughts ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {showThoughts && (
                        <div className="p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap border-t border-slate-200 dark:border-slate-800">
                          {bug.triage.reasoningNotes}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Recommended Assignee */}
                  {recommendedEngineer && (
                    <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Recommended Owner
                      </div>
                      <div className="flex items-start gap-3">
                        <img
                          src={recommendedEngineer.avatar}
                          alt={recommendedEngineer.name}
                          referrerPolicy="no-referrer"
                          className="h-10 w-10 rounded-full object-cover bg-slate-200 dark:bg-slate-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {recommendedEngineer.name}{' '}
                            <span className="font-normal text-xs text-slate-500 dark:text-slate-400">
                              · {recommendedEngineer.role}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            {bug.triage.assigneeReason}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Reproduction Steps */}
                  <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Verification & Reproduction Steps
                    </div>
                    <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside">
                      {bug.triage.reproductionSteps.map((step, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {step}
                        </li>
                      ))}
                    </ol>
                  </div>

                  {/* Slack Escalation Draft */}
                  {bug.triage.slackAlertDraft && (
                    <div className="space-y-1.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          Slack Escalation Draft
                        </span>
                        <button
                          type="button"
                          onClick={() => copyValue('slack', bug.triage?.slackAlertDraft || '')}
                          className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {copiedField === 'slack' ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedField === 'slack' ? 'Copied' : 'Copy Message'}</span>
                        </button>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {bug.triage.slackAlertDraft}
                      </div>
                    </div>
                  )}

                  {/* JQL Query */}
                  <div className="space-y-1.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        Related Issues JQL
                      </span>
                      <button
                        type="button"
                        onClick={() => copyValue('jql', bug.triage?.recommendedJql || '')}
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {copiedField === 'jql' ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedField === 'jql' ? 'Copied' : 'Copy JQL'}</span>
                      </button>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-950 font-mono text-xs text-slate-700 dark:text-slate-300 overflow-x-auto">
                      {bug.triage.recommendedJql}
                    </div>
                  </div>

                  {/* Jira Comment & Apply */}
                  <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Jira Triage Comment Draft
                    </label>
                    <textarea
                      rows={3}
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                    />
                    <button
                      type="button"
                      onClick={handleApply}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors cursor-pointer"
                    >
                      <Send className="h-4 w-4" />
                      <span>Apply Recommendations & Post Comment to Jira</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 2: HOTFIX & REGRESSION TESTS */}
          {panelMode === 'autofix' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
                    Autonomous Hotfix & Regression Suite
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Generate a production TypeScript patch, unit test, and rollback plan for {bug.key}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onGenerateAutofix(bug.key)}
                  disabled={isAutofixing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isAutofixing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wrench className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {isAutofixing
                      ? 'Synthesizing...'
                      : bug.autofix
                        ? 'Regenerate Fix'
                        : 'Generate Hotfix'}
                  </span>
                </button>
              </div>

              {!bug.autofix ? (
                <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    No hotfix patch generated yet.
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Click Generate Hotfix to let Gemini Deep Reasoning write a code fix and regression test suite tailored to the stack trace.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                      {bug.autofix.targetFile}
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      {bug.autofix.patchExplanation}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        Proposed Code Patch
                      </span>
                      <button
                        type="button"
                        onClick={() => copyValue('patch', bug.autofix?.codePatch || '')}
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {copiedField === 'patch' ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedField === 'patch' ? 'Copied' : 'Copy Patch'}</span>
                      </button>
                    </div>
                    <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto max-h-64 leading-relaxed">
                      {bug.autofix.codePatch}
                    </pre>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        Regression Unit Test
                      </span>
                      <button
                        type="button"
                        onClick={() => copyValue('test', bug.autofix?.unitTestCode || '')}
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {copiedField === 'test' ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedField === 'test' ? 'Copied' : 'Copy Test'}</span>
                      </button>
                    </div>
                    <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto max-h-64 leading-relaxed">
                      {bug.autofix.unitTestCode}
                    </pre>
                  </div>

                  <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Rollback & Mitigation Plan
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {bug.autofix.rollbackPlan}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: STREAMING AI COPILOT */}
          {panelMode === 'copilot' && (
            <div className="flex flex-col space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {COPILOT_QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={streamingCopilot}
                    onClick={() => void handleSendCopilot(q)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer text-left"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <div
                ref={chatContainerRef}
                className="h-80 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3 bg-slate-50/60 dark:bg-slate-950/50"
              >
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400 px-4">
                    <p className="font-medium text-slate-700 dark:text-slate-300">
                      Streaming Engineering Copilot for {bug.key}
                    </p>
                    <p className="mt-1">
                      Ask about root cause, database migrations, JQL filters, or customer communications.
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-blue-600 text-white whitespace-pre-wrap'
                            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {msg.role === 'assistant'
                          ? msg.content
                            ? renderFormattedMessage(msg.content, validBugKeys, onSelectBug)
                            : streamingCopilot
                              ? 'Thinking...'
                              : ''
                          : msg.content}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {copilotError && (
                <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                  {copilotError}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendCopilot(copilotInput);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={copilotInput}
                  onChange={(e) => setCopilotInput(e.target.value)}
                  disabled={streamingCopilot}
                  placeholder={`Ask ForgeMIND about ${bug.key}...`}
                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  disabled={streamingCopilot || !copilotInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {streamingCopilot ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>Send</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
