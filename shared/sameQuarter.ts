import { daysApart, partOfMonth, UNDATED_LAG_DAYS } from "./pending";

/**
 * 0185: a projected report day weeks before the company has ever reported that quarter.
 *
 * Finnhub projects BP's December quarter on Jan 14 (and OPCH Jan 11, KSPI Jan 11, JKS Jan 19), while each company
 * reported the same quarter last year on Feb 10, Feb 24, Mar 13 and Apr 16. With no company notice and no Nasdaq listing,
 * that day is not shown as the report day: the next report reads "Date not found yet · usually out <part of month>"
 * (0182's shape), and the calendar, the day unfurl and the ICS leave the row off the day it doesn't belong to.
 *
 * The evidence is the company's own report history (Nasdaq): the report for the quarter that ended a year before the
 * next one. The sheet reads it live; the calendar can't read every company's history per request (subrequest budget),
 * so it reads `data/same-quarter.json`, written by `npm run sameq` from the same Nasdaq table.
 */

/** A projection more than this many days before the anniversary of last year's same-quarter report is "early". */
export const EARLY_DAYS = 14;
/** The projection must be for the quarter right after the newest report: between these many days after it. */
const NEXT_MIN = 30, NEXT_MAX = 160;

/** `n`: the company's newest report; `q`: YYYY-MM the same quarter a year before the next one ended; `d`: the day it reported it. */
export interface SameQuarter { n: string; q: string; d: string }
export interface SameQuarterFile { asOf: string; rows: Record<string, SameQuarter> }

const shiftMonths = (ym: string, n: number) => {
  const t = +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};
const shiftDays = (d: string, n: number) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

/**
 * The same quarter last year, from the company's report history (newest first; `period` = YYYY-MM the quarter ended).
 * The next report is for the quarter after the newest one, so last year's is the one that ended 9 months before the newest.
 */
export function sameQuarterOf(rows: { date: string | null; period: string | null }[]): SameQuarter | null {
  const top = rows[0];
  if (!top?.date || !top.period || !/^\d{4}-\d{2}$/.test(top.period)) return null;
  const q = shiftMonths(top.period, -9);
  const hit = rows.find((r) => r.period === q && !!r.date);
  if (!hit?.date || hit.date >= top.date) return null;
  return { n: top.date, q, d: hit.date };
}

export interface EarlyProjection { lastYear: string; expected: string; around: string; late?: true }

/**
 * Whether the feed's projected `day` (no company date, no Nasdaq listing: callers check) comes more than `EARLY_DAYS`
 * before the anniversary of last year's same-quarter report. `expected` is 52 weeks on (keeps the weekday, as 0182).
 * A day still ahead only (`passed` false). With `passed` (the feed's day has come or gone with no results): early as well,
 * and `late` from `UNDATED_LAG_DAYS` after the usual day. Never null in between: the early day is never named again (review).
 */
export function earlyProjection(day: string | null | undefined, sq: SameQuarter | null | undefined, today: string, passed = false): EarlyProjection | null {
  if (!day || !sq || (!passed && day <= today)) return null;
  const gap = daysApart(sq.n, day);
  if (gap < NEXT_MIN || gap > NEXT_MAX) return null;
  const expected = shiftDays(sq.d, 364);
  if (daysApart(day, expected) <= EARLY_DAYS) return null;
  const since = daysApart(expected, today);
  return { lastYear: sq.d, expected, around: partOfMonth(sq.d), ...(passed && since > UNDATED_LAG_DAYS ? { late: true as const } : {}) };
}

/** YYYY-MM the next report's quarter ends: the same quarter a year on. */
export const nextPeriod = (sq: SameQuarter) => shiftMonths(sq.q, 12);

/** The committed file describes the histories as of `asOf`; a reading before that day (a frozen test clock) can't use it. */
export const fileCurrent = (file: SameQuarterFile | null | undefined, today: string): file is SameQuarterFile =>
  !!file && typeof file.asOf === "string" && file.asOf <= today;

/** The calendar row form: a feed row the company hasn't dated, that Nasdaq doesn't list (`x` agree/differs, `xf`; "unknown" is
 *  Nasdaq's whole window loaded without the company, which is no listing), with no figures. On its day and after too: a day
 *  weeks early that passed with no results wasn't the report day. */
export const earlyRow = (e: { s: string; d: string; o?: string; x?: string; xf?: 1; eA: number | null; rA: number | null }, file: SameQuarterFile | null | undefined, today: string): EarlyProjection | null =>
  e.o || e.x === "agree" || e.x === "differs" || e.xf || e.eA != null || e.rA != null || !fileCurrent(file, today) ? null : earlyProjection(e.d, file?.rows?.[e.s], today, e.d <= today);

/** Drops the calendar rows `earlyRow` marks (the day isn't the report day; the sheet says when it usually comes). */
export const withoutEarly = <T extends { s: string; d: string; o?: string; x?: string; xf?: 1; eA: number | null; rA: number | null }>(events: T[], file: SameQuarterFile | null | undefined, today: string): T[] =>
  events.filter((e) => !earlyRow(e, file, today));
