// ─────────────────────────────────────────────────────────────
// Small UI helpers shared by screens & sheets.
// ─────────────────────────────────────────────────────────────
import { C } from '../theme';

/** Chip fill/fg/border for a selectable option (mirrors DCLogic.chip). */
export const chipColors = (on: boolean, tone?: string) =>
  on
    ? { bg: tone || C.red, fg: C.white, bd: C.white }
    : { bg: C.card, fg: C.muted, bd: C.muted3 };

/** A bond is "stale" if last seen > 20 days ago. */
export const isStale = (seen: string): boolean => seen.indexOf('d') > 0 && parseInt(seen, 10) > 20;

/** Days since last seen, or a large number when not a "Nd ago" string. */
export const seenDays = (seen: string): number => parseInt(seen, 10) || 99;
