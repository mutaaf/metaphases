import { HOLIDAYS } from "./market";
import { epsIn } from "./currency";
import { epsVerdict, vsExpected } from "./compare";
import { sessionPassed } from "./reported";
import { fmtDay } from "./clock";
const HOLIDAY_SET: ReadonlySet<string> = new Set(HOLIDAYS.map((h) => h.date));

/**
 * 0038: never skip a quarter that hasn't reported.
 *
 * Finnhub's `symbol=` query returns future dates only, so once a projected date passes without a result
 * (AXON's Nov 2), that quarter vanishes and the sheet's `next` jumps to the following quarter (Feb 22).
 * Nasdaq's report history tells us the company's cadence: a quarterly reporter whose next listed date is
 * more than ~140 days after its last report is missing a quarter in between.
 */

const DAY = 86400000;
export const daysApart = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DAY);

/** Nasdaq's `dateReported` ("8/21/2026") → "2026-08-21"; null if it isn't a date. */
export function nqDate(s: unknown): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s ?? "").trim());
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

/** A quarterly reporter's reports are ≤ this many days apart (Q4 reports can run to ~130). */
const QUARTERLY_MAX = 115;
/** More than this between the last report and the next listed date means a quarter is missing (a late Q4 runs ~145; a true skip ~180+). */
const SKIP_GAP = 160;

export interface NextRow { date: string; quarter: number; year: number; source?: string }

/**
 * The fiscal quarter that should come before `next` but has no report yet, or null when nothing is skipped.
 * `reported`: Nasdaq report dates, newest first. A company-confirmed `next` (override) is trusted as is.
 */
export function skippedQuarter(next: NextRow | undefined | null, reported: string[]): { quarter: number; year: number } | null {
  if (!next || next.source || reported.length < 2) return null;
  const [last, prev] = reported;
  if (daysApart(prev, last) > QUARTERLY_MAX || daysApart(prev, last) < 30) return null; // semiannual or odd cadence: can't tell
  if (daysApart(last, next.date) <= SKIP_GAP) return null;
  return next.quarter > 1 ? { quarter: next.quarter - 1, year: next.year } : { quarter: 4, year: next.year - 1 };
}

/**
 * 0078: the quarter of a passed feed row when the feed lists no future row at all (Finnhub's `symbol=` returns
 * future dates only, so after a projected day passes there may be no `next` to find a skipped quarter from).
 * `row`: the newest cached calendar row for the company; `reported`: Nasdaq report dates, newest first. Only a
 * quarterly reporter's row that comes after its newest report (not that report itself) counts.
 */
export function passedQuarter(row: { d: string; q: number; y: number; o?: string } | null | undefined, reported: string[]): { quarter: number; year: number } | null {
  if (!row || row.o || reported.length < 2) return null;
  const [last, prev] = reported;
  if (daysApart(prev, last) > QUARTERLY_MAX || daysApart(prev, last) < 30) return null;
  if (daysApart(last, row.d) < 30) return null; // that's the report Nasdaq already has
  return { quarter: row.q, year: row.y };
}

/** 0182: for this many days from a skipped quarter's usual report day, a report just out with the feeds behind looks the same
 *  as one still to come, so nothing is said about it (the feed's row stands, as 0086's "no inference from nothing"). After
 *  that window it's `late`: date not confirmed, no results in our data (0038's overdue wording, with no date). */
export const UNDATED_LAG_DAYS = 3;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** 0182: "early January" / "mid-January" / "late January" for a day of the month. */
export const partOfMonth = (day: string) => {
  const d = +day.slice(8, 10), m = MONTHS[+day.slice(5, 7) - 1];
  return d <= 10 ? `early ${m}` : d <= 20 ? `mid-${m}` : `late ${m}`;
};
/**
 * 0182: the skipped quarter (`skippedQuarter`) when the feed has no row for it at all and its usual report day is still
 * ahead (GS on Dec 15: last report Oct 13, the feed's next is Q1 2027 on Apr 12, and no December-quarter row exists). It is
 * the next report, with no date: never the following quarter's projection. `lastYear` is the company's own report for the
 * same quarter a year earlier (Nasdaq's 4th newest date, GS Jan 15, 2026), and `around` the part of the month it fell in
 * ("mid-January"); with fewer than 4 dated reports the habit is unknown and the cadence alone dates the expectation.
 * Null from the usual day until `UNDATED_LAG_DAYS` after it (it may have just reported, with the feeds behind); `late`
 * after that, so the bug never comes back in the report week (review: GS on Jan 12 read April's Q1 again).
 * `reported`: Nasdaq report dates, newest first. `listed` (0187): Nasdaq's day calendar lists the company on a day after
 * `reported[0]`, so the quarter hasn't been reported: it stays undated inside the window instead of going quiet.
 */
