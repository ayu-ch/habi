// ─────────────────────────────────────────────────────────────
// Per-user usage limits, kept in one Durable Object per user (SQLite-
// backed, available on the Workers Free plan). Each call to take()
// checks a per-minute and a per-day counter and, if both have room,
// counts the request. Days are UTC.
//
// Why: everyone's TALK / Jev usage runs on the app's own API keys, and
// Gemini's free tier caps the smart model at ~20 requests/day for the
// whole project. Limits stop any one user (or a runaway loop) from
// spending it all.
// ─────────────────────────────────────────────────────────────
import { DurableObject } from 'cloudflare:workers';

export type QuotaKind = 'agent' | 'smart' | 'classify' | 'warm';

export interface Limit {
  perMinute: number;
  perDay: number;
}

/** Per-user limits. Tune here, then redeploy. */
export const LIMITS: Record<QuotaKind, Limit> = {
  agent: { perMinute: 6, perDay: 60 }, // TALK messages
  smart: { perMinute: 3, perDay: 5 }, // smart-model replies (the scarce one)
  classify: { perMinute: 30, perDay: 300 }, // Jev task auto-fill while typing
  warm: { perMinute: 4, perDay: 100 }, // waking the self-hosted model when TALK opens
};

export type TakeResult =
  | { ok: true }
  | { ok: false; scope: 'minute' | 'day'; limit: number; retryAfterSec: number };

export class Quota extends DurableObject {
  /** Count one request of `kind` if under both limits. */
  async take(kind: QuotaKind): Promise<TakeResult> {
    const { perMinute, perDay } = LIMITS[kind];
    const now = Date.now();
    const day = new Date(now).toISOString().slice(0, 10);
    const minute = Math.floor(now / 60_000);
    const dKey = `d:${kind}:${day}`;
    const mKey = `m:${kind}:${minute}`;

    const got = await this.ctx.storage.get<number>([dKey, mKey]);
    const d = got.get(dKey) ?? 0;
    const m = got.get(mKey) ?? 0;

    if (d >= perDay) {
      const midnight = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 1);
      return { ok: false, scope: 'day', limit: perDay, retryAfterSec: Math.ceil((midnight - now) / 1000) };
    }
    if (m >= perMinute) return { ok: false, scope: 'minute', limit: perMinute, retryAfterSec: 60 - Math.floor((now / 1000) % 60) };

    await this.ctx.storage.put({ [dKey]: d + 1, [mKey]: m + 1 });
    await this.prune(kind, day, minute);
    return { ok: true };
  }

  /** Drop counters for past minutes / days so storage stays tiny. */
  private async prune(kind: QuotaKind, day: string, minute: number) {
    const stale: string[] = [];
    for (const key of (await this.ctx.storage.list({ prefix: `m:${kind}:` })).keys()) {
      if (Number(key.split(':')[2]) < minute) stale.push(key);
    }
    for (const key of (await this.ctx.storage.list({ prefix: `d:${kind}:` })).keys()) {
      if (key.split(':')[2] !== day) stale.push(key);
    }
    if (stale.length) await this.ctx.storage.delete(stale);
  }
}
