import React, { useMemo, useState } from 'react';
import { ArrowUpRight, GitMerge, Loader2, RefreshCw } from 'lucide-react';
import type { DigestReport, JiraBug } from '../types/forgemind';

interface DuplicateClustersViewProps {
  bugs: JiraBug[];
  digest: DigestReport | null;
  loadingDigest: boolean;
  onGenerateDigest: () => Promise<void>;
  onOpenIssue: (key: string) => void;
  onLinkDuplicate: (bugKey: string, parentKey: string) => void;
}

export function DuplicateClustersView({
  bugs,
  digest,
  loadingDigest,
  onGenerateDigest,
  onOpenIssue,
  onLinkDuplicate,
}: DuplicateClustersViewProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'duplicates'>('all');

  const duplicateCandidates = useMemo(() => {
    return bugs.filter(
      (b) => b.duplicateOf || (b.triage?.duplicateMatchKey && b.triage.duplicateConfidence >= 50)
    );
  }, [bugs]);

  const componentGroups = useMemo(() => {
    const groups = new Map<string, JiraBug[]>();
    bugs.forEach((b) => {
      if (filterMode === 'duplicates' && !b.duplicateOf && !(b.triage?.duplicateMatchKey && b.triage.duplicateConfidence >= 50)) {
        return;
      }
      const key = b.component || 'Unassigned';
      const list = groups.get(key) ?? [];
      list.push(b);
      groups.set(key, list);
    });
    return Array.from(groups.entries());
  }, [bugs, filterMode]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Duplicate Clusters & Release Digest
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Group semantically overlapping Jira bug reports by root cause and synthesize an executive release readiness briefing.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onGenerateDigest()}
          disabled={loadingDigest}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {loadingDigest ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          <span>{loadingDigest ? 'Synthesizing Digest...' : 'Generate Sprint Digest'}</span>
        </button>
      </div>

      {/* Gemini Release Digest */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-6">
        {!digest ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Sprint Release Readiness Briefing
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Run Gemini across your current Jira backlog to detect release blockers, duplicate clusters, and immediate engineering actions.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onGenerateDigest()}
              disabled={loadingDigest}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              Run Analysis
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Gemini Release Intelligence
                </div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-slate-100">
                  Release Readiness: {digest.releaseReadiness}
                </h2>
              </div>
              <span
                className={`text-xs font-semibold ${
                  digest.releaseReadiness === 'Blocked'
                    ? 'text-red-700 dark:text-red-400'
                    : digest.releaseReadiness === 'At Risk'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                Status: {digest.releaseReadiness}
              </span>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {digest.executiveSummary}
            </p>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Top Root-Cause Clusters
                </h3>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {digest.topClusters.map((cluster, idx) => (
                    <div key={idx} className="p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {cluster.title}
                        </span>
                        <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
                          {cluster.relatedKeys.join(', ')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {cluster.impact} · Owner: {cluster.recommendedOwner}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Immediate Actions Before Release Cut
                </h3>
                <ol className="space-y-2 text-sm text-slate-700 dark:text-slate-300 list-decimal list-inside border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                  {digest.immediateActions.map((action, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {action}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Semantic Duplicate Candidates */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            Detected Semantic Duplicate Pairs ({duplicateCandidates.length})
          </h2>
        </div>

        {duplicateCandidates.length === 0 ? (
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-6 text-sm text-slate-500 dark:text-slate-400">
            No duplicate pairs flagged yet. Run AI Triage on untriaged issues like FM-108, FM-107, or FM-106 to detect overlaps with parent bugs FM-103 and FM-102.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {duplicateCandidates.map((bug) => {
              const targetKey = bug.duplicateOf ?? bug.triage?.duplicateMatchKey ?? '';
              const confidence = bug.triage?.duplicateConfidence ?? 100;
              return (
                <div
                  key={bug.key}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-purple-700 dark:text-purple-400">
                      <GitMerge className="h-3.5 w-3.5" />
                      <span>
                        {bug.key} -&gt; {targetKey}
                      </span>
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {confidence}% match
                    </span>
                  </div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {bug.summary}
                  </div>
                  {bug.triage?.duplicateReason && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {bug.triage.duplicateReason}
                    </p>
                  )}
                  <div className="pt-2 flex items-center gap-2.5">
                    {!bug.duplicateOf && targetKey && (
                      <button
                        type="button"
                        onClick={() => onLinkDuplicate(bug.key, targetKey)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                      >
                        Confirm & Link Duplicate
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenIssue(bug.key)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <span>Inspect Issue</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Component Grouping */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            Issues by Subsystem Component
          </h2>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                filterMode === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              All Components
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('duplicates')}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                filterMode === 'duplicates'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Duplicates Only
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {componentGroups.map(([comp, items]) => (
            <div
              key={comp}
              className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {comp}
                </span>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {items.length} issues
                </span>
              </div>
              <div className="space-y-2">
                {items.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onOpenIssue(item.key)}
                    className="w-full text-left p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {item.key}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">{item.severity}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-700 dark:text-slate-300 line-clamp-1">
                      {item.summary}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
