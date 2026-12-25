// 0127: a past report's session settled from the company's own filing. A date override sets no session from a notice
// that names only a call time during market hours (0108: DE's 9 a.m. CT call), and that rule is right before the report.
// After it, the company's 8-K (item 2.02) says when the results were out: EDGAR's `acceptanceDateTime` is the moment the
// filing was accepted. These entries never expire (date overrides do, 14 days on, and then the feed's hour comes back:
// Finnhub had Deere's Nov 25 report after the close), so the settled session holds on the calendar, the sheet's history
// row and the unfurl for as long as the report is shown anywhere.
// Curated by hand from data.sec.gov (not a runtime host): `data/settled-sessions.json`, checked by `validateSettled`.
import type { EarningsEvent, Session } from "./types";
import { callSession, CALL } from "./dateOverrides";
import { eventProjected } from "./projected";
import { HOLIDAYS } from "./market";

export interface SettledSession {
  date: string; // YYYY-MM-DD, the report day
  hour: "bmo" | "amc";
  /** The 8-K's accession number ("0001104659-26-131741"). */
  filing: string;
  /** EDGAR's `acceptanceDateTime`, UTC ("2026-11-25T11:00:47Z"). */
  accepted: string;
  /** https URL of the filing (its index page or the document). */
  source: string;
  /** A same-day call time as the company gives it ("4:30 p.m. ET"): needed to settle `amc` (an evening 8-K alone isn't a session). */
  call?: string;
  /**
   * 0204: the moment the company's results press release crossed the wire, UTC ("2026-10-13T12:00:00Z"), when its 8-K
   * (same day, with that release as exhibit 99.1) was accepted later. Citi's releases go out at 8:00 a.m. ET and its 8-Ks
   * are accepted 9:39–10:21 a.m. ET, so the filing alone settles nothing. With `release`, the rule reads the release time.
   */
  release?: string;
  /** https URL of a copy of the wire release that shows its publication time. Required with `release`. */
  releaseSource?: string;
  /**
   * 0210: the results release's own dateline (YYYY-MM-DD), for an 8-K accepted after 5:30 p.m. ET the business evening
   * before `date` (EDGAR dates and disseminates it on `date`). PepsiCo, Danaher and Centene file so, for a 6–8 a.m.
   * release. With `dateline` equal to `date` and a `call` before 9:30 a.m. ET, the entry settles `bmo` on `date`.
   */
  dateline?: string;
  note?: string;
}
export type SettledSessions = Record<string, SettledSession[]>;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const ACCESSION = /^\d{10}-\d{2}-\d{6}$/;
const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;

/** A UTC instant as New York's calendar day and minutes past midnight (daylight saving included). */
export function etClock(utc: string): { day: string; min: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(utc));
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return { day: `${p("year")}-${p("month")}-${p("day")}`, min: Number(p("hour")) * 60 + Number(p("minute")) };
}

/**
 * The ticket's rule. (1) An 8-K accepted on the report day before 9:30 a.m. ET: the results were out before the open.
 * (2) One accepted on the report day at or after 4:00 p.m. ET, plus a same-day call at or after 4:00 p.m. ET: after the
 * close (URBN's rule, LESSONS 2026-11-29). (3) Anything else settles nothing (HP: evening 8-K, next-morning call).
 */
export function filingSession(date: string, accepted: string, call?: string): "bmo" | "amc" | undefined {
  if (!UTC.test(accepted)) return undefined;
  const { day, min } = etClock(accepted);
  if (day !== date) return undefined;
  if (min < 9 * 60 + 30) return "bmo";
  if (min >= 16 * 60 && callSession(call) === "amc") return "amc";
  return undefined;
}

/**
 * 0204: what one entry settles. The release time when the entry gives one (the results were public then), else the 8-K's
 * acceptance time; the same rule either way. A release entry still needs its 8-K accepted on the report day itself, so
 * the filing ties the release to that report.
 */
export function entrySession(v: Pick<SettledSession, "date" | "accepted" | "call" | "release" | "dateline">): "bmo" | "amc" | undefined {
  if (v.dateline !== undefined) return v.release === undefined ? eveningBeforeSession(v) : undefined;
  if (v.release === undefined) return filingSession(v.date, v.accepted, v.call);
  if (typeof v.release !== "string" || !UTC.test(v.release) || !UTC.test(v.accepted) || etClock(v.accepted).day !== v.date) return undefined;
  // Review: the route is for a release that came out before (or with) its 8-K; a later "release" can't move the session.
  if (Date.parse(v.release) > Date.parse(v.accepted)) return undefined;
  return filingSession(v.date, v.release, v.call);
}

