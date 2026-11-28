// ─────────────────────────────────────────────────────────────
// TALK with a self-hosted fast tier (AGENT_BACKEND=vllm).
//
// Same request and reply as agent.ts, but the Worker owns the
// conversation. vLLM keeps no history, so each user's chats are stored in
// a Durable Object (chat.ts) and sent with every request. That also means
// any model can answer any turn:
//
//  • Jev routes each message as before. "fast" goes to Qwen3-8B on vLLM
//    (serve/llm.py) with thinking off. "smart" goes to the Gemini smart
//    model while its quota lasts, and to Qwen3 with thinking on after.
//  • Fallback: if vLLM sends no token within LLM_FIRST_TOKEN_MS (a cold
//    start on Modal) or fails, the Gemini fast model answers instead and
//    the reply says why (`route.fallback`).
//  • Voice: Qwen3 reads text, so voice is transcribed first. If the
//    transcript comes back empty, Gemini hears the audio itself.
//  • Tool calls are checked exactly as in agent.ts (tools.ts). Results of
//    valid proposals go straight into the stored history ("queued"), so
//    nothing is `pending` for the next message.
// ─────────────────────────────────────────────────────────────
import { GoogleGenAI } from '@google/genai';
import { MAX_ROUNDS, QUEUED, TOOL_DEFS, validateRequest, type AgentModels, type AgentRequest, type AllowSmart, type Proposal } from './agent';
import type { Chat } from './chat';
import { AgentError, fastestThinking, geminiStatus, textOf, type Interaction, type Step } from './gemini';
import { complete, LlmError, type LlmConfig } from './llm';
import { buildMessages, transcript, trimHistory, userContent, type Message, type ToolCall } from './messages';
import { SYSTEM } from './prompt';
import { route, type Tier } from './router';
import { check, normalize, resolvePeople, toolName } from './tools';
import { transcribe } from './transcribe';

/** Ids of Worker-owned chats. Any other id (an old Gemini chat) starts a new chat. */
const SESSION_PREFIX = 'h_';
/** After the smart model hits its quota, skip it for this long. */
const SMART_COOLDOWN_MS = 10 * 60_000;
/** Per-isolate memory of the smart model's quota running out (best effort). */
let smartBlockedUntil = 0;

type Audio = { data: string; mimeType: string };

export interface SelfHostedDeps {
  ai: GoogleGenAI;
  llm: LlmConfig;
  jevKey?: string;
  /** The Gemini models: smart for hard messages, fast as the fallback. */
  models: AgentModels;
  allowSmart: AllowSmart;
  /** This user's chats. */
  chat: DurableObjectStub<Chat>;
  /** Filled in as the turn goes, so the caller can log it even if the turn fails. */
  stats: TurnStats;
}

/** What happened in one turn, for logs and metrics. */
export interface TurnStats {
  backend: 'vllm' | 'gemini';
  model: string;
  /** Why the self-hosted model was skipped, e.g. "cold" or "http-503". */
  fallback: string | null;
  rounds: number;
  /** First vLLM round: request sent → first token. */
  ttftMs: number | null;
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  invalidCalls: number;
}

export const newTurnStats = (): TurnStats => ({
  backend: 'vllm', model: '', fallback: null, rounds: 0, ttftMs: null,
  promptTokens: 0, cachedTokens: 0, completionTokens: 0, invalidCalls: 0,
});

interface Call {
  id: string;
  name: string;
  /** Parsed arguments, or null if they weren't a JSON object. */
  args: Record<string, unknown> | null;
  raw: string;
}
interface Answer {
  text: string;
  calls: Call[];
}
interface Result {
  call: Call;
  result: string;
  isError: boolean;
}

/** One model answering one turn, round by round. */
interface Responder {
  backend: 'vllm' | 'gemini';
  model: string;
  start(): Promise<Answer>;
  /** The next round, given the last round's results. `tools` false forces a text reply. */
  next(results: Result[], tools: boolean): Promise<Answer>;
}

function parseArgs(raw: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(raw || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const toToolCall = (c: Call): ToolCall => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.raw } });

