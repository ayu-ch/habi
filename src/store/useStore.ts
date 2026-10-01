// ─────────────────────────────────────────────────────────────
// Global game state + actions (zustand). This is a faithful port of
// the DCLogic class from the source design canvas: same leveling,
// slot-lock, undo/refund and rank-up behaviour, adapted to a store.
// ─────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  SEED_EVENTS,
  SEED_GROUPS,
  SEED_LEDGER,
  SEED_LINKS,
  SEED_STATS,
  SEED_TASKS,
  SEED_WALLET,
  yen,
} from '../data/seed';
import { shortDate, TODAY_ISO } from '../logic/clock';
import { migrateData } from './migrate';
import { DEFAULT_SETTINGS, need, statNeed } from '../logic/progression';
import type {
  CalEvent,
  FormState,
  Group,
  JournalEntry,
  Ledger,
  Link,
  ScreenId,
  SheetId,
  Slam,
  Stat,
  SyncStatus,
  Task,
  Toast,
} from '../types';

let seq = 0;
/** Collision-free id for runtime-created records. */
const uid = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export interface GameState {
  // ── raw state ──
  screen: ScreenId;
  menuOpen: boolean;
  slot: number;
  selId: number | null;
  slam: Slam | null;
  slamSeq: number;
  toast: Toast | null;
  toastSeq: number;
  calDate: string; // "YYYY-MM-DD" selected on the calendar
  sheet: SheetId;
  form: FormState;
  // ── auth/session (not persisted) ──
  authed: boolean;
  userEmail: string | null;
  authOpen: boolean;
  syncStatus: SyncStatus;
  wallet: number;
  ledger: Ledger[];
  stats: Stat[];
  links: Link[];
  groups: Group[];
  tasks: Task[];
  events: CalEvent[];
  journal: JournalEntry[];
  settings: { slotLock: boolean; curveSteepness: number; showHalftone: boolean };

  // ── derived helpers ──
  statOf: (id: string) => Stat | undefined;
  linkOf: (id: number | null) => Link | undefined;
  slotSpent: (slot: number) => boolean;

  // ── feedback ──
  flash: (big: string, small: string) => void;

  // ── progression ──
  adjustStat: (id: string, delta: number) => void;
  adjustLink: (id: number | null, delta: number) => boolean;

  // ── task lifecycle ──
  completeTask: (t: Task) => void;
  undoTask: (t: Task | undefined) => void;
  hang: (l: Link, amt: number, label: string) => void;

  // ── direct writes (no sheet / form; used by the talk agent) ──
  addTask: (data: Omit<Task, 'id' | 'done'>) => string;
  updateTask: (id: string, patch: Partial<Omit<Task, 'id' | 'done'>>) => void;
  addEvent: (data: Omit<CalEvent, 'id'>) => void;
  addLedger: (label: string, amount: number, cat: string) => void;
  addBond: (name: string, role: string) => number;
  addBeat: (linkId: number, text: string, pts: number) => void;
  addNote: (linkId: number, note: string) => void;
  /** Link a bond to someone's app account (or unlink with null). */
  setBondAccount: (linkId: number, account: { uid: string; name: string } | null) => void;
  removeNote: (linkId: number, index: number) => void;
  addJournal: (entry: Omit<JournalEntry, 'id'>) => void;
  removeJournal: (id: string) => void;

  // ── forms & sheets ──
  setF: (patch: Partial<FormState>) => void;
  openTask: (t?: Task | null, date?: string) => void;
  saveTask: () => void;
  deleteTask: () => void;
  /** Delete a task by id (refunds it first if it was done). */
  removeTask: (id: string) => void;
  openLink: (l?: Link | null) => void;
  saveLink: () => void;
  deleteLink: () => void;
  openMoney: () => void;
  saveMoney: () => void;
  deleteLedger: (e: Ledger) => void;
  openEvent: (e?: CalEvent | null, date?: string) => void;
  saveEvent: () => void;
  deleteEvent: () => void;
  removeEvent: (id: string) => void;
  openGroup: (g?: Group | null) => void;
  saveGroup: () => void;
  deleteGroup: () => void;

  // ── navigation ──
  setScreen: (screen: ScreenId) => void;
  setSlot: (slot: number) => void;
  setCalDate: (date: string) => void;
  select: (id: number) => void;
  closeLink: () => void;
  toggleMenu: () => void;
  closeSlam: () => void;
  closeSheet: () => void;

  // ── auth/session ──
  setAuth: (u: { email: string | null } | null) => void;
  openAuth: () => void;
  closeAuth: () => void;
  setSyncStatus: (s: SyncStatus) => void;

  // ── persistence ──
  hydrate: (data: Partial<PersistedData>) => void;
  reset: () => void;
}

