// ─────────────────────────────────────────────────────────────
// Progression math — the leveling curves for stats and bonds.
// Kept as pure functions so screens and the store share one source.
// ─────────────────────────────────────────────────────────────

/** Points required to advance a bond from `rank` → `rank + 1`. */
export const need = (rank: number, curve: number): number =>
  Math.round(60 + 28 * Math.pow(rank, curve));

/** Points required to advance a stat from `level` → `level + 1`. */
export const statNeed = (level: number): number =>
  Math.round(40 + 22 * Math.pow(level, 1.25));

/** Default tuning (was the "Rules" prop group in the source). */
export const DEFAULT_SETTINGS = {
  // One completed action per time slot. Off by default so every task in a
  // slot stays tappable (finishing one no longer locks/greys the rest).
  slotLock: false,
  curveSteepness: 1.35, // bond rank cost curve
  showHalftone: true, // decorative dot field
} as const;
