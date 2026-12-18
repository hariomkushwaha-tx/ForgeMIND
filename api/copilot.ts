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
    const bug = req.body?.bug as Record<string, unknown> | undefined;
    const messages = Array.isArray(req.body?.messages) ? req.body?.messages : [];

    if (!bug || messages.length === 0) {
      res.status(400).json({ error: 'Bug context and conversation messages are required.' });
      return;
    }

    const ai = getGeminiClient();
    const triage = bug.triage as Record<string, unknown> | undefined;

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
      triage
        ? `Root Cause: ${triage.rootCauseHypothesis} | Suspected Files: ${Array.isArray(triage.suspectedFiles) ? triage.suspectedFiles.join(', ') : ''}`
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
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are ForgeMIND Engineering Copilot embedded inside Jira Cloud. Be concise, technical, and grounded in the bug context. Use clean Markdown code blocks when providing code, JQL, or terminal commands.',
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
            'You are ForgeMIND Engineering Copilot embedded inside Jira Cloud. Be concise, technical, and grounded in the bug context. Use clean Markdown code blocks when providing code, JQL, or terminal commands.',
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
