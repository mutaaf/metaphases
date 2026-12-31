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
import { cmp } from "./clock";

/**
 * One results 8-K: [New York day, accession number, minutes past New York midnight of its acceptance]. 0210: an 8-K
 * accepted after 5:30 p.m. ET whose release is dated the next business morning, with a call before 9:30 a.m. ET (PepsiCo,
 * Danaher, Centene), is [EDGAR's filing date, accession, acceptance minute (the evening before), "bmo"]: the stored
 * day and session win over the minute.
 */
export type FiledReport = [string, string, number] | [string, string, number, "bmo" | "eve"];

/**
 * The session one stored results 8-K settles (the 0127 rule on its acceptance minute): before 9:30 a.m. ET "bmo", at or
 * after 4:00 p.m. "after the close", else nothing. 0210's "bmo" tag wins over the minute. 0239's "eve" tag (a release
 * dated the evening before an 8-K filed the next morning: TER, UHS, NXPI, BKR, WS; the stored day is the release's own)
 * settles nothing: the minute is the next day's.
 */
export function filedSession(f: FiledReport | undefined): "bmo" | "amc" | undefined {
  if (!f || f[3] === "eve") return undefined;
  return f[3] === "bmo" || f[2] < 9 * 60 + 30 ? "bmo" : f[2] >= 16 * 60 ? "amc" : undefined;
}
export interface ReportDatesFile {
  _readme?: string;
  /** The day the script last swept the whole universe (New York). 0225: a partial run never moves it. */
  asOf?: string;
  /** 0225: the day of the last partial run (`--only`, `--limit`), when it came after the last full one. */
  partialAsOf?: string;
  dates: Record<string, FiledReport[]>;
}

export interface PastDate {
  date: string;
  /** "settled": our own settled data (filing, committed day, calendar row); "edgar": data/report-dates.json. */
  from: "settled" | "edgar";
  /** The 0127 rule: a results 8-K accepted before 9:30 a.m. ET settles "before the open", at or after 4:00 p.m. "after the
   *  close"; one in market hours settles nothing. */
  session?: "bmo" | "amc";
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
  /** 0211 review: the company's report session as the sheet reads it (the feed's next `hour`, else its settled habit).
   *  Side filings are only dropped when the results days they sit beside are in this session. */
  habit?: "bmo" | "amc" | "dmh" | "";
}

/** Our own report days for `sym` before `today`, newest first: filings first, then committed days with figures, then `extra`. */
export function settledReportDays(sym: string, src: Sources, today: string): string[] {
  const out: string[] = [];
  const add = (d: unknown) => { if (typeof d === "string" && ISO.test(d) && d < today && !out.some((x) => Math.abs(dayNum(x) - dayNum(d)) <= SAME_REPORT_DAYS)) out.push(d); };
  for (const e of src.settled[sym] ?? []) add(e.date);
  for (const day of figureDays(src.days)[sym] ?? []) add(day);
  for (const d of src.extra ?? []) add(d);
  return out.sort((a, b) => cmp(b, a));
}

/** 0246: per committed days file, each symbol's days with figures, in the file's order. Built once per isolate (the file
 *  is module data), so a sheet reads its own few days instead of scanning every settled day's rows on every call. */
const FIGURE_DAYS = new WeakMap<object, Record<string, string[]>>();
function figureDays(file: SettledDaysFile | null | undefined): Record<string, string[]> {
  const days = file?.days;
  if (!days) return {};
  let idx = FIGURE_DAYS.get(days);
  if (!idx) {
    idx = Object.create(null) as Record<string, string[]>;
    for (const [day, rows] of Object.entries(days)) {
      for (const r of rows ?? []) {
        if (!r || (r.eA == null && r.rA == null)) continue;
        const list = (idx[r.s] ??= []);
        if (list[list.length - 1] !== day) list.push(day);
      }
    }
    FIGURE_DAYS.set(days, idx);
  }
  return idx;
}

/** Feed quarter-ends one quarter apart (the feed skipping a quarter breaks an order join). */
const FEED_STEP = { min: 75, max: 105 } as const;
/** Report days one quarter apart. Any two known days closer than `REPORT_STEP.min` (Tesla's deliveries 8-K 19 days
 *  before its results, a second 2.02 a week after Nike's) leave both ambiguous: the chain stops before them. */
export const REPORT_STEP = { min: 56, max: 120 } as const;
/** 0210 bounce 1: the step INTO a fiscal fourth-quarter report may be longer. The year-end audit and 10-K push it out, and
 *  PepsiCo's 16-week fourth quarter puts its Q3 → Q4 gap at 117–125 days (Oct 8 → Feb 10). A missing report between two
 *  known days is still 150+ days, so the alignment check (0206 bounce 1, NVDA) holds. Review: kept tight (not 135) so a
 *  late Q2 (an NT 10-Q, mid-September) followed by a missing Q3 and a late-January Q4 (often 129+ days) still stops. */
export const REPORT_STEP_INTO_Q4_MAX = 128;
const stepMax = (laterQuarter: unknown) => (laterQuarter === 4 ? REPORT_STEP_INTO_Q4_MAX : REPORT_STEP.max);
export interface FeedQuarter { period?: unknown; quarter?: unknown; year?: unknown; actual?: unknown }
/** The calendar's last past row with an actual in, when there is one (it dates its own report). */
export interface CalendarAnchor { date: string; quarter?: unknown; year?: unknown; epsActual?: unknown }
/** The calendar's next report (quarter and year as the same feed labels them). */
export interface NextReport { date: string; quarter?: unknown; year?: unknown; /** 0218: a report that's out, with its actual. */ epsActual?: unknown }

type KnownDay = PastDate;

/** Every known report day for `sym` before `today`, newest first: ours, then EDGAR's not within
 *  SAME_REPORT_ACROSS_DAYS of one of ours (that's the same report or a side filing: ours wins, 0206). */
export function knownReportDays(sym: string, src: Sources, today: string): KnownDay[] {
  const own = settledReportDays(sym, src, today);
  const filedAll = (src.filed?.dates?.[sym] ?? []).filter((x): x is FiledReport => Array.isArray(x) && typeof x[0] === "string" && ISO.test(x[0]) && typeof x[2] === "number" && x[0] < today);
  const pre = (f: FiledReport | undefined) => { const session = filedSession(f); return session ? { session } : {}; };
  // 0210: a day our settled file holds takes the session that filing settled (the evening-before route, Citi's release).
  const ownHour = (d: string) => src.settled[sym]?.find((e) => e.date === d)?.hour;
  const out: KnownDay[] = own.map((d) => { const h = ownHour(d); return { date: d, from: "settled" as const, ...(h ? { session: h } : pre(filedAll.find((x) => x[0] === d))) }; });
  for (const f of filedAll) {
    if (own.some((d) => Math.abs(dayNum(d) - dayNum(f[0])) <= SAME_REPORT_ACROSS_DAYS)) continue;
    if (out.some((k) => k.date === f[0])) continue;
    out.push({ date: f[0], from: "edgar", ...pre(f) });
  }
  return dropSideFilings(out.sort((a, b) => cmp(b.date, a.date)), src.habit);
}