export function undatedQuarter(skip: { quarter: number; year: number } | null | undefined, reported: string[], today: string, sameDay?: string, listed?: boolean): { quarter: number; year: number; expected: string; lastYear?: string; around?: string; late?: true } | null {
  if (!skip || reported.length < 2) return null;
  // 0185: the same fiscal quarter's report a year back (`shared/sameQuarter.ts`, by quarter) when known; the 4th-newest
  // date otherwise (a late filer's catch-up breaks that heuristic: JKS).
  const lastYear = sameDay && reported.length && sameDay < reported[0] ? sameDay : reported.length >= 4 && daysApart(reported[3], reported[0]) >= 250 && daysApart(reported[3], reported[0]) <= 300 ? reported[3] : undefined;
  const shift = (d: string, n: number) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  // 52 weeks on keeps the weekday (banks report on the same weekday of the same week each year).
  const expected = lastYear ? shift(lastYear, 364) : shift(reported[0], daysApart(reported[1], reported[0]));
  const since = daysApart(expected, today);
  // 0187: Nasdaq's day calendar listing the company on a day after its newest report says the quarter is still ahead (KBH on
  // Dec 17, its usual day: listed Dec 22). Then it stays the next report through the window; null let the following
  // quarter's projection (March's Q1) take `next`.
  // Review: never `late` either while that listing is ahead ("not confirmed" the day before Nasdaq's listed day reads as rescheduled).
  if (since >= 0 && since <= UNDATED_LAG_DAYS && !listed) return null;
  return { ...skip, expected, ...(lastYear ? { lastYear, around: partOfMonth(lastYear) } : {}), ...(since > UNDATED_LAG_DAYS && !listed ? { late: true as const } : {}) };
}

/** 0214: a filing this many days before a newer one is the same report cycle (GS's Jan 8 pre-release before its Jan 15 report). */
const SAME_CYCLE_DAYS = 30;
/**
 * 0214: the company's own results 8-K days (`data/report-dates.json`, newest first) up to `today`, as the report cadence when
 * Nasdaq's dates don't load. Without it the skipped-quarter guard (0038/0182) had nothing to measure, so RTX, BKR and TDY named
 * April's Q1 projection as their next report and the December quarter vanished from peak week. A filing within 30 days before a
 * newer one belongs to that newer report's cycle and is left out.
 */
export function filedCadence(filed: ReadonlyArray<readonly [string, ...unknown[]]> | undefined, today: string): string[] {
  const out: string[] = [];
  for (const f of filed ?? []) {
    const d = f?.[0];
    if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d) || d > today) continue;
    if (out.length && daysApart(d, out[out.length - 1]) < SAME_CYCLE_DAYS) continue;
    out.push(d);
  }
  return out.sort().reverse();
}

/** 0214 review: the filed days read as a quarterly cadence only when the two newest steps are each 60–130 days (a fiscal Q4
 *  runs to ~128). Other item 2.02 8-Ks (LCID's deliveries 35 days apart, BR's December filing) never pass as reports. */
export const filedQuarterly = (c: string[]) => c.length >= 3 && [daysApart(c[1], c[0]), daysApart(c[2], c[1])].every((g) => g >= 60 && g <= 130);
/** 0214 review: the committed 8-K file is trusted as the cadence only while this fresh (it is refreshed offline). */
export const FILED_FRESH_DAYS = 45;

