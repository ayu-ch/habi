// ─────────────────────────────────────────────────────────────
// `agent` — the talk agent, as a Firebase callable function, running on
// Gemini (Interactions API).
//
// The app sends its session id (the previous interaction), the new
// message and a compact snapshot of its data. We run a function-calling
// loop in which every tool call is a proposal (see tools.ts): valid calls
// are collected and acknowledged as "queued for confirmation", invalid
// ones are returned to the model as errors so it can correct itself. The
// app gets back the reply text, the proposals, and the new session id.
// Conversation history lives on Google's side (store=true), so the app
// only keeps that id.
//
// The Gemini key never reaches the app: it's a Firebase secret.
//   firebase functions:secrets:set GEMINI_API_KEY
// ─────────────────────────────────────────────────────────────
import { ApiError, GoogleGenAI } from '@google/genai';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { SYSTEM } from './prompt';
import { AppState, check, normalize, TOOLS } from './tools';

const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

const MODEL = 'gemini-3.8-flash';
const MAX_ROUNDS = 6; // model calls per user message
const MAX_TEXT = 4000;
const MAX_STATE = 80_000; // bytes of JSON

interface Request {
  session?: string | null;
  text: string;
  state: AppState;
  lastSuggestions?: string;
}

export interface Proposal {
  id: string; // the function call id
  name: string;
  input: Record<string, unknown>;
}

// `create` is overloaded; drop the streaming variant to get the plain interaction.
type Interaction = Exclude<Awaited<ReturnType<GoogleGenAI['interactions']['create']>>, AsyncIterable<unknown>>;
type Step = NonNullable<Interaction['steps']>[number];

const TOOL_DEFS = TOOLS.map((t) => ({ type: 'function' as const, ...t }));

/** Text the model wrote in this interaction. */
function textOf(it: Interaction): string {
  const parts: string[] = [];
  for (const step of it.steps ?? []) {
    if (step.type !== 'model_output') continue;
    for (const c of step.content ?? []) if (c.type === 'text' && c.text.trim()) parts.push(c.text.trim());
  }
  return parts.join('\n\n') || it.output_text?.trim() || '';
}

export const agent = onCall(
  { secrets: [GEMINI_API_KEY], timeoutSeconds: 180, memory: '512MiB' },
  async (req) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in to talk to the agent.');

    const { session, text, state, lastSuggestions } = (req.data ?? {}) as Request;
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) {
      throw new HttpsError('invalid-argument', 'Message is empty or too long.');
    }
    if (!state || typeof state.today !== 'string' || JSON.stringify(state).length > MAX_STATE) {
      throw new HttpsError('invalid-argument', 'Missing or oversized app state.');
    }

    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() });

    const turn = [
      `<app_state>\n${JSON.stringify(state)}\n</app_state>`,
      lastSuggestions ? `<last_suggestions>\n${lastSuggestions}\n</last_suggestions>` : '',
      text,
    ].filter(Boolean).join('\n\n');

    let input: string | Step[] = turn;
    let previous = typeof session === 'string' && session ? session : undefined;
    const proposals: Proposal[] = [];
    const newBonds = new Set<string>();
    const replyParts: string[] = [];

    for (let round = 0; round < MAX_ROUNDS; round++) {
      let it: Interaction;
      try {
        // Tools and system instruction are per-interaction, so they're sent every time.
        it = await ai.interactions.create({
          model: MODEL,
          system_instruction: SYSTEM,
          tools: TOOL_DEFS,
          input,
          previous_interaction_id: previous,
          generation_config: {
            thinking_level: 'medium',
            // Last round: answer in words instead of calling more tools.
            tool_choice: round === MAX_ROUNDS - 1 ? 'none' : 'auto',
          },
        });
      } catch (e) {
        if (e instanceof ApiError) {
          logger.error('Gemini API error', { status: e.status, message: e.message });
          if (e.status === 429) throw new HttpsError('resource-exhausted', 'Busy — try again in a moment.');
          if ((e.status === 404 || e.status === 400) && previous && round === 0) {
            // Stored interactions expire (1 day on the free tier) — start over.
            throw new HttpsError('failed-precondition', 'This chat expired — start a new one.');
          }
          if (e.status === 401 || e.status === 403) throw new HttpsError('internal', 'Agent is misconfigured.');
          throw new HttpsError('unavailable', 'The agent had a problem. Try again.');
        }
        throw e;
      }
      previous = it.id;

      if (it.status === 'failed' || it.status === 'cancelled') {
        logger.error('Gemini interaction failed', { status: it.status, errors: it.errors });
        throw new HttpsError('unavailable', 'The agent had a problem. Try again.');
      }

      const said = textOf(it);
      if (said) replyParts.push(said);

      const calls = (it.steps ?? []).filter((s): s is Extract<Step, { type: 'function_call' }> => s.type === 'function_call');
      if (!calls.length) break;

      const results: Step[] = calls.map((c) => {
        const args = normalize(c.name, c.arguments ?? {});
        const err = check(c.name, args, state, newBonds);
        if (err) return { type: 'function_result', call_id: c.id, name: c.name, is_error: true, result: err };
        if (c.name === 'add_bond') newBonds.add(String(args.name).toLowerCase());
        proposals.push({ id: c.id, name: c.name, input: args });
        return { type: 'function_result', call_id: c.id, name: c.name, result: 'Queued for the user to confirm.' };
      });
      input = results;
    }

    return {
      reply: replyParts.join('\n\n') || (proposals.length ? 'Here’s what I’ve got — confirm below.' : '…'),
      proposals,
      session: previous,
    };
  },
);

