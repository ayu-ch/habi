// ─────────────────────────────────────────────────────────────
// Chat messages in the OpenAI format, for the self-hosted model
// (selfhosted.ts) and the tool-call eval (worker/eval/). vLLM keeps no
// conversation, so the Worker stores it (chat.ts) and sends it with
// every request.
//
// No Cloudflare imports here, so the eval can run this file in Node.
// ─────────────────────────────────────────────────────────────
import { SYSTEM } from './prompt';
import { TOOLS } from './tools';

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export type Message =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

/** The talk agent's tools (tools.ts) in the OpenAI shape. */
export const OPENAI_TOOLS = TOOLS.map((t) => ({
  type: 'function' as const,
  function: { name: t.name, description: t.description, parameters: t.parameters },
}));

/** Qwen3's recommended sampling for each mode. Used by llm.ts and the eval. */
export const SAMPLING = {
  fast: { temperature: 0.7, top_p: 0.8, top_k: 20, max_tokens: 1024 },
  thinking: { temperature: 0.6, top_p: 0.95, top_k: 20, max_tokens: 4096 },
} as const;

/** Stored history stays under these, so the request stays short and the Durable Object value small. */
const MAX_HISTORY_MESSAGES = 40;
const MAX_HISTORY_CHARS = 60_000;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * The app state plus the next 14 days with their weekdays ("Fri 2026-12-04"),
 * so the model looks up "Friday" or "kal" instead of counting days from
 * today. Small models count wrong (the eval's date cases), lookups they get.
 */
export function withCalendar(state: unknown): unknown {
  const today = (state as { today?: unknown } | null)?.today;
  if (typeof today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return state;
  const t = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(t)) return state;
  const next_days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(t + (i + 1) * 86_400_000);
    return `${DAYS[d.getUTCDay()]} ${d.toISOString().slice(0, 10)}`;
  });
  return { ...(state as object), next_days };
}

/**
 * The newest user turn: app state and last suggestions first, then the
 * words. Same layout as the Gemini path (agent.ts). Only this turn carries
 * the app state. Earlier turns are stored as words only, so the prompt
 * doesn't grow with a copy of the state per message.
 */
export function userContent(
  state: unknown,
  words: string,
  lastSuggestions?: string | null,
  voice: 'transcribed' | 'attached' | null = null,
): string {
  return [
    `<app_state>\n${JSON.stringify(withCalendar(state))}\n</app_state>`,
    lastSuggestions ? `<last_suggestions>\n${lastSuggestions}\n</last_suggestions>` : '',
    voice === 'transcribed' ? 'The user spoke this (voice message, transcribed):' : '',
    voice === 'attached' ? 'The user sent a voice message (attached).' : '',
    words,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * A request: system prompt, earlier turns, newest turn. The system prompt
 * and tools are the same for every request, so vLLM's prefix cache serves
 * them, and the earlier turns too while a chat goes on.
 */
export function buildMessages(history: Message[], latest: string): Message[] {
  return [{ role: 'system', content: SYSTEM }, ...history, { role: 'user', content: latest }];
}

/**
 * Drop the oldest turns until the history fits. Cuts only at a user
 * message, so a tool result never loses the call it answers.
 */
export function trimHistory(history: Message[]): Message[] {
  let h = history;
  while (h.length > MAX_HISTORY_MESSAGES || JSON.stringify(h).length > MAX_HISTORY_CHARS) {
    const next = h.findIndex((m, i) => i > 0 && m.role === 'user');
    if (next === -1) return [];
    h = h.slice(next);
  }
  return h;
}

/**
 * The conversation as plain text, for the Gemini fallback, which is
 * called fresh each turn rather than continuing a stored Gemini chat.
 */
export function transcript(history: Message[]): string {
  const lines: string[] = [];
  for (const m of history) {
    if (m.role === 'user') lines.push(`User: ${m.content}`);
    else if (m.role === 'assistant') {
      if (m.content) lines.push(`You: ${m.content}`);
      for (const c of m.tool_calls ?? []) lines.push(`You called ${c.function.name} ${c.function.arguments} (ref ${c.id})`);
    } else if (m.role === 'tool') lines.push(`Result: ${m.content}`);
  }
  return lines.join('\n');
}
