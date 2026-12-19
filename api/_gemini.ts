import { GoogleGenAI } from '@google/genai';

export interface ApiRequest {
  method?: string;
  body?: Record<string, unknown>;
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
  write: (chunk: string) => boolean;
  end: () => void;
  headersSent?: boolean;
}

export function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function isRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.toLowerCase().includes('rate limit') ||
    raw.toLowerCase().includes('quota')
  );
}

export function isTransientHighDemandError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.toLowerCase().includes('high demand') ||
    raw.toLowerCase().includes('overloaded') ||
    raw.includes('ECONNRESET')
  );
}

export function shouldFallbackModel(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    isTransientHighDemandError(err) ||
    isRateLimitError(err) ||
    raw.toLowerCase().includes('timeout') ||
    raw.toLowerCase().includes('timed out')
  );
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface ModelInteractionRequest {
  model: string;
  input: unknown;
  system_instruction?: string;
  generation_config?: {
    thinking_level?: 'low' | 'medium' | 'high';
    [key: string]: unknown;
  };
  response_format?: unknown;
  store?: boolean;
}

export async function createInteractionWithRetry(
  ai: GoogleGenAI,
  params: ModelInteractionRequest
) {
  // Fast mode routes directly to gemini-3.5-flash-lite for sub-second reliability
  if (params.model === 'gemini-4-hydrogen' && params.generation_config?.thinking_level === 'low') {
    const { thinking_level: _ignored, ...restConfig } = params.generation_config ?? {};
    const fastParams: ModelInteractionRequest = {
      ...params,
      model: 'gemini-3.5-flash-lite',
      generation_config: Object.keys(restConfig).length > 0 ? restConfig : undefined,
    };
    const result = await ai.interactions.create(
      fastParams as Parameters<GoogleGenAI['interactions']['create']>[0]
    );
    return { result, usedModel: 'gemini-3.5-flash-lite' };
  }

  let lastError: unknown;

  try {
    const call = ai.interactions.create(
      params as Parameters<GoogleGenAI['interactions']['create']>[0]
    );
    const result =
      params.model === 'gemini-4-hydrogen'
        ? await withTimeout(call, 12000, 'gemini-4-hydrogen')
        : await call;
    return { result, usedModel: params.model };
  } catch (err) {
    lastError = err;
  }

  if (shouldFallbackModel(lastError) && params.model === 'gemini-4-hydrogen') {
    const { thinking_level: _ignored, ...restConfig } = params.generation_config ?? {};
    const fallbackParams: ModelInteractionRequest = {
      ...params,
      model: 'gemini-3.5-flash-lite',
      generation_config: Object.keys(restConfig).length > 0 ? restConfig : undefined,
    };
    const result = await ai.interactions.create(
      fallbackParams as Parameters<GoogleGenAI['interactions']['create']>[0]
    );
    return { result, usedModel: 'gemini-3.5-flash-lite (fallback)' };
  }

  throw lastError;
}

export function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      message: 'Gemini API key is missing. Add GEMINI_API_KEY in Project Environment Variables.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API authorization failed. Verify GEMINI_API_KEY in Environment Variables.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please retry in a few seconds.',
    };
  }
  if (isTransientHighDemandError(err)) {
    return {
      status: 503,
      message: 'Gemini servers are experiencing temporary high traffic. Please retry in a few seconds.',
    };
  }
  return {
    status: 500,
    message: raw || 'Failed to complete AI request.',
  };
}

export function extractThoughtSummary(steps: unknown): string {
  if (!Array.isArray(steps)) return '';
  const parts: string[] = [];
  for (const step of steps) {
    if (step && typeof step === 'object' && 'type' in step && (step as { type: string }).type === 'thought') {
      const summary = (step as { summary?: Array<{ type?: string; text?: string }> }).summary;
      if (Array.isArray(summary)) {
        const text = summary
          .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
          .map((c) => c.text)
          .join('');
        if (text) parts.push(text);
      }
    }
  }
  return parts.join('\n').trim();
}

export function parseDataUrl(dataUrl?: unknown): { mimeType: string; data: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

export function safeParseJson<T = Record<string, unknown>>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new Error('Model returned malformed JSON output. Please retry.');
  }
}

export interface SanitizedTriageOutput {
  severity: string;
  blastRadius: string;
  securityRisk: string;
  estimatedFixHours: number;
  component: string;
  suggestedJiraComment: string;
  labels: string[];
  suspectedFiles: string[];
  reproductionSteps: string[];
  recommendedAssigneeId: string;
  duplicateMatchKey: string | null;
  duplicateConfidence: number;
  duplicateReason: string | null;
  [key: string]: unknown;
}

