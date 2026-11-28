// ─────────────────────────────────────────────────────────────
// The talk agent, on Gemini (Interactions API).
//
// The app sends its session id (the previous interaction), the new
// message — typed text or a voice recording — and a compact snapshot of
// its data. Every tool call is a proposal (see tools.ts): the app shows
// it as a card and applies it only after the user confirms.
//
// Built for speed — usually ONE model call per message:
//  • Jev routes each message to the fast or the smart model (router.ts),
//    raced against the fast model, which starts immediately: a "fast"
//    verdict costs no extra time; "smart" swaps in the smart model.
//    Voice is transcribed alongside (Jev reads text); the transcript
//    comes back as `heard` for the chat bubble.
//  • Valid proposals don't need another model call just to be
//    acknowledged: their "queued for confirmation" results are returned
//    as `pending` and delivered with the NEXT message. Only if a call is
//    invalid do we loop, so the model can fix it in the same turn.
// Conversation history lives on Google's side (store=true), so the app
// only keeps the session id (and the pending call ids).
// ─────────────────────────────────────────────────────────────
import { GoogleGenAI } from '@google/genai';
import { AgentError, checkAudio, fastestThinking, geminiStatus, textOf, type Interaction, type Step } from './gemini';
import { SYSTEM } from './prompt';
import { route, type Tier } from './router';
import { AppState, check, normalize, resolvePeople, toolName, TOOLS } from './tools';
import { transcribe } from './transcribe';

export const MAX_ROUNDS = 4; // model calls per user message (only >1 when a call needs fixing)
/** After the fast model answers, how long to still wait for Jev's routing. */
const ROUTE_GRACE_MS = 700;
/** After the smart model hits its quota (e.g. 20/day on the free tier), skip it for this long. */
const SMART_COOLDOWN_MS = 10 * 60_000;
/** Per-isolate memory of the smart model's quota running out (best effort). */
let smartBlockedUntil = 0;
const MAX_TEXT = 4000;
const MAX_STATE = 80_000; // bytes of JSON
export const QUEUED = 'Queued for the user to confirm.';

/** A function call from the previous turn whose result is still owed to the model. */
interface PendingCall {
  call_id: string;
  name: string;
}

export interface AgentRequest {
  session?: string | null;
  text?: unknown;
  audio?: { data?: unknown; mimeType?: unknown };
  state?: AppState;
  lastSuggestions?: string;
  pending?: PendingCall[];
}

export interface Proposal {
  id: string; // the function call id
  name: string;
  input: Record<string, unknown>;
}

export const TOOL_DEFS = TOOLS.map((t) => ({ type: 'function' as const, ...t }));

const queued = (p: PendingCall): Step => ({ type: 'function_result', call_id: p.call_id, name: p.name, result: QUEUED });

export interface AgentKeys {
  gemini: string;
  /** Jev (TypeSafe) key; without it every message goes to the smart model. */
  jev?: string;
}

export interface AgentModels {
  fast: string;
  smart: string;
}

/** Asks the caller's per-user quota whether a smart-model reply is allowed (and counts it). */
export type AllowSmart = () => Promise<boolean>;

/** Check a TALK request (shared with the self-hosted path, selfhosted.ts). */
export function validateRequest(req: AgentRequest): { text: string; audio: { data: string; mimeType: string } | null; state: AppState } {
  const { state } = req;
  const text = typeof req.text === 'string' ? req.text.trim() : '';
  const audio = req.audio ? checkAudio(req.audio) : null;
  if (!audio && (!text || text.length > MAX_TEXT)) {
    throw new AgentError(400, 'invalid-argument', 'Message is empty or too long.');
  }
  if (!state || typeof state.today !== 'string' || JSON.stringify(state).length > MAX_STATE) {
    throw new AgentError(400, 'invalid-argument', 'Missing or oversized app state.');
  }
  return { text, audio, state };
}