/** Federal holidays EDGAR closes on: the market's (shared/market.ts), plus Columbus Day (2nd Monday of October) and Veterans Day. */
function edgarHoliday(d: string): boolean {
  // Review: EDGAR is open on Good Friday (a market holiday, not a federal one).
  if (HOLIDAYS.some((h) => h.date === d && !/good friday/i.test(h.name))) return true;
  const day = Number(d.slice(8, 10)), wd = new Date(`${d}T12:00:00Z`).getUTCDay();
  return (d.slice(5, 7) === "10" && wd === 1 && day >= 8 && day <= 14) || d.slice(5) === "11-11";
}

/** 0210: an 8-K this late is dated (and disseminated) by EDGAR the next business day. */
export const LATE_ACCEPT_MIN = 17 * 60 + 30;
/** The next business day can be up to four days on (a Thursday evening before a Monday holiday). */
const EVENING_BEFORE_MAX_DAYS = 4;

/**
 * 0210: the evening-before route. The 8-K was accepted at or after 5:30 p.m. ET on the business day before `date` (at
 * most EVENING_BEFORE_MAX_DAYS, with only weekend days or holidays between), the release is dated `date` (`dateline`), and it names a call or webcast
 * before 9:30 a.m. ET (`call`; the release names it on `date`, which the script checks): the results came out before the
 * open on `date`. Anything else settles nothing.
 */
export function eveningBeforeSession(v: Pick<SettledSession, "date" | "accepted" | "call" | "dateline">): "bmo" | undefined {
  if (typeof v.dateline !== "string" || v.dateline !== v.date || typeof v.accepted !== "string" || !UTC.test(v.accepted)) return undefined;
  const { day, min } = etClock(v.accepted);
  const gap = dayNum(v.date) - dayNum(day);
  if (min < LATE_ACCEPT_MIN || gap < 1 || gap > EVENING_BEFORE_MAX_DAYS) return undefined;
  // Review: the report day is a business day (a Saturday "report" passed).
  const rw = new Date(`${v.date}T12:00:00Z`).getUTCDay();
  if (rw === 0 || rw === 6 || edgarHoliday(v.date)) return undefined;
  // The days strictly between are a weekend or a holiday EDGAR is closed on (EDGAR's filing date is the next business day).
  for (let k = 1; k < gap; k++) {
    const d = new Date((dayNum(day) + k) * 86_400_000), wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6 && !edgarHoliday(d.toISOString().slice(0, 10))) return undefined;
  }
  return callSession(v.call) === "bmo" ? "bmo" : undefined;
}

/** The settled session of `sym`'s report on `date`, once that day has come. */
export function settledHour(all: SettledSessions, sym: string, date: string | undefined, today: string): "bmo" | "amc" | undefined {
  if (!date || date > today) return undefined;
  return all[sym]?.find((e) => e.date === date)?.hour;
}

/**
 * 0183: the session the company's own 8-Ks settle for its recent reports (`dates`: Nasdaq's report days, newest first;
 * the last four are read). The filing is the company's word on when results came out, so it outranks the stock's moves
 * (U.S. Bancorp: every results 8-K accepted before 7 a.m. ET, yet its biggest moves came the day after, which read as
 * "after the close"). Only when the newest report and at least one other of the four are settled and all agree; otherwise
 * undefined (Concentrix: its two older 8-Ks came before the open, its two newest after 4 p.m., so the habit moved).
 */
export function settledHabit(all: SettledSessions, sym: string, dates: string[], today: string): "bmo" | "amc" | undefined {
  if (!dates[0] || !settledHour(all, sym, dates[0], today)) return undefined;
  const settled = dates.slice(0, 4).map((d) => settledHour(all, sym, d, today)).filter((h): h is "bmo" | "amc" => !!h);
  const hours = new Set(settled);
  // Review: at least two settled reports, so "its recent results" is what the filings say, not one report.
  return settled.length >= 2 && hours.size === 1 ? [...hours][0] : undefined;
}

/** Calendar rows: a row on a settled report day takes the filing's session, whatever the feed or an override said. */
export function applySettledEvents(events: EarningsEvent[], all: SettledSessions, today: string): EarningsEvent[] {
  return events.map((e) => {
    const h = settledHour(all, e.s, e.d, today);
    if (!h) return e;
    // The filing is the evidence: the marks that said the session was Nasdaq's guess, held or contested go with it. A
    // contest about another day (xd) is about the date, and stays.
    const { hs: _hs, fh: _fh, hu: _hu, xh: _xh, ...rest } = e;
    if (rest.x === "differs" && (!rest.xd || rest.xd === e.d)) { delete rest.x; delete rest.xd; }
    return { ...rest, h: h as Session };
  });
}

