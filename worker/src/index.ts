// ─────────────────────────────────────────────────────────────
// habi Worker — the app's server-side endpoints on Cloudflare (free
// plan, no card). Holds API keys as Worker secrets so they never ship
// in the app, and only serves users signed in to the app's Firebase
// project.
//
//   POST /classify   { title, detail } → Jev task auto-fill
//   POST /agent      { session, text | audio, state, lastSuggestions, pending } → talk agent (routed by Jev)
//   POST /warm       {} → start the self-hosted model's container (TALK just opened)
//
// TALK runs on Gemini, or with AGENT_BACKEND=vllm on a self-hosted fast
// tier (Qwen3-8B on Modal, serve/llm.py) with Gemini as the fallback.
//
// Secrets:  npx wrangler secret put TYPESAFE_API_KEY
//           npx wrangler secret put GEMINI_API_KEY
//           npx wrangler secret put LLM_API_KEY      (self-hosted model)
//           npx wrangler secret put LOKI_TOKEN       (metrics to Grafana Cloud, optional)
// ─────────────────────────────────────────────────────────────
import { GoogleGenAI } from '@google/genai';
import { runAgent, type AgentRequest } from './agent';
import { Chat } from './chat';
import { AgentError, DEFAULT_FAST_MODEL, DEFAULT_SMART_MODEL } from './gemini';
import { verifyIdToken } from './auth';
import { LIMITS, Quota, type QuotaKind } from './quota';
import { classifyTask, JevError, MAX_TEXT } from './jev';
import type { LlmConfig } from './llm';
import { record, type AgentEvent } from './metrics';
import { newTurnStats, runSelfHosted } from './selfhosted';

export { Chat, Quota }; // Durable Object classes (per-user chats and usage counters)

export interface Env {
  QUOTA: DurableObjectNamespace<Quota>;
  CHAT: DurableObjectNamespace<Chat>;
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
  /** "vllm": TALK's fast tier on the self-hosted model. Anything else: Gemini only. */
  AGENT_BACKEND?: string;
  /** Self-hosted model (serve/llm.py): base URL, served model name, API key (a secret). */
  LLM_URL?: string;
  LLM_MODEL?: string;
  LLM_API_KEY?: string;
  /** Wait this long for the self-hosted model's first token, then answer from Gemini. */
  LLM_FIRST_TOKEN_MS?: string;
  /** Optional: push one metrics event per TALK request to Grafana Cloud Loki (metrics.ts). */
  LOKI_URL?: string;
  LOKI_USER?: string;
  LOKI_TOKEN?: string;
}

/** The self-hosted model's settings, or null when TALK runs on Gemini only. */
function selfHosted(env: Env): LlmConfig | null {
  if (env.AGENT_BACKEND !== 'vllm') return null;
  if (!env.LLM_URL || !env.LLM_API_KEY) {
    console.warn('AGENT_BACKEND is vllm but LLM_URL or LLM_API_KEY is missing; using Gemini');
    return null;
  }
  return {
    url: env.LLM_URL,
    key: env.LLM_API_KEY,
    model: env.LLM_MODEL || 'qwen3-8b',
    firstTokenMs: Number(env.LLM_FIRST_TOKEN_MS) || 8000,
    totalMs: 60_000,
  };
}