export async function runAgent(req: AgentRequest, keys: AgentKeys, models: AgentModels, allowSmart: AllowSmart) {
  const { session, lastSuggestions } = req;
  const { text, audio, state } = validateRequest(req);

  const ai = new GoogleGenAI({ apiKey: keys.gemini });
  const t0 = Date.now();
  const timings: string[] = []; // logged per request, to see where the time goes

  const owed = (Array.isArray(req.pending) ? req.pending : []).filter((p) => p && typeof p.call_id === 'string');
  const session0 = typeof session === 'string' && session ? session : undefined;

  /** The user's turn as a model sees it: the audio itself, or the words. */
  const userTurn = (withAudio: boolean, transcript: string): Step => {
    const context = [
      `<app_state>\n${JSON.stringify(state)}\n</app_state>`,
      lastSuggestions ? `<last_suggestions>\n${lastSuggestions}\n</last_suggestions>` : '',
      audio && withAudio ? `The user sent a voice message (attached).${transcript ? ` Rough transcript: "${transcript}"` : ''}` : '',
      audio && !withAudio ? 'The user spoke this (voice message, transcribed):' : '',
    ].filter(Boolean).join('\n\n');
    return {
      type: 'user_input',
      content: [
        { type: 'text', text: context },
        withAudio && audio ? { type: 'audio', data: audio.data, mime_type: audio.mimeType } : { type: 'text', text: audio ? transcript : text },
      ],
    };
  };

  /** One model call; SDK errors become AgentErrors. */
  const call = async (model: string, steps: Step[], prev: string | undefined, toolChoice: 'auto' | 'none'): Promise<Interaction> => {
    try {
      // Tools and system instruction are per-interaction, so they're sent every time.
      return await ai.interactions.create(
        {
          model,
          system_instruction: SYSTEM,
          tools: TOOL_DEFS,
          input: steps,
          previous_interaction_id: prev,
          generation_config: { thinking_level: fastestThinking(model), tool_choice: toolChoice },
        },
        // No SDK retries: a 429 (quota) is handled here at once, not after ~30 s of backoff.
        // The timeout keeps a hung call from holding the request open.
        { maxRetries: 0, timeout: 60_000 },
      );
    } catch (e) {
      const status = geminiStatus(e);
      if (status === undefined) throw e;
      console.error('Gemini API error', model, status, String(e));
      if (status === 429) throw new AgentError(429, 'resource-exhausted', 'Busy — try again in a moment.');
      if ((status === 404 || status === 400) && prev === session0 && session0) {
        // Stored interactions expire (1 day on the free tier) — start over.
        throw new AgentError(409, 'failed-precondition', 'This chat expired — start a new one.');
      }
      if (status === 401 || status === 403) throw new AgentError(500, 'internal', 'Agent is misconfigured.');
      throw new AgentError(503, 'unavailable', 'The agent had a problem. Try again.');
    }
  };

  // ── Round 0, raced ──
  // The fast model starts at once on the raw message (audio for voice),
  // while the transcript and Jev's routing run alongside it. If Jev says
  // "fast", that answer is used as-is — routing costs no extra time. If
  // Jev says "smart", the smart model answers instead (the fast answer is
  // discarded; branching from the same previous interaction is fine).
  const routing = (async () => {
    const heard = audio ? await transcribe(ai, audio) : '';
    if (audio) timings.push(`transcript ${Date.now() - t0}ms`);
    return { heard, r: await route(audio ? heard : text, keys.jev) };
  })(); // never rejects: transcribe() and route() fall back on errors
  const startFast = () =>
    call(models.fast, [...owed.map(queued), userTurn(!!audio, '')], session0, 'auto').then(
      (it) => ({ ok: true as const, it }),
      (err: unknown) => ({ ok: false as const, err }),
    );
  // Only voice starts the fast model speculatively: its transcript is slow
  // (1–5 s). Text routes in ~0.2 s, so it waits for Jev and never wastes a call.
  const fastStart = audio ? startFast() : null;

  let decided: Awaited<typeof routing> | null;
  if (!fastStart) {
    decided = await routing;
  } else {
    const first = await Promise.race([
      routing.then((x) => ({ kind: 'routed' as const, x })),
      fastStart.then(() => ({ kind: 'fast-done' as const })),
    ]);
    decided =
      first.kind === 'routed' ? first.x : await Promise.race([routing, new Promise<null>((ok) => setTimeout(() => ok(null), ROUTE_GRACE_MS))]);
  }
  const wanted: Tier = decided?.r.tier ?? 'fast';
  // Smart replies are scarce: skip if the project quota just ran out, or this user's daily share is used.
  let tier: Tier = wanted === 'smart' && (Date.now() < smartBlockedUntil || !(await allowSmart())) ? 'fast' : wanted;
  let smartLimited = wanted === 'smart' && tier === 'fast';
  const heard = decided?.heard ?? '';
  timings.push(
    decided
      ? `route ${decided.r.tier} (${decided.r.reason}${decided.r.confidence != null ? ` ${decided.r.confidence.toFixed(2)}` : ''}${decided.r.ms != null ? ` ${decided.r.ms}ms` : ''})`
      : 'route undecided → fast',
  );

  let it0: Interaction | null = null;
  if (tier === 'smart') {
    try {
      // The smart model hears the audio itself, with the transcript as a hint.
      it0 = await call(models.smart, [...owed.map(queued), userTurn(!!audio, heard)], session0, 'auto');
    } catch (e) {
      if (!(e instanceof AgentError && e.code === 'resource-exhausted')) throw e;
      // Out of smart-model quota: fall back to the fast answer already in flight.
      smartBlockedUntil = Date.now() + SMART_COOLDOWN_MS;
      tier = 'fast';
      smartLimited = true;
    }
  }
  if (!it0) {
    const s = await (fastStart ?? startFast());
    if (!s.ok) throw s.err;
    it0 = s.it;
  }
  const model = tier === 'smart' ? models.smart : models.fast;
  if (smartLimited) timings.push('smart quota exhausted → fast');

  let input: Step[] = [];
  let previous = session0;
  const proposals: Proposal[] = [];
  const newBonds = new Set<string>();
  const replyParts: string[] = [];
  let pending: PendingCall[] = [];
  let failures = 0; // rejected tool calls this turn

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const started = Date.now();
    const it = round === 0 ? it0 : await call(model, input, previous, round === MAX_ROUNDS - 1 ? 'none' : 'auto');
    previous = it.id;
    const nCalls = (it.steps ?? []).filter((s) => s.type === 'function_call').length;
    timings.push(round === 0 ? `round 0 done at ${Date.now() - t0}ms (${nCalls} calls${owed.length ? `, ${owed.length} owed sent` : ''})` : `round ${round} ${Date.now() - started}ms (${nCalls} calls)`);

    if (it.status === 'failed' || it.status === 'cancelled') {
      console.error('Gemini interaction failed', it.status, JSON.stringify(it.errors ?? []));
      throw new AgentError(503, 'unavailable', 'The agent had a problem. Try again.');
    }

    const said = textOf(it);
    if (said) replyParts.push(said);

    const calls = (it.steps ?? []).filter((s): s is Extract<Step, { type: 'function_call' }> => s.type === 'function_call');
    if (!calls.length) break;

    const results: Step[] = [];
    let anyInvalid = false;
    for (const c of calls) {
      const name = toolName(c.name);
      const resolved = resolvePeople(normalize(name, c.arguments ?? {}), state, newBonds);
      const args = resolved.args;
      const err = resolved.error ?? check(name, args, state, newBonds);
      if (err) {
        anyInvalid = true;
        failures++;
        console.warn('invalid call', c.name, JSON.stringify(c.arguments ?? {}).slice(0, 300), '→', err);
        results.push({ type: 'function_result', call_id: c.id, name: c.name, is_error: true, result: err });
        continue;
      }
      if (name === 'add_bond') newBonds.add(String(args.name).toLowerCase());
      proposals.push({ id: c.id, name, input: args });
      results.push(queued({ call_id: c.id, name: c.name }));
    }

    if (!anyInvalid) {
      // Nothing to fix: owe these results to the next message instead of
      // spending a model call on an acknowledgement now.
      pending = calls.map((c) => ({ call_id: c.id, name: c.name }));
      break;
    }
    input = results; // let the model correct the bad calls
    timings.push(`round ${round} had invalid calls → retry`);
  }

  console.log('agent timing', `${model} ${audio ? 'voice' : 'text'} total ${Date.now() - t0}ms`, timings.join(' | '));

  // If every attempt was rejected, don't pass on text that may claim success.
  const gaveUp = failures > 0 && !proposals.length;
  return {
    reply: gaveUp
      ? 'I couldn’t turn that into a change — nothing was added. Could you say it again, a bit differently?'
      : replyParts.join('\n\n') || (proposals.length ? 'Here’s what I’ve got — confirm below.' : '…'),
    proposals,
    session: previous,
    pending,
    heard,
    route: { tier, model, confidence: decided?.r.confidence ?? null, ms: decided?.r.ms ?? null, smartLimited },
  };
}
