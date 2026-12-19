import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { DuplicateClustersView } from './components/DuplicateClustersView';
import { ForgeCodebaseView } from './components/ForgeCodebaseView';
import { IssuePanelSimulator } from './components/IssuePanelSimulator';
import { NewBugModal } from './components/NewBugModal';
import { RoutingRulesView } from './components/RoutingRulesView';
import { RovoAgentView } from './components/RovoAgentView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { TriageQueueView } from './components/TriageQueueView';
import { INITIAL_BUGS, INITIAL_ENGINEERS, INITIAL_RULES } from './data/seedData';
import type {
  AutoFixPlan,
  DigestReport,
  Engineer,
  JiraBug,
  ReasoningDepth,
  TriageResult,
  TriageRule,
  WorkspaceTab,
} from './types/forgemind';

const STORAGE_KEYS = {
  bugs: 'forgemind_bugs_v1',
  rules: 'forgemind_rules_v1',
  theme: 'forgemind_theme_v1',
};

function loadStoredBugs(): JiraBug[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.bugs);
    if (!raw) return INITIAL_BUGS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_BUGS;
  } catch {
    return INITIAL_BUGS;
  }
}

function loadStoredRules(): TriageRule[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.rules);
    if (!raw) return INITIAL_RULES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_RULES;
  } catch {
    return INITIAL_RULES;
  }
}

