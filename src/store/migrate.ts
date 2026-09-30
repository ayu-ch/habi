// ─────────────────────────────────────────────────────────────
// Upgrades saved data (on the phone or in Firestore) to the current
// shape. Idempotent: already-current records pass through untouched.
//
// v2: records used to hold only a day-of-month (`day: 12`); they now
// hold a full date (`date: "2026-10-12"`). Old days are placed in the
// month the app is opened in, except journal / wallet entries, which are
// always in the past — a day after today must be from last month.
// Bonds' free-text `seen` ("today", "12d ago") becomes a `lastSeen` date.
// ─────────────────────────────────────────────────────────────
import { addDays, daysInMonth, isoOf, MONTH0, TODAY, TODAY_ISO, YEAR } from '../logic/clock';

type Rec = Record<string, unknown>;

/** Date for day-of-month `day` in the month `offset` months from now, clamped to that month's length. */
const inMonth = (day: number, offset: number) => {
  const first = new Date(YEAR, MONTH0 + offset, 1);
  const y = first.getFullYear();
  const m = first.getMonth();
  return isoOf(y, m, Math.min(Math.max(1, Math.round(day)), daysInMonth(y, m)));
};
/** Current-month date for an old day number. */
const thisMonth = (day: number) => inMonth(day, 0);
/** Like thisMonth, but a day after today belongs to the previous month. */
const pastDay = (day: number) => inMonth(day, day > TODAY ? -1 : 0);

function withDate(list: unknown, toDate: (day: number) => string): unknown {
  if (!Array.isArray(list)) return list;
  return list.map((r: Rec) => {
    if (!r || typeof r !== 'object' || typeof r.date === 'string' || typeof r.day !== 'number') return r;
    const { day, ...rest } = r;
    return { ...rest, date: toDate(day as number) };
  });
}

function withLastSeen(links: unknown): unknown {
  if (!Array.isArray(links)) return links;
  return links.map((l: Rec) => {
    if (!l || typeof l !== 'object' || !('seen' in l)) return l;
    const { seen, ...rest } = l;
    if (typeof rest.lastSeen === 'string') return rest;
    const s = String(seen ?? '');
    const ago = /^(\d+)d/.exec(s);
    const lastSeen = s === 'today' ? TODAY_ISO : ago ? addDays(TODAY_ISO, -Number(ago[1])) : undefined;
    return lastSeen ? { ...rest, lastSeen } : rest;
  });
}

/** Bring any saved data slice up to the current shape. */
export function migrateData(data: Rec): Rec {
  if (!data || typeof data !== 'object') return data;
  return {
    ...data,
    tasks: withDate(data.tasks, thisMonth),
    events: withDate(data.events, thisMonth),
    ledger: withDate(data.ledger, pastDay),
    journal: withDate(data.journal, pastDay),
    links: withLastSeen(data.links),
  };
}
