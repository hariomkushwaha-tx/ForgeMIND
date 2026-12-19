import React, { useState } from 'react';
import { ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import type { ReasoningDepth } from '../types/forgemind';

interface NewBugModalProps {
  open: boolean;
  onClose: () => void;
  onCreateBug: (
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
  ) => Promise<void>;
}

const SAMPLE_BUG_PRESETS = [
  {
    label: 'Kubernetes HPA Thrashing',
    summary: 'API gateway pods oscillate between 4 and 24 replicas every 90 seconds under steady load',
    environment: 'Production · EKS us-west-2',
    reporter: 'Karan Mehta (Platform SRE)',
    description:
      'Custom Prometheus CPU metric spikes during Node.js GC pauses, triggering premature HPA scale-out followed by immediate scale-down termination before requests drain.',
    stackTrace: `E1217 16:52:11.402193 horizontal_pod_autoscaler: scale-down aborted, pod api-gw-7d9f8c still draining 184 active connections`,
  },
  {
    label: 'React Hydration Mismatch',
    summary: 'Jira dashboard crashes with React error #418 on timezone-sensitive sprint dates',
    environment: 'Production · Chrome 131',
    reporter: 'Nadia Kim (Frontend QA)',
    description:
      'Users in UTC+05:30 experience an uncaught hydration mismatch because server-rendered sprint end dates format in UTC while client initializes in local browser timezone.',
    stackTrace: `Error: Minified React error #418; Hydration failed because the server rendered text didn't match the client
  at hydrateRoot (react-dom/client.js:184:9)
  at SprintCountdown (src/components/SprintCountdown.tsx:31:14)`,
  },
  {
    label: 'SSRF via Webhook URL',
    summary: 'Custom webhook integration allows internal AWS metadata IP 169.254.169.254 bypass via DNS rebinding',
    environment: 'Production · Webhook Worker',
    reporter: 'Arjun Nair (AppSec)',
    description:
      'The webhook validator checks the hostname before fetch(), but does not pin the resolved IP or block link-local CIDR ranges after HTTP 302 redirects.',
    stackTrace: `SecurityAuditWarning: outbound fetch followed redirect to http://169.254.169.254/latest/meta-data/
  at dispatchWebhook (src/webhooks/dispatcher.ts:92:18)`,
  },
];

export function NewBugModal({ open, onClose, onCreateBug }: NewBugModalProps) {
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [stackTrace, setStackTrace] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | undefined>(undefined);
  const [screenshotMeta, setScreenshotMeta] = useState<string | null>(null);
  const [environment, setEnvironment] = useState('Production · Web + API');
  const [reporter, setReporter] = useState('Engineering QA');
  const [autoTriageNow, setAutoTriageNow] = useState(true);
  const [reasoningDepth, setReasoningDepth] = useState<ReasoningDepth>('high');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleApplyPreset = (preset: (typeof SAMPLE_BUG_PRESETS)[number]) => {
    setSummary(preset.summary);
    setDescription(preset.description);
    setStackTrace(preset.stackTrace);
    setEnvironment(preset.environment);
    setReporter(preset.reporter);
    setError(null);
  };

  const compressScreenshot = (file: File): Promise<{ dataUrl: string; kb: number }> =>
    new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1280;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = Math.min(maxDim / width, maxDim / height);
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas compression unavailable in this browser.'));
            return;
          }
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          const approxKb = Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));
          resolve({ dataUrl, kb: approxKb });
        } catch {
          reject(new Error('Failed to process screenshot image.'));
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Could not read image file. Please attach a valid PNG or JPG screenshot.'));
      };
      img.src = objectUrl;
    });

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a PNG, JPG, or WebP image file.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Source screenshot must be under 10 MB.');
      return;
    }
    try {
      const { dataUrl, kb } = await compressScreenshot(file);
      setScreenshotDataUrl(dataUrl);
      setScreenshotMeta(`Optimized for Gemini Vision (${kb} KB)`);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach screenshot.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim() || !description.trim()) {
      setError('Please enter both a bug summary and description.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreateBug(
        {
          summary: summary.trim(),
          description: description.trim(),
          stackTrace: stackTrace.trim(),
          screenshotDataUrl,
          environment: environment.trim() || 'Production',
          reporter: reporter.trim() || 'QA Engineer',
        },
        autoTriageNow,
        reasoningDepth
      );
      setSummary('');
      setDescription('');
      setStackTrace('');
      setScreenshotDataUrl(undefined);
      setScreenshotMeta(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create bug report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-bug-title"
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2
              id="new-bug-title"
              className="text-lg font-display font-bold text-slate-900 dark:text-slate-100"
            >
              Submit Jira Bug Report
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Supports stack traces and error screenshots for multimodal Gemini triage.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Quick Fill Preset:
            </span>
            {SAMPLE_BUG_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Summary
            </label>
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="e.g. Checkout fails with 500 when promo code expires mid-session"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Environment
              </label>
              <input
                type="text"
                value={environment}
                onChange={(e) => setEnvironment(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Reporter
              </label>
              <input
                type="text"
                value={reporter}
                onChange={(e) => setReporter(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Description & Observed Impact
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe steps, affected customers, and expected behavior..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Stack Trace / Error Logs (Optional)
            </label>
            <textarea
              rows={3}
              value={stackTrace}
              onChange={(e) => setStackTrace(e.target.value)}
              placeholder="Paste stack trace or error log lines..."
              className="w-full px-3 py-2 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-950 text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* Multimodal Error Screenshot Attachment */}
          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Error Screenshot / Console Capture (Optional, Multimodal AI)
            </div>
            {screenshotDataUrl ? (
              <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={screenshotDataUrl}
                    alt="Attached bug screenshot"
                    className="h-12 w-16 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                  <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    {screenshotMeta || 'Screenshot attached for Gemini Vision analysis'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setScreenshotDataUrl(undefined);
                    setScreenshotMeta(null);
                  }}
                  aria-label="Remove screenshot"
                  className="p-1.5 rounded-md text-slate-500 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors">
                <ImagePlus className="h-4 w-4 text-blue-600" />
                <span>Attach UI crash or browser console screenshot (PNG/JPG)</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageChange}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoTriageNow}
                onChange={(e) => setAutoTriageNow(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Run ForgeMIND AI triage immediately</span>
            </label>

            {autoTriageNow && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => setReasoningDepth('low')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    reasoningDepth === 'low'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Fast Triage
                </button>
                <button
                  type="button"
                  onClick={() => setReasoningDepth('high')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    reasoningDepth === 'high'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Deep Reasoning
                </button>
              </div>
            )}
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? 'Creating & Triaging...' : 'Create Jira Bug'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
