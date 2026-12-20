// 0206: the sheet's reaction history took its past report dates only from Nasdaq's `earnings-surprise` table, so when
// that one upstream failed (16 of 18 big sheets on 2026-12-20) every sheet lost its moves ("TYPICAL MOVE —"). The dates
// don't need Nasdaq: the company's own filings and our committed days already hold them. This file dates a feed quarter
// (Finnhub's `stock/earnings` row, which has a quarter-end but no report day) by order (dateQuarters, bounce 1) from:
//   1. what we settled ourselves: `data/settled-sessions.json` (the company's results 8-K), the committed calendar days
//      (`data/settled-days.json`, rows with figures in) and the calendar's last row with an actual;
//   2. `data/report-dates.json`: the last results 8-Ks (item 2.02) per universe symbol, from EDGAR, written offline by
//      `npm run settle:habits` (EDGAR is never a runtime host).
// An EDGAR date never overrides a tier-1 date for the same quarter: it's only read when tier 1 has nothing there.
import type { SettledDaysFile } from "./settledDays";
import type { SettledSessions } from "./settledSessions";

/** One results 8-K: [New York day, accession number, minutes past New York midnight of its acceptance]. */
export type FiledReport = [string, string, number];
export interface ReportDatesFile {
  _readme?: string;
  /** The day the script last ran (New York). */
  asOf?: string;
  dates: Record<string, FiledReport[]>;
}

export interface PastDate {
  date: string;
  /** "settled": our own settled data (filing, committed day, calendar row); "edgar": data/report-dates.json. */
  from: "settled" | "edgar";
  /** The 0127 rule's first half: a results 8-K accepted before 9:30 a.m. ET on its day settles "before the open". */
  bmo?: true;
}

/** Two sources' days within this many days of each other are the same report (a feed's day after the filing's). */
const SAME_REPORT_DAYS = 3;
/** An EDGAR day this close to one of ours is that report (a disagreement: ours wins, 0206) or a side filing near it
 *  (Tesla's deliveries 8-K 19 days before its results); a report a quarter apart is 60+ days off, and counts. */
const SAME_REPORT_ACROSS_DAYS = 30;

const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

interface Sources {
  settled: SettledSessions;
  days: SettledDaysFile | null | undefined;
  filed: ReportDatesFile | null | undefined;
  /** Calendar rows already known to be reports (a past date with an actual), e.g. the sheet's last row. */
  extra?: string[];
}

/** Our own report days for `sym` before `today`, newest first: filings first, then committed days with figures, then `extra`. */
export function settledReportDays(sym: string, src: Sources, today: string): string[] {
  const out: string[] = [];
  const add = (d: unknown) => { if (typeof d === "string" && ISO.test(d) && d < today && !out.some((x) => Math.abs(dayNum(x) - dayNum(d)) <= SAME_REPORT_DAYS)) out.push(d); };
  for (const e of src.settled[sym] ?? []) add(e.date);
  for (const [day, rows] of Object.entries(src.days?.days ?? {})) {
    if (rows?.some((r) => r.s === sym && (r.eA != null || r.rA != null))) add(day);
  }
  for (const d of src.extra ?? []) add(d);
  return out.sort((a, b) => b.localeCompare(a));
}

/** Feed quarter-ends one quarter apart (the feed skipping a quarter breaks an order join). */
const FEED_STEP = { min: 75, max: 105 } as const;
/** Report days one quarter apart. Any two known days closer than `REPORT_STEP.min` (Tesla's deliveries 8-K 19 days
 *  before its results, a second 2.02 a week after Nike's) leave both ambiguous: the chain stops before them. */
export const REPORT_STEP = { min: 56, max: 120 } as const;
/** Without the calendar's last report as an anchor, the newest known day must sit after the newest feed quarter-end by
 *  this many days. The lower bound covers an offset fiscal year the feed labels with a later quarter-end (NVDA's Nov
 *  report of an Oct quarter, labelled a quarter later); a feed one report behind is ~110+ days off, outside it. */
export const ANCHOR_WINDOW = { min: -60, max: 90 } as const;
/** A newest known day this recent may not be in the feed yet: without an anchor, nothing is dated. */
const FEED_LAG_DAYS = 7;
/** A newest known day older than this means a report is missing from what we know (META's Oct 2026 8-K isn't in
 *  data/report-dates.json): pairing the feed's newest quarter with the report before it would shift every row. */
const NEWEST_DAY_MAX_AGE = 100;

export interface FeedQuarter { period?: unknown; quarter?: unknown; year?: unknown; actual?: unknown }
/** The calendar's last past row with an actual in, when there is one (it dates its own report). */
export interface CalendarAnchor { date: string; quarter?: unknown; year?: unknown; epsActual?: unknown }

interface KnownDay { date: string; from: "settled" | "edgar"; bmo?: true }

/** Every known report day for `sym` before `today`, newest first: ours, then EDGAR's not within
 *  SAME_REPORT_ACROSS_DAYS of one of ours (that's the same report or a side filing: ours wins, 0206). */
