// ─────────────────────────────────────────────────────────────
// Small UI helpers shared by screens & sheets.
// ─────────────────────────────────────────────────────────────
import { C } from '../theme';

/** Chip fill/fg/border for a selectable option (mirrors DCLogic.chip). */
export const chipColors = (on: boolean, tone?: string) =>
  on
    ? { bg: tone || C.red, fg: C.white, bd: C.white }
    : { bg: C.card, fg: C.muted, bd: C.muted3 };