/** 0211: a side 2.02 (Tesla's deliveries, AbbVie's IPR&D charges) sits at least this long before the results it precedes.
 *  Nike's one preliminary 8-K a week before its results (0206) is closer, and stays ambiguous. */
export const SIDE_FILING_LEAD_MIN = 14;
/** 0211: the pattern must repeat in at least this many quarters before it's read as one. */
const SIDE_PATTERN_MIN = 2;

/**
 * 0211: Tesla files a deliveries 8-K (item 2.02, about 9:00 a.m. ET) about three weeks before each results 8-K (after the
 * close), and AbbVie an evening IPR&D 8-K about 25 days before each morning results release. Both days of every pair are
 * closer than a quarter, so `dateQuarters` called each quarter ambiguous and dated none (ticket 0211). When the known
 * days (newest first) form clusters of at most two days, at least SIDE_PATTERN_MIN clusters are pairs, every pair is a
 * later day in the company's `habit` session and an earlier EDGAR-only day in the other (at least SIDE_FILING_LEAD_MIN
 * days before), and every lone day inside the run has the habit's session, the earlier day of each pair is the side
 * filing: dropped. A lone EDGAR day in the other session at either end of the run is a side filing whose pair is outside
 * the file (the next deliveries 8-K before its results are out; the oldest one kept): dropped too.
 * Anything else (no habit, a same-session pair, a pair whose later day isn't the habit's session, a three-day cluster,
 * one pair alone, as Nike's) is left as it is, and the chain still stops at the ambiguous quarter. Review: the habit
 * check keeps a company whose side filing comes AFTER its results from losing its real days. Never keyed on a symbol.
 */
export function dropSideFilings(days: KnownDay[], habit?: "bmo" | "amc" | "dmh" | ""): KnownDay[] {
  const clusters: KnownDay[][] = [];
  for (const d of days) {
    const c = clusters[clusters.length - 1];
    if (c && dayNum(c[c.length - 1].date) - dayNum(d.date) < REPORT_STEP.min) c.push(d);
    else clusters.push([d]);
  }
  if (clusters.some((c) => c.length > 2)) return days;
  const pairs = clusters.filter((c) => c.length === 2);
  if (pairs.length < SIDE_PATTERN_MIN) return days;
  // 0211 live check: a results day we settled ourselves outranks the feed's hour, which can be a projection's guess
  // (ABBV's projected Feb 2 row read "amc"; its Oct 30 report, in settled-days, was before the open).
  const s = days.find((d) => d.from === "settled" && d.session)?.session ?? habit;
  if (s !== "bmo" && s !== "amc") return days;
  const fits = pairs.every(([later, earlier]) => later.session === s && earlier.session != null && earlier.session !== s && earlier.from === "edgar" && dayNum(later.date) - dayNum(earlier.date) >= SIDE_FILING_LEAD_MIN);
  if (!fits) return days;
  const side = new Set(pairs.map((p) => p[1]));
  for (const [i, c] of clusters.entries()) {
    if (c.length !== 1 || c[0].session == null || c[0].session === s) continue;
    if ((i === 0 || i === clusters.length - 1) && c[0].from === "edgar") side.add(c[0]);
    else return days;
  }
  return days.filter((d) => !side.has(d));
}

/** Results 8-Ks `npm run settle:habits` keeps per company: four quarters plus room for one side filing. */
export const REPORT_DATE_FILINGS = 6;
/** 0211: with a side filing every quarter (Tesla, AbbVie), six filings reach only three quarters: keep up to this many. */
export const REPORT_DATE_FILINGS_MAX = 8;
/** 0211: how many of `days` (filing days, newest first) the dates file keeps: REPORT_DATE_FILINGS, or more (up to
 *  REPORT_DATE_FILINGS_MAX) until they span five filing clusters a quarter apart (four reports, plus the next quarter's
 *  side filing when it's already out: Tesla's January deliveries 8-K before its results). */
export function reportDatesToKeep(days: string[]): number {
  const reports = (n: number) => days.slice(0, n).reduce((k, d, i) => k + (i === 0 || dayNum(days[i - 1]) - dayNum(d) >= REPORT_STEP.min ? 1 : 0), 0);
  let n = Math.min(REPORT_DATE_FILINGS, days.length);
  while (n < Math.min(REPORT_DATE_FILINGS_MAX, days.length) && reports(n) < 5) n++;
  return n;
}

const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
/** True when `next` is the quarter right after feed row `f` (Q4 → Q1 of the next year). */
const followsOn = (next: NextReport, f: FeedQuarter) => {
  const q = num(f.quarter), y = num(f.year), nq = num(next.quarter), ny = num(next.year);
  if (q == null || y == null || nq == null || ny == null) return false;
  return q === 4 ? nq === 1 && ny === y + 1 : nq === q + 1 && ny === y;
};
/** 0230: the quarter number follows on but the year label is one off (KB Home: the feed calls its Aug 2026 quarter "Q3 2025"
 *  while the company's notice calls the Dec 22 report "Q4 2026"). Only with the anchor labelled by the company itself
 *  (`ownLabel`), and only the feed's own quarter-end can then say it's the quarter after (`OFFSET_YEAR_FOLLOWS`). */
const followsOnButYear = (next: NextReport, f: FeedQuarter) => {
  const q = num(f.quarter), y = num(f.year), nq = num(next.quarter), ny = num(next.year);
  if (q == null || y == null || nq == null || ny == null || followsOn(next, f)) return false;
  const ey = q === 4 ? y + 1 : y;
  return nq === (q === 4 ? 1 : q + 1) && ny - ey === 1; // review: only the company's year a year ahead (KB Home's case)
};
/** 0230: a feed quarter labelled a year off is the quarter before the report that's out only when its `period` is a real
 *  date that ended 1–95 days before the known day it takes (as filedAnchor's lag) and at least this long before the
 *  report that's out (a feed that already lists that report puts its quarter-end under 95 days before it). */
