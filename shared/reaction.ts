import type { Session } from "./types";
import { HOLIDAYS } from "./market";

/**
 * 0183: the session the company's own results 8-Ks settled for its recent reports (`settledHabit`), when there is one.
 * Every reaction-test helper below takes it last: it is the company's word, so the stock's moves never override it.
 */
export type Filed = "bmo" | "amc" | undefined;

/**
 * 0057: a report's price reaction, close to close. Before the open (or during hours) the market reacts on the
 * report day itself: close the day before → close on the day. After the close it reacts the next day: close
 * on the day → close the next day. An unknown session is never guessed (a before-open report read as
 * after-close measures the day after the reaction: Walmart's ±6.1% read as ±1.0%), so it gives null ("—").
 * 0241: a report dated on a day the market is shut (a weekend or NYSE holiday: BRK.B's Saturdays, BKR's Sundays) has
 * only one reaction, whatever its session: the last close before it → the first close after it.
 */
export function reactionMove(session: Session | undefined, date: string, closeOn: (day: string, offset: number) => number | null): number | null {
  if (date && !isTradingDay(date)) return sessionMove("bmo", nextTradingDay(date), closeOn);
  return sessionMove(session, date, closeOn);
}

/** The move on `session`'s reaction day only (no closed-day rule): what the session contests compare. */
function sessionMove(session: Session | undefined, date: string, closeOn: (day: string, offset: number) => number | null): number | null {
  if (!session) return null;
  const early = session === "bmo" || session === "dmh";
  const before = early ? closeOn(date, -1) : closeOn(date, 0);
  const after = early ? closeOn(date, 0) : closeOn(date, 1);
  return before && after ? ((after - before) / before) * 100 : null;
}

const HOLIDAY_SET: ReadonlySet<string> = new Set(HOLIDAYS.map((h) => h.date));
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** 0241: a weekday that isn't an NYSE holiday (`shared/market.ts`). A string that isn't a day counts as trading (no rule). */
export function isTradingDay(day: string): boolean {
  if (!DAY_RE.test(day)) return true;
  const wd = new Date(day + "T12:00:00Z").getUTCDay();
  return wd !== 0 && wd !== 6 && !HOLIDAY_SET.has(day);
}
/** The first trading day after `day`. */
export function nextTradingDay(day: string): string {
  const t = new Date(day + "T12:00:00Z");
  for (let i = 0; i < 10; i++) {
    t.setUTCDate(t.getUTCDate() + 1);
    const d = t.toISOString().slice(0, 10);
    if (isTradingDay(d)) return d;
  }
  return day;
}
/**
 * 0241: whether a report's reaction day is known without its session (it fell on a closed day), so an unknown
 * session costs it nothing: no "Report times unknown" warning, partial banner or footnote for it.
 */
export const closedDayReport = (date: string | undefined): boolean => !!date && DAY_RE.test(date) && !isTradingDay(date);

/**
 * The company's habit, best source first: Finnhub's session for the next report, then Nasdaq's listing for
 * that same date (the 0015 cross-check), then Finnhub's session for the last one. "" when none says.
 */
export function sessionHabit(nextHour: string | undefined, nasdaqNext: string | undefined, lastHour: string | undefined): Session {
  const ok = (h: string | undefined): h is Session => h === "bmo" || h === "amc" || h === "dmh";
  return ok(nextHour) ? nextHour : ok(nasdaqNext) ? nasdaqNext : ok(lastHour) ? lastHour : "";
}

/** True when Finnhub and Nasdaq both give a session for the same report date and they differ (dmh is never compared). */
export function isContested(feed: string | undefined, nasdaq: string | undefined): feed is "bmo" | "amc" {
  const timed = (h: string | undefined) => h === "bmo" || h === "amc";
  return timed(feed) && timed(nasdaq) && feed !== nasdaq;
}

