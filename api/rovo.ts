import {
  type ApiRequest,
  type ApiResponse,
  formatApiError,
  getGeminiClient,
  isTransientHighDemandError,
  sleep,
} from './_gemini.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = req.body ?? {};
    const bugs = Array.isArray(body.bugs) ? body.bugs : [];
    const engineers = Array.isArray(body.engineers) ? body.engineers : [];
    const rules = Array.isArray(body.rules) ? body.rules : [];
    const messages = Array.isArray(body.messages) ? body.messages : [];

    if (messages.length === 0) {
      res.status(400).json({ error: 'Conversation messages are required.' });
      return;
    }

    const ai = getGeminiClient();

    const backlogContext = bugs
      .map(
        (b: Record<string, unknown>) =>
          `- ${b.key} | Severity: ${b.severity} | Status: ${b.status} | Component: ${b.component} | Assignee: ${b.assigneeId || 'Unassigned'} | DupOf: ${b.duplicateOf || 'None'} | Summary: ${b.summary}`
      )
      .join('\n');

    const rosterContext = engineers
      .map(
        (e: Record<string, unknown>) =>
          `- ${e.name} (${e.id}, ${e.role}): ${e.activeBugs}/${e.maxCapacity} bugs | Skills: ${Array.isArray(e.expertise) ? e.expertise.join(', ') : ''}`
      )
      .join('\n');

    const rulesContext = rules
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
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are ForgeMIND Rovo Agent for Atlassian Jira Cloud. You help engineering leads query the bug backlog, spot release risks, balance engineer workloads, and trigger triage actions.',
        input: prompt,
        generation_config: {
          thinking_level: 'medium',
        },
        stream: true,
        store: false,
      });
    } catch (err) {
      if (isTransientHighDemandError(err)) {
        await sleep(700);
        stream = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          system_instruction:
            'You are ForgeMIND Rovo Agent for Atlassian Jira Cloud. You help engineering leads query the bug backlog, spot release risks, balance engineer workloads, and trigger triage actions.',
          input: prompt,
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
}
