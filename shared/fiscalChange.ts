// 0163: a company that moved its fiscal year (FedEx: May 31 → Dec 31, effective Jun 1, 2026) leaves the data feed
// projecting its next report from the old habit (FedEx "Q3 2027" on Mar 17, the old March report). That date, its
// quarter label and its "versus last quarter" comparison are the feed's guess on a schedule the company has left, so
// they're never shown. The sheet says the date isn't announced and why, until the company dates the report.
//
// Two signals, both from evidence:
//   1. Generic (the sheet): the company's own quarter ends moved onto another cycle. Ends are snapped to their month
//      (52/53-week years end a few days into the next month), and at least the three ends before the change must share
//      one cycle. A feed row without a company date is dropped only when it lands more than OFF_CYCLE_DAYS later than the
//      new cycle's next report would (the next quarter end plus the company's last reporting lag), so a feed that has
//      caught up with the new schedule keeps its date.
//   2. Curated (`data/fiscal-changes.json`, the calendar too, which can't see quarter ends): a symbol whose filing
//      states the change. Its projected feed rows (no session, or more than 21 days ahead: `shared/projected.ts`) are
//      dropped until `until`. A company date (data/date-overrides.json) or a timed row inside the horizon still shows.
import { isProjected } from "./projected";

export interface FiscalChange {
  /** The month the new fiscal year ends in, in words ("December"). */
  yearEnd: string;
  /** YYYY-MM-DD the change took effect. */
  since: string;
  /** https URL of the filing that states the change. */
  source: string;
  /** YYYY-MM-DD the source was read. */
  checked: string;
  /** YYYY-MM-DD after which the entry stops applying (the feed has had a quarter to learn the new schedule). */
  until: string;
  note?: string;
}
export type FiscalChanges = Record<string, FiscalChange>;

/** How much later than the new cycle's next report a feed row may land and still be that report. */
export const OFF_CYCLE_DAYS = 35;
/** The reporting lag assumed when the company's last report can't be paired with its quarter end. */
export const DEFAULT_LAG = 45;
/** A lag beyond this is no quarterly report's (a pairing mistake): the default is used instead. */
export const MAX_LAG = 100;
/** At most this many quarter ends on the new cycle (about a year): an older change is settled. */
export const MAX_NEW_ENDS = 4;
/** An entry's `until` may be at most this far after its `checked`. */
export const MAX_UNTIL_DAYS = 200;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;
const isoOf = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
/** A quarter end as a month count (year × 12 + month), with an end in the first week counted in the month before. */
const monthKey = (d: string) => { const y = +d.slice(0, 4), m = +d.slice(5, 7) - 1, day = +d.slice(8, 10); return y * 12 + m - (day <= 7 ? 1 : 0); };
const monthEnd = (k: number) => isoOf(Date.UTC(Math.floor(k / 12), (k % 12) + 1, 0) / 86_400_000);

/**
 * The newest quarter end (as a month end) when the company's quarter ends moved onto another cycle, else null.
 * `ends`: period-end dates (YYYY-MM-DD) in any order, from the company's filings (the feed's quarterly series).
 */
export function cycleShift(ends: (string | null | undefined)[]): { newest: string } | null {
  const keys = [...new Set(ends.filter((e): e is string => typeof e === "string" && ISO.test(e)).map(monthKey))].sort((a, b) => a - b);
  if (keys.length < 4) return null;
  const cyc = keys[keys.length - 1] % 3;
  let i = keys.length - 1;
  while (i >= 0 && keys[i] % 3 === cyc) i--;
  const before = keys.slice(0, i + 1).slice(-3);
  if (before.length < 3 || !before.every((k) => k % 3 === before[0] % 3)) return null;
  // The change must be seen up close: a gap of more than two quarters in the series is missing data, not evidence.
  if (keys[i + 1] - keys[i] > 6) return null;
  // And recent: a change years back that the series has settled into is no reason to doubt the feed now.
  if (keys.length - 1 - i > MAX_NEW_ENDS) return null;
  return { newest: monthEnd(keys[keys.length - 1]) };
}

