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
