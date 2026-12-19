import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.toLowerCase().includes('rate limit') ||
    raw.toLowerCase().includes('quota')
  );
}

function isTransientHighDemandError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.toLowerCase().includes('high demand') ||
    raw.toLowerCase().includes('overloaded') ||
    raw.includes('ECONNRESET')
  );
}

function shouldFallbackModel(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    isTransientHighDemandError(err) ||
    isRateLimitError(err) ||
    raw.toLowerCase().includes('timeout') ||
    raw.toLowerCase().includes('timed out')
  );
}

function sleep(ms: number) {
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

interface ModelInteractionRequest {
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

async function createInteractionWithRetry(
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

  // If primary model is rate-limited (429), overloaded (503), or times out, fall back to gemini-3.5-flash-lite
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

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      message: 'Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'Gemini API authorization failed. Please verify GEMINI_API_KEY in Settings > Secrets.',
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
      message: 'Gemini servers are experiencing temporary high traffic. Automatic retries failed — please click again in a few seconds.',
    };
  }
  return {
    status: 500,
    message: raw || 'Failed to complete AI triage request.',
  };
}

function extractThoughtSummary(steps: unknown): string {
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

function parseDataUrl(dataUrl?: string): { mimeType: string; data: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function safeParseJson<T = Record<string, unknown>>(rawText: string): T {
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

interface SanitizedTriageOutput {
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

function sanitizeTriageResult(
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
  const safeConfidence =
    hasValidDup && Number.isFinite(rawConfidence)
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
    duplicateReason:
      hasValidDup && typeof parsed.duplicateReason === 'string' && parsed.duplicateReason.trim()
        ? parsed.duplicateReason.trim()
        : null,
  };
}

const triageResponseSchema = {
  type: 'object',
  properties: {
    severity: {
      type: 'string',
      enum: ['P0 - Blocker', 'P1 - Critical', 'P2 - Major', 'P3 - Minor'],
      description: 'Assigned Jira severity tier based on customer impact, data loss, security, or service outage.',
    },
    slaTarget: {
      type: 'string',
      description: 'Target response SLA such as "15 mins", "2 hours", "24 hours", or "1 sprint".',
    },
    blastRadius: {
      type: 'string',
      enum: ['Localized', 'Service-Wide', 'Cross-Platform'],
      description: 'Estimated scope of impact across systems and customers.',
    },
    securityRisk: {
      type: 'string',
      enum: ['None', 'Low', 'Elevated', 'Critical'],
      description: 'Security or auth/data integrity exposure level.',
    },
    estimatedFixHours: {
      type: 'number',
      description: 'Estimated engineering hours required to implement and verify a fix.',
    },
    component: {
      type: 'string',
      description: 'Primary engineering subsystem or Jira component affected.',
    },
    labels: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 5 concise kebab-case Jira labels.',
    },
    recommendedAssigneeId: {
      type: 'string',
      description: 'Exact id of the best-matched engineer from the provided roster.',
    },
    assigneeReason: {
      type: 'string',
      description: 'Concrete justification linking the engineer skills and capacity to the bug.',
    },
    rootCauseHypothesis: {
      type: 'string',
      description: 'Technical root-cause diagnosis inferred from the description, stack trace, and any attached screenshot.',
    },
    suspectedFiles: {
      type: 'array',
      items: { type: 'string' },
      description: '1 to 3 likely repository paths or modules involved.',
    },
    duplicateMatchKey: {
      type: 'string',
      description: 'Existing Jira key (e.g. FM-101) if semantically duplicate, or empty string if unique.',
    },
    duplicateConfidence: {
      type: 'integer',
      description: 'Confidence percentage from 0 to 100 that the bug duplicates duplicateMatchKey.',
    },
    duplicateReason: {
      type: 'string',
      description: 'Explanation of overlap with duplicateMatchKey, or empty string if unique.',
    },
    reproductionSteps: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 crisp, actionable reproduction and verification steps for the assignee.',
    },
    suggestedJiraComment: {
      type: 'string',
      description: 'Concise, professional Jira comment summarizing triage findings for the team.',
    },
    slackAlertDraft: {
      type: 'string',
      description: 'Short 1-2 sentence escalation message ready for the engineering Slack channel.',
    },
    recommendedJql: {
      type: 'string',
      description: 'Valid Atlassian JQL query to locate related issues in the same component or label.',
    },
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

app.post('/api/triage', async (req, res) => {
  try {
    const {
      bug,
      existingBugs = [],
      engineers = [],
      rules = [],
      reasoningDepth = 'high',
    } = req.body ?? {};
    if (!bug || !bug.summary) {
      res.status(400).json({ error: 'Bug summary and payload are required.' });
      return;
    }

    const ai = getGeminiClient();

    const peerBugsContext = (Array.isArray(existingBugs) ? existingBugs : [])
      .filter((item) => item.key !== bug.key)
      .slice(0, 15)
      .map(
        (item) =>
          `- ${item.key}: "${item.summary}" [Component: ${item.component || 'Unassigned'}, Severity: ${item.severity}] — ${String(item.description || '').slice(0, 180)}`
      )
      .join('\n');

    const rosterContext = (Array.isArray(engineers) ? engineers : [])
      .map(
        (eng) =>
          `- ID: "${eng.id}" | Name: ${eng.name} (${eng.role}) | Expertise: ${(eng.expertise || []).join(', ')} | Active Bugs: ${eng.activeBugs}/${eng.maxCapacity}`
      )
      .join('\n');

    const rulesContext = (Array.isArray(rules) ? rules : [])
      .filter((r) => r.enabled)
      .map((r) => `- ${r.name}: ${r.condition} -> ${r.action}`)
      .join('\n');

    const promptText = `Triage this incoming Jira Cloud bug report for ForgeMIND.

TARGET BUG:
Key: ${bug.key || 'NEW'}
Summary: ${bug.summary}
Environment: ${bug.environment || 'Production'}
Reporter: ${bug.reporter || 'QA'}
Current Component: ${bug.component || 'Unassigned'}
Description:
${bug.description || 'No description provided.'}

Stack Trace / Logs:
${bug.stackTrace || 'None attached.'}

EXISTING WORKSPACE BUGS (Check carefully for semantic duplicates):
${peerBugsContext || 'None'}

TEAM ROSTER (Pick recommendedAssigneeId from these exact IDs, balancing domain expertise and active workload):
${rosterContext || 'None'}

ACTIVE TRIAGE POLICY RULES:
${rulesContext || 'Standard triage policy'}

Return a precise, actionable engineering triage JSON object.`;

    const parsedImage = parseDataUrl(bug.screenshotDataUrl);
    const inputPayload = parsedImage
      ? [
          {
            type: 'image' as const,
            mime_type: parsedImage.mimeType,
            data: parsedImage.data,
          },
          {
            type: 'text' as const,
            text: `${promptText}\n\nNote: An error screenshot is attached. Inspect any console logs, HTTP status codes, stack traces, or UI layout failures visible in the image.`,
          },
        ]
      : promptText;

    const thinkingLevel = reasoningDepth === 'low' ? 'low' : 'high';

    const { result: interaction, usedModel } = await createInteractionWithRetry(ai, {
      model: 'gemini-4-hydrogen',
      system_instruction:
        'You are ForgeMIND, an autonomous Staff Software Engineer and Atlassian Forge Jira Triage Agent. Analyze bug reports, stack traces, attached error screenshots, duplicate candidates, and team expertise with clinical technical accuracy. Never invent non-existent engineer IDs or duplicate Jira keys.',
      input: inputPayload,
      generation_config: {
        thinking_level: thinkingLevel,
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: triageResponseSchema,
      },
    });

    const rawText = (interaction as { output_text?: string }).output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Empty response received from Gemini triage engine.' });
      return;
    }

    const parsed = safeParseJson<Record<string, unknown>>(rawText);
    const sanitized = sanitizeTriageResult(
      parsed,
      typeof bug.key === 'string' ? bug.key : undefined,
      Array.isArray(existingBugs) ? existingBugs : [],
      Array.isArray(engineers) ? engineers : []
    );
    const reasoningNotes = extractThoughtSummary((interaction as { steps?: unknown }).steps);

    res.json({
      triage: {
        ...sanitized,
        reasoningNotes: reasoningNotes || undefined,
        triagedAt: new Date().toISOString(),
        modelUsed: `${usedModel} (${thinkingLevel})`,
      },
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const autofixSchema = {
  type: 'object',
  properties: {
    targetFile: {
      type: 'string',
      description: 'Primary repository file path requiring the fix.',
    },
    patchExplanation: {
      type: 'string',
      description: 'Concise architectural explanation of how the patch prevents the failure mode.',
    },
    codePatch: {
      type: 'string',
      description: 'Clean, production-ready unified diff or TypeScript implementation snippet resolving the bug.',
    },
    unitTestCode: {
      type: 'string',
      description: 'Complete Vitest/Jest regression test verifying the fix and reproducing the race/edge condition.',
    },
    rollbackPlan: {
      type: 'string',
      description: 'Safe production rollback or feature-flag mitigation plan.',
    },
  },
  required: ['targetFile', 'patchExplanation', 'codePatch', 'unitTestCode', 'rollbackPlan'],
};

app.post('/api/autofix', async (req, res) => {
  try {
    const { bug } = req.body ?? {};
    if (!bug || !bug.summary) {
      res.status(400).json({ error: 'Bug payload is required to generate hotfix plan.' });
      return;
    }

    const ai = getGeminiClient();

    const prompt = `Generate a concrete hotfix patch and regression unit test for this Jira bug:

Key: ${bug.key}
Summary: ${bug.summary}
Component: ${bug.component || 'Unassigned'}
Root Cause Diagnosis: ${bug.triage?.rootCauseHypothesis || bug.description}
Suspected Files: ${(bug.triage?.suspectedFiles || []).join(', ') || 'Infer from stack trace'}

Description:
${bug.description}

Stack Trace:
${bug.stackTrace || 'N/A'}

Provide idiomatic TypeScript code, realistic error handling, and a thorough regression test.`;

    const { result: interaction } = await createInteractionWithRetry(ai, {
      model: 'gemini-4-hydrogen',
      system_instruction:
        'You are ForgeMIND Principal Remediation Engineer. Write clean, idiomatic TypeScript patches and deterministic regression tests tailored strictly to the bug stack trace and diagnosis.',
      input: prompt,
      generation_config: {
        thinking_level: 'high',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: autofixSchema,
      },
    });

    const rawText = (interaction as { output_text?: string }).output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Empty hotfix response from Gemini.' });
      return;
    }

    res.json({
      autofix: {
        ...safeParseJson(rawText),
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/copilot', async (req, res) => {
  try {
    const { bug, messages = [] } = req.body ?? {};
    if (!bug || !Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Bug context and conversation messages are required.' });
      return;
    }

    const ai = getGeminiClient();

    const conversationHistory = messages
      .map((m: { role?: string; content?: string }) =>
        `${m.role === 'assistant' ? 'ForgeMIND' : 'Engineer'}: ${String(m.content || '')}`
      )
      .join('\n\n');

    const prompt = `JIRA ISSUE CONTEXT:
Key: ${bug.key}
Summary: ${bug.summary}
Severity: ${bug.severity}
Component: ${bug.component}
Environment: ${bug.environment}
Description: ${bug.description}
Stack Trace: ${bug.stackTrace || 'None'}
Existing AI Triage: ${
      bug.triage
        ? `Root Cause: ${bug.triage.rootCauseHypothesis} | Suspected Files: ${bug.triage.suspectedFiles.join(', ')}`
        : 'Not triaged yet'
    }

CONVERSATION:
${conversationHistory}

Respond directly to the Engineer's latest message with practical, technically rigorous guidance.`;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    let stream;
    try {
      stream = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction:
          'You are ForgeMIND Engineering Copilot embedded inside Jira Cloud. Be concise, technical, and grounded in the bug context. Use clean Markdown code blocks when providing code, JQL, or terminal commands.',
        input: prompt,
        stream: true,
        store: false,
      });
    } catch (err) {
      if (shouldFallbackModel(err)) {
        await sleep(500);
        stream = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction:
            'You are ForgeMIND Engineering Copilot embedded inside Jira Cloud. Be concise, technical, and grounded in the bug context. Use clean Markdown code blocks when providing code, JQL, or terminal commands.',
          input: prompt,
          generation_config: {
            thinking_level: 'low',
          },
          stream: true,
          store: false,
        });
      } else {
        throw err;
      }
    }

    for await (const event of stream) {
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        res.write(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (err) {
    const formatted = formatApiError(err);
    if (!res.headersSent) {
      res.status(formatted.status).json({ error: formatted.message });
    } else {
      res.write(`data: ${JSON.stringify({ error: formatted.message })}\n\n`);
      res.end();
    }
  }
});

const digestResponseSchema = {
  type: 'object',
  properties: {
    releaseReadiness: {
      type: 'string',
      enum: ['Blocked', 'At Risk', 'Nominal'],
      description: 'Overall release health verdict based on open P0/P1 bugs.',
    },
    executiveSummary: {
      type: 'string',
      description: '2-3 sentence crisp engineering leadership summary.',
    },
    topClusters: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          impact: { type: 'string' },
          relatedKeys: { type: 'array', items: { type: 'string' } },
          recommendedOwner: { type: 'string' },
        },
        required: ['title', 'impact', 'relatedKeys', 'recommendedOwner'],
      },
    },
    immediateActions: {
      type: 'array',
      items: { type: 'string' },
      description: '3 concrete engineering next steps before release cut.',
    },
  },
  required: ['releaseReadiness', 'executiveSummary', 'topClusters', 'immediateActions'],
};

app.post('/api/digest', async (req, res) => {
  try {
    const { bugs = [] } = req.body ?? {};
    const ai = getGeminiClient();

    const bugLines = (Array.isArray(bugs) ? bugs : [])
      .map(
        (b) =>
          `- ${b.key} [${b.severity || 'Untriaged'}] (${b.status}) ${b.summary} | Component: ${b.component || 'Unassigned'} | DuplicateOf: ${b.duplicateOf || 'None'}`
      )
      .join('\n');

    const { result: interaction } = await createInteractionWithRetry(ai, {
      model: 'gemini-4-hydrogen',
      system_instruction:
        'You are ForgeMIND Release Intelligence. Synthesize a concise, factual engineering sprint triage briefing from the Jira backlog.',
      input: `Analyze this Jira bug queue and produce a release readiness digest:\n\n${bugLines}`,
      generation_config: {
        thinking_level: 'high',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: digestResponseSchema,
      },
    });

    const rawText = (interaction as { output_text?: string }).output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Empty digest response from Gemini.' });
      return;
    }

    res.json({ digest: safeParseJson(rawText) });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/webhook-simulate', async (req, res) => {
  try {
    const {
      bug,
      existingBugs = [],
      engineers = [],
      rules = [],
      reasoningDepth = 'high',
    } = req.body ?? {};
    if (!bug || !bug.summary) {
      res.status(400).json({ error: 'Bug payload is required for Forge trigger simulation.' });
      return;
    }

    const ai = getGeminiClient();
    const thinkingLevel = reasoningDepth === 'low' ? 'low' : 'high';

    const rosterContext = (Array.isArray(engineers) ? engineers : [])
      .map(
        (eng) =>
          `${eng.id}: ${eng.name} (${(eng.expertise || []).join(', ')}) | Active: ${eng.activeBugs ?? 0}/${eng.maxCapacity ?? 5}`
      )
      .join('\n');

    const peerContext = (Array.isArray(existingBugs) ? existingBugs : [])
      .filter((b) => b.key !== bug.key)
      .slice(0, 12)
      .map((b) => `${b.key}: ${b.summary}`)
      .join('\n');

    const promptText = `Process Forge event for ${bug.key}: ${bug.summary}\nEnvironment: ${bug.environment || 'Production'}\nDesc: ${bug.description || 'N/A'}\nTrace: ${bug.stackTrace || 'N/A'}\nPeers:\n${peerContext || 'None'}\nRoster:\n${rosterContext || 'None'}\nActive rules count: ${Array.isArray(rules) ? rules.filter((r) => r.enabled).length : 0}`;
    const parsedImage = parseDataUrl(bug.screenshotDataUrl);
    const inputPayload = parsedImage
      ? [
          { type: 'image' as const, mime_type: parsedImage.mimeType, data: parsedImage.data },
          { type: 'text' as const, text: `${promptText}\n\nNote: An error screenshot is attached.` },
        ]
      : promptText;

    const { result: interaction, usedModel } = await createInteractionWithRetry(ai, {
      model: 'gemini-4-hydrogen',
      system_instruction:
        'You are an Atlassian Forge backend trigger handler processing avi:jira:created:issue events. Never invent non-existent engineer IDs or duplicate Jira keys.',
      input: inputPayload,
      generation_config: {
        thinking_level: thinkingLevel,
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: triageResponseSchema,
      },
    });

    const rawText = (interaction as { output_text?: string }).output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Empty response from Forge trigger simulation.' });
      return;
    }

    const triage = sanitizeTriageResult(
      safeParseJson<Record<string, unknown>>(rawText),
      typeof bug.key === 'string' ? bug.key : undefined,
      Array.isArray(existingBugs) ? existingBugs : [],
      Array.isArray(engineers) ? engineers : []
    );

    const jiraPriorityMap: Record<string, string> = {
      'P0 - Blocker': 'Highest',
      'P1 - Critical': 'High',
      'P2 - Major': 'Medium',
      'P3 - Minor': 'Low',
    };

    const forgeEvent = {
      eventType: 'avi:jira:created:issue',
      context: {
        cloudId: 'a1b2c3d4-forge-cloud-2026',
        moduleKey: 'forgemind-auto-triage-trigger',
      },
      issue: {
        id: String(10400 + Math.floor(Math.random() * 900)),
        key: bug.key,
        fields: {
          summary: bug.summary,
          issuetype: { name: 'Bug' },
        },
      },
    };

    const jiraRestMutation = {
      endpoint: `PUT /rest/api/3/issue/${bug.key}`,
      headers: {
        'X-Atlassian-Forge-Context': 'asApp()',
        'Content-Type': 'application/json',
      },
      body: {
        fields: {
          priority: { name: jiraPriorityMap[triage.severity] || 'Medium' },
          assignee: { accountId: triage.recommendedAssigneeId },
          labels: triage.labels,
          components: [{ name: triage.component }],
        },
      },
      commentEndpoint: `POST /rest/api/3/issue/${bug.key}/comment`,
      commentBody: triage.suggestedJiraComment,
    };

    res.json({
      triage: {
        ...triage,
        triagedAt: new Date().toISOString(),
        modelUsed: `${usedModel} (${thinkingLevel})`,
      },
      forgeEvent,
      jiraRestMutation,
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/rovo', async (req, res) => {
  try {
    const { bugs = [], engineers = [], rules = [], messages = [] } = req.body ?? {};
    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Conversation messages are required.' });
      return;
    }

    const ai = getGeminiClient();

    const backlogContext = (Array.isArray(bugs) ? bugs : [])
      .map(
        (b: Record<string, unknown>) =>
          `- ${b.key} | Severity: ${b.severity} | Status: ${b.status} | Component: ${b.component} | Assignee: ${b.assigneeId || 'Unassigned'} | DupOf: ${b.duplicateOf || 'None'} | Summary: ${b.summary}`
      )
      .join('\n');

    const rosterContext = (Array.isArray(engineers) ? engineers : [])
      .map(
        (e: Record<string, unknown>) =>
          `- ${e.name} (${e.id}, ${e.role}): ${e.activeBugs}/${e.maxCapacity} bugs | Skills: ${Array.isArray(e.expertise) ? e.expertise.join(', ') : ''}`
      )
      .join('\n');

    const rulesContext = (Array.isArray(rules) ? rules : [])
      .filter((r: Record<string, unknown>) => Boolean(r.enabled))
      .map((r: Record<string, unknown>) => `- ${r.name}: ${r.action}`)
      .join('\n');

    const conversationHistory = messages
      .map((m: { role?: string; content?: string }) =>
        `${m.role === 'assistant' ? 'ForgeMIND Rovo Agent' : 'User'}: ${String(m.content || '')}`
      )
      .join('\n\n');

    const prompt = `WORKSPACE BACKLOG:
${backlogContext || 'No issues'}

ENGINEERING ROSTER:
${rosterContext || 'No engineers'}

ACTIVE POLICY RULES:
${rulesContext || 'Standard triage'}

CONVERSATION:
${conversationHistory}

Answer concisely with exact Jira keys (e.g. FM-108), actionable JQL when helpful, and clear engineering reasoning.`;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    let stream;
    try {
      stream = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction:
          'You are ForgeMIND Rovo Agent for Atlassian Jira Cloud. You help engineering leads query the bug backlog, spot release risks, balance engineer workloads, and trigger triage actions.',
        input: prompt,
        stream: true,
        store: false,
      });
    } catch (err) {
      if (shouldFallbackModel(err)) {
        await sleep(500);
        stream = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction:
            'You are ForgeMIND Rovo Agent for Atlassian Jira Cloud. You help engineering leads query the bug backlog, spot release risks, balance engineer workloads, and trigger triage actions.',
          input: prompt,
          generation_config: {
            thinking_level: 'low',
          },
          stream: true,
          store: false,
        });
      } else {
        throw err;
      }
    }

    for await (const event of stream) {
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        res.write(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (err) {
    const formatted = formatApiError(err);
    if (!res.headersSent) {
      res.status(formatted.status).json({ error: formatted.message });
    } else {
      res.write(`data: ${JSON.stringify({ error: formatted.message })}\n\n`);
      res.end();
    }
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ForgeMIND server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
