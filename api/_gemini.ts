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

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  const delays = [700, 1500];
  let lastError: unknown;

  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      const result = await ai.interactions.create(
        params as Parameters<GoogleGenAI['interactions']['create']>[0]
      );
      return { result, usedModel: params.model };
    } catch (err) {
      lastError = err;
      if (!isTransientHighDemandError(err) || attempt === delays.length) {
        break;
      }
      await sleep(delays[attempt]);
    }
  }

  if (isTransientHighDemandError(lastError) && params.model === 'gemini-4-hydrogen') {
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
