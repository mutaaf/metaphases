// 0201: a company-dated row (`o`) takes its figures from Nasdaq (0097's day calendar, 0129's report history). When Nasdaq
// has nothing for a company (NKE, GIS, BB and FCEL on Dec 17: their histories answered "unavailable" and the day calendar
// didn't judge them), the row stayed bare for days and the sheet said "Figures not in yet" under a report every other app
// was quoting. From one trading day after the report, the feed's own actual for that quarter (`/stock/earnings`, the call
// the sheet already makes, cached 6 h and shared with it) fills the EPS, marked `fa` so its source is known. A settled
// figure (data/settled-figures.json) always wins: this runs after it, on rows still bare.
import { ADS_SHARES } from "./adsBasis";
import { sessionPassed } from "./reported";

/** A row of Finnhub's `/stock/earnings` (quarterly EPS history: no revenue, no report day). */
export interface FeedQuarter { actual?: unknown; estimate?: unknown; period?: unknown; quarter?: unknown; year?: unknown }

interface Row { s: string; d: string; h?: string; q: number; y: number; eE: number | null; eA: number | null; rA: number | null; o?: string; c?: string; np?: 1; ec?: string; ac?: string; pr?: "s" | "n" }

/** Symbols read per calendar request (each `/stock/earnings` call cached 6 h), biggest companies first. A peak report day has
 *  about ten company-dated rows, most filled by Nasdaq, so eight leaves room without spending a read's subrequest budget. */
export const FEED_ACTUAL_MAX = 8;

/**
 * Whether a row is still bare after every other step and old enough to take the feed's actual. Only known dollar
 * companies (`dollars`: in the universe with dollar estimates; an untracked company's currency isn't known, and GOTU's
 * feed figures are RMB): a non-dollar company's feed figure is never shown unvouched (0139), and a per-ADS ADR's needs
 * Nasdaq's scaling (0103). A row graded on Nasdaq's pair (`pr: "n"`) is never paired with the feed's actual (0191).
 * 0217: from the report day itself once its session has passed in New York (`nowMin`: minutes after NY midnight; the
 * same rule that starts the sheet's "results expected, none in yet"), not a trading day later: Paychex filed at 08:35 ET
 * and its row waited for the next day. A report day with no session waits for the next day, as before.
 */
export function wantsFeedActual(e: Row, today: string, dollars: (s: string) => boolean, nowMin?: number): boolean {
  return !!e.o && !e.c && !e.np && e.eA == null && e.rA == null && reportOut(e, today, nowMin) && !!e.q && !!e.y
    && !(e.s in ADS_SHARES) && !e.ec && e.ac === undefined && e.pr !== "n" && dollars(e.s);
}
const reportOut = (e: Row, today: string, nowMin?: number) => e.d < today || (e.d === today && nowMin != null && sessionPassed(e.h ?? "", nowMin));

/**
 * 0222: whether a company's feed figures are known to be dollars. In the universe: its estimate currency (as 0201). Outside
 * it (RPM, CAG, MSM, KBH: company-dated, untracked): the company files results 8-Ks (item 2.02) with the SEC, committed in
 * `data/report-dates.json` by `settle:habits`. Only domestic filers file 8-Ks (foreign issuers file 6-Ks: GOTU, BABA,
 * TSM), and none of the universe's non-dollar companies has a single 8-K day there. An untracked company with no such
 * day stays unknown, so its feed figure is never shown (0139).
 */
export function knownDollars(s: string, universe: Record<string, { ec?: string }>, filed: Record<string, unknown[] | undefined>, isUsd: (c: string) => boolean): boolean {
  if (s in universe) return isUsd(universe[s].ec ?? "USD");
  return Array.isArray(filed[s]) && filed[s]!.length > 0;
}

/** 0222 review: a company profile whose estimate currency is dollars. A missing or unreadable currency is not dollars:
 *  an untracked company's figure needs positive evidence. */
export function profileUsd(profile: { estimateCurrency?: unknown } | null | undefined): boolean {
  const c = profile?.estimateCurrency;
  return typeof c === "string" && c.trim().toUpperCase() === "USD";
}

/** 0217: the feed's quarterly list is read fresh (15 min, not 6 h) from a company-dated report's day to the trading day
 *  after it, so a figure the feed posts on the report day isn't hidden behind a copy fetched before the print. */
export const FEED_LIST_TTL = 21600;
export const FEED_LIST_TTL_REPORT = 900;
export function feedListTtl(reportDay: string | undefined, today: string, prevTradingDay: string): number {
  return reportDay && reportDay <= today && reportDay >= prevTradingDay ? FEED_LIST_TTL_REPORT : FEED_LIST_TTL;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Days from a quarter's end to its report: 10-Q deadlines are 40–45 days, and late filers stretch to about two months. */
export const FEED_PERIOD_MAX_DAYS = 75;

/**
 * The feed's quarter for this report: the newest period that ended before the report day, only if it ended at most
 * FEED_PERIOD_MAX_DAYS before it and carries the row's own fiscal quarter label (both are Finnhub's). So last quarter's
 * actual can never stand in while the feed hasn't posted this one (a label off by one, a year-old namesake).
 */
export function feedQuarterFor(row: { d: string; q: number; y: number }, list: unknown): FeedQuarter | undefined {
  if (!Array.isArray(list)) return undefined;
  const gap = (f: FeedQuarter) => (typeof f?.period === "string" ? (Date.parse(row.d) - Date.parse(f.period)) / 86400000 : NaN);
  const before = (list as FeedQuarter[]).filter((f) => gap(f) > 0).sort((a, b) => gap(a) - gap(b));
  const f = before[0];
  return f && gap(f) <= FEED_PERIOD_MAX_DAYS && f.quarter === row.q && f.year === row.y && num(f.actual) != null ? f : undefined;
}

/**
 * The row with the feed's actual, marked `fa`. Graded against the pre-report snapshot of the feed's estimate when the row
 * has one (`pr: "s"`, the bar every surface uses), else the feed's own estimate for that quarter (the same vendor's pair:
 * a row's bare estimate may be another source's consensus), else the row's. `scale` puts a share-class figure on the
 * row's basis (BRK.B, `shareEps`).
 */
export function withFeedActual<T extends Row>(e: T, f: FeedQuarter | undefined, scale: (v: number) => number = (v) => v): T {
  const a = num(f?.actual);
  if (!f || a == null) return e;
  const { fu: _fu, ...rest } = e as T & { fu?: 1 };
  const fe = num(f.estimate);
  return { ...rest, eA: scale(a), eE: e.pr === "s" ? e.eE : fe != null ? scale(fe) : e.eE, fa: 1 as const } as unknown as T;
}
