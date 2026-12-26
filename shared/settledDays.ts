// 0148 bounce 1: a finished day past Finnhub's horizon (about a month) lived only in each cache machine's own copy
// (`cal:stale:v3`) or in a Nasdaq fill made on that machine, so which companies, sessions and actuals a past day showed
// depended on the colo that answered (ORD served Oct 28 with 98 Finnhub rows and their sessions, CMH 87 Nasdaq rows
// with none). A committed copy is the one store every colo reads the same: `data/settled-days.json` holds each settled
// day's rows exactly as the day cache keeps them, written by `scripts/settle-days.ts` while the feed still has the
// day, and the calendar serves a day from it before any per-colo copy or upstream call. Corrections to a settled
// figure still go through `data/settled-figures.json` (applied after, on every surface).
import { isTradingDay } from "./feedHorizon";
import { actualCurrency } from "./currency";
import type { EarningsEvent, Session } from "./types";

export interface SettledDaysFile {
  _readme?: string;
  /** Day → its rows, as the day cache (`cal:v3`) holds them. */
  days: Record<string, EarningsEvent[]>;
}

/** 0154: a day is served from the committed copy once it is this old (it was 14, and for two weeks every colo served
 *  last week its own way: ATL 43 rows, DUB 46, other estimates, so the month headline flipped between loads). Four
 *  days is the worker's own horizon for Nasdaq's late batches of actuals (`nasdaqDay` keeps a day partial until then). Younger days still come from the feed. */
export const SETTLED_MIN_AGE_DAYS = 4;
/** 0154: until a day is this old the producer re-settles it from production's live copies (`settle=fresh`), so a late
 *  actual still lands; after that a settled day is left alone (a correction goes in `data/settled-figures.json`). */
export const SETTLED_FINAL_AGE_DAYS = 14;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const minus = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };

/** The committed rows for `day`, when it's old enough to be settled and the file has it (an empty list is a market
 *  holiday: the validator refuses one on a trading day). */
export function settledDayRows(file: SettledDaysFile | null | undefined, day: string, today: string): EarningsEvent[] | null {
  if (!file?.days || day > minus(today, SETTLED_MIN_AGE_DAYS)) return null;
  const rows = file.days[day];
  return Array.isArray(rows) ? rows : null;
}

/** A live date override (the company's own date) within this many days of a settled day may pull its feed row across
 *  days (0085), so such a row is looked for in the colo's own copy too (`settledPulls`). */
