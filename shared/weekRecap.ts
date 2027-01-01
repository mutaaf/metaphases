// 0020: "My week in earnings", the weekly recap story card (Fri/Sat/Sun on Today, shared as a 9:16 image). Pure, so the
// page and the worker's `/og/story/recap.png` pick the same reports and judge them by the same rule as the calendar's
// chip (`reportResult` + `resultChip`). Only reports with a published actual count: nothing is projected or invented.
import type { EarningsEvent } from "./types";
import { epsVerdict, reportResult } from "./compare";
import { resultChip } from "./reported";

/** Judged (beat/miss/mixed/inline) or why not, in the calendar chip's words: "pending" = Nasdaq's matching figure isn't
 *  out yet ("Not graded yet"), "fx" = actual and estimate in different currencies, "basis" = not counted the way the
 *  estimate is, "noest" = no estimate to compare. */
export type RecapTone = "beat" | "miss" | "mixed" | "inline" | "pending" | "fx" | "basis" | "noest";
export const JUDGED: readonly RecapTone[] = ["beat", "miss", "mixed", "inline"];
export interface RecapRow { s: string; tone: RecapTone }
export interface WeekRecap { /** Her own companies (true) or, when none of hers reported, the week's biggest. */ mine: boolean; rows: RecapRow[]; /** She has companies, and none of them reported this week. */ noneOfHers?: true }

/** Most companies a card lists (fits 1080×1920). */
export const RECAP_MAX = 12;
/** How many of the week's biggest reports the fallback card names. */
export const RECAP_BIG = 6;

const dn = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const plus = (d: string, n: number) => new Date(dn(d) + n * 86_400_000).toISOString().slice(0, 10);
const weekday = (d: string) => new Date(dn(d)).getUTCDay();

/** The recap shows from Friday through Sunday (New York's date). */
export const isRecapDay = (today: string) => [5, 6, 0].includes(weekday(today));

/** The trading week being recapped: Monday through today (Friday at the latest). Sunday recaps the week just ended. */
export function recapWeek(today: string): { from: string; to: string } {
  const wd = weekday(today);
  const from = plus(today, -(wd === 0 ? 6 : wd - 1));
  const fri = plus(from, 4);
  return { from, to: today < fri ? today : fri };
}

/** One row per company that published its results this week (the latest, if the feed carries twins). */
export function reportedThisWeek(events: EarningsEvent[], today: string): EarningsEvent[] {
  const { from, to } = recapWeek(today);
  const by = new Map<string, EarningsEvent>();
  for (const e of events) {
    if (e.d < from || e.d > to || e.eA == null || !Number.isFinite(e.eA) || e.od || e.c || e.pf) continue;
    const had = by.get(e.s);
    if (!had || e.d > had.d) by.set(e.s, e);
  }
  return [...by.values()];
}

/** 0020 attempt 2: what the worker keeps of a week `/api/calendar` served, for `/og/story/recap.png` to read with one
 *  cache read (attempt 1 re-ran the whole calendar inside the image route and spent the invocation's subrequests: 502).
 *  Only a read of exactly this recap week, with no failed, loading or unchecked day (the page shows no recap then either), and only
 *  its reported rows. Null: keep nothing. */
export function recapSnapshot(cal: { events?: unknown; warnings?: unknown[]; loadingDays?: unknown[]; uncheckedDays?: unknown[] }, from: string | null, to: string | null, today: string): EarningsEvent[] | null {
  if (!isRecapDay(today)) return null;
  const w = recapWeek(today);
  if (from !== w.from || to !== w.to) return null;
  if (!Array.isArray(cal.events) || cal.warnings?.length || cal.loadingDays?.length || cal.uncheckedDays?.length) return null;
  return reportedThisWeek(cal.events as EarningsEvent[], today);
}

/** The calendar chip's tone for a reported row: the same `reportResult` and half-percent "in line" rule. */
export function rowTone(e: EarningsEvent, reit: boolean, cur: string | null | undefined): RecapTone {
  const r = reportResult(e, reit, cur);
  const j = epsVerdict({ ...e, reit });
  if (!r) return j.fx ? "fx" : j.pending ? "pending" : j.v === "not-comparable" ? "basis" : e.eE == null ? "noest" : "pending";
  return resultChip(r, j.pct, j.act ?? e.eA, j.est).tone;
}

