// 0206: the sheet's reaction history took its past report dates only from Nasdaq's `earnings-surprise` table, so when
// that one upstream failed (16 of 18 big sheets on 2026-12-20) every sheet lost its moves ("TYPICAL MOVE —"). The dates
// don't need Nasdaq: the company's own filings and our committed days already hold them. This file dates a feed quarter
// (Finnhub's `stock/earnings` row, which has a quarter-end but no report day) from, in order:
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

/** A report comes out after its quarter ends and before the next one does: report day − quarter-end, in days. The
 *  lower bound leaves room for an offset fiscal year the feed rounds to a calendar quarter-end (FedEx's Aug 31 quarter,
 *  reported Sep 18, as "Sep 30"); the upper one keeps the next quarter's early 2.02 filing (Tesla's deliveries 8-K two days after a quarter, +93 from the one before) out. A report one quarter off falls outside it. */
export const PERIOD_TO_REPORT = { min: -25, max: 90 } as const;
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

const inWindow = (period: string, day: string) => {
  const gap = dayNum(day) - dayNum(period);
  return gap >= PERIOD_TO_REPORT.min && gap <= PERIOD_TO_REPORT.max;
};

/**
 * The report day of the quarter that ended `period` (YYYY-MM-DD), or null when no source dates it or two candidates
 * leave it ambiguous (Tesla's deliveries 8-K a few days after the quarter, its results weeks later): an unknown day
 * reads "—", never a guess.
 */
export function dateForQuarter(sym: string, period: unknown, src: Sources, today: string): PastDate | null {
  if (typeof period !== "string" || !ISO.test(period.slice(0, 10))) return null;
  const p = period.slice(0, 10);
  const own = settledReportDays(sym, src, today).filter((d) => inWindow(p, d));
  const filedAll = (src.filed?.dates?.[sym] ?? []).filter((x): x is FiledReport => Array.isArray(x) && typeof x[0] === "string" && typeof x[2] === "number" && x[0] < today);
  // Review: both tiers are counted together, so our one day never hides a second report EDGAR sees in the window (an
  // offset quarter-end, a late reporter): EDGAR days within SAME_REPORT_ACROSS_DAYS of ours are that report, ours wins.
  const filed = filedAll.filter((x) => inWindow(p, x[0]) && !own.some((d) => Math.abs(dayNum(d) - dayNum(x[0])) <= SAME_REPORT_ACROSS_DAYS));
  if (own.length + filed.length !== 1) return null;
  if (own.length) {
    const f = filedAll.find((x) => x[0] === own[0]);
    return { date: own[0], from: "settled", ...(f && f[2] < 9 * 60 + 30 ? { bmo: true as const } : {}) };
  }
  return { date: filed[0][0], from: "edgar", ...(filed[0][2] < 9 * 60 + 30 ? { bmo: true as const } : {}) };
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
