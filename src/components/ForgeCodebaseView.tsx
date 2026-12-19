import React, { useState } from 'react';
import { Check, Copy, Download, FileCode2, Terminal } from 'lucide-react';
import { FORGE_PROJECT_FILES } from '../data/seedData';
import { copyToClipboard } from '../utils/uiHelpers';

export function ForgeCodebaseView() {
  const [activePath, setActivePath] = useState(FORGE_PROJECT_FILES[0].path);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const activeFile =
    FORGE_PROJECT_FILES.find((f) => f.path === activePath) ?? FORGE_PROJECT_FILES[0];

  const handleCopyFile = async () => {
    const ok = await copyToClipboard(activeFile.content);
    if (ok) {
      setCopiedPath(activeFile.path);
      window.setTimeout(() => setCopiedPath(null), 1800);
    }
  };

  const handleDownloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.split('/').pop() || 'forge-file.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadBootstrapScript = () => {
    const lines = [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      'APP_DIR="forgemind-forge-app"',
      'mkdir -p "$APP_DIR"',
      'cd "$APP_DIR"',
    ];
    FORGE_PROJECT_FILES.forEach((file) => {
      lines.push(`mkdir -p "$(dirname "${file.path}")"`);
      lines.push(`cat <<'FORGEMIND_EOF' > "${file.path}"`);
      lines.push(file.content);
      lines.push('FORGEMIND_EOF');
    });
    lines.push('echo ""');
    lines.push('echo "ForgeMIND Atlassian Forge project generated in ./$APP_DIR"');
    lines.push('echo "Next steps:"');
    lines.push('echo "  1. cd $APP_DIR && npm install"');
    lines.push('echo "  2. forge login && forge register"');
    lines.push('echo "  3. forge variables set GEMINI_API_KEY <YOUR_GEMINI_API_KEY>"');
    lines.push('echo "  4. forge deploy && forge install --product jira --site your-domain.atlassian.net"');

    handleDownloadFile('setup-forgemind-forge.sh', lines.join('\n'));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Atlassian Forge Plugin Source & Deployment
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Production-ready Forge manifest, <span className="font-mono text-xs">avi:jira:created:issue</span> trigger, Resolver, and UI Kit 2 panel ready for Codegeist 2026 submission.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadBootstrapScript}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          <span>Download Forge Bundle (.sh)</span>
        </button>
      </div>

      {/* Forge CLI Quickstart */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
          <Terminal className="h-4 w-4 text-blue-600" />
          <span>Atlassian Forge CLI Deployment Commands</span>
        </div>
        <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-200 font-mono text-xs overflow-x-auto leading-relaxed">
{`npm install -g @forge/cli
forge login
forge register
forge variables set GEMINI_API_KEY "<YOUR_GEMINI_KEY>"
forge deploy
forge install --product jira --site your-domain.atlassian.net`}
        </pre>
      </div>

      {/* File Explorer + Code Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-3 space-y-1 bg-slate-50/70 dark:bg-slate-950/40">
          <div className="px-3 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            Forge App Files
          </div>
          {FORGE_PROJECT_FILES.map((file) => {
            const isActive = file.path === activeFile.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setActivePath(file.path)}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left font-mono text-xs transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{file.path}</span>
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-8 flex flex-col min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <div className="min-w-0">
              <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {activeFile.path}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeFile.description}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleDownloadFile(activeFile.path, activeFile.content)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={handleCopyFile}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {copiedPath === activeFile.path ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedPath === activeFile.path ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <pre className="p-5 bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed flex-1">
            {activeFile.content}
          </pre>
        </div>
      </div>
    </div>
  );
}
