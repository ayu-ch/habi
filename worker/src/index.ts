// ─────────────────────────────────────────────────────────────
// habi Worker — the app's server-side endpoints on Cloudflare (free
// plan, no card). Holds API keys as Worker secrets so they never ship
// in the app, and only serves users signed in to the app's Firebase
// project.
//
//   POST /classify   { title, detail } → Jev task auto-fill
//
// Secrets:  npx wrangler secret put TYPESAFE_API_KEY
// ─────────────────────────────────────────────────────────────
import { verifyIdToken } from './auth';
import { classifyTask, JevError, MAX_TEXT } from './jev';

export interface Env {
  FIREBASE_PROJECT_ID: string;
  /** Optional comma-separated allow-list of sign-in emails. Empty = any signed-in user. */
  ALLOWED_EMAILS?: string;
  TYPESAFE_API_KEY: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method !== 'POST' || url.pathname !== '/classify') return json({ error: 'Not found' }, 404);

    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const user = token ? await verifyIdToken(token, env.FIREBASE_PROJECT_ID) : null;
    if (!user) return json({ error: 'Sign in first.' }, 401);
    const allowed = (env.ALLOWED_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (allowed.length && !allowed.includes((user.email ?? '').toLowerCase())) return json({ error: 'Not allowed.' }, 403);

    let body: { title?: unknown; detail?: unknown };
    try {
      body = await req.json();
    } catch {
      return json({ error: 'Bad JSON.' }, 400);
    }
    const title = String(body.title ?? '').trim().slice(0, MAX_TEXT);
    const detail = String(body.detail ?? '').trim().slice(0, MAX_TEXT);
    if (title.length < 3) return json({ error: 'Title too short.' }, 400);

    try {
      return json(await classifyTask(title, detail, env.TYPESAFE_API_KEY));
    } catch (e) {
      if (e instanceof JevError) return json({ error: e.message }, e.status);
      throw e;
    }
  },
} satisfies ExportedHandler<Env>;