/**
 * 0060: when the two calendars disagree on the session, neither feed wins blindly (Nasdaq was right for ADI, DE
 * and ROAD, Finnhub for WMG). The price series says which day the market reacted on: the session whose reaction
 * day carries the larger close-to-close move in at least 3 of the last 4 reports. Fewer than 3 measurable
 * reports, or no clear winner, gives "" (unknown: every move reads "—", never one feed's guess).
 */
export function contestedSession(a: Session, b: Session, dates: string[], closeOn: (day: string, offset: number) => number | null, filed?: Filed): Session {
  // 0183: the company's own 8-Ks settled the recent reports' session: that is the answer, whatever the moves say.
  if (filed && (filed === a || filed === b)) return filed;
  let winsA = 0, winsB = 0, measured = 0;
  for (const d of dates.slice(0, 4)) {
    if (closedDayReport(d)) continue; // 0241: one reaction whatever the session, so no evidence either way
    const ma = sessionMove(a, d, closeOn), mb = sessionMove(b, d, closeOn);
    if (ma == null || mb == null) continue;
    measured++;
    if (Math.abs(ma) > Math.abs(mb)) winsA++;
    else if (Math.abs(mb) > Math.abs(ma)) winsB++;
  }
  if (measured < 3) return "";
  return winsA >= 3 ? a : winsB >= 3 ? b : "";
}

/**
 * 0086: the session on a report the feed projects (no company date, `isProjected`). The feed's first projection
 * after a print often defaults to "after close" (TGT and TJX on 2026-11-18, both before-the-open reporters every
 * quarter on record). When the company's last dated report on the same calendar had the other timed session, the
 * stock's own past moves decide, as for a contested session (0060): the last report's session when they back it
 * (shown as the company's usual time), the feed's when they back that, else "" (unknown, never the feed's guess).
 * null = no contradiction, keep the feed's session.
 */
export function projectedSession(feed: string | undefined, last: string | undefined, dates: string[], closeOn: (day: string, offset: number) => number | null, filed?: Filed): Session | null {
  const known = filed ?? last; // 0183: the filings first (a cached day row is the raw feed's)
  if (!isContested(feed, known)) return null;
  const v = contestedSession(feed, known as Session, dates, closeOn, filed);
  return v === feed ? null : v;
}

/** 0088: the fewest measured reports a typical move is ever averaged from (TJX read ±8.0% from one; five gave ±3.9%). */
export const TYPICAL_MOVE_MIN = 3;

/** The mean absolute report-day move, or null ("—") with fewer than TYPICAL_MOVE_MIN measured reports. */
export function typicalMove(moves: number[]): number | null {
  return moves.length >= TYPICAL_MOVE_MIN ? moves.reduce((a, b) => a + Math.abs(b), 0) / moves.length : null;
}

/**
 * 0090: the session past reports are measured with when the next report's own session says nothing (a date-only
 * company notice, a blank feed time, an unsettled projection). An unknown next session is no evidence about when the
 * last four reports came out: the last dated report's session first, then Nasdaq's listing, then the stock's own
 * reaction test (the before-open vs after-close day wins in at least 3 of the last 4 reports), else "" (no guess).
 */
export function pastSession(lastHour: string | undefined, nasdaq: string | undefined, dates: string[], closeOn: (day: string, offset: number) => number | null, filed?: Filed): Session {
  return sessionHabit(filed ?? lastHour, nasdaq, undefined) || contestedSession("bmo", "amc", dates, closeOn);
}

/**
 * 0091: the session shown as the company's habit ("usually after the close") on a next report whose own session is
 * unknown. Only the stock's own moves settle it: the before-open vs after-close day wins in at least 3 of the last 4
 * reports, and it must agree with `habit` (the session past moves are measured on) when that's known. A split (2–2),
 * fewer than 3 measured reports, or a disagreement gives null ("Time TBD", as before). Never a session: a habit only.
 */
export function usualSession(habit: Session, dates: string[], closeOn: (day: string, offset: number) => number | null, filed?: Filed): "bmo" | "amc" | null {
  const moves = contestedSession("bmo", "amc", dates, closeOn, filed);
  if (moves !== "bmo" && moves !== "amc") return null;
  return !habit || habit === moves ? moves : null;
}