/**
 * 0214: the quarter after the company's newest report when the feed lists no row for the company at all (GLW, AFL, HD, LOW in
 * late December: no `next`, so nothing was said about the report due in January or February). `newest` is the fiscal quarter
 * the newest dated report (`reported[0]`) was for (the feed's own quarter numbering); `newestPeriod`, when known, the day that
 * quarter ended, which must stand for that report (0138's rule), or the quarter numbering can't be trusted and null is returned.
 * Only a quarterly reporter, and only from 30 days after its newest report (sooner, a report just out with the feeds behind
 * looks the same). The caller hands the result to `undatedQuarter`, which dates the expectation from the same history.
 */
export function unlistedQuarter(newest: { quarter: number; year: number } | null | undefined, reported: string[], today: string, newestPeriod?: string | null): { quarter: number; year: number } | null {
  if (!newest || !(newest.quarter >= 1 && newest.quarter <= 4) || !Number.isFinite(newest.year) || reported.length < 2) return null;
  const [last, prev] = reported;
  if (daysApart(prev, last) > QUARTERLY_MAX || daysApart(prev, last) < 30) return null;
  if (daysApart(last, today) < SAME_REPORT_AFTER.max) return null;
  if (newestPeriod != null && !standsFor(newestPeriod, last)) return null;
  return newest.quarter < 4 ? { quarter: newest.quarter + 1, year: newest.year } : { quarter: 1, year: newest.year + 1 };
}

/** 0123: a projected row this close after the newest report (and past the ±3-day off-by-one match) is that report. */
export const SAME_REPORT_AFTER = { min: 4, max: 30 };
/**
 * 0123: a projected "next" for a quarter that's already out (ZS: Nasdaq dates the Oct 2026 quarter Nov 23, Finnhub
 * still projects Q1 FY27 on Dec 2). Any reporter's next report is at least a couple of months after its last, so a
 * feed row with no company date and no figures, today or later, 4–29 days after Nasdaq's newest report, is that report
 * misdated: no next date is known yet. Within 3 days it's the ±3-day match of a late feed (0039, 0120), never dropped.
 * `reported`: Nasdaq report dates, newest first.
 */
export function alreadyReported(next: { date: string; source?: string; epsActual?: number | null; revenueActual?: number | null } | null | undefined, reported: string[], today: string, newestPe?: string | null): boolean {
  // Review: no `date > today` exit, or the phantom comes back as "reports today" on its own day; the 4-day floor already
  // keeps a late feed's report-day row. A late filer catching up (two reports under 60 days apart) can have a real next
  // report soon after its newest, so it's left alone.
  if (!next || next.source || next.epsActual != null || next.revenueActual != null || !reported.length || next.date < today) return false;
  if (reported[1] && daysApart(reported[1], reported[0]) < 60) return false;
  const d = daysApart(reported[0], next.date);
  // 0138: 1–3 days after, only the quarter can tell a late feed's report-day row from a phantom: Nasdaq's newest report
  // is for the quarter the row stands for (CRDO: Oct 31 quarter out Dec 1, feed row Dec 2), so it's that report.
  if (d >= 1 && d <= SAME_REPORT_NEAR_MAX) return standsFor(newestPe, next.date);
  return d >= SAME_REPORT_AFTER.min && d < SAME_REPORT_AFTER.max;
}

/** 0138: a feed row this many days after Nasdaq's newest report is checked by quarter (the ±3-day match of 0039/0120). */
export const SAME_REPORT_NEAR_MAX = 3;
/** 0138: a report day stands for the fiscal quarter that ended at most this many days before it (pastRows' PERIOD_LAG_MAX_DAYS). */
export const STANDS_FOR_MAX_DAYS = 95;
/** 0138: `pe` (a fiscal quarter's last day, from Nasdaq's `fiscalQtrEnd`) is the quarter a report on `day` would be for. Within
 *  3 days of a report for a quarter that ended under 95 days ago, the following quarter can't have ended yet, so the row's own
 *  quarter number isn't needed. A late filer (two reports under 60 days apart) is left alone before this: conservative. */
export const standsFor = (pe: string | null | undefined, day: string) =>
  typeof pe === "string" && /^\d{4}-\d{2}-\d{2}$/.test(pe) && pe < day && daysApart(pe, day) <= STANDS_FOR_MAX_DAYS;