/** 0184: the newest settled report must be this close before the row's day to be "the last report" (a quarter, plus slack). */
export const HABIT_REACH_DAYS = 135;

/**
 * 0184: the session the company's filings settled for the reports before `date`, read from the file alone (the calendar
 * has no Nasdaq history to hand). `settledHabit`'s rule over the settled days themselves, but only when the newest one is
 * the last quarter's report (within HABIT_REACH_DAYS of `date`): an older run of filings says nothing about a report
 * since that nobody settled.
 */
export function filedHabitBefore(all: SettledSessions, sym: string, date: string, today: string): "bmo" | "amc" | undefined {
  // Review: only the last year's filings (four quarters and slack), so one recent entry and stale ones make no habit.
  const days = (all[sym] ?? []).map((e) => e.date).filter((d) => d <= today && d < date && dayNum(date) - dayNum(d) <= 400).sort().reverse();
  if (!days[0] || dayNum(date) - dayNum(days[0]) > HABIT_REACH_DAYS) return undefined;
  return settledHabit(all, sym, days, today);
}

/** 0219: the session a company's committed record settles for its report on a day (`recordHabitBefore`), when it does. */
export type RecordHabit = (sym: string, date: string) => "bmo" | "amc" | undefined;

/**
 * 0184: calendar rows ahead that the company hasn't dated: a feed session the company's own recent 8-Ks contradict
 * (GE, DAL, TRV: "after close", every results filing before 7 a.m. ET) takes the filed habit, as the sheet's `next`
 * does (0183). A projection (`eventProjected`) always does: the feed's far-out time is a placeholder, and Nasdaq's
 * listing that far out is a projection too. A row inside the confirm horizon keeps the feed's time when Nasdaq backs it
 * (`x: "agree"`) or leads with its own (`hs: "n"`): a company can move its time, and two current calendars are evidence.
 * The row is marked `hs: "h"` (the usual time), so no surface states it as the company's announcement. A holiday
 * projection (`c`) keeps its caveat and takes the habit like any other projection.
 */
export function applyFiledHabit(events: EarningsEvent[], all: SettledSessions, today: string, callOf: (s: string) => string | undefined = () => undefined, record?: RecordHabit, held?: Set<string>): EarningsEvent[] {
  return events.map((e) => {
    // 0189: a company-dated row whose company named no session and whose call time settles none (Cintas: a 10:00 a.m. ET
    // webcast) reads Time TBD on its own report day, where Nasdaq's fill stops (`companyDayFill`). Its own recent 8-Ks
    // say when its results come out: the usual time, marked `hs: "h"`, never the company's word. Not for an evening habit
    // beside a market-hours call: a 10 a.m. call can't follow results due after that day's close.
    if (e.o && !e.h && !e.hu && !e.od && !e.xf && e.eA == null && e.rA == null && e.d >= today && all[e.s]) {
      const habit = filedHabitBefore(all, e.s, e.d, today);
      if (!habit || (habit === "amc" && callOf(e.s))) return e;
      return { ...e, h: habit as Session, hs: "h" as const };
    }
    // Review: the report day itself too (DAL reports at 06:30 on Jan 11), until its figures are in.
    // Bounce 1: a row projected onto a market holiday (`c`, MMM on MLK Day) too. The caveat about the date stays; the
    // half of the day it states is the filings', never the feed's placeholder.
    if (e.o || e.od || e.xf || e.eA != null || e.rA != null || e.d < today || (!all[e.s] && !record)) return e;
    // 0207: no feed time at all (AAPL, PAYX, XOM) and nothing contesting the row: the usual time its filings settle, marked
    // `hb` so the date stays a projection (a blank feed time is one of `isProjected`'s two signals). Not on the report day
    // itself: there a session decides "figures pending" (0039), and a habit isn't evidence of when results are due.
    if (!e.h && !e.hu && !e.fh && e.x !== "differs") {
      // Nor on a day whose Nasdaq answer is still to come (`held`, 0114): its listing may give the time, and outranks a habit.
      if (e.d <= today || held?.has(e.d)) return e;
      const habit = filedHabitBefore(all, e.s, e.d, today) ?? record?.(e.s, e.d);
      return habit ? { ...e, h: habit as Session, hs: "h" as const, hb: 1 as const } : e;
    }
    // A row held while Nasdaq's day is checked (0114: `hu`, the feed's time in `fh`) has the filings as its evidence.
    const feed = e.h || (e.hu ? e.fh : undefined);
    if (feed !== "bmo" && feed !== "amc") return e;
    // 0219: with no settled entries, the company's committed record (its results 8-Ks and our settled days) when it agrees.
    const habit = filedHabitBefore(all, e.s, e.d, today) ?? record?.(e.s, e.d);
    if (!habit || (habit === feed && !e.hu)) return e;
    if (!eventProjected(e, today) && (e.x === "agree" || e.hs === "n")) return e;
    const { hs: _hs, fh: _fh, hu: _hu, ...rest } = e;
    if (rest.x === "differs" && (!rest.xd || rest.xd === e.d) && rest.xh === habit) { delete rest.x; delete rest.xd; delete rest.xh; }
    // `hs: "h"`: the company's usual time, never its word (the sheet's "(usual time)", 0086).
    return { ...rest, h: habit as Session, hs: "h" as const };
  });
}

