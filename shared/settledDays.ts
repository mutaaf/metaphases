// 0148 bounce 1: a finished day past Finnhub's horizon (about a month) lived only in each cache machine's own copy
// (`cal:stale:v3`) or in a Nasdaq fill made on that machine, so which companies, sessions and actuals a past day showed
// depended on the colo that answered (ORD served Oct 28 with 98 Finnhub rows and their sessions, CMH 87 Nasdaq rows
// with none). A committed copy is the one store every colo reads the same: `data/settled-days.json` holds each settled
// day's rows exactly as the day cache keeps them, written by `scripts/settle-days.ts` while the feed still has the
// day, and the calendar serves a day from it before any per-colo copy or upstream call. Corrections to a settled
// figure still go through `data/settled-figures.json` (applied after, on every surface).
import { isTradingDay } from "./feedHorizon";
import type { EarningsEvent, Session } from "./types";

export interface SettledDaysFile {
  _readme?: string;
  /** Day → its rows, as the day cache (`cal:v3`) holds them. */
  days: Record<string, EarningsEvent[]>;
}

/** A day is only served from the committed copy once it is at least this old: younger days still take late actuals
 *  and the feed still has them. The producer writes nothing younger either. */
export const SETTLED_MIN_AGE_DAYS = 14;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const minus = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };

/** The committed rows for `day`, when it's old enough to be settled and the file has it (an empty list is a market
 *  holiday: the validator refuses one on a trading day). */
/** Review: a live date override (the company's own date, kept EXPIRE_DAYS) within this many days of a settled day
 *  pulls its feed row across days, so that settled day isn't served from the file while the override lives: a read of
 *  the company's day would no longer see the feed's row and rebuild it bare (0085). The feed still has such a day. */
export const OVERRIDE_NEAR_DAYS = 7;
const gapDays = (a: string, b: string) => Math.abs(Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86400000;

export function settledDayRows(file: SettledDaysFile | null | undefined, day: string, today: string, liveOverrideDays: readonly string[] = []): EarningsEvent[] | null {
  if (!file?.days || day > minus(today, SETTLED_MIN_AGE_DAYS)) return null;
  if (liveOverrideDays.some((o) => gapDays(o, day) <= OVERRIDE_NEAR_DAYS)) return null;
  const rows = file.days[day];
  return Array.isArray(rows) ? rows : null;
}

/** The fields a day-cache row carries. Everything else is added per read by later steps (cross-check, past check,
 *  holds, marks), so a row read back from the API is cut back to these before it is committed. */
const KEEP = ["s", "d", "h", "q", "y", "eE", "eA", "rE", "rA", "t", "pr", "ec", "ob", "ns", "nE", "nA", "hs"] as const;
const SESSIONS = new Set<Session>(["", "bmo", "amc", "dmh"]);

/**
 * One served row back to its day-cache shape, or null when it isn't a report at all: a holiday projection (`c`), or a
 * row the past check withheld (`od`, "didn't report that day"). A company-dated row keeps its day and figures without
 * `o`: a live override marks it again on read (and `OVERRIDE_NEAR_DAYS` keeps its neighbours off the file), an expired
 * one leaves it where the company reported, and a bare rebuild would lose its figures (0085). A row the
 * past check moved (`fd`) stays on the day it reported. A session held back for a re-check (`hu`) gets the feed's back.
 */
export function dayCacheRow(e: EarningsEvent & Record<string, unknown>): EarningsEvent | null {
  if (e.c || e.od) return null;
  const out: Record<string, unknown> = {};
  for (const k of KEEP) if (e[k] !== undefined) out[k] = e[k];
  if (e.hu && e.fh) out.h = e.fh;
  if (out.hs && !out.h) delete out.hs;
  return out as unknown as EarningsEvent;
}

/** What's wrong with the file, for the unit test (empty = fine). */
export function validateSettledDays(file: SettledDaysFile): string[] {
  const errs: string[] = [];
  if (!file || typeof file.days !== "object") return ["days missing"];
  for (const [day, rows] of Object.entries(file.days)) {
    if (!ISO.test(day)) { errs.push(`${day}: not a date`); continue; }
    const wd = new Date(day + "T12:00:00Z").getUTCDay();
    if (wd === 0 || wd === 6) errs.push(`${day}: a weekend`);
    if (!Array.isArray(rows)) { errs.push(`${day}: rows not a list`); continue; }
    // 0133: an empty finished trading day is never a fact without a second read; only a market holiday is empty.
    if (!rows.length && isTradingDay(day)) errs.push(`${day}: no rows on a trading day`);
    const seen = new Set<string>();
    for (const r of rows) {
      if (r.d !== day) errs.push(`${day} ${r.s}: dated ${r.d}`);
      if (!r.s || typeof r.s !== "string") errs.push(`${day}: a row without a symbol`);
      if (seen.has(r.s)) errs.push(`${day} ${r.s}: listed twice`);
      seen.add(r.s);
      if (!SESSIONS.has(r.h)) errs.push(`${day} ${r.s}: session ${r.h}`);
      if (r.hs && !r.h) errs.push(`${day} ${r.s}: hs without a session`);
      for (const k of Object.keys(r)) if (!(KEEP as readonly string[]).includes(k)) errs.push(`${day} ${r.s}: field ${k} isn't a day-cache field`);
    }
  }
  return errs;
}