export const OFFSET_YEAR_FOLLOWS = { lag: { min: 1, max: 95 }, outAfter: 98 } as const;
const sameReport = (a: CalendarAnchor, f: FeedQuarter) => {
  // Review: two known quarters decide it; an equal EPS (flat quarter on quarter) never overrides them.
  // 0206: except that the calendar and `stock/earnings` can label an offset fiscal year a year apart (the calendar's
  // HD Nov 17 row is "Q3 2027"): the same quarter number a year apart is the same report only when the actual matches too.
  if (a.quarter != null && f.quarter != null) {
    if (a.quarter !== f.quarter) return false;
    if (a.year === f.year) return true;
    const ay = num(a.year), fy = num(f.year), x = num(a.epsActual), y = num(f.actual);
    return ay != null && fy != null && Math.abs(ay - fy) === 1 && x != null && y != null && Math.abs(x - y) < 0.006;
  }
  const x = num(a.epsActual), y = num(f.actual);
  return x != null && y != null && Math.abs(x - y) < 0.006;
};

/** 0230 bounce (production probe): for an offset fiscal year the feed may put `period` at the CALENDAR quarter-end after
 *  the fiscal one (KB Home's quarter to Aug 31 reads "2026-09-30", after its Sep 22 report). Such a period lands at most
 *  this many days after the report it belongs to (a fiscal month-end rounded up one month, less the weeks to report); a
 *  feed that already lists the report that's out under another label puts every period a quarter past its day (69+). */
export const CALENDARIZED_PERIOD_MAX_LEAD = 31;
/** True when the feed's newest `period` falls 0–CALENDARIZED_PERIOD_MAX_LEAD days after the known day the order join gives
 *  it (`days[k]`) and the next one at most that long after its own (`days[k + 1]`; review: before it is normal, a report
 *  later than the round-up, as a mid-January fourth quarter): calendarized quarter-ends, not a quarter reported before it
 *  ended. Review, residual risk: a feed already listing the report that's out under a drifted label puts both leads at
 *  91 + round-up − (days the previous reports came after their quarter-ends), so only a company late (60+ days) with two
 *  reports in a row, whose calendar row carries no matching actual, could still be misdated; a 10-Q's 45-day deadline
 *  keeps that rare. */
function calendarizedPeriods(rows: FeedQuarter[], days: KnownDay[], k: number): boolean {
  if (rows.length < 2 || k + 1 >= days.length) return false;
  return [0, 1].every((i) => {
    const p = String(rows[i].period ?? "").slice(0, 10);
    if (!ISO.test(p)) return false;
    const lead = dayNum(p) - dayNum(days[k + i].date);
    return (i > 0 || lead >= 0) && lead <= CALENDARIZED_PERIOD_MAX_LEAD;
  });
}

/**
 * 0206 bounce 1: the report day of each feed quarter (`rows`, newest first, as Finnhub's `stock/earnings` lists them),
 * aligned by ORDER, never by the feed's `period` (an offset fiscal year's `period` sits a quarter late: a window match
 * paired NVDA's every quarter with the next one's report). The newest feed quarter is the calendar's last report when
 * that row is the same quarter (`last`). With no last report, the calendar's next report anchors it: when that is the
 * quarter right after the feed's newest, and the newest known day is about a quarter before it, no report is missing in
 * between (review: a period window let a missing newest 8-K or a feed a report behind shift every row). Each older
 * quarter takes the next older known day. The chain stops (that row and every
 * older one undated) as soon as the feed skips a quarter, two known days aren't about a quarter apart, or the days run
 * out: a shifted history would pair every EPS figure with another quarter's move, so an unknown reads "—".
 */
