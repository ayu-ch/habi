// ─────────────────────────────────────────────────────────────
// Real device date, resolved once at app launch. Everything that
// used to be hard-coded to "July 2026 / the 25th" now derives from
// here, so the header + calendar reflect the actual current month.
// ─────────────────────────────────────────────────────────────
const NOW = new Date();

export const YEAR = NOW.getFullYear();
export const MONTH0 = NOW.getMonth(); // 0-indexed month
export const TODAY = NOW.getDate();

/** Number of days in the current month. */
export const DAYS_IN_MONTH = new Date(YEAR, MONTH0 + 1, 0).getDate();
/** Weekday index (0=Sun) of the 1st — how many leading blanks the grid needs. */
export const FIRST_WEEKDAY = new Date(YEAR, MONTH0, 1).getDay();

const MONTHS_FULL = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const MONTHS_ABBR = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export const MONTH_FULL = MONTHS_FULL[MONTH0];
export const MONTH_ABBR = MONTHS_ABBR[MONTH0];

export const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
export const WEEKDAY_TODAY = WEEKDAYS[NOW.getDay()];

const pad2 = (n: number) => String(n).padStart(2, '0');
/** e.g. "07/25". */
export const DATE_MMDD = `${pad2(MONTH0 + 1)}/${pad2(TODAY)}`;

/** Weekday index (0=Sun) for a given day-of-month in the current month. */
export const weekdayOf = (day: number) => new Date(YEAR, MONTH0, day).getDay();

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const YEAR_LEN = isLeap(YEAR) ? 366 : 365;
export const DAY_OF_YEAR = Math.floor((NOW.getTime() - new Date(YEAR, 0, 0).getTime()) / 86_400_000);

// ── Full dates ("YYYY-MM-DD", local time) ────────────────────
// Records store full ISO dates so plans can span months.

/** A Date → "YYYY-MM-DD" in local time. */
export const isoDate = (d: Date): string => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** Today's date, resolved at launch like the rest of this module. */
export const TODAY_ISO = isoDate(NOW);

/** "YYYY-MM-DD" → a local-midnight Date. */
export const parseISO = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** True for a real calendar date in "YYYY-MM-DD" form (rejects 2026-02-31). */
export const isValidISO = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && isoDate(parseISO(s)) === s;

/** The date `n` days after (or before, if negative) `iso`. */
export const addDays = (iso: string, n: number): string => {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return isoDate(d);
};

/** The same day `n` months later, clamped to the month's length (Jan 31 + 1 → Feb 28). */
export const addMonths = (iso: string, n: number): string => {
  const d = parseISO(iso);
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const day = Math.min(d.getDate(), new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate());
  return isoDate(new Date(target.getFullYear(), target.getMonth(), day));
};

/** Whole days from `a` to `b` (positive when `b` is later). DST-safe. */
export const daysBetween = (a: string, b: string): number =>
  Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86_400_000);

/** "YYYY-MM-DD" for a day of a given month (month0 is 0-based). */
export const isoOf = (year: number, month0: number, day: number): string => isoDate(new Date(year, month0, day));

/** Days in a month (month0 is 0-based). */
export const daysInMonth = (year: number, month0: number): number => new Date(year, month0 + 1, 0).getDate();

/** Weekday (0=Sun) of the 1st of a month — leading blanks in a calendar grid. */
export const firstWeekday = (year: number, month0: number): number => new Date(year, month0, 1).getDay();

/** "OCT 1" — adds the year when it isn't the current one ("JAN 3 2027"). */
export const shortDate = (iso: string): string => {
  const d = parseISO(iso);
  const base = `${MONTHS_ABBR[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === YEAR ? base : `${base} ${d.getFullYear()}`;
};

/** Full month name, e.g. "OCTOBER". */
export const monthName = (month0: number): string => MONTHS_FULL[month0];

/** Weekday name of a date, e.g. "THURSDAY". */
export const weekdayName = (iso: string): string => WEEKDAYS[parseISO(iso).getDay()];

/** "today" / "yesterday" / "5d ago" / "3w ago" — for last-seen labels. */
export const agoLabel = (iso: string, today: string = TODAY_ISO): string => {
  const n = daysBetween(iso, today);
  if (n <= 0) return 'today';
  if (n === 1) return 'yesterday';
  if (n < 21) return `${n}d ago`;
  return `${Math.round(n / 7)}w ago`;
};

