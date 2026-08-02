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