export function dateQuarters(sym: string, rows: FeedQuarter[], src: Sources, today: string, anchors: { last?: CalendarAnchor | null; next?: NextReport | null; ownLabel?: (a: NextReport) => boolean } = {}): (PastDate | null)[] {
  const out: (PastDate | null)[] = rows.map(() => null);
  if (!rows.length) return out;
  const days = knownReportDays(sym, src, today);
  let k = 0;
  const anchor = anchors.last;
  let next = anchors.next;
  if (anchor && sameReport(anchor, rows[0])) {
    k = days.findIndex((d) => Math.abs(dayNum(d.date) - dayNum(anchor.date)) <= SAME_REPORT_DAYS);
    if (k < 0) return out;
  } else {
    // 0218: the calendar's last report may be the quarter AFTER the feed's newest (the feed hasn't listed the report that's
    // just out: PAYX the morning after its Dec 22 release). That report then anchors like a next one: the feed's newest
    // quarter takes the known day about a quarter before it. Any other mismatch (a feed a report behind, labels a year
    // apart) dates nothing.
    if (anchor) {
      if (!followsOn(anchor, rows[0]) && !(followsOnButYear(anchor, rows[0]) && !!anchors.ownLabel?.(anchor))) return out;
      next = anchor;
    }
    if (!next || !ISO.test(String(next.date)) || !days.length) return out;
    const loose = !followsOn(next, rows[0]);
    // 0230: only where the anchor's label is the company's own (its notice or release), never the calendar's: those labels
    // come from another feed and drift (LESSONS 2026-12-23), so a year-off calendar label still dates nothing.
    if (loose && !(followsOnButYear(next, rows[0]) && !!anchors.ownLabel?.(next))) return out;
    // 0218: a report that's already out may itself be a known day (settled, or the file refreshed), and a side 2.02 in the
    // weeks before it (eBay's Oct 22 before its Oct 28 results, HubSpot's, Marvell's) can be in the file while the results
    // 8-K isn't yet. Neither is the quarter before: any known day under REPORT_STEP.min from a report that's out is
    // skipped. The next one must still be about a quarter before it, and unambiguous (`lone`), or nothing is dated.
    const nd = next.date;
    if (nd < today) while (k < days.length && dayNum(nd) - dayNum(days[k].date) < REPORT_STEP.min) k++;
    if (k >= days.length) return out;
    const step = dayNum(nd) - dayNum(days[k].date);
    if (step < REPORT_STEP.min || step > stepMax(num(next.quarter))) return out;
    if (nd < today) {
      // 0218 review: the calendar's labels come from another feed than `stock/earnings` and have drifted (LESSONS: one FDXF
      // report as three quarters). A report that's out with the feed's newest actual is that same report under another
      // label, not the quarter after: nothing is dated (a flat quarter fails closed). And a quarter is never reported
      // before it ends: where the feed's period is a real quarter-end, it must fall before the day it takes.
      const x = num((next as CalendarAnchor).epsActual), y = num(rows[0].actual);
      if (x != null && y != null && Math.abs(x - y) < 0.006) return out;
      const p = calendarPeriod(rows[0]);
      if (p && p >= days[k].date && !calendarizedPeriods(rows, days, k)) return out;
    }
    // 0230: labels a year apart follow on only by the feed's own dates: its newest quarter ended shortly before the day it
    // takes and well before the report that's out. A `period` that isn't a date, or sits late (an offset year's can), fails closed.
    if (loose) {
      const p = String(rows[0].period ?? "").slice(0, 10);
      if (!ISO.test(p)) return out;
      const lag = dayNum(days[k].date) - dayNum(p);
      if (lag < OFFSET_YEAR_FOLLOWS.lag.min || lag > OFFSET_YEAR_FOLLOWS.lag.max || dayNum(nd) - dayNum(p) < OFFSET_YEAR_FOLLOWS.outAfter) return out;
    }
  }
  // The calendar's own report (or our settled day) pins the newest quarter's day, even beside a side filing (COR's Nov 4).
  const pinned = !!anchor && sameReport(anchor, rows[0]);
  // Unpinned, a day newer than the first one and closer than a quarter leaves it ambiguous (which was the results?).
  if (!pinned && k > 0 && dayNum(days[k - 1].date) - dayNum(days[k].date) < REPORT_STEP.min) return out;
  // 0248: the known days from the first one on, as clusters (days at most CLOSE_PAIR_MAX_GAP apart: a results release and
  // its side filing): one cluster per feed quarter. Days between clusters must still be a quarter apart (checked below).
  const clusters: number[][] = [];
  for (let j = k; j < days.length; j++) {
    const c = clusters[clusters.length - 1];
    if (c && dayNum(days[c[c.length - 1]].date) - dayNum(days[j].date) <= CLOSE_PAIR_MAX_GAP) c.push(j);
    else clusters.push([j]);
  }
  const minute = filedMinutes(sym, src);
  // Habit samples: the minutes of every unambiguous day (a cluster of one in the whole list) and of each day dated so far.
  const loneAll = days.filter((d, j) => (j === 0 || dayNum(days[j - 1].date) - dayNum(d.date) >= REPORT_STEP.min) && (j === days.length - 1 || dayNum(d.date) - dayNum(days[j + 1].date) >= REPORT_STEP.min));
  let prev: number | null = null; // the previous quarter's day (an index into `days`), when it was dated
  for (let i = 0; i < rows.length; i++) {
    const c = clusters[i];
    if (!c || c.length > 2) break;
    if (i > 0) {
      const pa = String(rows[i - 1].period ?? "").slice(0, 10), pb = String(rows[i].period ?? "").slice(0, 10);
      if (!ISO.test(pa) || !ISO.test(pb)) break;
      const fstep = dayNum(pa) - dayNum(pb);
      if (fstep < FEED_STEP.min || fstep > FEED_STEP.max) break;
      // Every day of this cluster at least REPORT_STEP.min after the previous quarter's day (after an undated pair, after
      // both of its days), and some step within its max: a day closer than that is ambiguous, and the chain stops.
      const max = stepMax(num(rows[i - 1].quarter));
      const before = prev != null ? [prev] : clusters[i - 1];
      const steps = c.flatMap((j) => before.map((p) => dayNum(days[p].date) - dayNum(days[j].date)));
      if (steps.some((s) => s < REPORT_STEP.min) || !steps.some((s) => s <= max)) break;
    }
    let pick: number | null;
    if (c.length === 1) pick = c[0];
    else if (i === 0 && pinned) pick = k;
    else {
      // Review: the calendar's next report may be a projection, so its step only votes by range, never by "about 91 days".
      const newer = i === 0 ? (next ? { date: String(next.date), q: num(next.quarter), rangeOnly: true } : null) : prev != null ? { date: days[prev].date, q: num(rows[i - 1].quarter) } : null;
      const olderC = clusters[i + 1];
      const older = olderC?.length === 1 ? days[olderC[0]].date : null;
      const sampleDays = new Set([...loneAll, ...out.filter((x): x is PastDate => !!x)].map((d) => d.date));
      const samples = [...sampleDays].map((d) => minute.get(d)).filter((m): m is number => typeof m === "number");
      pick = settlePair([c[0], c[1]].map((j) => ({ date: days[j].date, min: minute.get(days[j].date) })) as [PairDay, PairDay], num(rows[i].quarter), newer, older, habitMinute(samples));
      pick = pick == null ? null : c[pick];
      // Review: unpinned, the first quarter's checks (the step from the report that's out, its period) were made on the
      // later day: an earlier pick is left undated rather than re-checked.
      if (i === 0 && pick !== k) pick = null;
    }
    if (c.length === 2) {
      const gap = dayNum(days[c[0]].date) - dayNum(days[c[1]].date);
      // Review (two late reports?): REPORT_STEP.min already says two reports never sit this close, but going on past a
      // pair is only safe while it has a side filing's shape. Settled: at most SETTLED_PAIR_MAX_GAP apart, and the loser
      // must not read as the next quarter's report (nearer a quarter to the next cluster than the winner). Unsettled: at
      // most UNSETTLED_PAIR_MAX_GAP apart; anything wider stops the chain, as before 0248.
      if (pick == null && gap > UNSETTLED_PAIR_MAX_GAP) break;
      if (pick != null) {
        if (gap > SETTLED_PAIR_MAX_GAP) break;
        const loser = c[0] === pick ? c[1] : c[0];
        const nxt = clusters[i + 1];
        const dev = (j: number) => Math.min(...(nxt ?? []).map((n) => Math.abs(dayNum(days[j].date) - dayNum(days[n].date) - QUARTER_DAYS)));
        // Only against a lone next day: beside a next pair, the side filings line up with each other (EOG's Oct 8 and Jul 9).
        if (nxt?.length === 1 && dayNum(days[loser].date) - dayNum(days[nxt[0]].date) >= REPORT_STEP.min && dev(loser) < dev(pick)) break;
      }
    }
    if (pick == null) { prev = null; continue; }
    // The next quarter's days must be a quarter older than this one too (a lone day 50 days from the next is ambiguous).
    if ((clusters[i + 1] ?? []).some((j) => dayNum(days[pick!].date) - dayNum(days[j].date) < REPORT_STEP.min)) break;
    if (i > 0 && prev != null) {
      const step = dayNum(days[prev].date) - dayNum(days[pick].date);
      if (step < REPORT_STEP.min || step > stepMax(num(rows[i - 1].quarter))) break;
    }
    out[i] = { ...days[pick] };
    prev = pick;
  }
  return out;
}

/** 0248: two results 8-Ks at most this far apart are a results release and a side filing (those sit 7–38 days apart: EQT's
 *  operations update, HON's December 2.02); further apart (but under REPORT_STEP.min) they could be two reports, and the
 *  chain stops there. */