export interface RecapInfo { reit: (s: string) => boolean; cur: (e: EarningsEvent) => string | null | undefined; mcap: (s: string) => number }

/** The card's rows: `symbols` (her companies, in her order) that reported this week, judged. */
export function recapRows(events: EarningsEvent[], symbols: string[], today: string, info: Pick<RecapInfo, "reit" | "cur">): RecapRow[] {
  const by = new Map(reportedThisWeek(events, today).map((e) => [e.s, e]));
  const out: RecapRow[] = [];
  for (const s of symbols) {
    const e = by.get(s);
    if (!e || out.some((r) => r.s === s)) continue;
    out.push({ s, tone: rowTone(e, info.reit(s), info.cur(e)) });
    if (out.length >= RECAP_MAX) break;
  }
  return out;
}

/** The week's biggest tracked reports by market cap: the card when none of her companies reported. */
export function biggestReported(events: EarningsEvent[], today: string, mcap: (s: string) => number): string[] {
  return reportedThisWeek(events, today).filter((e) => e.t).sort((a, b) => mcap(b.s) - mcap(a.s) || a.s.localeCompare(b.s)).slice(0, RECAP_BIG).map((e) => e.s);
}

/** Her recap if any of `mine` (ranked) reported this week, else the week's biggest reports. Empty rows: a quiet week. */
export function weekRecap(events: EarningsEvent[], mine: string[], today: string, info: RecapInfo): WeekRecap {
  const rows = recapRows(events, mine, today, info);
  if (rows.length) return { mine: true, rows };
  return { mine: false, rows: recapRows(events, biggestReported(events, today, info.mcap), today, info), ...(mine.length ? { noneOfHers: true as const } : {}) };
}

/** `?s=` of the share image: tickers only, at most RECAP_MAX, no repeats. Anything else is dropped. */
export function parseRecapSymbols(q: string | null | undefined): string[] {
  const out: string[] = [];
  for (const raw of (q ?? "").split(",")) {
    const s = raw.trim().toUpperCase();
    if (/^[A-Z][A-Z.\-]{0,9}$/.test(s) && !out.includes(s)) out.push(s);
    if (out.length >= RECAP_MAX) break;
  }
  return out;
}

export const TONE_WORD: Record<RecapTone, string> = { beat: "Beat", miss: "Missed", mixed: "Mixed", inline: "In line", pending: "Not graded yet", fx: "Other currency", basis: "Basis differs", noest: "No estimate" };

const TONE_NOTE: [RecapTone[], string][] = [
  [["beat", "miss"], "Beat or missed: earnings a share against Wall Street's estimate, and sales too where they can be compared."],
  [["mixed"], "Mixed: earnings and sales landed on different sides of their estimates."],
  [["inline"], "In line: within half a percent of the estimate."],
  [["pending"], "Not graded yet: the matching figure isn't out yet."],
  [["basis"], "Basis differs: the figure isn't counted the way the estimate is."],
  [["fx"], "Other currency: the actual and the estimate are in different currencies."],
  [["noest"], "No estimate: Wall Street had no figure to compare."],
];
/** What each result on the card means, only for the results it shows. */
export const recapNote = (rows: RecapRow[]): string => TONE_NOTE.filter(([ts]) => rows.some((r) => ts.includes(r.tone))).map(([, w]) => w).join(" ");

/** "3 reported · 2 beat · 1 missed": counts only, every tone that occurs, in a fixed order. */
export function recapLine(rows: RecapRow[]): string {
  if (!rows.length) return "No reports this week";
  const n = (t: RecapTone) => rows.filter((r) => r.tone === t).length;
  const parts = [`${rows.length} reported`];
  for (const [t, w] of [["beat", "beat"], ["miss", "missed"], ["mixed", "mixed"], ["inline", "in line"]] as const) if (n(t)) parts.push(`${n(t)} ${w}`);
  const open = rows.filter((r) => !JUDGED.includes(r.tone)).length;
  if (open) parts.push(`${open} not judged`);
  return parts.join(" · ");
}
