import React from 'react';
import { Menu, Plus } from 'lucide-react';
import type { WorkspaceTab } from '../types/forgemind';

interface TopBarProps {
  activeTab: WorkspaceTab;
  selectedBugKey: string | null;
  onOpenMobileNav: () => void;
  onOpenNewBug: () => void;
}

const TAB_TITLES: Record<WorkspaceTab, string> = {
  queue: 'Triage Queue',
  simulator: 'Jira Issue Panel',
  rovo: 'Rovo Agent',
  clusters: 'Duplicate Clusters',
  routing: 'Routing & Rules',
  codebase: 'Forge Codebase',
};

export function TopBar({
  activeTab,
  selectedBugKey,
  onOpenMobileNav,
  onOpenNewBug,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-3 sm:gap-6">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open workspace navigation"
          className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          <Menu className="h-4 w-4" />
        </button>

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 sm:gap-2 text-sm text-slate-500 dark:text-slate-400 min-w-0"
        >
          <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            ForgeMIND
          </span>
          <span aria-hidden="true" className="shrink-0">/</span>
          <span className="truncate">{TAB_TITLES[activeTab]}</span>
          {activeTab === 'simulator' && selectedBugKey && (
            <>
              <span aria-hidden="true" className="hidden sm:inline shrink-0">/</span>
              <span className="hidden sm:inline font-mono text-xs font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                {selectedBugKey}
              </span>
            </>
          )}
        </nav>
      </div>

      <button
        type="button"
        onClick={onOpenNewBug}
        className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Plus className="h-4 w-4" />
        <span>New Bug</span>
        <span className="hidden sm:inline">Report</span>
      </button>
    </header>
  );
}