export const CLOSE_PAIR_MAX_GAP = 45;
/** Review: the widest pair settled and gone past (the widest side filing seen: HON's Dec 22 before Jan 29, 38 days). */
export const SETTLED_PAIR_MAX_GAP = 40;
/** Review: the widest pair left undated that older quarters are still dated past (wider ones could be two late reports). */
export const UNSETTLED_PAIR_MAX_GAP = 31;
/** 0248: a step this close to a quarter (91 days) beside one at least QUARTER_GAP further off settles a pair, but only
 *  when the candidate isn't a fiscal fourth quarter: a year-end report comes late, so the step from it to the first
 *  quarter is short and the step into it long (CCI's Jan 12 2.02 is 100 days before Apr 22, its Feb 4 results 77). */
export const QUARTER_NEAR = 10;
export const QUARTER_GAP = 12;
/** 0248: an acceptance minute within MINUTE_NEAR of the company's habit, beside one more than MINUTE_NEAR + MINUTE_GAP
 *  off it, settles a pair (COR's 06:37 results vs its agent's 07:48 deal 8-K; EQT's 4:31 p.m. vs a 4:15 update). */
export const MINUTE_NEAR = 6;
export const MINUTE_GAP = 3;
const QUARTER_DAYS = 91;

interface PairDay { date: string; min?: number }

/** Acceptance minutes of untagged results 8-Ks (a "bmo"/"eve" tag's minute isn't the release's), by day. */
function filedMinutes(sym: string, src: Sources): Map<string, number> {
  const m = new Map<string, number>();
  for (const f of src.filed?.dates?.[sym] ?? []) if (Array.isArray(f) && f[3] == null && typeof f[2] === "number" && typeof f[0] === "string") m.set(f[0], f[2]);
  return m;
}

/** The company's usual acceptance minute: the median of `samples` (one per day), when more than half of them sit within
 *  MINUTE_NEAR of it (review: one odd minute, ASTS's 4:49 p.m. beside three 4:38s, mustn't void the habit). */
function habitMinute(samples: number[]): number | undefined {
  if (!samples.length) return undefined;
  const s = [...samples].sort((a, b) => a - b);
  const h = s[Math.floor(s.length / 2)];
  return s.filter((x) => Math.abs(x - h) <= MINUTE_NEAR).length * 2 > s.length ? h : undefined;
}

/**
 * 0248: which of a close pair ([later, earlier]) is the results: 0, 1 or null. Each piece of evidence votes: the step from
 * the newer dated report (or the report that's out) and to the next older unambiguous day (only one in REPORT_STEP's
 * range; or, for a candidate that isn't a fiscal fourth quarter, one about a quarter beside one well off it), and the
 * acceptance minute against the company's habit. Settled only when at least one votes and none disagree: never a guess.
 */
function settlePair(pair: [PairDay, PairDay], q: number | null, newer: { date: string; q: number | null; rangeOnly?: boolean } | null, older: string | null, habit: number | undefined): 0 | 1 | null {
  const votes = new Set<0 | 1>();
  const byStep = (steps: [number, number], max: number, rangeOnly = false) => {
    const inRange = steps.map((s) => s >= REPORT_STEP.min && s <= max);
    if (inRange[0] !== inRange[1]) return votes.add(inRange[0] ? 0 : 1);
    if (!inRange[0] || rangeOnly || q == null || q === 4) return;
    const dev = steps.map((s) => Math.abs(s - QUARTER_DAYS));
    for (const x of [0, 1] as const) if (dev[x] <= QUARTER_NEAR && dev[1 - x] >= dev[x] + QUARTER_GAP) votes.add(x);
  };
  if (newer && ISO.test(newer.date)) byStep([dayNum(newer.date) - dayNum(pair[0].date), dayNum(newer.date) - dayNum(pair[1].date)], stepMax(newer.q), newer.rangeOnly);
  if (older) byStep([dayNum(pair[0].date) - dayNum(older), dayNum(pair[1].date) - dayNum(older)], stepMax(q));
  if (habit != null && pair.every((d) => typeof d.min === "number")) {
    const off = pair.map((d) => Math.abs(d.min! - habit));
    for (const x of [0, 1] as const) if (off[x] <= MINUTE_NEAR && off[1 - x] > MINUTE_NEAR + MINUTE_GAP) votes.add(x);
  }
  return votes.size === 1 ? [...votes][0] : null;
}

/**
 * 0248: the close pair ([older, newer]) that leaves a quarter undated now that the chain goes on past it: the newest pair
 * of known days closer than a quarter (REPORT_STEP.min), neither of them a dated row's day, and older than the newest dated row
 * (a side filing beside the report that's out isn't a history row's cause). With nothing dated, `closeFilings`' pair.
 */
export function undatedPair(sym: string, src: Sources, today: string, datedDays: string[], newestUndated = false): [string, string] | null {
  if (!datedDays.length) return closeFilings(sym, src, today);
  const newest = [...datedDays].sort().at(-1)!;
  const isDated = (d: string) => datedDays.some((x) => Math.abs(dayNum(x) - dayNum(d)) <= SAME_REPORT_DAYS);
  // Review: with the newest row undated, its pair sits after every dated row: the first pair a quarter or more after the
  // newest dated day (never one beside the report that's out, which is no history row).
  if (newestUndated) {
    const after = knownReportDays(sym, src, today).filter((d) => dayNum(d.date) - dayNum(newest) >= REPORT_STEP.min).reverse();
    for (let j = 0; j + 1 < after.length; j++) {
      const a = after[j].date, b = after[j + 1].date;
      if (dayNum(b) - dayNum(a) < REPORT_STEP.min) return [a, b];
      break; // only the day right after the newest dated row's quarter and its neighbour
    }
  }
  const days = knownReportDays(sym, src, today).filter((d) => d.date < newest);
  for (let j = 0; j + 1 < days.length; j++) {
    const a = days[j].date, b = days[j + 1].date;
    if (dayNum(a) - dayNum(b) < REPORT_STEP.min && !isDated(a) && !isDated(b)) return [b, a];
  }
  return null;
}

/**
 * 0244 bounce 1: the newest known report day before `before` (when given) and the one before it, when closer than REPORT_STEP.min, as
 * [older, newer]: the pair that leaves a quarter undated (which was the results?). Cencora's Oct 21 deal 8-K, filed under
 * item 2.02, 14 days before its Nov 4 results; Rocket's Feb 3 beside its Feb 26 results. The sheet names it so an undated
 * row says why, never only "unavailable". Null when there's no such pair.
 */
