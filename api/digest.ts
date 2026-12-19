import {
  type ApiRequest,
  type ApiResponse,
  createInteractionWithRetry,
  formatApiError,
  getGeminiClient,
  safeParseJson,
} from './_gemini.js';

const digestResponseSchema = {
  type: 'object',
  properties: {
    releaseReadiness: {
      type: 'string',
      enum: ['Blocked', 'At Risk', 'Nominal'],
    },
    executiveSummary: { type: 'string' },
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
    },
  },
  required: ['releaseReadiness', 'executiveSummary', 'topClusters', 'immediateActions'],
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const bugs = Array.isArray(req.body?.bugs) ? req.body.bugs : [];
    const ai = getGeminiClient();

    const bugLines = bugs
      .map(
        (b: Record<string, unknown>) =>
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

    res.status(200).json({ digest: safeParseJson(rawText) });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
}
