import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Engineer, TriageRule } from '../types/forgemind';

interface RoutingRulesViewProps {
  engineers: Engineer[];
  rules: TriageRule[];
  onToggleRule: (id: string) => void;
  onAddRule: (rule: { name: string; condition: string; action: string }) => void;
  onDeleteRule: (id: string) => void;
}

export function RoutingRulesView({
  engineers,
  rules,
  onToggleRule,
  onAddRule,
  onDeleteRule,
}: RoutingRulesViewProps) {
  const [name, setName] = useState('');
  const [condition, setCondition] = useState('');
  const [action, setAction] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !condition.trim() || !action.trim()) {
      setFormError('Please fill in the rule name, trigger condition, and enforced action.');
      return;
    }
    onAddRule({
      name: name.trim(),
      condition: condition.trim(),
      action: action.trim(),
    });
    setName('');
    setCondition('');
    setAction('');
    setFormError(null);
    setShowAddForm(false);
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Engineer Routing Matrix & Triage Policies
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Configure domain ownership, workload capacity, and automation policies injected directly into ForgeMIND Gemini prompts.
        </p>
      </div>

      {/* Team Roster */}
      <section className="space-y-4">
        <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
          On-Call Engineering Roster
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {engineers.map((eng) => {
            const utilization = Math.min(100, Math.round((eng.activeBugs / eng.maxCapacity) * 100));
            return (
              <div
                key={eng.id}
                className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src={eng.avatar}
                      alt={eng.name}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded-full object-cover bg-slate-200 dark:bg-slate-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {eng.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {eng.role}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {eng.activeBugs} / {eng.maxCapacity} bugs
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Avg {eng.avgResolutionHours}h MTTR
                    </div>
                  </div>
                </div>

                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      utilization >= 80
                        ? 'bg-amber-600'
                        : 'bg-blue-600'
                    }`}
                    style={{ width: `${utilization}%` }}
                  />
                </div>

                <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Components: </span>
                    <span className="font-mono">{eng.components.join(' · ')}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Expertise: </span>
                    <span>{eng.expertise.join(' · ')}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Policy Rules */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            Autonomous Triage Policy Rules
          </h2>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Policy Rule</span>
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleSubmit}
            className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            {formError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                {formError}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Rule Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. Security Vulnerability Fast-Track"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Trigger Condition
                </label>
                <input
                  type="text"
                  value={condition}
                  onChange={(e) => {
                    setCondition(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. XSS, CSRF, or auth leak detected"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Enforced Action
                </label>
                <input
                  type="text"
                  value={action}
                  onChange={(e) => {
                    setAction(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. Set P0 - Blocker & label security"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setShowAddForm(false);
                }}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
              >
                Save Rule
              </button>
            </div>
          </form>
        )}

        <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {rule.name}
                  </span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {rule.triggerCount} triggers
                  </span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  When: {rule.condition} · Action: {rule.action}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  role="switch"
                  aria-checked={rule.enabled}
                  onClick={() => onToggleRule(rule.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    rule.enabled
                      ? 'bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/60 dark:border-blue-800 dark:text-blue-300'
                      : 'bg-slate-100 border-slate-200 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400'
                  }`}
                >
                  {rule.enabled ? 'Enabled' : 'Paused'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteRule(rule.id)}
                  aria-label={`Delete rule ${rule.name}`}
                  className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
