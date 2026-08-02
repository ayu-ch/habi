// ─────────────────────────────────────────────────────────────
// Static constants + the initial state. Content collections start
// EMPTY — you add your own tasks, bonds, ledger entries and events.
// The six (now seven) stats are the app's fixed dimensions and start
// at Rank 1 with no progress.
// ─────────────────────────────────────────────────────────────
import type { CalEvent, Cat, Group, Ledger, Link, Stat, Task } from '../types';

export const TIERS = [
  'Rookie',
  'Steady',
  'Reliable',
  'Sharp',
  'Formidable',
  'Renowned',
  'Peerless',
];

export const ARCANA = [
  'THE FOOL', 'THE MAGICIAN', 'THE PRIESTESS', 'THE EMPRESS', 'THE EMPEROR',
  'THE HIEROPHANT', 'THE LOVERS', 'THE CHARIOT', 'JUSTICE', 'THE HERMIT',
  'FORTUNE', 'STRENGTH', 'THE HANGED MAN', 'DEATH', 'TEMPERANCE', 'THE DEVIL',
  'THE TOWER', 'THE STAR', 'THE MOON', 'THE SUN', 'JUDGEMENT', 'THE WORLD',
];

export const CATS: Cat[] = [
  { id: 'WAGE', col: '#4ADE80' },
  { id: 'FOOD', col: '#C2410C' },
  { id: 'TRANSIT', col: '#D2145A' },
  { id: 'RENT', col: '#E4132B' },
  { id: 'GEAR', col: '#8E1F3D' },
  { id: 'GIFT', col: '#A80C1D' },
];

export const SLOT_NAMES = ['MORNING', 'AFTERNOON', 'EVENING'];
export const SLOT_META = ['06—12', '12—18', '18—24'];

/** Kinds available when logging a calendar event. */
export const EVENT_KINDS: { id: CalEvent['kind']; label: string; col: string }[] = [
  { id: 'EXAM', label: 'EXAM', col: '#E4132B' },
  { id: 'DUE', label: 'DEADLINE', col: '#A80C1D' },
  { id: 'EVENT', label: 'EVENT', col: '#0B0A0A' },
];

/** Format a yen amount. */
export const yen = (n: number): string =>
  (n < 0 ? '−¥' : '¥') + Math.abs(Math.round(n)).toLocaleString('en-US');

// ── Initial state — a clean slate ────────────────────────────

export const SEED_WALLET = 0;
export const SEED_LEDGER: Ledger[] = [];
export const SEED_LINKS: Link[] = [];
export const SEED_GROUPS: Group[] = [];
export const SEED_TASKS: Task[] = [];
export const SEED_EVENTS: CalEvent[] = [];

export const SEED_STATS: Stat[] = [
  { id: 'kno', name: 'KNOWLEDGE', level: 1, pts: 0 },
  { id: 'cha', name: 'CHARM', level: 1, pts: 0 },
  { id: 'cou', name: 'COURAGE', level: 1, pts: 0 },
  { id: 'dil', name: 'DILIGENCE', level: 1, pts: 0 },
  { id: 'kin', name: 'KINDNESS', level: 1, pts: 0 },
  { id: 'crf', name: 'CRAFT', level: 1, pts: 0 },
  { id: 'ath', name: 'ATHLETICISM', level: 1, pts: 0 },
];