export default function App() {
  const [bugs, setBugs] = useState<JiraBug[]>(loadStoredBugs);
  const [engineers, setEngineers] = useState<Engineer[]>(INITIAL_ENGINEERS);
  const [rules, setRules] = useState<TriageRule[]>(loadStoredRules);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('queue');
  const [selectedKey, setSelectedKey] = useState<string>(() => loadStoredBugs()[0]?.key ?? 'FM-108');
  const [triagingKey, setTriagingKey] = useState<string | null>(null);
  const [autofixingKey, setAutofixingKey] = useState<string | null>(null);
  const [batchTriaging, setBatchTriaging] = useState(false);
  const [digest, setDigest] = useState<DigestReport | null>(null);
  const [loadingDigest, setLoadingDigest] = useState(false);
  const [newBugOpen, setNewBugOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.theme) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEYS.theme, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage quota issues
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.bugs, JSON.stringify(bugs));
    } catch {
      try {
        const compactBugs = bugs.map(({ screenshotDataUrl: _img, ...rest }) => rest);
        localStorage.setItem(STORAGE_KEYS.bugs, JSON.stringify(compactBugs));
      } catch {
        // Ignore if browser storage is disabled or completely full
      }
    }
  }, [bugs]);

  useEffect(() => {
    if (!successBanner) return;
    const timer = window.setTimeout(() => setSuccessBanner(null), 4500);
    return () => window.clearTimeout(timer);
  }, [successBanner]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.rules, JSON.stringify(rules));
    } catch {
      // Ignore storage quota issues
    }
  }, [rules]);

  const computedEngineers = useMemo(() => {
    return engineers.map((eng) => {
      const assignedCount = bugs.filter(
        (b) => b.assigneeId === eng.id && b.status !== 'Resolved'
      ).length;
      return {
        ...eng,
        activeBugs: assignedCount,
      };
    });
  }, [engineers, bugs]);

  const untriagedCount = useMemo(
    () => bugs.filter((b) => b.status === 'Needs Triage').length,
    [bugs]
  );

  const duplicateCount = useMemo(
    () =>
      bugs.filter(
        (b) =>
          b.duplicateOf ||
          (b.triage?.duplicateMatchKey && b.triage.duplicateConfidence >= 75)
      ).length,
    [bugs]
  );

  const executeTriageForBug = async (
    targetBug: JiraBug,
    allBugsSnapshot: JiraBug[],
    reasoningDepth: ReasoningDepth = 'high'
  ): Promise<TriageResult> => {
    const res = await fetch('/api/triage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bug: targetBug,
        existingBugs: allBugsSnapshot,
        engineers: computedEngineers,
        rules,
        reasoningDepth,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.triage) {
      throw new Error(data.error || 'Failed to run Gemini bug triage.');
    }
    return data.triage as TriageResult;
  };

  const handleRunTriage = async (key: string, reasoningDepth: ReasoningDepth = 'high') => {
    const targetBug = bugs.find((b) => b.key === key);
    if (!targetBug) return;
    setErrorBanner(null);
    setTriagingKey(key);
    try {
      const triage = await executeTriageForBug(targetBug, bugs, reasoningDepth);
      const isDuplicate =
        Boolean(triage.duplicateMatchKey) && triage.duplicateConfidence >= 80;
      const validAssignee = engineers.some((e) => e.id === triage.recommendedAssigneeId)
        ? triage.recommendedAssigneeId
        : engineers[0].id;

      setBugs((prev) =>
        prev.map((b) => {
          if (b.key !== key) return b;
          return {
            ...b,
            status: isDuplicate ? 'Duplicate Flagged' : 'Auto-Triaged',
            severity: triage.severity,
            component: triage.component,
            labels: triage.labels,
            assigneeId: validAssignee,
            duplicateOf: isDuplicate ? triage.duplicateMatchKey : b.duplicateOf,
            triage: {
              ...triage,
              recommendedAssigneeId: validAssignee,
            },
            auditTrail: [
              ...b.auditTrail,
              {
                id: `ev-${Date.now()}`,
                timestamp: new Date().toISOString(),
                actor: 'ForgeMIND AI',
                action: isDuplicate
                  ? `Flagged Duplicate of ${triage.duplicateMatchKey}`
                  : `Triaged ${triage.severity}`,
                detail: `Classified under ${triage.component} (${triage.blastRadius ?? 'Localized'} impact) and routed to ${
                  engineers.find((e) => e.id === validAssignee)?.name ?? validAssignee
                }.`,
              },
            ],
          };
        })
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Triage request failed.');
    } finally {
      setTriagingKey(null);
    }
  };

  const handleGenerateAutofix = async (key: string) => {
    const targetBug = bugs.find((b) => b.key === key);
    if (!targetBug) return;
    setErrorBanner(null);
    setAutofixingKey(key);
    try {
      const res = await fetch('/api/autofix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bug: targetBug }),
      });
      const data = await res.json();
      if (!res.ok || !data.autofix) {
        throw new Error(data.error || 'Failed to generate hotfix plan.');
      }
      const autofix = data.autofix as AutoFixPlan;
      setBugs((prev) =>
        prev.map((b) =>
          b.key === key
            ? {
                ...b,
                autofix,
                auditTrail: [
                  ...b.auditTrail,
                  {
                    id: `ev-fix-${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    actor: 'ForgeMIND AI',
                    action: 'Generated Hotfix & Regression Test',
                    detail: `Prepared patch for ${autofix.targetFile}.`,
                  },
                ],
              }
            : b
        )
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Hotfix generation failed.');
    } finally {
      setAutofixingKey(null);
    }
  };

  const handleBatchTriage = async () => {
    const untriaged = bugs.filter((b) => b.status === 'Needs Triage');
    if (untriaged.length === 0) return;
    setErrorBanner(null);
    setSuccessBanner(null);
    setBatchTriaging(true);
    let completed = 0;
    let failedKey: string | null = null;
    try {
      let currentSnapshot = [...bugs];
      for (const bug of untriaged) {
        setTriagingKey(bug.key);
        try {
          const triage = await executeTriageForBug(bug, currentSnapshot, 'high');
          const isDuplicate =
            Boolean(triage.duplicateMatchKey) && triage.duplicateConfidence >= 80;
          const validAssignee = engineers.some((e) => e.id === triage.recommendedAssigneeId)
            ? triage.recommendedAssigneeId
            : engineers[0].id;

          currentSnapshot = currentSnapshot.map((item) => {
            if (item.key !== bug.key) return item;
            return {
              ...item,
              status: isDuplicate ? 'Duplicate Flagged' : 'Auto-Triaged',
              severity: triage.severity,
              component: triage.component,
              labels: triage.labels,
              assigneeId: validAssignee,
              duplicateOf: isDuplicate ? triage.duplicateMatchKey : item.duplicateOf,
              triage: {
                ...triage,
                recommendedAssigneeId: validAssignee,
              },
              auditTrail: [
                ...item.auditTrail,
                {
                  id: `ev-${Date.now()}-${bug.key}`,
                  timestamp: new Date().toISOString(),
                  actor: 'ForgeMIND AI',
                  action: isDuplicate
                    ? `Flagged Duplicate of ${triage.duplicateMatchKey}`
                    : `Batch Triaged ${triage.severity}`,
                  detail: `Assigned to ${
                    engineers.find((e) => e.id === validAssignee)?.name ?? validAssignee
                  } (${triage.component}).`,
                },
              ],
            };
          });
          setBugs(currentSnapshot);
          completed += 1;
        } catch (innerErr) {
          failedKey = bug.key;
          const msg = innerErr instanceof Error ? innerErr.message : 'Batch triage interrupted.';
          setErrorBanner(
            `Batch triage stopped on ${bug.key} after completing ${completed}/${untriaged.length} issues: ${msg}`
          );
          break;
        }
      }
      if (!failedKey && completed > 0) {
        setSuccessBanner(`Auto-triaged ${completed} Jira issue${completed === 1 ? '' : 's'} successfully.`);
      }
    } finally {
      setTriagingKey(null);
      setBatchTriaging(false);
    }
  };

  const handleApplyTriage = (key: string, commentOverride?: string) => {
    setBugs((prev) =>
      prev.map((b) => {
        if (b.key !== key || !b.triage) return b;
        const isDup =
          Boolean(b.triage.duplicateMatchKey) && b.triage.duplicateConfidence >= 80;
        return {
          ...b,
          status: isDup ? 'Duplicate Flagged' : 'Auto-Triaged',
          severity: b.triage.severity,
          component: b.triage.component,
          labels: b.triage.labels,
          assigneeId: b.triage.recommendedAssigneeId,
          duplicateOf: isDup ? b.triage.duplicateMatchKey : b.duplicateOf,
          triage: {
            ...b.triage,
            suggestedJiraComment: commentOverride ?? b.triage.suggestedJiraComment,
          },
          auditTrail: [
            ...b.auditTrail,
            {
              id: `ev-apply-${Date.now()}`,
              timestamp: new Date().toISOString(),
              actor: 'Engineering Lead',
              action: 'Applied ForgeMIND Recommendations',
              detail:
                commentOverride?.slice(0, 120) ||
                'Committed severity, component, and owner updates to Jira issue.',
            },
          ],
        };
      })
    );
  };

  const handleSimulateWebhook = async (key: string, reasoningDepth: ReasoningDepth = 'high') => {
    const targetBug = bugs.find((b) => b.key === key);
    if (!targetBug) {
      throw new Error('Selected bug not found.');
    }
    setErrorBanner(null);
    const res = await fetch('/api/webhook-simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bug: targetBug,
        existingBugs: bugs,
        engineers: computedEngineers,
        rules,
        reasoningDepth,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const msg = data.error || 'Forge trigger simulation failed.';
      setErrorBanner(msg);
      throw new Error(msg);
    }

    if (data.triage) {
      const triage = data.triage as TriageResult;
      const isDuplicate =
        Boolean(triage.duplicateMatchKey) && triage.duplicateConfidence >= 80;
      const validAssignee = engineers.some((e) => e.id === triage.recommendedAssigneeId)
        ? triage.recommendedAssigneeId
        : engineers[0].id;

      setBugs((prev) =>
        prev.map((b) =>
          b.key === key
            ? {
                ...b,
                status: isDuplicate ? 'Duplicate Flagged' : 'Auto-Triaged',
                severity: triage.severity,
                component: triage.component,
                labels: triage.labels,
                assigneeId: validAssignee,
                duplicateOf: isDuplicate ? triage.duplicateMatchKey : b.duplicateOf,
                triage: {
                  ...triage,
                  recommendedAssigneeId: validAssignee,
                },
                auditTrail: [
                  ...b.auditTrail,
                  {
                    id: `ev-trigger-${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    actor: 'Forge Trigger',
                    action: 'avi:jira:created:issue Executed',
                    detail: `Applied ${triage.severity} in ${triage.component} and routed to ${
                      engineers.find((e) => e.id === validAssignee)?.name ?? validAssignee
                    }.`,
                  },
                ],
              }
            : b
        )
      );
      setSuccessBanner(`Simulated Forge trigger and updated ${key} (${triage.severity}).`);
    }

    return {
      forgeEvent: data.forgeEvent,
      jiraRestMutation: data.jiraRestMutation,
    };
  };

  const handleCreateBug = async (
    payload: {
      summary: string;
      description: string;
      stackTrace: string;
      screenshotDataUrl?: string;
      environment: string;
      reporter: string;
    },
    autoTriageNow: boolean,
    reasoningDepth: ReasoningDepth
  ) => {
    const maxNum = bugs.reduce((max, b) => {
      const num = Number(b.key.replace('FM-', ''));
      return Number.isFinite(num) && num > max ? num : max;
    }, 108);
    const nextKey = `FM-${maxNum + 1}`;
    const newBug: JiraBug = {
      key: nextKey,
      summary: payload.summary,
      description: payload.description,
      stackTrace: payload.stackTrace || undefined,
      screenshotDataUrl: payload.screenshotDataUrl,
      environment: payload.environment,
      reporter: payload.reporter,
      createdAt: new Date().toISOString(),
      status: 'Needs Triage',
      severity: 'Untriaged',
      component: 'Unassigned',
      labels: [],
      assigneeId: null,
      duplicateOf: null,
      auditTrail: [
        {
          id: `ev-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actor: 'Forge Trigger',
          action: 'Issue Created',
          detail: payload.screenshotDataUrl
            ? 'Submitted with screenshot attachment to ForgeMIND Jira queue.'
            : 'Submitted to ForgeMIND Jira queue.',
        },
      ],
    };

    const updatedBugs = [newBug, ...bugs];
    setBugs(updatedBugs);
    setSelectedKey(nextKey);
    setActiveTab('simulator');
    setErrorBanner(null);

    if (autoTriageNow) {
      setTriagingKey(nextKey);
      try {
        const triage = await executeTriageForBug(newBug, updatedBugs, reasoningDepth);
        const isDuplicate =
          Boolean(triage.duplicateMatchKey) && triage.duplicateConfidence >= 80;
        const validAssignee = engineers.some((e) => e.id === triage.recommendedAssigneeId)
          ? triage.recommendedAssigneeId
          : engineers[0].id;

        setBugs((prev) =>
          prev.map((b) =>
            b.key === nextKey
              ? {
                  ...b,
                  status: isDuplicate ? 'Duplicate Flagged' : 'Auto-Triaged',
                  severity: triage.severity,
                  component: triage.component,
                  labels: triage.labels,
                  assigneeId: validAssignee,
                  duplicateOf: isDuplicate ? triage.duplicateMatchKey : null,
                  triage: {
                    ...triage,
                    recommendedAssigneeId: validAssignee,
                  },
                  auditTrail: [
                    ...b.auditTrail,
                    {
                      id: `ev-ai-${Date.now()}`,
                      timestamp: new Date().toISOString(),
                      actor: 'ForgeMIND AI',
                      action: `Auto-Triaged ${triage.severity}`,
                      detail: `Routed to ${
                        engineers.find((e) => e.id === validAssignee)?.name ?? validAssignee
                      }.`,
                    },
                  ],
                }
              : b
          )
        );
        setSuccessBanner(`Created ${nextKey} and completed AI triage (${triage.severity}).`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Auto-triage request failed.';
        setErrorBanner(`Created ${nextKey}, but auto-triage failed: ${msg} You can retry from the Issue Panel.`);
      } finally {
        setTriagingKey(null);
      }
    } else {
      setSuccessBanner(`Created ${nextKey} and added it to the Jira triage queue.`);
    }
  };

  const handleGenerateDigest = async () => {
    setErrorBanner(null);
    setLoadingDigest(true);
    try {
      const res = await fetch('/api/digest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bugs }),
      });
      const data = await res.json();
      if (!res.ok || !data.digest) {
        throw new Error(data.error || 'Failed to generate release digest.');
      }
      setDigest(data.digest as DigestReport);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to generate digest.');
    } finally {
      setLoadingDigest(false);
    }
  };

  const handleLinkDuplicate = (bugKey: string, parentKey: string) => {
    setBugs((prev) =>
      prev.map((b) =>
        b.key === bugKey
          ? {
              ...b,
              status: 'Duplicate Flagged',
              duplicateOf: parentKey,
              auditTrail: [
                ...b.auditTrail,
                {
                  id: `ev-dup-${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  actor: 'Engineering Lead',
                  action: 'Linked Duplicate Issue',
                  detail: `Marked as duplicate of ${parentKey}.`,
                },
              ],
            }
          : b
      )
    );
    setSuccessBanner(`Linked ${bugKey} as a duplicate of ${parentKey}.`);
  };

  const handleToggleResolve = (bugKey: string) => {
    const target = bugs.find((b) => b.key === bugKey);
    if (!target) return;
    const isResolving = target.status !== 'Resolved';
    const nextStatus = isResolving
      ? 'Resolved'
      : target.duplicateOf
        ? 'Duplicate Flagged'
        : target.triage
          ? 'Auto-Triaged'
          : 'Needs Triage';

    setBugs((prev) =>
      prev.map((b) =>
        b.key === bugKey
          ? {
              ...b,
              status: nextStatus,
              auditTrail: [
                ...b.auditTrail,
                {
                  id: `ev-status-${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  actor: 'Engineering Lead',
                  action: isResolving ? 'Marked Resolved' : 'Reopened Issue',
                  detail: `Transitioned Jira workflow status to ${nextStatus}.`,
                },
              ],
            }
          : b
      )
    );
    setSuccessBanner(
      isResolving ? `Resolved ${bugKey} and freed assignee capacity.` : `Reopened ${bugKey} as ${nextStatus}.`
    );
  };

  const handleResetWorkspace = () => {
    setBugs(INITIAL_BUGS);
    setEngineers(INITIAL_ENGINEERS);
    setRules(INITIAL_RULES);
    setDigest(null);
    setErrorBanner(null);
    setSuccessBanner('Workspace reset to default Jira sample backlog.');
    setSelectedKey(INITIAL_BUGS[0].key);
    try {
      localStorage.removeItem(STORAGE_KEYS.bugs);
      localStorage.removeItem(STORAGE_KEYS.rules);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        untriagedCount={untriagedCount}
        duplicateCount={duplicateCount}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onResetWorkspace={handleResetWorkspace}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeTab={activeTab}
          selectedBugKey={selectedKey}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenNewBug={() => setNewBugOpen(true)}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          {errorBanner && (
            <div className="flex items-start justify-between gap-3 p-4 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-sm text-red-800 dark:text-red-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                aria-label="Dismiss error"
                className="text-red-600 dark:text-red-300 hover:opacity-80 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {successBanner && (
            <div className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-sm text-emerald-800 dark:text-emerald-200">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{successBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setSuccessBanner(null)}
                aria-label="Dismiss notification"
                className="text-emerald-600 dark:text-emerald-300 hover:opacity-80 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {activeTab === 'queue' && (
            <TriageQueueView
              bugs={bugs}
              engineers={computedEngineers}
              selectedKey={selectedKey}
              triagingKey={triagingKey}
              batchTriaging={batchTriaging}
              onSelectBug={setSelectedKey}
              onRunTriage={(key) => handleRunTriage(key, 'high')}
              onBatchTriage={handleBatchTriage}
              onOpenSimulator={(key) => {
                setSelectedKey(key);
                setActiveTab('simulator');
              }}
              onOpenNewBug={() => setNewBugOpen(true)}
            />
          )}

          {activeTab === 'simulator' && (
            <IssuePanelSimulator
              bugs={bugs}
              selectedKey={selectedKey}
              engineers={computedEngineers}
              triagingKey={triagingKey}
              autofixingKey={autofixingKey}
              onSelectBug={setSelectedKey}
              onRunTriage={handleRunTriage}
              onGenerateAutofix={handleGenerateAutofix}
              onApplyTriage={handleApplyTriage}
              onLinkDuplicate={handleLinkDuplicate}
              onToggleResolve={handleToggleResolve}
              onSimulateWebhook={handleSimulateWebhook}
            />
          )}

          {activeTab === 'rovo' && (
            <RovoAgentView
              bugs={bugs}
              engineers={computedEngineers}
              rules={rules}
              onOpenIssue={(key) => {
                setSelectedKey(key);
                setActiveTab('simulator');
              }}
            />
          )}

          {activeTab === 'clusters' && (
            <DuplicateClustersView
              bugs={bugs}
              digest={digest}
              loadingDigest={loadingDigest}
              onGenerateDigest={handleGenerateDigest}
              onOpenIssue={(key) => {
                setSelectedKey(key);
                setActiveTab('simulator');
              }}
              onLinkDuplicate={handleLinkDuplicate}
            />
          )}

          {activeTab === 'routing' && (
            <RoutingRulesView
              engineers={computedEngineers}
              rules={rules}
              onToggleRule={(id) =>
                setRules((prev) =>
                  prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
                )
              }
              onAddRule={(rule) =>
                setRules((prev) => [
                  {
                    id: `rule-${Date.now()}`,
                    ...rule,
                    enabled: true,
                    triggerCount: 0,
                  },
                  ...prev,
                ])
              }
              onDeleteRule={(id) =>
                setRules((prev) => prev.filter((r) => r.id !== id))
              }
            />
          )}

          {activeTab === 'codebase' && <ForgeCodebaseView />}
        </main>
      </div>

      <NewBugModal
        open={newBugOpen}
        onClose={() => setNewBugOpen(false)}
        onCreateBug={handleCreateBug}
      />
    </div>
  );
}
