// The desk's date helpers (legacy renewals/followups.js). Dates are "YYYY-MM-DD" strings, read as UTC calendar days.
// Business days skip Saturday, Sunday and the office's holidays (data, passed in; DEFAULT_HOLIDAYS is the demo's list).
// Every helper throws on a date that is not a real YYYY-MM-DD day, instead of rolling it over or looping.

export const DEFAULT_HOLIDAYS: readonly string[] = Object.freeze(["2026-11-26", "2026-11-27", "2026-12-25", "2027-01-01"]);
const DEFAULT_SET: ReadonlySet<string> = new Set(DEFAULT_HOLIDAYS);

export type Holidays = ReadonlySet<string> | readonly string[];

const DAY_MS = 86400000;
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since 1970-01-01 for a real "YYYY-MM-DD" date; throws otherwise. */
function dayNumber(s: unknown): number {
  const m = typeof s === "string" ? ISO.exec(s) : null;
  if (m) {
    const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (toStr(ms / DAY_MS) === s) return ms / DAY_MS;
  }
  throw new RangeError("not a date (YYYY-MM-DD)");
}
function toStr(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}
function count(n: unknown, what: string): number {
  if (typeof n !== "number" || !Number.isSafeInteger(n)) throw new TypeError(`${what} must be a whole number`);
  return n;
}
const holidaySet = (h: Holidays): ReadonlySet<string> => (h instanceof Set ? h : h === DEFAULT_HOLIDAYS ? DEFAULT_SET : new Set(h));
function isWorkday(day: number, holidays: ReadonlySet<string>): boolean {
  const weekday = new Date(day * DAY_MS).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !holidays.has(toStr(day));
}

export function addDays(s: string, n: number): string {
  return toStr(dayNumber(s) + count(n, "days"));
}

/** Calendar days from a to b (negative when b is earlier). */
export function daysBetween(a: string, b: string): number {
  return dayNumber(b) - dayNumber(a);
}

/** The n-th business day after s. n of 0 or less gives s itself (as the legacy desk does). */
export function addBusinessDays(s: string, n: number, holidays: Holidays = DEFAULT_HOLIDAYS): string {
  const set = holidaySet(holidays);
  let day = dayNumber(s);
  let left = count(n, "business days");
  while (left > 0) {
    day++;
    if (isWorkday(day, set)) left--;
  }
  return toStr(day);
}

/** Business days after a, up to and including b; 0 when b is not after a. */
export function businessDaysBetween(a: string, b: string, holidays: Holidays = DEFAULT_HOLIDAYS): number {
  const set = holidaySet(holidays);
  const from = dayNumber(a), to = dayNumber(b);
  let n = 0;
  for (let day = from + 1; day <= to; day++) if (isWorkday(day, set)) n++;
  return n;
}
