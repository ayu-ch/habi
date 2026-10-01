// ─────────────────────────────────────────────────────────────
// The compact view of the user's data sent to the talk agent each turn.
// Records already carry ISO dates ("YYYY-MM-DD"), same as the agent.
// ─────────────────────────────────────────────────────────────
import { SLOT_NAMES } from '../data/seed';
import { addDays, TODAY_ISO, WEEKDAY_TODAY } from '../logic/clock';
import { seenLabel } from '../logic/seen';
import type { GameState } from '../store/useStore';

const pad2 = (n: number) => String(n).padStart(2, '0');

// Keep the snapshot small: it's re-sent (and billed as input) every message.
/** How far back past tasks, events and journal entries are included. */
const LOOKBACK_DAYS = 14;
/** How far ahead tasks and events are included. */
const LOOKAHEAD_DAYS = 60;
const MAX_TASKS = 80;
const MAX_EVENTS = 40;
const MAX_JOURNAL = 20;
const MAX_BONDS = 60;
const BEATS_PER_BOND = 2;
const NOTES_PER_BOND = 8;
const LEDGER_ENTRIES = 10;

export function buildState(s: GameState) {
  const now = new Date();
  const since = addDays(TODAY_ISO, -LOOKBACK_DAYS);
  const until = addDays(TODAY_ISO, LOOKAHEAD_DAYS);
  const nameOf = (id: number) => s.links.find((l) => l.id === id)?.name;
  const names = (ids: number[]) => ids.map(nameOf).filter(Boolean);
  const inWindow = (date: string) => date >= since && date <= until; // ISO dates sort as strings

  return {
    today: TODAY_ISO,
    weekday: WEEKDAY_TODAY,
    now: `${pad2(now.getHours())}:${pad2(now.getMinutes())}`,
    wallet: s.wallet,
    stats: s.stats.map((st) => ({ id: st.id, name: st.name, level: st.level })),
    bonds: s.links.slice(0, MAX_BONDS).map((l) => ({
      name: l.name,
      role: l.role,
      rank: l.rank,
      last_seen: seenLabel(l), // "today" / "12d ago" / "new" (never)
      notes: (l.notes ?? []).slice(-NOTES_PER_BOND),
      recent_beats: l.beats.slice(0, BEATS_PER_BOND).map((b) => `${b.when}: ${b.text}`),
    })),
    groups: s.groups.map((g) => ({ name: g.name, members: names(g.memberIds) })),
    tasks: s.tasks
      .filter((t) => inWindow(t.date))
      .sort((a, b) => a.date.localeCompare(b.date) || a.slot - b.slot)
      .slice(-MAX_TASKS)
      .map((t) => ({
        id: t.id,
        date: t.date,
        slot: SLOT_NAMES[t.slot].toLowerCase(),
        time: t.time ?? '',
        title: t.title,
        note: t.sub,
        stat: t.stat,
        done: t.done,
        people: names(t.linkIds),
        money: t.yen,
      })),
    events: s.events
      .filter((e) => inWindow(e.date))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, MAX_EVENTS)
      .map((e) => ({ date: e.date, time: e.time, kind: e.kind, title: e.title, note: e.note })),
    ledger: s.ledger.slice(0, LEDGER_ENTRIES).map((e) => ({ date: e.date, label: e.label, amount: e.amount, category: e.cat })),
    journal: s.journal.filter((j) => inWindow(j.date)).slice(-MAX_JOURNAL).map((j) => ({ date: j.date, text: j.text, people: names(j.linkIds) })),
  };
}
