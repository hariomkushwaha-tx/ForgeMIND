import React from 'react';
import {
  Bot,
  Code2,
  GitMerge,
  Inbox,
  Layers,
  Moon,
  RotateCcw,
  Sliders,
  Sun,
  X,
} from 'lucide-react';
import type { WorkspaceTab } from '../types/forgemind';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  untriagedCount: number;
  duplicateCount: number;
  darkMode: boolean;
  onToggleTheme: () => void;
  onResetWorkspace: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'queue', label: 'Triage Queue', icon: Inbox },
  { id: 'simulator', label: 'Jira Issue Panel', icon: Layers },
  { id: 'rovo', label: 'Rovo Agent', icon: Bot },
  { id: 'clusters', label: 'Duplicate Clusters', icon: GitMerge },
  { id: 'routing', label: 'Routing & Rules', icon: Sliders },
  { id: 'codebase', label: 'Forge Codebase', icon: Code2 },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  untriagedCount,
  duplicateCount,
  darkMode,
  onToggleTheme,
  onResetWorkspace,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const sidebarBody = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div>
        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white font-display font-bold text-sm">
              FM
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              ForgeMIND
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-3 py-4">
          <p className="px-3 pb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            Atlassian Jira Workspace
          </p>
          <nav className="space-y-1" aria-label="Workspace sections">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const count =
                item.id === 'queue'
                  ? untriagedCount
                  : item.id === 'clusters'
                    ? duplicateCount
                    : 0;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {count > 0 && (
                    <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="px-2 pb-2 text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
          <div className="font-medium text-slate-700 dark:text-slate-200">
            Project FM · Jira Cloud
          </div>
          <div>Forge App · Codegeist 2026</div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
          </button>

          <button
            type="button"
            onClick={onResetWorkspace}
            title="Reset demo backlog"
            aria-label="Reset demo backlog"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
