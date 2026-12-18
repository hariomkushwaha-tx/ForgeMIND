import {
  type ApiRequest,
  type ApiResponse,
  createInteractionWithRetry,
  formatApiError,
  getGeminiClient,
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

    if (!bug || !bug.summary) {
      res.status(400).json({ error: 'Bug payload is required for Forge trigger simulation.' });
      return;
    }

    const ai = getGeminiClient();

    const rosterContext = engineers
      .map(
        (eng: Record<string, unknown>) =>
          `${eng.id}: ${eng.name} (${Array.isArray(eng.expertise) ? eng.expertise.join(', ') : ''})`
      )
      .join('\n');

    const peerContext = existingBugs
      .filter((b: Record<string, unknown>) => b.key !== bug.key)
      .slice(0, 10)
      .map((b: Record<string, unknown>) => `${b.key}: ${b.summary}`)
      .join('\n');

    const { result: interaction, usedModel } = await createInteractionWithRetry(ai, {
      model: 'gemini-4-hydrogen',
      system_instruction:
        'You are an Atlassian Forge backend trigger handler processing avi:jira:created:issue events.',
      input: `Process Forge event for ${bug.key}: ${bug.summary}\nDesc: ${bug.description}\nTrace: ${bug.stackTrace || 'N/A'}\nPeers:\n${peerContext}\nRoster:\n${rosterContext}\nActive rules count: ${rules.filter((r: Record<string, unknown>) => Boolean(r.enabled)).length}`,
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

    const triage = JSON.parse(rawText);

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
        duplicateMatchKey: triage.duplicateMatchKey ? triage.duplicateMatchKey : null,
        duplicateReason: triage.duplicateReason ? triage.duplicateReason : null,
        triagedAt: new Date().toISOString(),
        modelUsed: usedModel,
      },
      forgeEvent,
      jiraRestMutation,
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
}
