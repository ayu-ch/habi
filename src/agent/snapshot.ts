// ─────────────────────────────────────────────────────────────
// The compact view of the user's data sent to the talk agent each turn.
// Days are day-of-month in the app; the agent works with ISO dates.
// ─────────────────────────────────────────────────────────────
import { SLOT_NAMES } from '../data/seed';
import { DAYS_IN_MONTH, MONTH0, TODAY, WEEKDAY_TODAY, YEAR } from '../logic/clock';
import type { GameState } from '../store/useStore';

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Day-of-month → "YYYY-MM-DD". */
export const isoOf = (day: number) => `${YEAR}-${pad2(MONTH0 + 1)}-${pad2(day)}`;

/** "YYYY-MM-DD" → day-of-month, or null when it isn't in the current month. */
export const dayOf = (iso: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m || Number(m[1]) !== YEAR || Number(m[2]) !== MONTH0 + 1) return null;
  const d = Number(m[3]);
  return d >= 1 && d <= DAYS_IN_MONTH ? d : null;
};

/** How far back past tasks / journal entries are included. */
const LOOKBACK_DAYS = 14;

export function buildState(s: GameState) {
  const now = new Date();
  const nameOf = (id: number) => s.links.find((l) => l.id === id)?.name;
  const names = (ids: number[]) => ids.map(nameOf).filter(Boolean);
  const recent = (day: number) => day >= TODAY - LOOKBACK_DAYS;

  return {
    today: isoOf(TODAY),
    weekday: WEEKDAY_TODAY,
    now: `${pad2(now.getHours())}:${pad2(now.getMinutes())}`,
    month_days: DAYS_IN_MONTH,
    wallet: s.wallet,
    stats: s.stats.map((st) => ({ id: st.id, name: st.name, level: st.level })),
    bonds: s.links.map((l) => ({
      name: l.name,
      role: l.role,
      rank: l.rank,
      last_seen: l.seen,
      notes: l.notes ?? [],
      recent_beats: l.beats.slice(0, 3).map((b) => `${b.when}: ${b.text}`),
    })),
    groups: s.groups.map((g) => ({ name: g.name, members: names(g.memberIds) })),
    tasks: s.tasks
      .filter((t) => recent(t.day))
      .map((t) => ({
        id: t.id,
        date: isoOf(t.day),
        slot: SLOT_NAMES[t.slot].toLowerCase(),
        time: t.time ?? '',
        title: t.title,
        note: t.sub,
        stat: t.stat,
        done: t.done,
        people: names(t.linkIds),
        money: t.yen,
      })),
    events: s.events.map((e) => ({ date: isoOf(e.day), time: e.time, kind: e.kind, title: e.title, note: e.note })),
    ledger: s.ledger.slice(0, 15).map((e) => ({ date: isoOf(e.day), label: e.label, amount: e.amount, category: e.cat })),
    journal: s.journal.filter((j) => recent(j.day)).map((j) => ({ date: isoOf(j.day), text: j.text, people: names(j.linkIds) })),
  };
}
