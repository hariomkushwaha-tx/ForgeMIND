import {
  type ApiRequest,
  type ApiResponse,
  createInteractionWithRetry,
  extractThoughtSummary,
  formatApiError,
  getGeminiClient,
  parseDataUrl,
  safeParseJson,
  sanitizeTriageResult,
  triageResponseSchema,
} from './_gemini.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = req.body ?? {};
    const bug = body.bug as Record<string, unknown> | undefined;
    const existingBugs = Array.isArray(body.existingBugs) ? body.existingBugs : [];
    const engineers = Array.isArray(body.engineers) ? body.engineers : [];
    const rules = Array.isArray(body.rules) ? body.rules : [];
    const reasoningDepth = body.reasoningDepth === 'low' ? 'low' : 'high';

    if (!bug || !bug.summary) {
      res.status(400).json({ error: 'Bug summary and payload are required.' });
      return;
    }

    const ai = getGeminiClient();

    const peerBugsContext = existingBugs
      .filter((item: Record<string, unknown>) => item.key !== bug.key)
      .slice(0, 15)
      .map(
        (item: Record<string, unknown>) =>
          `- ${item.key}: "${item.summary}" [Component: ${item.component || 'Unassigned'}, Severity: ${item.severity}] — ${String(item.description || '').slice(0, 180)}`
      )
      .join('\n');

    const rosterContext = engineers
      .map(
        (eng: Record<string, unknown>) =>
          `- ID: "${eng.id}" | Name: ${eng.name} (${eng.role}) | Expertise: ${Array.isArray(eng.expertise) ? eng.expertise.join(', ') : ''} | Active Bugs: ${eng.activeBugs}/${eng.maxCapacity}`
      )
      .join('\n');

    const rulesContext = rules
      .filter((r: Record<string, unknown>) => Boolean(r.enabled))
      .map((r: Record<string, unknown>) => `- ${r.name}: ${r.condition} -> ${r.action}`)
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

    const { result: interaction, usedModel } = await createInteractionWithRetry(ai, {
      model: 'gemini-4-hydrogen',
      system_instruction:
        'You are ForgeMIND, an autonomous Staff Software Engineer and Atlassian Forge Jira Triage Agent. Analyze bug reports, stack traces, attached error screenshots, duplicate candidates, and team expertise with clinical technical accuracy. Never invent non-existent engineer IDs or duplicate Jira keys.',
      input: inputPayload,
      generation_config: {
        thinking_level: reasoningDepth,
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
      existingBugs as Array<Record<string, unknown>>,
      engineers as Array<Record<string, unknown>>
    );
    const reasoningNotes = extractThoughtSummary((interaction as { steps?: unknown }).steps);

    res.status(200).json({
      triage: {
        ...sanitized,
        reasoningNotes: reasoningNotes || undefined,
        triagedAt: new Date().toISOString(),
        modelUsed: `${usedModel} (${reasoningDepth})`,
      },
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
}