export const OVERRIDE_NEAR_DAYS = 7;
const gapDays = (a: string, b: string) => Math.abs(Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86400000;

/**
 * 0154 (was the review rule of 0148 bounce 1, which kept every day within a week of a live company date off the file:
 * in December that was every recent day). The file holds rows where they were served, so a feed row an override moved
 * off this day isn't in it. When the company's day isn't served from the file itself, its read still needs that feed
 * row (or the company-dated row is rebuilt bare, 0085), so those symbols are taken from this colo's own copy of the
 * day. The served day doesn't change: the override moves them off it again. Symbol → the company's date.
 */
export function settledPulls(file: SettledDaysFile | null | undefined, day: string, today: string, live: Record<string, string>): string[] {
  const rows = settledDayRows(file, day, today);
  if (!rows) return [];
  const have = new Set(rows.map((e) => e.s));
  return Object.entries(live)
    .filter(([s, d]) => !have.has(s) && gapDays(d, day) <= OVERRIDE_NEAR_DAYS && !settledDayRows(file, d, today))
    .map(([s]) => s)
    .sort();
}

/** 0154: which of two copies of one company's row on one day is kept: a feed row over a Nasdaq fill, the pre-report
 *  snapshot as the bar (`pr: "s"`) wherever any copy has one, then figures, a session, estimates; last, the copy's
 *  text, so the answer never depends on which colo was read first. */
const rowScore = (e: EarningsEvent): number[] => [e.ns ? 0 : 1, e.pr === "s" ? 1 : 0, e.eA != null ? 1 : 0, e.rA != null ? 1 : 0, e.h ? 1 : 0, e.eE != null ? 1 : 0, e.rE != null ? 1 : 0];
function better(a: EarningsEvent, b: EarningsEvent): boolean {
  const x = rowScore(a), y = rowScore(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return JSON.stringify(a) < JSON.stringify(b);
}

/**
 * 0154: several reads of the same days (different colos) → one copy per day, whatever the order of the reads. Every
 * company any read lists is kept (a colo missing WDH, CSIQ and LX doesn't drop them). A company placed on different
 * days by different reads (the past check moved it on one) goes where most reads put it; a tie goes to the read that
 * moved it (`fd`), then the earlier day. `prior` (the file's copy, on a re-settle) only fills fields. Rows are cut back to day-cache fields (`dayCacheRow`) and sorted by symbol.
 */
export function mergeDayCopies(reads: EarningsEvent[][], days: readonly string[], prior: Record<string, EarningsEvent[]> = {}): Record<string, EarningsEvent[]> {
  const want = new Set(days);
  // symbol → day → { reads placing it there, best row, every copy, moved by the past check in any of them }
  const seen = new Map<string, Map<string, { n: number; row: EarningsEvent; all: EarningsEvent[]; fd: boolean }>>();
  for (const read of reads) {
    const once = new Set<string>();
    for (const raw of read) {
      const e = dayCacheRow(raw as EarningsEvent & Record<string, unknown>);
      if (!e || !want.has(e.d)) continue;
      const k = `${e.s}|${e.d}`;
      const at = seen.get(e.s) ?? seen.set(e.s, new Map()).get(e.s)!;
      const cur = at.get(e.d);
      const fd = !!(raw as unknown as Record<string, unknown>).fd;
      if (!cur) at.set(e.d, { n: 1, row: e, all: [e], fd });
      else {
        if (!once.has(k)) cur.n++;
        if (better(e, cur.row)) cur.row = e;
        cur.all.push(e);
        cur.fd ||= fd;
      }
      once.add(k);
    }
  }
  // Review: the bar comes from the best copy, but a figure or session any copy has is never lost to it (a colo that
  // snapshotted the bar before the print has no actual; another colo has it). The previous settled copy of the same
  // company on the same day fills fields too, but never adds a company the reads no longer list.
  for (const [s, at] of seen) for (const [d, p] of at) {
    const fill = [...p.all.filter((e) => e !== p.row).sort((a, b) => (better(a, b) ? -1 : 1)), ...(prior[d] ?? []).filter((e) => e.s === s)];
    const r = { ...p.row } as unknown as Record<string, unknown>;
    for (const f of fill as unknown as Record<string, unknown>[]) {
      for (const k of ["eA", "rA"]) if (r[k] == null && f[k] != null) r[k] = f[k];
      if (!r.h && f.h) { r.h = f.h; if (f.hs) r.hs = f.hs; }
    }
    p.row = r as unknown as EarningsEvent;
  }
  const out: Record<string, EarningsEvent[]> = Object.fromEntries(days.map((d) => [d, []]));
  for (const at of seen.values()) {
    const [, pick] = [...at.entries()].sort(([da, a], [db, b]) => b.n - a.n || Number(b.fd) - Number(a.fd) || (da < db ? -1 : 1))[0];
    out[pick.row.d].push(pick.row);
  }
  for (const d of days) out[d].sort((a, b) => (a.s < b.s ? -1 : 1));
  return out;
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

/**
 * 0227: the committed figures for `sym`'s report on `day`, when its settled row is a dollar pair with the pre-report
 * snapshot as the bar (`pr: "s"`) and an actual in: the pair the calendar serves for that report. The sheet's history
 * row takes it when a feed's actual differs by more than a cent (LEN's Dec 16 row read Nasdaq's $0.75 beside the
 * calendar's and the 8-K's $0.79, which also pushed the pair past the 2× off-basis cutoff). Rows the calendar marks off
 * basis (`ob`), Nasdaq fills (`ns`), other currencies (`ec`, `ac`) and REIT pairs (`nE`) are left to the existing rules.
 */
export function settledDayPair(file: SettledDaysFile | null | undefined, sym: string, day: string, today: string): { eE: number; eA: number } | null {
  // Review: Nasdaq may date a report a day off the settled row (0120's URBN), so the next nearest day is read too.
  if (!ISO.test(day)) return null; // Nasdaq's "N/A" report date (0138)
  const row = [0, -1, 1].map((n) => settledDayRows(file, minus(day, n), today)?.find((e) => e.s === sym)).find(Boolean);
  if (!row || row.pr !== "s" || row.ob || row.ns || row.ec !== undefined || row.ac !== undefined || row.nE !== undefined) return null;
  if (typeof row.eA !== "number" || !Number.isFinite(row.eA) || typeof row.eE !== "number" || !Number.isFinite(row.eE)) return null;
  // Review: `ac` isn't kept in the file (the calendar tags it when serving), so a home-currency actual beside a dollar
  // bar (VinFast's dong −12064.65 against −$0.3569) is caught here, as the calendar's `tagActualCurrency` does.
  if (actualCurrency(sym, row, "USD") !== undefined) return null;
  return { eE: row.eE, eA: row.eA };
}

/**
 * 0229: committed days that still hold Nasdaq's off-basis pair (`pr: "n"` with `ob`) for a report no entry in
 * `data/settled-figures.json` settles. 0138 carried Nasdaq's pair onto Credo's Dec 1 row ($0.86 against $1.03, figures
 * the release never prints, no revenue); the sheet moved to the feed's pair ($1.36 against $1.3129, the 8-K's figure),
 * the calendar didn't, so one report told two stories. Such a row must be settled from the release. `hasFigure` says
 * whether the figures file settles `sym` on `day`. Returns "SYM day" for each one.
 */
export function unsettledOffBasisDays(file: SettledDaysFile, hasFigure: (sym: string, day: string) => boolean): string[] {
  const out: string[] = [];
  for (const [day, rows] of Object.entries(file.days ?? {})) for (const r of rows) if (r.pr === "n" && r.ob && !hasFigure(r.s, day)) out.push(`${r.s} ${day}`);
  return out.sort();
}

/**
 * 0229: the calendar's settled actual against the sheet's history actual for the same report, more than a cent apart
 * (0227's sweep, read both ways). A row tagged with another currency (`ac`, VinFast's dong) is a known difference, not a
 * disagreement. Returns "SYM day: calendar X · sheet Y" for each one.
 */
export function calendarSheetGaps(rows: readonly Pick<EarningsEvent, "s" | "d" | "eA" | "ac">[], sheet: readonly { s: string; date: string; epsA: number | null }[]): string[] {
  const out: string[] = [];
  for (const r of rows) {
    if (typeof r.eA !== "number" || r.ac !== undefined) continue;
    const h = sheet.find((x) => x.s === r.s && x.date === r.d);
    if (!h || typeof h.epsA !== "number") continue;
    if (Math.abs(r.eA - h.epsA) > 0.01 + 1e-9) out.push(`${r.s} ${r.d}: calendar ${r.eA} · sheet ${h.epsA}`);
  }
  return out;
}