/** Calendar days (about 15 trading days) we look back through the cached calendar for the quarter's passed projected date. */
export const LOOKBACK_DAYS = 21;

/** Weekdays strictly before `today`, newest first, not earlier than `notBefore`, for the lookback. */
export function lookbackDays(today: string, notBefore: string, n = LOOKBACK_DAYS): string[] {
  const out: string[] = [];
  for (let i = 1; i <= n; i++) {
    const d = new Date(today + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - i);
    const s = d.toISOString().slice(0, 10);
    if (s < notBefore) break;
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(s);
  }
  return out;
}

/** True when `next` names a real upcoming date (not a closed-day projection or an overdue quarter). */
export const isDated = (n: { closed?: string; overdue?: true; status?: string; date: string } | null | undefined): n is { closed?: undefined; overdue?: undefined; status?: undefined; date: string } =>
  !!n && !n.closed && !n.overdue && !n.status && !!n.date;

/** Trading days strictly after `day` and up to `today` (weekdays that aren't NYSE holidays). */
export function tradingDaysSince(day: string, today: string, holidays: ReadonlySet<string> = HOLIDAY_SET): number {
  // 0246: a day-by-day walk (a year back is 365 Date allocations), asked many times per sheet build: memoized for the
  // built-in holidays, whose answer only depends on the two days. Bounded.
  if (holidays !== HOLIDAY_SET) return countTradingDays(day, today, holidays);
  const key = `${day}|${today}`;
  let n = SINCE.get(key);
  if (n === undefined) {
    n = countTradingDays(day, today, holidays);
    if (SINCE.size >= 5_000) SINCE.clear();
    SINCE.set(key, n);
  }
  return n;
}
const SINCE = new Map<string, number>();
function countTradingDays(day: string, today: string, holidays: ReadonlySet<string>): number {
  let n = 0;
  for (let d = day; ;) {
    const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + 1); d = t.toISOString().slice(0, 10);
    if (d > today) return n;
    const wd = t.getUTCDay();
    if (wd !== 0 && wd !== 6 && !holidays.has(d)) n++;
  }
}

/**
 * A calendar row whose day has passed by more than one trading day with no figures at all: the report
 * didn't come out that day (or the feed missed it). Never tinted as a beat or miss; labelled instead.
 */
export const noResultYet = (e: { d: string; eA: number | null; rA: number | null }, today: string) =>
  e.eA == null && e.rA == null && e.d < today && tradingDaysSince(e.d, today) >= 2;

/**
 * 0040: a row whose session is over but whose figures aren't in yet: today once its usual release time has
 * passed in New York (`sessionPassed`, the same rule as the sheet's "results expected, none in yet"), or an
 * earlier day still inside `noResultYet`'s grace. It must never read like an upcoming report. Depends on the
 * clock (`nowMin` = minutes after NY midnight), so callers compute it; it's never stored in a day cache.
 * Holiday (`c`) and passed-projection (`od`) rows are "Date not confirmed" instead, and a row whose day or
 * session Nasdaq disputes (`x: "differs"`) keeps its "Nasdaq: …" mark: its time may not have come at all.
 */
export const figuresPending = (e: { d: string; h: string; eA: number | null; rA: number | null; c?: string; od?: true; x?: string }, today: string, nowMin: number) =>
  e.eA == null && e.rA == null && !e.c && !e.od && e.x !== "differs" && e.d <= today && !noResultYet(e, today) && (e.d < today || sessionPassed(e.h, nowMin));

const SESSION_WORDS: Record<string, string> = { bmo: "before the open", amc: "after the close", dmh: "during market hours", "": "" };

