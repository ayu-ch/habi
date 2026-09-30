// ─────────────────────────────────────────────────────────────
// When you last saw a bond (Link.lastSeen), for labels and the planner.
// ─────────────────────────────────────────────────────────────
import { agoLabel, daysBetween, TODAY_ISO } from './clock';

/** Days since you last saw a bond; Infinity if never. */
export const daysSinceSeen = (l: { lastSeen?: string }): number => (l.lastSeen ? daysBetween(l.lastSeen, TODAY_ISO) : Infinity);

/** A bond is "stale" if last seen more than 20 days ago (a brand-new bond isn't). */
export const isStale = (l: { lastSeen?: string }): boolean => !!l.lastSeen && daysSinceSeen(l) > 20;

/** "today", "3d ago", "2w ago" — or "new" if never seen. */
export const seenLabel = (l: { lastSeen?: string }): string => (l.lastSeen ? agoLabel(l.lastSeen) : 'new');
