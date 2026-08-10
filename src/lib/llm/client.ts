import { config } from '../config';

// ---------------------------------------------------------------------------
// Minimal, dependency-free LLM client.
//
// Design rules:
//  - Server-side only. Keys are never sent to the browser.
//  - Never throws. A missing key or an upstream failure returns null and the
//    caller falls back to deterministic logic.
//  - The LLM is used for *semantic interpretation* (intent, explanations),
//    never for numeric scoring — scoring stays deterministic and testable.
// ---------------------------------------------------------------------------

export type LlmMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export function llmAvailable(): boolean {
  return config.llm.provider !== 'none';
}

export function llmDescription(): string {
  const p = config.llm.provider;
  if (p === 'openai') return `OpenAI ${config.llm.openaiModel}`;
  if (p === 'anthropic') return `Anthropic ${config.llm.anthropicModel}`;
  return 'none (deterministic parser)';
}

async function callOpenAI(messages: LlmMessage[], jsonMode: boolean, timeoutMs: number): Promise<string | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.llm.openaiKey}`,
      },
      body: JSON.stringify({
        model: config.llm.openaiModel,
        messages,
        temperature: 0.2,
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function callAnthropic(messages: LlmMessage[], timeoutMs: number): Promise<string | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const rest = messages.filter((m) => m.role !== 'system');
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.llm.anthropicKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: config.llm.anthropicModel,
        max_tokens: 1500,
        temperature: 0.2,
        system,
        messages: rest.map((m) => ({ role: m.role, content: m.content })),
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    return data.content?.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('') ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function llmComplete(messages: LlmMessage[], opts: { json?: boolean; timeoutMs?: number } = {}): Promise<string | null> {
  const timeoutMs = opts.timeoutMs ?? 12000;
  const provider = config.llm.provider;
  if (provider === 'openai') return callOpenAI(messages, Boolean(opts.json), timeoutMs);
  if (provider === 'anthropic') return callAnthropic(messages, timeoutMs);
  return null;
}

/** Parses the first JSON object found in a model response. Returns null on failure. */
export function extractJson<T>(text: string | null): T | null {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

export async function llmJson<T>(messages: LlmMessage[], timeoutMs = 12000): Promise<T | null> {
  const raw = await llmComplete(messages, { json: true, timeoutMs });
  return extractJson<T>(raw);
}
