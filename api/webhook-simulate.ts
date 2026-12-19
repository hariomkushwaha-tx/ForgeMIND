import {
  type ApiRequest,
  type ApiResponse,
  createInteractionWithRetry,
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
      res.status(400).json({ error: 'Bug payload is required for Forge trigger simulation.' });
      return;
    }

    const ai = getGeminiClient();

    const rosterContext = engineers
      .map(
        (eng: Record<string, unknown>) =>
          `${eng.id}: ${eng.name} (${Array.isArray(eng.expertise) ? eng.expertise.join(', ') : ''}) | Active: ${eng.activeBugs ?? 0}/${eng.maxCapacity ?? 5}`
      )
      .join('\n');

    const peerContext = existingBugs
      .filter((b: Record<string, unknown>) => b.key !== bug.key)
      .slice(0, 12)
      .map((b: Record<string, unknown>) => `${b.key}: ${b.summary}`)
      .join('\n');

    const promptText = `Process Forge event for ${bug.key}: ${bug.summary}\nEnvironment: ${bug.environment || 'Production'}\nDesc: ${bug.description || 'N/A'}\nTrace: ${bug.stackTrace || 'N/A'}\nPeers:\n${peerContext || 'None'}\nRoster:\n${rosterContext || 'None'}\nActive rules count: ${rules.filter((r: Record<string, unknown>) => Boolean(r.enabled)).length}`;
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
      res.status(502).json({ error: 'Empty response from Forge trigger simulation.' });
      return;
    }

    const triage = sanitizeTriageResult(
      safeParseJson<Record<string, unknown>>(rawText),
      typeof bug.key === 'string' ? bug.key : undefined,
      existingBugs as Array<Record<string, unknown>>,
      engineers as Array<Record<string, unknown>>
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

    res.status(200).json({
      triage: {
        ...triage,
        triagedAt: new Date().toISOString(),
        modelUsed: `${usedModel} (${reasoningDepth})`,
      },
      forgeEvent,
      jiraRestMutation,
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
}
