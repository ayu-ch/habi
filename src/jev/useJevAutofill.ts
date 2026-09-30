// ─────────────────────────────────────────────────────────────
// Task auto-fill with Jev. While you type a new task's title, Jev (via
// the Cloudflare Worker's /classify, see worker/) picks the stat and effort. Answers are
// applied only when Jev is confident and you haven't set that field
// yourself. People are matched by first name in code — no model needed.
// ─────────────────────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import { auth } from '../firebase';
import { firebaseReady } from '../firebaseConfig';
import { useStore } from '../store/useStore';
import { mentionedBonds } from './mentions';

interface ClassifyResult {
  stat: string;
  statConfidence: number;
  effort: number;
  effortConfidence: number;
  model: string;
  ms: number;
}

/** The deployed Worker, e.g. https://habi.<you>.workers.dev (set in .env). */
const WORKER_URL = process.env.EXPO_PUBLIC_WORKER_URL?.replace(/\/+$/, '');
const TIMEOUT_MS = 10_000;

/** Calls the Worker with the signed-in user's Firebase ID token. */
async function classify(title: string, detail: string): Promise<ClassifyResult> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Not signed in');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${WORKER_URL}/classify`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, detail }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`classify ${res.status}`);
    return (await res.json()) as ClassifyResult;
  } finally {
    clearTimeout(timer);
  }
}

const DEBOUNCE_MS = 450;
/** Minimum Jev confidence before an answer is applied (see docs.typesafe.ai/confidence). */
export const MIN_CONFIDENCE = { stat: 0.45, effort: 0.35 };

export type JevStatus =
  | { state: 'idle' }
  | { state: 'thinking' }
  | { state: 'done'; ms: number; confidence: number; applied: boolean; model: string }
  | { state: 'error' };

/**
 * @param enabled only for new tasks
 * @param touched fields the user set by hand (never overwritten)
 */
export function useJevAutofill(enabled: boolean, touched: { stat: boolean; amt: boolean; people: boolean }) {
  const title = useStore((s) => s.form.title ?? '');
  const detail = useStore((s) => s.form.sub ?? '');
  const authed = useStore((s) => s.authed);
  const [status, setStatus] = useState<JevStatus>({ state: 'idle' });
  const seq = useRef(0);
  const touchedRef = useRef(touched);
  touchedRef.current = touched;

  // People: instant, local.
  useEffect(() => {
    if (!enabled || touchedRef.current.people) return;
    const { links, form, setF } = useStore.getState();
    const found = mentionedBonds(title, links);
    const current = form.linkIds ?? [];
    if (found.some((id) => !current.includes(id))) setF({ linkIds: [...new Set([...current, ...found])] });
  }, [enabled, title]);

  // Stat + effort: Jev.
  useEffect(() => {
    const text = title.trim();
    if (!enabled || !authed || !firebaseReady || !WORKER_URL || text.length < 3) {
      setStatus({ state: 'idle' });
      return;
    }
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      setStatus({ state: 'thinking' });
      try {
        const data = await classify(text, detail.trim());
        if (mine !== seq.current) return; // a newer title superseded this one
        const { setF, statOf } = useStore.getState();
        const t = touchedRef.current;
        const patch: { stat?: string; amt?: number } = {};
        if (!t.stat && data.statConfidence >= MIN_CONFIDENCE.stat && statOf(data.stat)) patch.stat = data.stat;
        if (!t.amt && data.effortConfidence >= MIN_CONFIDENCE.effort) patch.amt = data.effort;
        if (patch.stat || patch.amt) setF(patch);
        setStatus({ state: 'done', ms: data.ms, confidence: data.statConfidence, applied: !!patch.stat, model: data.model });
      } catch {
        if (mine === seq.current) setStatus({ state: 'error' });
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [enabled, authed, title, detail]);

  return status;
}