export function sanitizeTriageResult(
  parsed: Record<string, unknown>,
  bugKey: string | undefined,
  existingBugs: Array<Record<string, unknown>>,
  engineers: Array<Record<string, unknown>>
): SanitizedTriageOutput {
  const validSeverities = new Set(['P0 - Blocker', 'P1 - Critical', 'P2 - Major', 'P3 - Minor']);
  const validBlast = new Set(['Localized', 'Service-Wide', 'Cross-Platform']);
  const validRisk = new Set(['None', 'Low', 'Elevated', 'Critical']);

  const validBugKeys = new Set(
    existingBugs
      .map((b) => (typeof b.key === 'string' ? b.key : ''))
      .filter((k) => Boolean(k) && k !== bugKey)
  );
  const rawDupKey = typeof parsed.duplicateMatchKey === 'string' ? parsed.duplicateMatchKey.trim() : '';
  const hasValidDup = Boolean(rawDupKey) && validBugKeys.has(rawDupKey);

  const validEngineerIds = engineers
    .map((e) => (typeof e.id === 'string' ? e.id : ''))
    .filter(Boolean);
  const rawAssignee = typeof parsed.recommendedAssigneeId === 'string' ? parsed.recommendedAssigneeId.trim() : '';
  const safeAssignee = validEngineerIds.includes(rawAssignee)
    ? rawAssignee
    : validEngineerIds[0] || rawAssignee;

  const rawConfidence = Number(parsed.duplicateConfidence);
  const safeConfidence = hasValidDup && Number.isFinite(rawConfidence)
    ? Math.max(0, Math.min(100, Math.round(rawConfidence)))
    : 0;

  const rawHours = Number(parsed.estimatedFixHours);
  const safeHours = Number.isFinite(rawHours) && rawHours > 0 ? Math.round(rawHours * 10) / 10 : 2;

  return {
    ...parsed,
    severity: validSeverities.has(String(parsed.severity)) ? String(parsed.severity) : 'P2 - Major',
    blastRadius: validBlast.has(String(parsed.blastRadius)) ? String(parsed.blastRadius) : 'Localized',
    securityRisk: validRisk.has(String(parsed.securityRisk)) ? String(parsed.securityRisk) : 'None',
    estimatedFixHours: safeHours,
    component:
      typeof parsed.component === 'string' && parsed.component.trim()
        ? parsed.component.trim()
        : 'core-service',
    suggestedJiraComment:
      typeof parsed.suggestedJiraComment === 'string' ? parsed.suggestedJiraComment.trim() : '',
    labels: Array.isArray(parsed.labels)
      ? parsed.labels.filter((l): l is string => typeof l === 'string' && l.trim().length > 0).slice(0, 6)
      : [],
    suspectedFiles: Array.isArray(parsed.suspectedFiles)
      ? parsed.suspectedFiles.filter((f): f is string => typeof f === 'string' && f.trim().length > 0).slice(0, 5)
      : [],
    reproductionSteps: Array.isArray(parsed.reproductionSteps)
      ? parsed.reproductionSteps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 6)
      : [],
    recommendedAssigneeId: safeAssignee,
    duplicateMatchKey: hasValidDup ? rawDupKey : null,
    duplicateConfidence: safeConfidence,
    duplicateReason: hasValidDup && typeof parsed.duplicateReason === 'string' && parsed.duplicateReason.trim()
      ? parsed.duplicateReason.trim()
      : null,
  };
}

export const triageResponseSchema = {
  type: 'object',
  properties: {
    severity: {
      type: 'string',
      enum: ['P0 - Blocker', 'P1 - Critical', 'P2 - Major', 'P3 - Minor'],
    },
    slaTarget: { type: 'string' },
    blastRadius: {
      type: 'string',
      enum: ['Localized', 'Service-Wide', 'Cross-Platform'],
    },
    securityRisk: {
      type: 'string',
      enum: ['None', 'Low', 'Elevated', 'Critical'],
    },
    estimatedFixHours: { type: 'number' },
    component: { type: 'string' },
    labels: { type: 'array', items: { type: 'string' } },
    recommendedAssigneeId: { type: 'string' },
    assigneeReason: { type: 'string' },
    rootCauseHypothesis: { type: 'string' },
    suspectedFiles: { type: 'array', items: { type: 'string' } },
    duplicateMatchKey: { type: 'string' },
    duplicateConfidence: { type: 'integer' },
    duplicateReason: { type: 'string' },
    reproductionSteps: { type: 'array', items: { type: 'string' } },
    suggestedJiraComment: { type: 'string' },
    slackAlertDraft: { type: 'string' },
    recommendedJql: { type: 'string' },
  },
  required: [
    'severity',
    'slaTarget',
    'blastRadius',
    'securityRisk',
    'estimatedFixHours',
    'component',
    'labels',
    'recommendedAssigneeId',
    'assigneeReason',
    'rootCauseHypothesis',
    'suspectedFiles',
    'duplicateMatchKey',
    'duplicateConfidence',
    'duplicateReason',
    'reproductionSteps',
    'suggestedJiraComment',
    'slackAlertDraft',
    'recommendedJql',
  ],
};
