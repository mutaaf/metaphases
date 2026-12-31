/**
 * 0246: New York time, en-US day labels and string order without Intl.
 *
 * The first Intl call in an isolate (any `toLocale*`, `Intl.DateTimeFormat`, even `localeCompare`) loads ICU data: about
 * 12–16 ms of CPU measured in Node, more than the free plan's 10 ms budget for a whole request, and every route paid it
 * on a fresh isolate (`/api/health` first of all). The likeliest contributor we could measure to the burst 1102s; workerd
 * itself wasn't profiled.
 * Plain arithmetic instead, pinned equal to Intl by tests/unit/clock0246.test.ts. US daylight saving rules since 2007.
 */

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const pad = (n: number) => String(n).padStart(2, "0");

/** The UTC instant (ms) of the n-th Sunday (n ≥ 1) of a month at `hourUtc`. */
function nthSunday(year: number, month0: number, n: number, hourUtc: number): number {
  const first = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const day = 1 + ((7 - first) % 7) + (n - 1) * 7;
  return Date.UTC(year, month0, day, hourUtc);
}

/** New York's offset from UTC in minutes at instant `ms`: −240 in daylight saving time, else −300. */
export function nyOffsetMin(ms: number): number {
  const y = new Date(ms).getUTCFullYear();
  // DST starts the second Sunday of March at 2:00 EST (07:00 UTC) and ends the first Sunday of November at 2:00 EDT (06:00 UTC).
  return ms >= nthSunday(y, 2, 2, 7) && ms < nthSunday(y, 10, 1, 6) ? -240 : -300;
}

/** New York's wall clock at instant `ms`. */
export function nyWall(ms: number = Date.now()): { y: number; mo: number; d: number; h: number; mi: number; s: number } {
  const t = new Date(ms + nyOffsetMin(ms) * 60_000);
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds() };
}

/** A Date whose local fields read New York's wall clock now (what `new Date(new Date().toLocaleString(..NY..))` gave). */
export function nyNow(ms: number = Date.now()): Date {
  const w = nyWall(ms);
  return new Date(w.y, w.mo - 1, w.d, w.h, w.mi, w.s);
}

/** New York's calendar day at instant `ms`, "YYYY-MM-DD". */
export function nyDay(ms: number): string {
  const w = nyWall(ms);
  return `${w.y}-${pad(w.mo)}-${pad(w.d)}`;
}

/** A UTC instant (ISO string) as New York's calendar day and minutes past midnight. */
export function etClock(utc: string): { day: string; min: number } {
  const ms = Date.parse(utc);
  const w = nyWall(ms);
  return { day: `${w.y}-${pad(w.mo)}-${pad(w.d)}`, min: w.h * 60 + w.mi };
}

/** "9:12 AM" in New York for instant `ms` (en-US, hour numeric, minute 2-digit). */
export function etClockLabel(ms: number): string {
  const w = nyWall(ms);
  const h12 = w.h % 12 === 0 ? 12 : w.h % 12;
  return `${h12}:${pad(w.mi)} ${w.h < 12 ? "AM" : "PM"}`;
}

export interface DayFormat { weekday?: "short" | "long"; month?: "short" | "long"; day?: boolean; year?: boolean }

/**
 * A calendar day ("YYYY-MM-DD") as en-US prints it with `timeZone: "UTC"`: "Monday", "Jan 5", "Jan 5, 2027",
 * "Mon, Jan 5", "Monday, January 5, 2027". Only the shapes the app uses (weekday alone, or month with day).
 */
export function fmtDay(day: string, f: DayFormat): string {
  const y = +day.slice(0, 4), m0 = +day.slice(5, 7) - 1, d = +day.slice(8, 10);
  const wd = new Date(Date.UTC(y, m0, d)).getUTCDay();
  const weekday = f.weekday === "long" ? WEEKDAY_LONG[wd] : f.weekday === "short" ? WEEKDAY_SHORT[wd] : "";
  if (!f.month) return weekday;
  let s = `${(f.month === "long" ? MONTH_LONG : MONTH_SHORT)[m0]} ${d}`;
  if (f.year) s += `, ${y}`;
  return weekday ? `${weekday}, ${s}` : s;
}

/** An integer with en-US thousands separators ("12,345", "-1,000"). */
export function fmtInt(n: number): string {
  const r = Math.round(n);
  const s = String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return r < 0 ? `-${s}` : s;
}

/** Code-point order for ISO dates and tickers: what `localeCompare` gave them, without loading ICU's collator. */
export const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