/** Qwen3 on vLLM. Keeps the request's messages and adds each round to them. */
function vllmResponder(cfg: LlmConfig, history: Message[], latest: string, thinking: boolean, stats: TurnStats): Responder {
  const messages = buildMessages(history, latest);
  const ask = async (tools: boolean): Promise<Answer> => {
    const c = await complete(cfg, { messages, tools, thinking });
    stats.ttftMs ??= c.ttftMs;
    stats.promptTokens += c.usage?.prompt ?? 0;
    stats.cachedTokens += c.usage?.cached ?? 0;
    stats.completionTokens += c.usage?.completion ?? 0;
    messages.push({ role: 'assistant', content: c.content || null, ...(c.toolCalls.length ? { tool_calls: c.toolCalls } : {}) });
    return {
      text: c.content.trim(),
      calls: c.toolCalls.map((t) => ({ id: t.id, name: t.function.name, raw: t.function.arguments, args: parseArgs(t.function.arguments) })),
    };
  };
  return {
    backend: 'vllm',
    model: thinking ? `${cfg.model} (thinking)` : cfg.model,
    start: () => ask(true),
    next: (results, tools) => {
      for (const r of results) messages.push({ role: 'tool', tool_call_id: r.call.id, content: r.result });
      return ask(tools);
    },
  };
}

/**
 * Gemini, started fresh each turn with our history as text. Rounds within
 * the turn chain on Gemini's side.
 */
function geminiResponder(ai: GoogleGenAI, model: string, history: Message[], latest: string, audio: Audio | null): Responder {
  let previous: string | undefined;
  const ask = async (input: Step[], tools: boolean): Promise<Answer> => {
    let it: Interaction;
    try {
      it = await ai.interactions.create(
        {
          model,
          system_instruction: SYSTEM,
          tools: TOOL_DEFS,
          input,
          previous_interaction_id: previous,
          generation_config: { thinking_level: fastestThinking(model), tool_choice: tools ? 'auto' : 'none' },
        },
        { maxRetries: 0, timeout: 60_000 },
      );
    } catch (e) {
      const status = geminiStatus(e);
      if (status === undefined) throw e;
      console.error('Gemini API error', model, status, String(e));
      if (status === 429) throw new AgentError(429, 'resource-exhausted', 'Busy — try again in a moment.');
      if (status === 401 || status === 403) throw new AgentError(500, 'internal', 'Agent is misconfigured.');
      throw new AgentError(503, 'unavailable', 'The agent had a problem. Try again.');
    }
    if (it.status === 'failed' || it.status === 'cancelled') {
      console.error('Gemini interaction failed', it.status, JSON.stringify(it.errors ?? []));
      throw new AgentError(503, 'unavailable', 'The agent had a problem. Try again.');
    }
    previous = it.id;
    const calls = (it.steps ?? [])
      .filter((s): s is Extract<Step, { type: 'function_call' }> => s.type === 'function_call')
      .map((c) => ({ id: c.id, name: c.name, args: (c.arguments ?? {}) as Record<string, unknown>, raw: JSON.stringify(c.arguments ?? {}) }));
    return { text: textOf(it), calls };
  };

  const context = history.length ? `<conversation_so_far>\n${transcript(history)}\n</conversation_so_far>\n\n` : '';
  const first: Step = {
    type: 'user_input',
    content: audio
      ? [{ type: 'text', text: context + latest }, { type: 'audio', data: audio.data, mime_type: audio.mimeType }]
      : [{ type: 'text', text: context + latest }],
  };
  return {
    backend: 'gemini',
    model,
    start: () => ask([first], true),
    next: (results, tools) =>
      ask(
        results.map((r): Step => ({ type: 'function_result', call_id: r.call.id, name: r.call.name, result: r.result, ...(r.isError ? { is_error: true } : {}) })),
        tools,
      ),
  };
}

