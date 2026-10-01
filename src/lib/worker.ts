// ─────────────────────────────────────────────────────────────
// Calls to the app's Cloudflare Worker (see worker/): the talk agent and
// Jev auto-fill. Every request carries the signed-in user's Firebase ID
// token; the Worker holds the API keys.
// ─────────────────────────────────────────────────────────────
import { auth } from '../firebase';

/** The deployed Worker, e.g. https://habi.<you>.workers.dev (set in .env). */
export const WORKER_URL = process.env.EXPO_PUBLIC_WORKER_URL?.replace(/\/+$/, '');

/** A failed call. `code` matches the Worker's error codes (e.g. "unauthenticated"). */
export class WorkerError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

export async function callWorker<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  if (!WORKER_URL) throw new WorkerError('not-found', 'EXPO_PUBLIC_WORKER_URL is not set.');
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new WorkerError('unauthenticated', 'Not signed in.');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${WORKER_URL}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new WorkerError(ctrl.signal.aborted ? 'deadline-exceeded' : 'unavailable', String(e));
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
    throw new WorkerError(err.code ?? 'internal', err.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

/** A short, user-facing message for a failed Worker call. */
export const friendlyError = (e: unknown): string => {
  const code = (e as { code?: string })?.code ?? '';
  // Usage limits: the Worker's message says which limit and when it resets.
  if (code === 'quota' && e instanceof WorkerError) return e.message;
  if (code.endsWith('unauthenticated')) return 'Sign in to talk.';
  if (code.endsWith('failed-precondition')) return 'This chat expired — tap NEW to start another.';
  if (code.endsWith('resource-exhausted')) return 'Busy right now — try again in a moment.';
  if (code.endsWith('not-found')) return 'The agent isn’t set up yet — the Worker needs a Gemini key (see README-AGENT.md).';
  if (code.endsWith('unavailable') || code.endsWith('deadline-exceeded')) return 'Couldn’t reach the agent. Check your connection.';
  return 'Something went wrong. Try again.';
};
