import {
  type ApiRequest,
  type ApiResponse,
  createInteractionWithRetry,
  formatApiError,
  getGeminiClient,
  safeParseJson,
} from './_gemini.js';

const autofixSchema = {
  type: 'object',
  properties: {
    targetFile: { type: 'string' },
    patchExplanation: { type: 'string' },
    codePatch: { type: 'string' },
    unitTestCode: { type: 'string' },
    rollbackPlan: { type: 'string' },
  },
  required: ['targetFile', 'patchExplanation', 'codePatch', 'unitTestCode', 'rollbackPlan'],
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const bug = (req.body?.bug ?? {}) as Record<string, unknown>;
    if (!bug || !bug.summary) {
      res.status(400).json({ error: 'Bug payload is required to generate hotfix plan.' });
      return;
    }

    const ai = getGeminiClient();
    const triage = bug.triage as Record<string, unknown> | undefined;

    const prompt = `Generate a concrete hotfix patch and regression unit test for this Jira bug:

Key: ${bug.key}
Summary: ${bug.summary}
Component: ${bug.component || 'Unassigned'}
Root Cause Diagnosis: ${triage?.rootCauseHypothesis || bug.description}
Suspected Files: ${Array.isArray(triage?.suspectedFiles) ? triage.suspectedFiles.join(', ') : 'Infer from stack trace'}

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

    res.status(200).json({
      autofix: {
        ...safeParseJson(rawText),
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
}