export function closeFilings(sym: string, src: Sources, today: string, before?: string): [string, string] | null {
  // Review: only the day the chain takes next (the newest before `before`) and its older neighbour: a pair further back,
  // or one beside a day that was skipped for another reason (a feed a report behind), isn't the cause.
  const days = knownReportDays(sym, src, today).filter((d) => !before || d.date < before);
  return days.length > 1 && dayNum(days[0].date) - dayNum(days[1].date) < REPORT_STEP.min ? [days[1].date, days[0].date] : null;
}

/** Review: only a report within about a quarter of today anchors (an older row could pair every feed quarter with the
 *  report a year earlier once the file holds more than one year). */
export const SETTLED_ANCHOR_MAX_DAYS = 120;
/**
 * 0206: our own newest committed report for `sym` before `today` (a `data/settled-days.json` row with its actual in), as
 * an anchor for `dateQuarters` when the calendar has neither a past report nor the next one for the symbol (Home Depot on
 * Dec 21: Finnhub's symbol calendar lists future dates only, and its Feb report isn't listed yet).
 */
export function settledAnchor(sym: string, days: SettledDaysFile | null | undefined, today: string): CalendarAnchor | null {
  let best: CalendarAnchor | null = null;
  for (const [day, rows] of Object.entries(days?.days ?? {})) {
    if (!ISO.test(day) || day >= today || dayNum(today) - dayNum(day) > SETTLED_ANCHOR_MAX_DAYS || (best && day <= best.date)) continue;
    const r = rows?.find((x) => x.s === sym && typeof x.eA === "number");
    if (r) best = { date: day, quarter: r.q, year: r.y, epsActual: r.eA };
  }
  return best;
}

/**
 * 0215: our own committed report on `day` (a `data/settled-days.json` row, `settledAnchor`) when it is the feed's newest
 * quarter by the order join (`dateQuarters`), else null. Finnhub's `period` can't place an offset fiscal year's quarter in
 * time (HD's Q3, out Nov 17, may read Nov 30), so a guard asking "is the feed's newest quarter the report on our newest
 * day?" asks this instead. Labels a year apart (the calendar's HD "Q3 2027") are the same report only with the same actual.
 */
export function feedNewestOn(sym: string, rows: FeedQuarter[], src: Sources, today: string, day: string): CalendarAnchor | null {
  const own = settledAnchor(sym, src.days, today);
  if (!own || !ISO.test(day) || Math.abs(dayNum(own.date) - dayNum(day)) > SAME_REPORT_DAYS || !rows.length) return null;
  const d = dateQuarters(sym, rows, src, today, { last: own })[0];
  return d && Math.abs(dayNum(d.date) - dayNum(day)) <= SAME_REPORT_DAYS ? own : null;
}

/** 0216: the newest known day reports the feed's newest quarter when it falls this many days after that quarter's end
 *  (a 10-K may come ~90 days after the year end; a feed one report behind puts it 98+ days after the older quarter's end:
 *  the newer quarter's end, 91 days on, plus at least a week to report). */
export const FILED_ANCHOR_AFTER_PERIOD = { min: 1, max: 95 } as const;
/** 0216: and it's no older than this (a newest day further back is a report the file may be missing). */
export const FILED_ANCHOR_MAX_AGE = 135;
/** The feed quarter's `period` is its real quarter-end only when the label agrees with it as a calendar quarter
 *  (RTX "Q3 2026", 2026-09-30; Domino's 2026-09-06): an offset fiscal year's label never does (HD "Q3 2026" to Oct 31,
 *  NVDA "Q3 2027"), and its `period` can't place the quarter in time (LESSONS 2026-12-20). */
const calendarPeriod = (f: FeedQuarter): string | null => {
  const p = String(f.period ?? "").slice(0, 10), q = num(f.quarter), y = num(f.year);
  if (!ISO.test(p) || q == null || y == null) return null;
  return +p.slice(0, 4) === y && Math.ceil(+p.slice(5, 7) / 3) === q ? p : null;
};
/** 0244 bounce 1: a `period` that is a calendar quarter-end date (Mar 31, Jun 30, Sep 30, Dec 31), whatever the feed's
 *  label. HD's Oct 31 and NVDA's Oct 26 aren't, and never anchor (0216). */
const quarterEndPeriod = (f: FeedQuarter): string | null => {
  const p = String(f.period ?? "").slice(0, 10);
  return ISO.test(p) && ["03-31", "06-30", "09-30", "12-31"].includes(p.slice(5)) ? p : null;
};
/** 0244 bounce 1: with an offset label, every report day must fall at most this long after its quarter-end. A feed one
 *  report behind puts it 91 days plus the company's own lag on, less up to 31 days where the feed rounds a fiscal
 *  month-end up to the calendar quarter's (KB Home), so 61+; Roivant's longest (its fourth quarter) is 50. */
export const OFFSET_FILED_ANCHOR_MAX_LAG = 60;
/** 0244 review: and only once the newest report is this old, so a feed that rounds periods up and hasn't yet listed the
 *  report that's out (the only state where such a feed passes the lag check) fails closed. Residual risk: a feed of that
 *  kind still a report behind four weeks on. */
export const OFFSET_FILED_ANCHOR_MIN_AGE = 28;
/**
 * 0216: RTX, Teledyne, Hut 8 and Domino's had all four report days in `data/report-dates.json` but no anchor: the calendar
 * had no past report, their next was undated (or 132 days on, past the into-Q4 cap: Domino's 16-week fourth quarter), and
 * `settled-days.json` had no row. The committed days anchor themselves when the feed's newest quarter is a calendar quarter
 * (`calendarPeriod`) and the newest known day falls 1–95 days after its end: a file missing its newest 8-K puts the day
 * before the feed's quarter-end, a feed a report behind puts it 98+ days after. Returns an anchor `dateQuarters` reads as
 * the feed's newest quarter, or null.
 */