export function knownReportDays(sym: string, src: Sources, today: string): KnownDay[] {
  const own = settledReportDays(sym, src, today);
  const filedAll = (src.filed?.dates?.[sym] ?? []).filter((x): x is FiledReport => Array.isArray(x) && typeof x[0] === "string" && ISO.test(x[0]) && typeof x[2] === "number" && x[0] < today);
  const pre = (f: FiledReport | undefined) => (f && f[2] < 9 * 60 + 30 ? { bmo: true as const } : {});
  const out: KnownDay[] = own.map((d) => ({ date: d, from: "settled" as const, ...pre(filedAll.find((x) => x[0] === d)) }));
  for (const f of filedAll) {
    if (own.some((d) => Math.abs(dayNum(d) - dayNum(f[0])) <= SAME_REPORT_ACROSS_DAYS)) continue;
    if (out.some((k) => k.date === f[0])) continue;
    out.push({ date: f[0], from: "edgar", ...pre(f) });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const sameReport = (a: CalendarAnchor, f: FeedQuarter) => {
  if (a.quarter != null && a.quarter === f.quarter && a.year === f.year) return true;
  const x = num(a.epsActual), y = num(f.actual);
  return x != null && y != null && Math.abs(x - y) < 0.006;
};

/**
 * 0206 bounce 1: the report day of each feed quarter (`rows`, newest first, as Finnhub's `stock/earnings` lists them),
 * aligned by ORDER, never by the feed's `period` (an offset fiscal year's `period` sits a quarter late: a window match
 * paired NVDA's every quarter with the next one's report). The newest feed quarter is the calendar's last report when
 * that row is the same quarter (`anchor`); with no anchor, it's the newest known day when that day sits just after the
 * feed's newest quarter-end. Each older quarter takes the next older known day. The chain stops (that row and every
 * older one undated) as soon as the feed skips a quarter, two known days aren't about a quarter apart, or the days run
 * out: a shifted history would pair every EPS figure with another quarter's move, so an unknown reads "—".
 */
export function dateQuarters(sym: string, rows: FeedQuarter[], src: Sources, today: string, anchor?: CalendarAnchor | null): (PastDate | null)[] {
  const out: (PastDate | null)[] = rows.map(() => null);
  if (!rows.length) return out;
  const days = knownReportDays(sym, src, today);
  let k: number;
  if (anchor) {
    // The calendar's last report is the feed's newest quarter, or the feed may be a report behind: nothing is dated.
    if (!sameReport(anchor, rows[0])) return out;
    k = days.findIndex((d) => Math.abs(dayNum(d.date) - dayNum(anchor.date)) <= SAME_REPORT_DAYS);
    if (k < 0) return out;
  } else {
    const p = typeof rows[0].period === "string" && ISO.test(rows[0].period.slice(0, 10)) ? rows[0].period.slice(0, 10) : null;
    if (!p || !days.length) return out;
    const gap = dayNum(days[0].date) - dayNum(p);
    if (gap < ANCHOR_WINDOW.min || gap > ANCHOR_WINDOW.max) return out;
    const age = dayNum(today) - dayNum(days[0].date);
    if (age <= FEED_LAG_DAYS || age > NEWEST_DAY_MAX_AGE) return out;
    k = 0;
  }
  // A day with a neighbour closer than a quarter is ambiguous (which of the two was the results?).
  const lone = (j: number) => (j === 0 || dayNum(days[j - 1].date) - dayNum(days[j].date) >= REPORT_STEP.min) && (j === days.length - 1 || dayNum(days[j].date) - dayNum(days[j + 1].date) >= REPORT_STEP.min);
  for (let i = 0; i < rows.length; i++) {
    const j = k + i;
    if (j >= days.length || !lone(j)) break;
    if (i > 0) {
      const step = dayNum(days[j - 1].date) - dayNum(days[j].date);
      if (step < REPORT_STEP.min || step > REPORT_STEP.max) break;
      const pa = String(rows[i - 1].period ?? "").slice(0, 10), pb = String(rows[i].period ?? "").slice(0, 10);
      if (!ISO.test(pa) || !ISO.test(pb)) break;
      const fstep = dayNum(pa) - dayNum(pb);
      if (fstep < FEED_STEP.min || fstep > FEED_STEP.max) break;
    }
    const d = days[j];
    out[i] = { date: d.date, from: d.from, ...(d.bmo ? { bmo: true as const } : {}) };
  }
  return out;
}

/** Gate for the committed file: problems as "SYM: message". */
export function validateReportDates(raw: unknown): string[] {
  const errs: string[] = [];
  const f = raw as ReportDatesFile;
  if (!f || typeof f !== "object" || !f.dates || typeof f.dates !== "object") return ["report-dates: no `dates` object"];
  for (const [sym, list] of Object.entries(f.dates)) {
    if (!Array.isArray(list)) { errs.push(`${sym}: not a list`); continue; }
    let prev = "9999-12-31";
    for (const x of list) {
      if (!Array.isArray(x) || x.length !== 3 || !ISO.test(String(x[0])) || !/^\d{10}-\d{2}-\d{6}$/.test(String(x[1])) || !Number.isInteger(x[2]) || x[2] < 0 || x[2] >= 1440) { errs.push(`${sym}: bad entry ${JSON.stringify(x)}`); continue; }
      if (x[0] >= prev) errs.push(`${sym}: ${x[0]} not newest first`);
      prev = x[0];
    }
  }
  return errs;
}