/** The `/t/:sym` share title: never a date beyond an unreported quarter (0038) or on a closed day (0045). */
export function tickerShareTitle(sym: string, name: string, next: { date: string; session: string; quarter: number; hs?: "n" | "h"; closed?: string; overdue?: true; status?: string; nasdaq?: { date: string; session: string }; feedDay?: string; projected?: true; unchecked?: true; usual?: "bmo" | "amc"; undated?: true; around?: string } | null | undefined, just?: { quarter: number; epsE: number | null; epsA: number | null; currency?: string; ac?: string; nE?: number; nA?: number | null; reit?: true; same?: "nasdaq"; ob?: 1; estBasis?: { est: "gaap" | "adjusted" }; printed?: number } | null): string {
  // 0039: a report that's out leads the title, whatever comes next.
  if (just) return just.epsA == null ? `${sym} reported Q${just.quarter} · Metaphases`
    // 0087: a pair whose same-source actual isn't posted yet is said to be ungraded, with no estimate quoted beside it.
    // 0162: a graded figure the release doesn't print as such names the printed one beside it.
    : `${sym} reported Q${just.quarter}: ${epsIn(just.epsA, just.ac ?? just.currency)} a share${just.printed != null ? ` excluding one-time items (${epsIn(just.printed, just.currency)} including them)` : ""}${epsVerdict({ eA: just.epsA, eE: just.epsE, nE: just.nE, nA: just.nA, reit: just.reit, ac: just.ac, same: just.same, ob: just.ob }).pending ? ", not graded yet" : just.epsE != null ? vsExpected(just, (v) => epsIn(v, just.currency), (v) => `${epsIn(v, just.currency)}${just.estBasis ? (just.estBasis.est === "gaap" ? " GAAP" : " adjusted") : ""}`) : ""} · Metaphases`;
  if (next?.status === "results-pending") return `${sym}'s Q${next.quarter} results expected: none in yet · Metaphases`;
  // 0083: the feed's day passed with no figures, and Nasdaq's calendar couldn't be compared yet: no claim either way.
  if (next?.status === "checking") return `${sym}'s Q${next.quarter} report: no figures yet, date being checked · Metaphases`;
  if (isDated(next)) {
    const day = (d: string) => fmtDay(d, { weekday: "short", month: "short", day: true });
    const when = day(next.date);
    // 0099: Nasdaq's timed listing leads over the feed's timeless projection, still unconfirmed.
    const fd = (next as { feedDay?: string }).feedDay;
    if (fd) return `${sym} reports ${when} ${SESSION_WORDS[(next as { session: string }).session] ?? ""} (unconfirmed; our data feed projects ${day(fd)}) · Metaphases`.replace("  ", " ");
    // 0059: never state a date two calendars disagree on as fact.
    const nq = (next as { nasdaq?: { date: string } }).nasdaq;
    if (nq) return nq.date === next.date ? `${sym} reports ${when}, time unconfirmed · Metaphases` : `${sym} reports ${when} (unconfirmed; Nasdaq lists ${day(nq.date)}) · Metaphases`;
    // 0114: projected only because Nasdaq's day couldn't be read yet: no claim either way (platforms keep the first unfurl).
    if ((next as { projected?: true; unchecked?: true }).projected && (next as { unchecked?: true }).unchecked) return `${sym} earnings around ${when}, time being checked · Metaphases`;
    // 0007: the feed's projection is "expected around", never "reports" with a session.
    if ((next as { projected?: true }).projected) return `${sym} earnings expected around ${when} (not yet confirmed) · Metaphases`;
    const s = (next as { session: string }).session;
    // 0091: no session, but the stock's past moves settle the company's habit: said as a habit, never as its word.
    const usual = (next as { usual?: "bmo" | "amc" }).usual;
    if (!s && usual) return `${sym} reports ${when}, time not announced (usually ${SESSION_WORDS[usual]}) · Metaphases`;
    // 0050: a session only Nasdaq's calendar gives is expected, not the company's word.
    return `${sym} reports ${when} ${SESSION_WORDS[s] ?? ""}${s && (next as { hs?: "n" }).hs === "n" ? " (expected)" : ""} · Metaphases`.replace("  ", " ");
  }
  if (next?.overdue) return `${sym}'s Q${next.quarter} report: date not confirmed yet · Metaphases`;
  // 0182: the skipped quarter's date isn't known, so no date at all (never the following quarter's projection).
  if (next?.undated) return `${sym}'s Q${next.quarter} report: date not found yet${next.around ? ` (usually ${next.around})` : ""} · Metaphases`;
  if (next?.closed) return `${sym} earnings: date not confirmed yet · Metaphases`;
  return `${name} (${sym}) earnings · Metaphases`;
}