export function filedAnchor(sym: string, rows: FeedQuarter[], src: Sources, today: string, next?: NextReport | null): CalendarAnchor | null {
  const f = rows[0];
  if (!f) return null;
  // 0244 bounce 1: an offset fiscal year whose quarters end on calendar quarter-ends (Roivant, year to Mar 31) fails
  // `calendarPeriod` on its label, but its `period` still places the quarter. The newest row and the older ones the lag
  // check reads (at least two) must then be calendar quarter-ends with lags of at most OFFSET_FILED_ANCHOR_MAX_LAG, and the
  // newest day at least OFFSET_FILED_ANCHOR_MIN_AGE old (review: a feed that rounds a fiscal quarter-end up 2–3 months,
  // Jul 31 → Sep 30, one report behind, reads 30–50 days on; it is behind only until it lists the report, days at most).
  const offset = !calendarPeriod(f);
  const periodOf = offset ? quarterEndPeriod : calendarPeriod;
  const maxLag = offset ? OFFSET_FILED_ANCHOR_MAX_LAG : FILED_ANCHOR_AFTER_PERIOD.max;
  const p = periodOf(f);
  if (!p) return null;
  const days = knownReportDays(sym, src, today), d = days[0];
  if (!d || dayNum(today) - dayNum(d.date) > FILED_ANCHOR_MAX_AGE) return null;
  if (offset && dayNum(today) - dayNum(d.date) < OFFSET_FILED_ANCHOR_MIN_AGE) return null;
  const after = dayNum(d.date) - dayNum(p);
  if (after < FILED_ANCHOR_AFTER_PERIOD.min || after > maxLag) return null;
  // Review: a dated next report under a quarter after the newest day says that day isn't the last report (HON's side 2.02
  // of Dec 22 before its Jan 29 results): the next anchor's refusal stands.
  if (next && ISO.test(String(next.date)) && dayNum(next.date) - dayNum(d.date) < REPORT_STEP.min) return null;
  // Review: a side 2.02 in the weeks before the results (HON Dec 22, BIIB Jul 1, APO's operating updates) is 1–95 days past
  // a quarter-end too. A results day falls about as long after its quarter-end as the company's other reports do: the
  // newest must sit within FILED_ANCHOR_LAG_SLACK of the older days' lags behind the feed's older quarters (a fourth quarter,
  // with its audit, may run FILED_ANCHOR_Q4_EXTRA later). At least two older lags are needed to judge.
  const lags: number[] = [];
  for (let i = 1; i < Math.min(rows.length, days.length); i++) {
    const pi = periodOf(rows[i]);
    if (!pi) break;
    const lag = dayNum(days[i].date) - dayNum(pi);
    if (lag < FILED_ANCHOR_AFTER_PERIOD.min || lag > maxLag) break;
    lags.push(lag);
  }
  if (lags.length < 2) return null;
  const hi = Math.max(...lags) + FILED_ANCHOR_LAG_SLACK + (num(f.quarter) === 4 ? FILED_ANCHOR_Q4_EXTRA : 0);
  if (after < Math.min(...lags) - FILED_ANCHOR_LAG_SLACK || after > hi) return null;
  return { date: d.date, quarter: f.quarter, year: f.year, epsActual: f.actual };
}
/** Review (0216): how far the newest day's lag behind its quarter-end may stray from the company's other reports'. */
export const FILED_ANCHOR_LAG_SLACK = 12;
export const FILED_ANCHOR_Q4_EXTRA = 30;

/** Gate for the committed file: problems as "SYM: message". */
export function validateReportDates(raw: unknown): string[] {
  const errs: string[] = [];
  const f = raw as ReportDatesFile;
  if (!f || typeof f !== "object" || !f.dates || typeof f.dates !== "object") return ["report-dates: no `dates` object"];
  for (const [sym, list] of Object.entries(f.dates)) {
    if (!Array.isArray(list)) { errs.push(`${sym}: not a list`); continue; }
    let prev = "9999-12-31";
    for (const x of list) {
      if (!Array.isArray(x) || (x.length !== 3 && !(x.length === 4 && (x[3] === "bmo" || x[3] === "eve"))) || !ISO.test(String(x[0])) || !/^\d{10}-\d{2}-\d{6}$/.test(String(x[1])) || !Number.isInteger(x[2]) || x[2] < 0 || x[2] >= 1440) { errs.push(`${sym}: bad entry ${JSON.stringify(x)}`); continue; }
      // 0210 review: the "bmo" form is only for an 8-K accepted after 5:30 p.m. ET (the evening before).
      if (x.length === 4 && x[3] === "bmo" && x[2] < 17 * 60 + 30) errs.push(`${sym}: ${x[0]} "bmo" needs an acceptance at or after 17:30 ET`);
      if (x[0] >= prev) errs.push(`${sym}: ${x[0]} not newest first`);
      prev = x[0];
    }
  }
  return errs;
}

/** 0244: universe symbols with no filed history and no recorded reason: in neither `report-dates.json` `dates` nor
 *  `report-dates-skipped.json` `skipped`. A weekly refresh that adds a company (LNG, ROIV) leaves it here until
 *  `npm run settle:habits -- --only SYM` runs; until then its sheet falls back to Finnhub's hour and Nasdaq's dates. */
export function unsettledUniverse(universe: Record<string, unknown>, dates: Record<string, unknown>, skipped: Record<string, unknown>): string[] {
  return Object.keys(universe).filter((s) => !(s in dates) && !(s in skipped)).sort();
}

/** 0216 bounce 1: the feed's newest quarter ended this many days before the newest known report: the feed stopped covering
 *  the company (a feed one report behind is under ~190 days, two behind under ~280). */
export const FEED_STALE_DAYS = 300;
/**
 * 0216 bounce 1: Hut 8's `stock/earnings` (like its financials and recommendations) stops at the quarter to Sep 2024, while
 * its results 8-Ks run to Nov 4, 2026. No anchor can (or should) pair those 2024 figures with 2026 moves. When the feed's
 * newest `period` is more than FEED_STALE_DAYS before the newest known report day (itself no older than
 * FILED_ANCHOR_MAX_AGE), the known days stand on their own: up to `n` of them, newest first, each a quarter apart and
 * unambiguous (no neighbour closer than REPORT_STEP.min), so their moves can be measured with the EPS left unknown.
 * Returns null when the feed isn't stale or no day qualifies.
 */
export function staleFeedDays(sym: string, rows: FeedQuarter[], src: Sources, today: string, n = 4): PastDate[] | null {
  const p = String(rows[0]?.period ?? "").slice(0, 10);
  if (!ISO.test(p)) return null;
  const days = knownReportDays(sym, src, today), d = days[0];
  if (!d || dayNum(today) - dayNum(d.date) > FILED_ANCHOR_MAX_AGE || dayNum(d.date) - dayNum(p) <= FEED_STALE_DAYS) return null;
  const out: PastDate[] = [];
  for (let j = 0; j < days.length && out.length < n; j++) {
    const gapNewer = j === 0 ? Infinity : dayNum(days[j - 1].date) - dayNum(days[j].date);
    const gapOlder = j === days.length - 1 ? Infinity : dayNum(days[j].date) - dayNum(days[j + 1].date);
    if (gapNewer < REPORT_STEP.min || gapOlder < REPORT_STEP.min) break;
    if (j > 0 && gapNewer > REPORT_STEP_INTO_Q4_MAX) break;
    out.push({ ...days[j] });
  }
  return out.length ? out : null;
}