/** When the new cycle's next report would come: the quarter end after `newest`, plus the last reporting lag. */
export function expectedReport(newest: string, lastReport?: string | null): string {
  const lag = lastReport && ISO.test(lastReport) ? dayNum(lastReport) - dayNum(newest) : NaN;
  const use = lag > 0 && lag <= MAX_LAG ? lag : DEFAULT_LAG;
  return isoOf(dayNum(monthEnd(monthKey(newest) + 3)) + use);
}

/**
 * True when a feed date lands well after the new cycle's next report: the old habit's projection, not that report.
 * Never when that report's day has already passed (`today`): the series hasn't caught up with a newer quarter yet, so
 * it can't say where the next one falls.
 */
export function offCycle(date: string, newest: string, lastReport: string | null | undefined, today: string): boolean {
  const exp = expectedReport(newest, lastReport);
  return exp > today && dayNum(date) - dayNum(exp) > OFF_CYCLE_DAYS;
}

/** The curated entry for `sym` that applies today, if any. */
export const activeChange = (all: FiscalChanges, sym: string, today: string): FiscalChange | undefined => {
  const c = Object.prototype.hasOwnProperty.call(all, sym) && !sym.startsWith("_") ? all[sym] : undefined;
  return c && c.since <= today && today <= c.until ? c : undefined;
};

/** A feed row the curated list drops: no company date and a projected day (`shared/projected.ts`). */
export function listedDrop(all: FiscalChanges, sym: string, row: { date: string; session: string; source?: string | null }, today: string): boolean {
  return !row.source && !!activeChange(all, sym, today) && isProjected(row, today);
}

/** The calendar row form (`s`, `d`, `h`, `o`): rows the curated list drops are left out. */
export const withoutListed = <T extends { s: string; d: string; h: string; o?: string; fh?: string }>(rows: T[], all: FiscalChanges, today: string): T[] =>
  rows.filter((e) => !listedDrop(all, e.s, { date: e.d, session: e.fh || e.h, source: e.o }, today)); // `fh` (0062): the feed's contested session

/** The sheet's plain-English line for a next report that a fiscal-year change leaves undated. */
export function fiscalNote(name: string, c: FiscalChange | undefined, newest: string | undefined): string {
  if (c) return `${name} changed its fiscal year to end in ${c.yearEnd}, so its next report isn't on the old schedule, and we haven't found the company's announcement of the date yet.`;
  // Inferred from the quarter ends in our data, never stated as the company's act.
  const mon = newest ? `${MONTHS[+newest.slice(5, 7) - 1].slice(0, 3)} ${newest.slice(0, 4)}` : "";
  return `${name}'s quarters in our data moved off their old schedule${mon ? ` (the latest ended in ${mon})` : ""}, so we don't show our data feed's projected date, and we haven't found the company's announcement of the next one yet.`;
}

/** Problems with the curated file, for the test gate: every entry needs a filing source and a short, dated life. */
export function validateChanges(all: FiscalChanges): string[] {
  const out: string[] = [];
  for (const [s, c] of Object.entries(all)) {
    if (s.startsWith("_")) continue;
    if (!/^[A-Z][A-Z.\-]{0,9}$/.test(s)) out.push(`${s}: bad symbol`);
    if (!MONTHS.includes(c.yearEnd)) out.push(`${s}: yearEnd must be a month name`);
    for (const k of ["since", "checked", "until"] as const) if (!ISO.test(c[k] ?? "")) out.push(`${s}: ${k} must be YYYY-MM-DD`);
    if (!/^https:\/\//.test(c.source ?? "")) out.push(`${s}: source must be an https URL`);
    if (ISO.test(c.checked ?? "") && ISO.test(c.until ?? "")) {
      if (c.until <= c.checked) out.push(`${s}: until must be after checked`);
      if (dayNum(c.until) - dayNum(c.checked) > MAX_UNTIL_DAYS) out.push(`${s}: until is more than ${MAX_UNTIL_DAYS} days after checked`);
    }
  }
  return out;
}