/** The slice of state that is saved to / loaded from Firestore. */
export interface PersistedData {
  wallet: number;
  ledger: Ledger[];
  stats: Stat[];
  links: Link[];
  groups: Group[];
  tasks: Task[];
  events: CalEvent[];
  journal: JournalEntry[];
  settings: { slotLock: boolean; curveSteepness: number; showHalftone: boolean };
}

/** Keys that are synced to the server. */
export const PERSIST_KEYS: (keyof PersistedData)[] = [
  'wallet', 'ledger', 'stats', 'links', 'groups', 'tasks', 'events', 'journal', 'settings',
];

export const useStore = create<GameState>()(
  persist(
    (set, get) => ({
  screen: 'home',
  menuOpen: false,
  slot: 0,
  selId: null,
  slam: null,
  slamSeq: 0,
  toast: null,
  toastSeq: 0,
  calDate: TODAY_ISO,
  sheet: null,
  form: {},
  authed: false,
  userEmail: null,
  authOpen: false,
  syncStatus: 'idle',
  wallet: SEED_WALLET,
  ledger: SEED_LEDGER,
  stats: SEED_STATS,
  links: SEED_LINKS,
  groups: SEED_GROUPS,
  tasks: SEED_TASKS,
  events: SEED_EVENTS,
  journal: [],
  settings: { ...DEFAULT_SETTINGS },

  statOf: (id) => get().stats.find((s) => s.id === id),
  linkOf: (id) => (id == null ? undefined : get().links.find((l) => l.id === id)),
  slotSpent: (slot) =>
    get().tasks.some((t) => t.date === TODAY_ISO && t.slot === slot && t.done),

  flash: (big, small) => {
    set((s) => ({ toast: { big, small }, toastSeq: s.toastSeq + 1 }));
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toast: null }), 1900);
  },

  adjustStat: (id, delta) => {
    set((s) => ({
      stats: s.stats.map((st) => {
        if (st.id !== id) return st;
        let pts = st.pts + delta * 7;
        let lvl = st.level;
        while (pts >= statNeed(lvl)) {
          pts -= statNeed(lvl);
          lvl++;
        }
        while (pts < 0 && lvl > 1) {
          lvl--;
          pts += statNeed(lvl);
        }
        return { ...st, pts: Math.max(0, pts), level: lvl };
      }),
    }));
  },

  adjustLink: (id, delta) => {
    if (!id) return false;
    const curve = get().settings.curveSteepness;
    let leveled = false;
    let newRank = 0;
    let who = '';
    let reward = '';
    const next = get().links.map((l) => {
      if (l.id !== id) return l;
      let pts = l.pts + delta;
      let rank = l.rank;
      while (pts >= need(rank, curve)) {
        pts -= need(rank, curve);
        rank++;
        leveled = true;
      }
      while (pts < 0 && rank > 1) {
        rank--;
        pts += need(rank, curve);
      }
      newRank = rank;
      who = l.name.toUpperCase();
      reward = l.reward;
      return { ...l, pts: Math.max(0, pts), rank, lastSeen: delta > 0 ? TODAY_ISO : l.lastSeen };
    });
    set({ links: next });
    if (leveled) set((s) => ({ slam: { who, head: 'BOND DEEPENED', rank: newRank, line: reward }, slamSeq: s.slamSeq + 1 }));
    return leveled;
  },

  completeTask: (t) => {
    const { settings, slotSpent } = get();
    const lock = settings.slotLock;
    if (t.done || (lock && t.date === TODAY_ISO && slotSpent(t.slot))) return;
    set((s) => ({ tasks: s.tasks.map((x) => (x.id === t.id ? { ...x, done: true } : x)) }));
    get().adjustStat(t.stat, t.amt);
    if (t.yen) {
      set((s) => ({
        wallet: s.wallet + t.yen,
        ledger: [
          { id: uid('t'), label: t.title, amount: t.yen, cat: t.yen > 0 ? 'WAGE' : 'FOOD', date: TODAY_ISO, fromTask: t.id },
          ...s.ledger,
        ],
      }));
    }
    let anyLeveled = false;
    for (const id of t.linkIds) {
      if (get().adjustLink(id, 14)) anyLeveled = true;
    }
    if (!anyLeveled) {
      const st = get().statOf(t.stat);
      get().flash('+' + t.amt, (st?.name ?? '') + (t.yen ? ' · ' + yen(t.yen) : ''));
    }
    if (lock && t.date === TODAY_ISO && t.slot < 2) {
      setTimeout(() => set({ slot: t.slot + 1 }), 900);
    }
  },

  undoTask: (t) => {
    if (!t || !t.done) return;
    set((s) => ({ tasks: s.tasks.map((x) => (x.id === t.id ? { ...x, done: false } : x)) }));
    get().adjustStat(t.stat, -t.amt);
    if (t.yen) {
      set((s) => ({
        wallet: s.wallet - t.yen,
        ledger: s.ledger.filter((e) => e.fromTask !== t.id),
      }));
    }
    for (const id of t.linkIds) get().adjustLink(id, -14);
    set({ sheet: null });
    const st = get().statOf(t.stat);
    get().flash('↩', 'REVERTED · ' + (st?.name ?? ''));
  },

  hang: (l, amt, label) => {
    const leveled = get().adjustLink(l.id, amt);
    if (!leveled) {
      get().flash('+' + amt, l.name.split(' ')[0].toUpperCase() + ' · ' + label);
    }
  },

  addTask: (data) => {
    const id = uid('t');
    set((s) => ({ tasks: [...s.tasks, { id, done: false, ...data }] }));
    return id;
  },

  updateTask: (id, patch) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id && !t.done ? { ...t, ...patch } : t)) })),

  addEvent: (data) => set((s) => ({ events: [...s.events, { id: uid('e'), ...data }] })),

  addLedger: (label, amount, cat) =>
    set((s) => ({
      wallet: s.wallet + amount,
      ledger: [{ id: uid('m'), label, amount, cat, date: TODAY_ISO }, ...s.ledger],
    })),

  addBond: (name, role) => {
    const id = Date.now() + seq++;
    set((s) => ({
      links: [
        ...s.links,
        {
          id,
          name,
          role: role || 'No label yet',
          rank: 1,
          pts: 0,
          reward: 'You have not been around each other long enough to know what this unlocks.',
          beats: [{ when: 'NEW', text: 'The bond starts here. Spend time to write its history.' }],
        },
      ],
    }));
    return id;
  },

  addBeat: (linkId, text, pts) => {
    set((s) => ({
      links: s.links.map((l) => (l.id === linkId ? { ...l, beats: [{ when: shortDate(TODAY_ISO), text }, ...l.beats] } : l)),
    }));
    if (pts) get().adjustLink(linkId, pts);
  },

  addNote: (linkId, note) =>
    set((s) => ({
      links: s.links.map((l) => (l.id === linkId ? { ...l, notes: [...(l.notes ?? []), note] } : l)),
    })),

  setBondAccount: (linkId, account) =>
    set((s) => ({
      links: s.links.map((l) => {
        if (l.id !== linkId) return l;
        const { uid: _uid, accountName: _name, ...rest } = l;
        return account ? { ...rest, uid: account.uid, accountName: account.name } : rest;
      }),
    })),

  removeNote: (linkId, index) =>
    set((s) => ({
      links: s.links.map((l) => (l.id === linkId ? { ...l, notes: (l.notes ?? []).filter((_, i) => i !== index) } : l)),
    })),

  addJournal: (entry) => set((s) => ({ journal: [...s.journal, { id: uid('j'), ...entry }] })),

  removeJournal: (id) => set((s) => ({ journal: s.journal.filter((j) => j.id !== id) })),

  setF: (patch) => set((s) => ({ form: { ...s.form, ...patch } })),

  openTask: (t, date) => {
    set({
      sheet: 'task',
      menuOpen: false,
      selId: null,
      form: t
        ? { id: t.id, title: t.title, sub: t.sub, slot: t.slot, time: t.time ?? '', stat: t.stat, amt: t.amt, linkIds: [...t.linkIds], yen: t.yen ? String(Math.abs(t.yen)) : '', yenDir: t.yen < 0 ? -1 : 1, date: t.date, done: t.done }
        : { id: null, title: '', sub: '', slot: get().slot, time: '', stat: 'kno', amt: 2, linkIds: [], yen: '', yenDir: -1, date: date || TODAY_ISO, done: false },
    });
  },

  saveTask: () => {
    const f = get().form;
    if (!f.title || !f.title.trim()) return;
    const mag = parseInt(String(f.yen ?? '').replace(/[^0-9]/g, ''), 10) || 0;
    const y = mag * (f.yenDir ?? -1);
    const data = {
      title: f.title.trim(),
      sub: (f.sub ?? '').trim(),
      slot: f.slot ?? 0,
      time: (f.time ?? '').trim() || undefined,
      stat: f.stat ?? 'kno',
      amt: f.amt ?? 2,
      linkIds: f.linkIds ?? [],
      yen: y,
      date: f.date ?? TODAY_ISO,
    };
    set((s) => ({
      sheet: null,
      screen: f.id ? s.screen : 'home',
      slot: data.date === TODAY_ISO ? data.slot : s.slot,
      tasks: f.id
        ? s.tasks.map((t) => (t.id === f.id ? { ...t, ...data } : t))
        : [...s.tasks, { id: uid('t'), done: false, ...data }],
    }));
    get().flash(f.id ? '✎' : '+', (f.id ? 'TASK UPDATED' : 'TASK ADDED') + ' · ' + shortDate(data.date));
  },

  deleteTask: () => get().removeTask(String(get().form.id)),

  removeTask: (id) => {
    const t = get().tasks.find((x) => x.id === id);
    if (t && t.done) get().undoTask(t);
    set((s) => ({ sheet: null, tasks: s.tasks.filter((x) => x.id !== id) }));
    get().flash('✕', 'TASK REMOVED');
  },

  openLink: (l) => {
    set({
      sheet: 'link',
      selId: null,
      menuOpen: false,
      form: l
        ? { id: l.id, name: l.name, role: l.role, rank: l.rank, accountUid: l.uid ?? null, accountName: l.accountName ?? '' }
        : { id: null, name: '', role: '', rank: 1, accountUid: null, accountName: '' },
    });
  },

  saveLink: () => {
    const f = get().form;
    if (!f.name || !f.name.trim()) return;
    const account = f.accountUid ? { uid: f.accountUid, accountName: f.accountName ?? '' } : {};
    set((s) => ({
      sheet: null,
      screen: 'links',
      links: f.id
        ? s.links.map((l) => {
            if (l.id !== f.id) return l;
            const { uid: _uid, accountName: _name, ...rest } = l;
            return { ...rest, ...account, name: f.name!.trim(), role: (f.role ?? '').trim(), rank: f.rank! };
          })
        : [
            ...s.links,
            {
              id: Date.now(),
              name: f.name!.trim(),
              role: (f.role ?? '').trim() || 'No label yet',
              rank: f.rank ?? 1,
              pts: 0,
              reward: 'You have not been around each other long enough to know what this unlocks.',
              beats: [{ when: 'NEW', text: 'The bond starts here. Spend time to write its history.' }],
              ...account,
            },
          ],
    }));
    get().flash(f.id ? '✎' : '+', (f.id ? 'BOND UPDATED' : 'BOND FORGED') + ' · ' + f.name!.trim().toUpperCase());
  },

  deleteLink: () => {
    const f = get().form;
    set((s) => ({
      sheet: null,
      selId: null,
      links: s.links.filter((l) => l.id !== f.id),
      groups: s.groups.map((g) => ({ ...g, memberIds: g.memberIds.filter((m) => m !== f.id) })),
      tasks: s.tasks.map((t) => ({ ...t, linkIds: t.linkIds.filter((id) => id !== f.id) })),
    }));
    get().flash('✕', 'BOND REMOVED');
  },

  openGroup: (g) => {
    set({
      sheet: 'group',
      menuOpen: false,
      selId: null,
      form: g ? { id: g.id, name: g.name, memberIds: [...g.memberIds] } : { id: null, name: '', memberIds: [] },
    });
  },

  saveGroup: () => {
    const f = get().form;
    if (!f.name || !f.name.trim()) return;
    const members = f.memberIds ?? [];
    set((s) => ({
      sheet: null,
      screen: 'links',
      groups: f.id
        ? s.groups.map((g) => (g.id === f.id ? { ...g, name: f.name!.trim(), memberIds: members } : g))
        : [...s.groups, { id: Date.now(), name: f.name!.trim(), memberIds: members }],
    }));
    get().flash(f.id ? '✎' : '+', f.id ? 'GROUP UPDATED' : 'GROUP CREATED');
  },

  deleteGroup: () => {
    const f = get().form;
    set((s) => ({ sheet: null, groups: s.groups.filter((g) => g.id !== f.id) }));
    get().flash('✕', 'GROUP REMOVED');
  },

  openMoney: () => set({ sheet: 'money', menuOpen: false, form: { amount: '', label: '', cat: 'FOOD', dir: -1 } }),

  saveMoney: () => {
    const f = get().form;
    const n = Math.abs(parseInt(String(f.amount ?? '').replace(/[^0-9]/g, ''), 10) || 0);
    if (!n || !f.label || !f.label.trim()) return;
    const signed = n * (f.dir ?? -1);
    set((s) => ({
      sheet: null,
      wallet: s.wallet + signed,
      ledger: [{ id: uid('m'), label: f.label!.trim(), amount: signed, cat: f.cat ?? 'FOOD', date: TODAY_ISO }, ...s.ledger],
    }));
    get().flash(yen(signed), 'RECORDED');
  },

  deleteLedger: (e) => {
    set((s) => ({ wallet: s.wallet - e.amount, ledger: s.ledger.filter((x) => x.id !== e.id) }));
    get().flash('✕', 'ENTRY REMOVED');
  },

  openEvent: (e, date) => {
    set({
      sheet: 'event',
      menuOpen: false,
      selId: null,
      form: e
        ? { id: e.id, title: e.title, sub: e.note, time: e.time, kind: e.kind, date: e.date }
        : { id: null, title: '', sub: '', time: '', kind: 'EXAM', date: date || TODAY_ISO },
    });
  },

  saveEvent: () => {
    const f = get().form;
    if (!f.title || !f.title.trim()) return;
    const data = {
      title: f.title.trim(),
      note: (f.sub ?? '').trim(),
      time: (f.time ?? '').trim() || '—',
      kind: (f.kind as CalEvent['kind']) || 'EXAM',
      date: f.date ?? TODAY_ISO,
    };
    set((s) => ({
      sheet: null,
      screen: 'cal',
      calDate: data.date,
      events: f.id
        ? s.events.map((e) => (e.id === f.id ? { ...e, ...data } : e))
        : [...s.events, { id: uid('e'), ...data }],
    }));
    get().flash(f.id ? '✎' : '+', (f.id ? 'EVENT UPDATED' : (data.kind === 'EXAM' ? 'EXAM' : data.kind === 'DUE' ? 'DEADLINE' : 'EVENT') + ' ADDED') + ' · ' + shortDate(data.date));
  },

  deleteEvent: () => get().removeEvent(String(get().form.id)),

  removeEvent: (id) => {
    set((s) => ({ sheet: null, events: s.events.filter((e) => e.id !== id) }));
    get().flash('✕', 'EVENT REMOVED');
  },

  setScreen: (screen) => set({ screen, menuOpen: false, selId: null }),
  setSlot: (slot) => set({ slot }),
  setCalDate: (calDate) => set({ calDate }),
  select: (id) => set({ selId: id }),
  closeLink: () => set({ selId: null }),
  toggleMenu: () => set((s) => ({ menuOpen: !s.menuOpen })),
  closeSlam: () => set({ slam: null }),
  closeSheet: () => set({ sheet: null }),

  setAuth: (u) => set((s) => ({ authed: !!u, userEmail: u?.email ?? null, authOpen: u ? false : s.authOpen })),
  openAuth: () => set({ authOpen: true, menuOpen: false }),
  closeAuth: () => set({ authOpen: false }),
  // Guard against no-op writes so setting status from inside a store
  // subscriber can never re-trigger that subscriber (infinite loop).
  setSyncStatus: (syncStatus) => {
    if (get().syncStatus !== syncStatus) set({ syncStatus });
  },

  hydrate: (raw) => {
    // Cloud copies may predate the current data shape.
    const data = migrateData(raw as Record<string, unknown>) as unknown as Partial<PersistedData>;
    set({
      wallet: data.wallet ?? 0,
      ledger: data.ledger ?? [],
      stats: data.stats && data.stats.length ? data.stats : SEED_STATS,
      links: data.links ?? [],
      groups: data.groups ?? [],
      tasks: data.tasks ?? [],
      events: data.events ?? [],
      journal: data.journal ?? [],
      settings: { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) },
    });
  },

  reset: () =>
    set({
      screen: 'home',
      menuOpen: false,
      slot: 0,
      selId: null,
      slam: null,
      toast: null,
      sheet: null,
      form: {},
      calDate: TODAY_ISO,
      wallet: SEED_WALLET,
      ledger: SEED_LEDGER,
      stats: SEED_STATS,
      links: SEED_LINKS,
      groups: SEED_GROUPS,
      tasks: SEED_TASKS,
      events: SEED_EVENTS,
      journal: [],
      settings: { ...DEFAULT_SETTINGS },
    }),
    }),
    {
      name: 'plt-storage-v1',
      // v2: full ISO dates on records + lastSeen on bonds (see ./migrate).
      version: 2,
      migrate: (persisted) => migrateData(persisted as Record<string, unknown>) as unknown as GameState,
      storage: createJSONStorage(() => AsyncStorage),
      // Only the data slice is persisted locally — never transient UI/session.
      partialize: (s) => ({
        wallet: s.wallet,
        ledger: s.ledger,
        stats: s.stats,
        links: s.links,
        groups: s.groups,
        tasks: s.tasks,
        events: s.events,
        journal: s.journal,
        settings: s.settings,
      }),
    },
  ),
);