/** 0219: a record habit needs at least this many of the company's last four results days timed, all in one session. */
export const RECORD_HABIT_MIN = 3;
/** 0225 review: 8-Ks accepted from 5:30 p.m. ET may be next-morning releases (0210); the filings alone settle nothing. */
const EVENING_FILING_MIN = 17 * 60 + 30;
/** 0219: the newest results day must be the last quarter's report (as `filedHabitBefore`'s HABIT_REACH_DAYS). */
const RECORD_REACH_DAYS = 135;
/** 0219: only the last year's days count (four quarters and slack, as `filedHabitBefore`). */
const RECORD_YEAR_DAYS = 400;

/**
 * 0219: the session the company's own record settles for the report on `date`, when `data/settled-sessions.json` has no
 * entries for it (AbbVie: four results 8-Ks accepted 07:50–07:54 ET, its Oct 30 report committed in settled-days as
 * before the open, yet the feed's projected Feb 2 row read "after close"). Read from the known report days
 * (`knownReportDays`: ours, then EDGAR's, with 0211's side filings dropped) before `date` within the last year: the newest
 * is within RECORD_REACH_DAYS of `date` and has a session, at least RECORD_HABIT_MIN of the last four have one and they
 * all agree, and the newest is one we settled ourselves (a settled-sessions entry or a committed settled-days row with
 * figures), or (0225) all four are timed in one session and a quarter apart. None of our own committed sessions may disagree (the settled-sessions hour, else the committed row's `h`, which
 * is production's calendar session for that day, mostly the feed's: a veto and a check, not independent evidence). Anything mixed, thin or
 * without a settled day of ours: undefined, and the feed's hour stays. Never keyed on a symbol.
 */
export function recordHabitBefore(sym: string, src: Sources, date: string, today: string): "bmo" | "amc" | undefined {
  if (!ISO.test(date)) return undefined;
  const cut = date <= today ? date : today;
  const filed = src.filed?.dates?.[sym] ?? [];
  // 0225: a settled day dated off its 8-K (Atmos's committed row is Nov 16, its results 8-K Nov 4, which knownReportDays
  // folds into it) has no session of its own: it takes the session of the one results 8-K within SAME_REPORT_ACROSS_DAYS.
  const sessionOf = (d: PastDate): PastDate => {
    if (d.session || d.from !== "settled") return d;
    const near = filed.filter((f) => Array.isArray(f) && typeof f[2] === "number" && f[0] < cut && Math.abs(dayNum(f[0]) - dayNum(d.date)) <= SAME_REPORT_ACROSS_DAYS);
    if (near.length !== 1) return d;
    const f = near[0];
    const session = filedSession(f as FiledReport);
    return session ? { ...d, session } : d;
  };
  const days = knownReportDays(sym, src, cut).filter((d) => dayNum(date) - dayNum(d.date) <= RECORD_YEAR_DAYS).slice(0, 4).map(sessionOf);
  // Review: the newest day must be a report we settled ourselves (a settled-sessions entry or a committed settled-days
  // row with figures), so a side filing or a missing 8-K can't pose as the last report, and every surface reads one rule.
  // 0225: or the four-of-four, quarter-spaced filings below, which leave no room for either.
  if (!days[0]?.session || dayNum(date) - dayNum(days[0].date) > RECORD_REACH_DAYS) return undefined;
  const timed = days.filter((d) => d.session);
  const hours = new Set(timed.map((d) => d.session));
  if (timed.length < RECORD_HABIT_MIN || hours.size !== 1) return undefined;
  const h = days[0].session;
  // Our own committed side: each day's settled-sessions hour, else its committed calendar row's `h`. A committed session
  // that differs (dmh, the other half of the day) is always a veto.
  const ours = days
    .map((d) => src.settled[sym]?.find((e) => e.date === d.date)?.hour ?? src.days?.days?.[d.date]?.find((r) => r.s === sym)?.h)
    .filter((x) => !!x);
  if (ours.some((x) => x !== h)) return undefined;
  // A settled newest day with an agreeing committed session settles it (0219).
  if (days[0].from === "settled" && ours.length) return h;
  // 0225: without that (Visa's Oct 27 row has no `h`; Lam, Seagate, Atmos and KB Home have no settled row at all), the
  // filings alone settle it when they leave no room for doubt: four of four timed in one session, a quarter apart each
  // (REPORT_STEP.min to the into-Q4 cap), so the newest can't be a side filing beside a report and no report is missing.
  if (days.length < 4 || timed.length < 4) return undefined;
  // Review: an 8-K accepted in the evening (17:30 ET on, 0210) may carry a release dated the next morning (PG&E files
  // at 8–9 p.m., calls at 11 a.m.), and a filing's minute alone can't tell. Evening filers need a committed session of ours.
  const minuteOf = (d: PastDate) => filed.find((f) => Array.isArray(f) && f[0] === d.date)?.[2];
  if (days.some((d) => { const m = minuteOf(d); return typeof m !== "number" || m >= EVENING_FILING_MIN; })) return undefined;
  for (let i = 1; i < 4; i++) {
    const gap = dayNum(days[i - 1].date) - dayNum(days[i].date);
    if (gap < REPORT_STEP.min || gap > REPORT_STEP_INTO_Q4_MAX) return undefined;
  }
  return h;
}

/** 0223: company-dated reports (`data/date-overrides.json`, the calendar's `o` rows) this far ahead or behind `today` get
 *  their results 8-K days read too, universe or not: most early-January reporters (RPM, MSM, JEF, CMC...) are outside it
 *  and had no reaction history whenever Nasdaq failed. */
export const COMPANY_DATED_AHEAD_DAYS = 45;
export const COMPANY_DATED_BEHIND_DAYS = 14;

/** The symbols with a company-announced report date within the window around `today`, sorted. */
export function companyDatedSymbols(overrides: Record<string, unknown>, today: string): string[] {
  const t = Date.parse(`${today}T00:00:00Z`) / 86_400_000;
  const out = new Set<string>();
  for (const [sym, v] of Object.entries(overrides)) {
    if (sym.startsWith("_") || !v || typeof v !== "object") continue;
    const date = (v as { date?: unknown }).date;
    if (typeof date !== "string") continue;
    const d = Date.parse(`${date}T00:00:00Z`) / 86_400_000 - t;
    if (d >= -COMPANY_DATED_BEHIND_DAYS && d <= COMPANY_DATED_AHEAD_DAYS) out.add(sym.toUpperCase());
  }
  return [...out].sort();
}
