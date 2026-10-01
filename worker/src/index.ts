// ─────────────────────────────────────────────────────────────
// habi Worker — the app's server-side endpoints on Cloudflare (free
// plan, no card). Holds API keys as Worker secrets so they never ship
// in the app, and only serves users signed in to the app's Firebase
// project.
//
//   POST /classify   { title, detail } → Jev task auto-fill
//   POST /agent      { session, text | audio, state, lastSuggestions, pending } → talk agent (Gemini, routed by Jev)
//
// Secrets:  npx wrangler secret put TYPESAFE_API_KEY
//           npx wrangler secret put GEMINI_API_KEY
// ─────────────────────────────────────────────────────────────
import { runAgent, type AgentRequest } from './agent';
import { AgentError, DEFAULT_FAST_MODEL, DEFAULT_SMART_MODEL } from './gemini';
import { verifyIdToken } from './auth';
import { LIMITS, Quota, type QuotaKind } from './quota';
import { classifyTask, JevError, MAX_TEXT } from './jev';

export { Quota }; // Durable Object class (per-user usage counters)

export interface Env {
  QUOTA: DurableObjectNamespace<Quota>;
  FIREBASE_PROJECT_ID: string;
  /** Optional comma-separated allow-list of sign-in emails. Empty = any signed-in user. */
  ALLOWED_EMAILS?: string;
  /** Talk-agent models; Jev picks between them per message (router.ts). */
  FAST_MODEL?: string;
  SMART_MODEL?: string;
  /** Test mode only (`wrangler dev --var DEV_SKIP_AUTH:1`): skip the sign-in check. Never set in wrangler.jsonc. */
  DEV_SKIP_AUTH?: string;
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

async function agent(req: Request, env: Env, quota: DurableObjectStub<Quota>): Promise<Response> {
  if (!env.GEMINI_API_KEY) return fail(501, 'not-found', 'Gemini key not set on the Worker.');
  try {
    return json(
      await runAgent(
        (await req.json()) as AgentRequest,
        { gemini: env.GEMINI_API_KEY, jev: env.TYPESAFE_API_KEY },
        { fast: env.FAST_MODEL || DEFAULT_FAST_MODEL, smart: env.SMART_MODEL || DEFAULT_SMART_MODEL },
        async () => (await quota.take('smart')).ok,
      ),
    );
  } catch (e) {
    if (e instanceof AgentError) return fail(e.status, e.code, e.message);
    throw e;
  }
}

type Handler = (req: Request, env: Env, quota: DurableObjectStub<Quota>) => Promise<Response>;

/** Each route and the per-user quota it draws from. */
const ROUTES: Record<string, { handle: Handler; kind: QuotaKind }> = {
  '/classify': { handle: classify, kind: 'classify' },
  '/agent': { handle: agent, kind: 'agent' },
};

const WHAT: Record<QuotaKind, string> = { agent: 'TALK messages', smart: 'smart replies', classify: 'auto-fills' };

/** 403 if an allow-list is set and this email isn't on it. */
function notAllowed(email: string | undefined, list: string | undefined): Response | null {
  const allowed = (list ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  return allowed.length && !allowed.includes((email ?? '').toLowerCase()) ? fail(403, 'permission-denied', 'Not allowed.') : null;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const route = ROUTES[new URL(req.url).pathname];
    if (req.method !== 'POST' || !route) return fail(404, 'not-found', 'Not found');

    // DEV_SKIP_AUTH only exists in local/remote test runs (passed with --var), never in production.
    let uid = 'dev';
    if (env.DEV_SKIP_AUTH !== '1') {
      const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
      const user = token ? await verifyIdToken(token, env.FIREBASE_PROJECT_ID) : null;
      if (!user) return fail(401, 'unauthenticated', 'Sign in first.');
      const denied = notAllowed(user.email, env.ALLOWED_EMAILS);
      if (denied) return denied;
      uid = user.uid;
    }

    // Per-user limits, checked before any paid API call.
    const quota = env.QUOTA.get(env.QUOTA.idFromName(uid));
    const taken = await quota.take(route.kind);
    if (!taken.ok) {
      const res = fail(
        429,
        'quota',
        taken.scope === 'day'
          ? `You've used today's ${LIMITS[route.kind].perDay} ${WHAT[route.kind]}. They reset at midnight UTC.`
          : `That's a lot at once — try again in ${taken.retryAfterSec}s.`,
      );
      res.headers.set('Retry-After', String(taken.retryAfterSec));
      return res;
    }

    try {
      return await route.handle(req, env, quota);
    } catch (e) {
      if (e instanceof SyntaxError) return fail(400, 'invalid-argument', 'Bad JSON.');
      console.error('Unhandled error', String(e));
      return fail(500, 'internal', 'Something went wrong.');
    }
  },
} satisfies ExportedHandler<Env>;