/** Finnhub `calendar/earnings?symbol=` rows (after `applyToRows`): the same, on `hour`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applySettledRows(symbol: string, rows: any[], all: SettledSessions, today: string): any[] {
  if (!all[symbol]) return rows;
  return rows.map((r) => {
    const h = settledHour(all, symbol, r.date, today);
    return h && r.hour !== h ? { ...r, hour: h } : r;
  });
}

/** Gate for the committed file: problems as "SYM date: message". Every entry's `hour` must be what its filing settles. */
export function validateSettled(raw: unknown): string[] {
  const errs: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ["file: must be an object keyed by symbol"];
  for (const [s, list] of Object.entries(raw as Record<string, any>)) {
    if (s.startsWith("_")) continue;
    if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(s)) errs.push(`${s}: symbol must be upper case`);
    if (!Array.isArray(list)) { errs.push(`${s}: must be a list of reports`); continue; }
    const seen = new Set<string>(), filings = new Set<string>();
    for (const v of list) {
      const bad = (m: string) => errs.push(`${s} ${v?.date ?? "?"}: ${m}`);
      if (!v || typeof v !== "object") { bad("entry must be an object"); continue; }
      if (typeof v.date !== "string" || !ISO.test(v.date)) { bad("date must be YYYY-MM-DD"); continue; }
      if (seen.has(v.date)) bad("listed twice");
      seen.add(v.date);
      // 0210 review: one 8-K settles one report (an old acceptance-day entry beside a new dateline one can't both stand).
      if (typeof v.filing === "string" && filings.has(v.filing)) bad("filing settles two reports");
      if (typeof v.filing === "string") filings.add(v.filing);
      if (!["bmo", "amc"].includes(v.hour)) bad("hour must be bmo or amc");
      if (typeof v.filing !== "string" || !ACCESSION.test(v.filing)) bad("filing must be the 8-K's accession number (0001104659-26-131741)");
      if (typeof v.accepted !== "string" || !UTC.test(v.accepted)) bad("accepted must be EDGAR's acceptanceDateTime in UTC (2026-11-25T11:00:47Z)");
      if (typeof v.source !== "string" || !/^https:\/\/[^\s]+\.[^\s]+/.test(v.source)) bad("source must be an https URL of the filing");
      if (v.call !== undefined && (typeof v.call !== "string" || !CALL.test(v.call))) bad('call must read like "4:30 p.m. ET"');
      if (v.release !== undefined) {
        if (typeof v.release !== "string" || !UTC.test(v.release)) bad("release must be the wire release time in UTC (2026-10-13T12:00:00Z)");
        if (typeof v.releaseSource !== "string" || !/^https:\/\/[^\s]+\.[^\s]+/.test(v.releaseSource)) bad("releaseSource must be an https URL of the release showing its time");
        const okAcc = typeof v.accepted === "string" && UTC.test(v.accepted), okRel = typeof v.release === "string" && UTC.test(v.release);
        if (okAcc && etClock(v.accepted).day !== v.date) bad("a release entry's 8-K must be accepted on the report day");
        else if (okAcc && okRel && Date.parse(v.release) > Date.parse(v.accepted)) bad("release must come before (or with) the 8-K's acceptance");
        else if (okAcc && okRel && entrySession(v) !== v.hour) bad(`the release settles ${entrySession(v) ?? "nothing"}, not ${v.hour}`);
      } else if (v.releaseSource !== undefined) bad("releaseSource needs release");
      if (v.dateline !== undefined) {
        if (typeof v.dateline !== "string" || !ISO.test(v.dateline)) bad("dateline must be the release's date, YYYY-MM-DD");
        else if (v.dateline !== v.date) bad("dateline must be the report day (the release's own date)");
        if (v.release !== undefined) bad("dateline and release are separate routes");
      }
      if (v.release === undefined && typeof v.accepted === "string" && UTC.test(v.accepted) && entrySession(v) !== v.hour)
        bad(`the filing settles ${entrySession(v) ?? "nothing"}, not ${v.hour}`);
    }
  }
  return errs;
}
