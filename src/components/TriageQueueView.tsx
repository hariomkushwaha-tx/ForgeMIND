import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Download,
  GitMerge,
  Loader2,
  Play,
  Search,
} from 'lucide-react';
import type { Engineer, JiraBug, SeverityTier, TriageStatus } from '../types/forgemind';

interface TriageQueueViewProps {
  bugs: JiraBug[];
  engineers: Engineer[];
  selectedKey: string;
  triagingKey: string | null;
  batchTriaging: boolean;
  onSelectBug: (key: string) => void;
  onRunTriage: (key: string) => Promise<void>;
  onBatchTriage: () => Promise<void>;
  onOpenSimulator: (key: string) => void;
  onOpenNewBug: () => void;
}

function getSeverityTextClass(severity: SeverityTier | 'Untriaged'): string {
  switch (severity) {
    case 'P0 - Blocker':
      return 'text-red-700 dark:text-red-400 font-semibold';
    case 'P1 - Critical':
      return 'text-amber-700 dark:text-amber-400 font-semibold';
    case 'P2 - Major':
      return 'text-blue-700 dark:text-blue-400 font-medium';
    case 'P3 - Minor':
      return 'text-slate-600 dark:text-slate-400 font-medium';
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}

function getStatusIndicator(status: TriageStatus) {
  switch (status) {
    case 'Needs Triage':
      return {
        label: 'Needs Triage',
        colorClass: 'text-amber-700 dark:text-amber-400',
        Icon: Clock,
      };
    case 'Duplicate Flagged':
      return {
        label: 'Duplicate Flagged',
        colorClass: 'text-purple-700 dark:text-purple-400',
        Icon: GitMerge,
      };
    case 'Auto-Triaged':
    case 'Resolved':
      return {
        label: status,
        colorClass: 'text-emerald-700 dark:text-emerald-400',
        Icon: CheckCircle2,
      };
    default:
      return {
        label: 'AI Analyzed',
        colorClass: 'text-blue-700 dark:text-blue-400',
        Icon: AlertTriangle,
      };
  }
}

export function TriageQueueView({
  bugs,
  engineers,
  selectedKey,
  triagingKey,
  batchTriaging,
  onSelectBug,
  onRunTriage,
  onBatchTriage,
  onOpenSimulator,
  onOpenNewBug,
}: TriageQueueViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'needs' | 'triaged' | 'duplicates'>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | SeverityTier | 'Untriaged'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [exportedCsv, setExportedCsv] = useState(false);

  const metrics = useMemo(() => {
    const needsTriage = bugs.filter((b) => b.status === 'Needs Triage').length;
    const blockers = bugs.filter((b) => b.severity === 'P0 - Blocker').length;
    const duplicates = bugs.filter(
      (b) => b.duplicateOf || (b.triage?.duplicateMatchKey && b.triage.duplicateConfidence >= 75)
    ).length;
    const triaged = bugs.filter((b) => b.status !== 'Needs Triage').length;
    return { total: bugs.length, needsTriage, blockers, duplicates, triaged };
  }, [bugs]);

  const filteredBugs = useMemo(() => {
    return bugs.filter((bug) => {
      if (statusFilter === 'needs' && bug.status !== 'Needs Triage') return false;
      if (statusFilter === 'triaged' && bug.status === 'Needs Triage') return false;
      if (
        statusFilter === 'duplicates' &&
        !bug.duplicateOf &&
        !(bug.triage?.duplicateMatchKey && bug.triage.duplicateConfidence >= 75)
      ) {
        return false;
      }
      if (severityFilter !== 'all' && bug.severity !== severityFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const haystack = `${bug.key} ${bug.summary} ${bug.component} ${bug.labels.join(' ')}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [bugs, statusFilter, severityFilter, searchQuery]);

  const selectedBug = useMemo(
    () => bugs.find((b) => b.key === selectedKey) ?? filteredBugs[0] ?? bugs[0],
    [bugs, selectedKey, filteredBugs]
  );

  const engineerMap = useMemo(() => {
    const map = new Map<string, Engineer>();
    engineers.forEach((e) => map.set(e.id, e));
    return map;
  }, [engineers]);

  const handleExportCsv = () => {
    const escapeCsv = (val: string) => {
      const raw = String(val ?? '');
      const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };
    const headers = [
      'Issue Key',
      'Summary',
      'Severity',
      'Status',
      'Component',
      'Assignee',
      'Labels',
      'Duplicate Of',
      'Root Cause',
    ];
    const rows = filteredBugs.map((b) => {
      const eng = b.assigneeId ? engineerMap.get(b.assigneeId)?.name ?? b.assigneeId : 'Unassigned';
      return [
        b.key,
        b.summary,
        b.severity,
        b.status,
        b.component,
        eng,
        b.labels.join('; '),
        b.duplicateOf ?? '',
        b.triage?.rootCauseHypothesis ?? '',
      ]
        .map(escapeCsv)
        .join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forgemind-jira-triage-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setExportedCsv(true);
    window.setTimeout(() => setExportedCsv(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Autonomous Bug Triage Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Inspect incoming Jira bugs, execute live Gemini triage classification, and review assignee routing before applying updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredBugs.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {exportedCsv ? (
              <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>{exportedCsv ? 'Exported' : 'Export CSV'}</span>
          </button>

          <button
            type="button"
            onClick={onBatchTriage}
            disabled={batchTriaging || metrics.needsTriage === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {batchTriaging ? (
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            ) : (
              <Play className="h-4 w-4 text-blue-600" />
            )}
            <span>
              {batchTriaging
                ? 'Triaging Queue...'
                : `Auto-Triage Untriaged (${metrics.needsTriage})`}
            </span>
          </button>
        </div>
      </div>

      {/* 4-column summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Needs Triage
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {metrics.needsTriage}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Awaiting AI classification
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            P0 Blockers
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-red-700 dark:text-red-400">
            {metrics.blockers}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            15-minute response SLA
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Duplicate Candidates
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.duplicates}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Matched to parent issues
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Triaged Issues
          </div>
          <div className="mt-1.5 text-2xl font-display font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {metrics.triaged} / {metrics.total}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Routed with root cause
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg w-fit">
          {(
            [
              { id: 'all', label: 'All Issues' },
              { id: 'needs', label: 'Needs Triage' },
              { id: 'triaged', label: 'Triaged' },
              { id: 'duplicates', label: 'Duplicates' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search key, summary, module..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as 'all' | SeverityTier | 'Untriaged')}
            aria-label="Filter by severity"
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="all">All Severities</option>
            <option value="Untriaged">Untriaged</option>
            <option value="P0 - Blocker">P0 - Blocker</option>
            <option value="P1 - Critical">P1 - Critical</option>
            <option value="P2 - Major">P2 - Major</option>
            <option value="P3 - Minor">P3 - Minor</option>
          </select>
        </div>
      </div>

      {/* Main Split: High-density Jira Grid + Selected Quick Preview */}
      {filteredBugs.length === 0 ? (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-10 text-center">
          <p className="text-base font-medium text-slate-900 dark:text-slate-100">
            No Jira bugs match your current filters.
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Clear your search query or submit a new bug report to test ForgeMIND triage.
          </p>
          <div className="mt-4 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setSeverityFilter('all');
                setSearchQuery('');
              }}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={onOpenNewBug}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
            >
              New Bug Report
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Bug Table */}
          <div className="xl:col-span-8 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 whitespace-nowrap">Key</th>
                    <th className="py-3 px-4">Summary</th>
                    <th className="py-3 px-4 whitespace-nowrap">Severity</th>
                    <th className="py-3 px-4 whitespace-nowrap">Assignee</th>
                    <th className="py-3 px-4 whitespace-nowrap">State</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {filteredBugs.map((bug) => {
                    const isSelected = selectedBug?.key === bug.key;
                    const isTriaging = triagingKey === bug.key;
                    const assignee = bug.assigneeId ? engineerMap.get(bug.assigneeId) : null;
                    const statusInfo = getStatusIndicator(bug.status);
                    const StatusIcon = statusInfo.Icon;

                    return (
                      <tr
                        key={bug.key}
                        onClick={() => onSelectBug(bug.key)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap tabular-nums">
                          {bug.key}
                        </td>
                        <td className="py-3 px-4 min-w-[240px]">
                          <div className="font-medium text-slate-900 dark:text-slate-100 line-clamp-1">
                            {bug.summary}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            <span>{bug.component}</span>
                            {bug.duplicateOf && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-purple-700 dark:text-purple-400">
                                  Dup of {bug.duplicateOf}
                                </span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className={`py-3 px-4 text-xs whitespace-nowrap ${getSeverityTextClass(bug.severity)}`}>
                          {bug.severity}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {assignee ? (
                            <div className="flex items-center gap-2">
                              <img
                                src={assignee.avatar}
                                alt={assignee.name}
                                referrerPolicy="no-referrer"
                                className="h-6 w-6 rounded-full object-cover bg-slate-200 dark:bg-slate-700 shrink-0"
                              />
                              <span className="text-xs text-slate-700 dark:text-slate-200">
                                {assignee.name}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Unassigned</span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusInfo.colorClass}`}>
                            <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                            <span>{statusInfo.label}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectBug(bug.key);
                              void onRunTriage(bug.key);
                            }}
                            disabled={isTriaging || batchTriaging}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                          >
                            {isTriaging ? (
                              <>
                                <Loader2 className="h-3 w-3 animate-spin text-blue-600" />
                                <span>Analyzing</span>
                              </>
                            ) : (
                              <span>{bug.triage ? 'Re-Triage' : 'AI Triage'}</span>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Inspection Panel */}
          {selectedBug && (
            <div className="xl:col-span-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                      {selectedBug.key}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedBug.environment}</span>
                  </div>
                  <h2 className="mt-1.5 text-base font-display font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {selectedBug.summary}
                  </h2>
                </div>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedBug.description}
              </p>

              {selectedBug.stackTrace && (
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                    Captured Stack Trace
                  </div>
                  <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-xs overflow-x-auto leading-relaxed">
                    {selectedBug.stackTrace}
                  </pre>
                </div>
              )}

              {selectedBug.triage ? (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-500 dark:text-slate-400">
                      AI Diagnosis Summary
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      SLA {selectedBug.triage.slaTarget}
                    </span>
                  </div>

                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                    {selectedBug.triage.rootCauseHypothesis}
                  </p>

                  {selectedBug.triage.duplicateMatchKey &&
                    selectedBug.triage.duplicateConfidence >= 50 && (
                      <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200">
                        <div className="font-semibold">
                          Duplicate Candidate: {selectedBug.triage.duplicateMatchKey} ({selectedBug.triage.duplicateConfidence}% match)
                        </div>
                        {selectedBug.triage.duplicateReason && (
                          <p className="mt-1 text-amber-800 dark:text-amber-300">
                            {selectedBug.triage.duplicateReason}
                          </p>
                        )}
                      </div>
                    )}

                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Labels: {selectedBug.triage.labels.join(' · ')}
                  </div>
                </div>
              ) : (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  Not yet analyzed by ForgeMIND AI. Run AI Triage to classify severity, locate root cause, and match an owner.
                </div>
              )}

              <div className="pt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void onRunTriage(selectedBug.key)}
                  disabled={triagingKey === selectedBug.key}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer"
                >
                  {triagingKey === selectedBug.key ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  <span>{selectedBug.triage ? 'Re-Run AI Triage' : 'Run AI Triage'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenSimulator(selectedBug.key)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Open Panel</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