export async function runSelfHosted(req: AgentRequest, deps: SelfHostedDeps) {
  const { text, audio, state } = validateRequest(req);
  const lastSuggestions = typeof req.lastSuggestions === 'string' ? req.lastSuggestions : null;
  const t0 = Date.now();
  const timings: string[] = [];

  // The chat so far.
  let session = typeof req.session === 'string' && req.session.startsWith(SESSION_PREFIX) ? req.session : null;
  let history: Message[] = [];
  if (session) {
    const stored = await deps.chat.load(session);
    if (!stored) throw new AgentError(409, 'failed-precondition', 'This chat expired — start a new one.');
    history = stored;
  } else {
    session = SESSION_PREFIX + crypto.randomUUID();
  }

  // Qwen3 reads text, so voice is transcribed before anything else.
  const heard = audio ? await transcribe(deps.ai, audio) : '';
  if (audio) timings.push(`transcript ${Date.now() - t0}ms`);
  const words = audio ? heard : text;

  const r = await route(words, deps.jevKey);
  // With no Jev key, default to the self-hosted model (agent.ts defaults to smart).
  const wanted: Tier = r.reason === 'no-key' ? 'fast' : r.tier;
  let smartLimited = wanted === 'smart' && !(Date.now() >= smartBlockedUntil && (await deps.allowSmart()));
  timings.push(`route ${wanted} (${r.reason}${r.confidence != null ? ` ${r.confidence.toFixed(2)}` : ''}${r.ms != null ? ` ${r.ms}ms` : ''})`);

  const { stats } = deps;
  const latest = userContent(state, words, lastSuggestions, audio ? 'transcribed' : null);
  const vllm = (thinking: boolean) => () => vllmResponder(deps.llm, history, latest, thinking, stats);
  const gemini = (model: string) => () => geminiResponder(deps.ai, model, history, latest, null);

  // Who answers, in order. A failure (or the smart model's quota) moves to the next.
  const chain: (() => Responder)[] =
    audio && !heard
      ? [() => geminiResponder(deps.ai, deps.models.fast, history, userContent(state, '', lastSuggestions, 'attached'), audio)]
      : wanted === 'smart' && !smartLimited
        ? [gemini(deps.models.smart), vllm(true), gemini(deps.models.fast)]
        : [vllm(wanted === 'smart'), gemini(deps.models.fast)];

  let responder: Responder | null = null;
  let answer: Answer | null = null;
  for (let i = 0; !answer; i++) {
    responder = chain[i]();
    stats.backend = responder.backend;
    stats.model = responder.model;
    try {
      answer = await responder.start();
    } catch (e) {
      const last = i === chain.length - 1;
      if (e instanceof LlmError) {
        console.warn('Self-hosted model failed', e.reason, e.message);
        if (last) throw new AgentError(503, 'unavailable', 'The agent had a problem. Try again.');
        stats.fallback = e.reason;
      } else if (e instanceof AgentError && responder.model === deps.models.smart && !last) {
        // The smart model is out of quota or failing: the self-hosted model thinks instead.
        if (e.code === 'resource-exhausted') smartBlockedUntil = Date.now() + SMART_COOLDOWN_MS;
        smartLimited = true;
      } else {
        throw e;
      }
    }
  }
  responder = responder!;
  timings.push(`round 0 by ${responder.model} at ${Date.now() - t0}ms${stats.fallback ? ` (vLLM skipped: ${stats.fallback})` : ''}`);

  // Rounds: check each call. Only invalid calls go back to the model.
  const proposals: Proposal[] = [];
  const newBonds = new Set<string>();
  const replyParts: string[] = [];
  const turn: Message[] = [{ role: 'user', content: audio ? `(voice message) ${heard}` : text }];

  const judge = (c: Call): Result => {
    const reject = (why: string): Result => {
      stats.invalidCalls++;
      console.warn('invalid call', c.name, c.raw.slice(0, 300), '→', why);
      return { call: c, result: why, isError: true };
    };
    if (!c.args) return reject('The arguments were not a valid JSON object. Call the tool again with valid JSON.');
    const name = toolName(c.name);
    const resolved = resolvePeople(normalize(name, c.args), state, newBonds);
    const err = resolved.error ?? check(name, resolved.args, state, newBonds);
    if (err) return reject(err);
    if (name === 'add_bond') newBonds.add(String(resolved.args.name).toLowerCase());
    proposals.push({ id: c.id, name, input: resolved.args });
    return { call: c, result: QUEUED, isError: false };
  };

  for (let round = 0; ; round++) {
    stats.rounds = round + 1;
    if (answer.text) replyParts.push(answer.text);
    turn.push({ role: 'assistant', content: answer.text || null, ...(answer.calls.length ? { tool_calls: answer.calls.map(toToolCall) } : {}) });
    if (!answer.calls.length) break;

    const results = answer.calls.map(judge);
    for (const res of results) turn.push({ role: 'tool', tool_call_id: res.call.id, content: res.result });
    if (!results.some((res) => res.isError) || round + 1 >= MAX_ROUNDS) break;

    timings.push(`round ${round} had invalid calls → retry`);
    try {
      answer = await responder.next(results, round + 2 < MAX_ROUNDS);
    } catch (e) {
      console.error('Retry round failed; keeping what we have', String(e));
      break;
    }
  }

  await deps.chat.save(session, trimHistory([...history, ...turn]));
  console.log('agent timing', `${responder.model} ${audio ? 'voice' : 'text'} total ${Date.now() - t0}ms`, timings.join(' | '));

  // If every attempt was rejected, don't pass on text that may claim success.
  const gaveUp = stats.invalidCalls > 0 && !proposals.length;
  return {
    body: {
      reply: gaveUp
        ? 'I couldn’t turn that into a change — nothing was added. Could you say it again, a bit differently?'
        : replyParts.join('\n\n') || (proposals.length ? 'Here’s what I’ve got — confirm below.' : '…'),
      proposals,
      session,
      pending: [],
      heard,
      route: {
        tier: wanted,
        model: responder.model,
        confidence: r.confidence,
        ms: r.ms,
        smartLimited,
        backend: responder.backend,
        fallback: stats.fallback,
      },
    },
  };
}