/** Per-request context the handlers need besides the request itself. */
interface Ctx {
  quota: DurableObjectStub<Quota>;
  uid: string;
  exec: ExecutionContext;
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

async function agent(req: Request, env: Env, { quota, uid, exec }: Ctx): Promise<Response> {
  // Gemini is needed either way: transcripts, the smart tier and the fallback.
  if (!env.GEMINI_API_KEY) return fail(501, 'not-found', 'Gemini key not set on the Worker.');
  const body = (await req.json()) as AgentRequest;
  const models = { fast: env.FAST_MODEL || DEFAULT_FAST_MODEL, smart: env.SMART_MODEL || DEFAULT_SMART_MODEL };
  const allowSmart = async () => (await quota.take('smart')).ok;
  const llm = selfHosted(env);
  const stats = newTurnStats();

  // One metrics event per request, success or not.
  const started = Date.now();
  const metric = (ev: Partial<AgentEvent> & Pick<AgentEvent, 'backend' | 'model' | 'status'>) =>
    record(
      {
        event: 'agent', tier: null, voice: !!body.audio, error: null, fallback: null, smart_limited: false,
        ttft_ms: null, rounds: null, prompt_tokens: null, cached_tokens: null, completion_tokens: null,
        proposals: 0, invalid_calls: null, ...ev, total_ms: Date.now() - started,
      },
      { url: env.LOKI_URL, user: env.LOKI_USER, token: env.LOKI_TOKEN },
      exec,
    );

  try {
    if (llm) {
      const { body: reply } = await runSelfHosted(body, {
        ai: new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }),
        llm,
        jevKey: env.TYPESAFE_API_KEY,
        models,
        allowSmart,
        chat: env.CHAT.get(env.CHAT.idFromName(uid)),
        stats,
      });
      metric({
        backend: stats.backend, model: stats.model, status: 200, tier: reply.route.tier, fallback: stats.fallback,
        smart_limited: reply.route.smartLimited, ttft_ms: stats.ttftMs, rounds: stats.rounds,
        prompt_tokens: stats.promptTokens, cached_tokens: stats.cachedTokens, completion_tokens: stats.completionTokens,
        proposals: reply.proposals.length, invalid_calls: stats.invalidCalls,
      });
      return json(reply);
    }
    const reply = await runAgent(body, { gemini: env.GEMINI_API_KEY, jev: env.TYPESAFE_API_KEY }, models, allowSmart);
    metric({
      backend: 'gemini', model: reply.route.model, status: 200, tier: reply.route.tier,
      smart_limited: !!reply.route.smartLimited, proposals: reply.proposals.length,
    });
    return json(reply);
  } catch (e) {
    // On the self-hosted path, say which model failed and whether vLLM had been skipped.
    const failure = llm
      ? { backend: stats.backend, model: stats.model || llm.model, fallback: stats.fallback }
      : { backend: 'gemini' as const, model: models.fast };
    if (e instanceof AgentError) {
      metric({ ...failure, status: e.status, error: e.code });
      return fail(e.status, e.code, e.message);
    }
    metric({ ...failure, status: 500, error: 'internal' });
    throw e;
  }
}

/**
 * TALK just opened: wake the self-hosted model now, so its container is
 * starting before the first message arrives. A no-op on Gemini only.
 */
async function warm(_req: Request, env: Env, { exec }: Ctx): Promise<Response> {
  const llm = selfHosted(env);
  if (llm) {
    exec.waitUntil(
      fetch(`${llm.url.replace(/\/+$/, '')}/health`, { signal: AbortSignal.timeout(25_000) }).then(
        (res) => console.log('warm: model answered', res.status),
        (e) => console.log('warm: no answer yet (likely still starting)', String(e)),
      ),
    );
  }
  return json({ ok: true, selfHosted: !!llm });
}

type Handler = (req: Request, env: Env, ctx: Ctx) => Promise<Response>;

/** Each route and the per-user quota it draws from. */
const ROUTES: Record<string, { handle: Handler; kind: QuotaKind }> = {
  '/classify': { handle: classify, kind: 'classify' },
  '/agent': { handle: agent, kind: 'agent' },
  '/warm': { handle: warm, kind: 'warm' },
};

const WHAT: Record<QuotaKind, string> = { agent: 'TALK messages', smart: 'smart replies', classify: 'auto-fills', warm: 'wake-ups' };

/** 403 if an allow-list is set and this email isn't on it. */
function notAllowed(email: string | undefined, list: string | undefined): Response | null {
  const allowed = (list ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  return allowed.length && !allowed.includes((email ?? '').toLowerCase()) ? fail(403, 'permission-denied', 'Not allowed.') : null;
}

export default {
  async fetch(req: Request, env: Env, exec: ExecutionContext): Promise<Response> {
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
      return await route.handle(req, env, { quota, uid, exec });
    } catch (e) {
      if (e instanceof SyntaxError) return fail(400, 'invalid-argument', 'Bad JSON.');
      console.error('Unhandled error', String(e));
      return fail(500, 'internal', 'Something went wrong.');
    }
  },
} satisfies ExportedHandler<Env>;
