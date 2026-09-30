// ─────────────────────────────────────────────────────────────
// habi Worker — the app's server-side endpoints on Cloudflare (free
// plan, no card). Holds API keys as Worker secrets so they never ship
// in the app, and only serves users signed in to the app's Firebase
// project.
//
//   POST /classify   { title, detail } → Jev task auto-fill
//   POST /agent      { session, text | audio, state, lastSuggestions, pending } → talk agent (Gemini)
//   POST /transcribe { audio: { data, mimeType } } → transcript for a voice bubble (Gemini)
//
// Secrets:  npx wrangler secret put TYPESAFE_API_KEY
//           npx wrangler secret put GEMINI_API_KEY
// ─────────────────────────────────────────────────────────────
import { GoogleGenAI } from '@google/genai';
import { runAgent, type AgentRequest } from './agent';
import { AgentError, checkAudio, DEFAULT_AGENT_MODEL } from './gemini';
import { transcribe } from './transcribe';
import { verifyIdToken } from './auth';
import { classifyTask, JevError, MAX_TEXT } from './jev';

export interface Env {
  FIREBASE_PROJECT_ID: string;
  /** Optional comma-separated allow-list of sign-in emails. Empty = any signed-in user. */
  ALLOWED_EMAILS?: string;
  /** Gemini model for the talk agent (default gemini-3.8-flash). */
  AGENT_MODEL?: string;
  TYPESAFE_API_KEY?: string;
  GEMINI_API_KEY?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Error body shape the app reads: `code` mirrors Firebase callable codes. */
const fail = (status: number, code: string, error: string) => json({ error, code }, status);

async function classify(req: Request, env: Env): Promise<Response> {
  if (!env.TYPESAFE_API_KEY) return fail(501, 'not-found', 'Jev key not set on the Worker.');
  const body = (await req.json()) as { title?: unknown; detail?: unknown };
  const title = String(body.title ?? '').trim().slice(0, MAX_TEXT);
  const detail = String(body.detail ?? '').trim().slice(0, MAX_TEXT);
  if (title.length < 3) return fail(400, 'invalid-argument', 'Title too short.');
  try {
    return json(await classifyTask(title, detail, env.TYPESAFE_API_KEY));
  } catch (e) {
    if (e instanceof JevError) return fail(e.status, 'unavailable', e.message);
    throw e;
  }
}

async function agent(req: Request, env: Env): Promise<Response> {
  if (!env.GEMINI_API_KEY) return fail(501, 'not-found', 'Gemini key not set on the Worker.');
  try {
    return json(await runAgent((await req.json()) as AgentRequest, env.GEMINI_API_KEY, env.AGENT_MODEL || DEFAULT_AGENT_MODEL));
  } catch (e) {
    if (e instanceof AgentError) return fail(e.status, e.code, e.message);
    throw e;
  }
}

async function speech(req: Request, env: Env): Promise<Response> {
  if (!env.GEMINI_API_KEY) return fail(501, 'not-found', 'Gemini key not set on the Worker.');
  const body = (await req.json()) as { audio?: { data?: unknown; mimeType?: unknown } };
  try {
    const audio = checkAudio(body.audio ?? {});
    const started = Date.now();
    const text = await transcribe(new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }), audio);
    console.log('transcribe timing', `${Date.now() - started}ms`);
    return json({ text });
  } catch (e) {
    if (e instanceof AgentError) return fail(e.status, e.code, e.message);
    throw e;
  }
}

const ROUTES: Record<string, (req: Request, env: Env) => Promise<Response>> = {
  '/classify': classify,
  '/agent': agent,
  '/transcribe': speech,
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const route = ROUTES[new URL(req.url).pathname];
    if (req.method !== 'POST' || !route) return fail(404, 'not-found', 'Not found');

    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const user = token ? await verifyIdToken(token, env.FIREBASE_PROJECT_ID) : null;
    if (!user) return fail(401, 'unauthenticated', 'Sign in first.');
    const allowed = (env.ALLOWED_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (allowed.length && !allowed.includes((user.email ?? '').toLowerCase())) return fail(403, 'permission-denied', 'Not allowed.');

    try {
      return await route(req, env);
    } catch (e) {
      if (e instanceof SyntaxError) return fail(400, 'invalid-argument', 'Bad JSON.');
      console.error('Unhandled error', String(e));
      return fail(500, 'internal', 'Something went wrong.');
    }
  },
} satisfies ExportedHandler<Env>;
