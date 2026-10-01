// ─────────────────────────────────────────────────────────────
// Domain types for the Persona Life Tracker.
// ─────────────────────────────────────────────────────────────

export type ScreenId = 'home' | 'stats' | 'links' | 'cal' | 'money' | 'invites';
export type SheetId = 'task' | 'link' | 'money' | 'event' | 'group' | null;

/** Cloud sync state, surfaced in the UI. */
export type SyncStatus = 'idle' | 'offline' | 'syncing' | 'synced' | 'error';

/** A trackable ability score (KNOWLEDGE, CHARM, …). */
export interface Stat {
  id: string;
  name: string;
  level: number;
  pts: number;
}

/** A relationship / "social link" with a person. */
export interface Beat {
  when: string;
  text: string;
}
export interface Link {
  id: number;
  name: string;
  role: string;
  rank: number;
  pts: number;
  /** Last day you spent time with / messaged them ("YYYY-MM-DD"); unset = never. */
  lastSeen?: string;
  reward: string;
  beats: Beat[];
  /** Things worth remembering about this person ("likes matcha"). */
  notes?: string[];
  /** Their app account, when linked (for hangout invites). */
  uid?: string;
  /** Name on their profile when linked (shown on the bond sheet). */
  accountName?: string;
}

/** A planned action for a given date + time slot. */
export interface Task {
  id: string;
  date: string; // "YYYY-MM-DD"
  slot: number; // 0 morning, 1 afternoon, 2 evening
  time?: string; // optional clock time, e.g. "17:30"
  title: string;
  sub: string;
  stat: string; // Stat id it feeds
  amt: number; // 1..5
  linkIds: number[]; // bonds this task is shared with
  yen: number; // money it moves on completion (+ earns, - spends)
  done: boolean;
}

/** A named set of bonds, for attaching several people at once. */
export interface Group {
  id: number;
  name: string;
  memberIds: number[];
}

/** A wallet ledger entry. */
export interface Ledger {
  id: string;
  label: string;
  amount: number;
  cat: string;
  date: string; // "YYYY-MM-DD"
  fromTask?: string; // set when auto-created from a completed task
}

/** A day-journal entry — what actually happened, usually written by recall. */
export interface JournalEntry {
  id: string;
  date: string; // "YYYY-MM-DD"
  text: string;
  linkIds: number[];
  taskId?: string;
}

/** A user-created calendar marker (exam / deadline / event). */
export interface CalEvent {
  id: string;
  date: string; // "YYYY-MM-DD"
  time: string; // free text, e.g. "09:00" or "—"
  title: string;
  note: string;
  kind: 'EXAM' | 'DUE' | 'EVENT';
}

export interface Slam {
  who: string;
  head: string;
  rank: number;
  line: string;
}

export interface Toast {
  big: string;
  small: string;
}

/** Money category with its accent color. */
export interface Cat {
  id: string;
  col: string;
}

/** The working form state used by every editing sheet. */
export interface FormState {
  id?: string | number | null;
  // task
  title?: string;
  sub?: string;
  slot?: number;
  stat?: string;
  amt?: number;
  linkIds?: number[]; // bonds attached to the task being edited
  yen?: string; // positive magnitude; sign comes from yenDir
  yenDir?: number; // +1 earns, -1 spends
  date?: string; // "YYYY-MM-DD"
  done?: boolean;
  // link
  name?: string;
  /** Linked account on the bond being edited (null = unlinked). */
  accountUid?: string | null;
  accountName?: string;
  role?: string;
  rank?: number;
  // group
  memberIds?: number[];
  // money
  amount?: string;
  label?: string;
  cat?: string;
  dir?: number; // +1 earned, -1 spent
  // calendar event (also a task's optional clock time)
  time?: string;
  kind?: string;
}
