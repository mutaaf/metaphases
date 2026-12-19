// 0201: a company-dated row (`o`) takes its figures from Nasdaq (0097's day calendar, 0129's report history). When Nasdaq
// has nothing for a company (NKE, GIS, BB and FCEL on Dec 17: their histories answered "unavailable" and the day calendar
// didn't judge them), the row stayed bare for days and the sheet said "Figures not in yet" under a report every other app
// was quoting. From one trading day after the report, the feed's own actual for that quarter (`/stock/earnings`, the call
// the sheet already makes, cached 6 h and shared with it) fills the EPS, marked `fa` so its source is known. A settled
// figure (data/settled-figures.json) always wins: this runs after it, on rows still bare.
import { ADS_SHARES } from "./adsBasis";
import { tradingDaysSince } from "./pending";

/** A row of Finnhub's `/stock/earnings` (quarterly EPS history: no revenue, no report day). */
export interface FeedQuarter { actual?: unknown; estimate?: unknown; period?: unknown; quarter?: unknown; year?: unknown }

interface Row { s: string; d: string; q: number; y: number; eE: number | null; eA: number | null; rA: number | null; o?: string; c?: string; np?: 1; ec?: string; ac?: string }

/** Trading days after the report before the feed's actual may stand in: Nasdaq's history normally lags a day at most. */
export const FEED_ACTUAL_AFTER_DAYS = 1;
/** Symbols read per calendar request (each `/stock/earnings` call cached 6 h), biggest companies first. A peak report day has
 *  about ten company-dated rows, most filled by Nasdaq, so eight leaves room without spending a read's subrequest budget. */
export const FEED_ACTUAL_MAX = 8;

/**
 * Whether a row is still bare after every other step and old enough to take the feed's actual. Only dollar figures:
 * a non-dollar company's feed figure is never shown unvouched (0139), and a per-ADS ADR's needs Nasdaq's scaling (0103).
 */
export function wantsFeedActual(e: Row, today: string, dollars: (s: string) => boolean): boolean {
  return !!e.o && !e.c && !e.np && e.eA == null && e.rA == null && e.d < today && !!e.q && !!e.y
    && !(e.s in ADS_SHARES) && !e.ec && e.ac === undefined && dollars(e.s)
    && tradingDaysSince(e.d, today) >= FEED_ACTUAL_AFTER_DAYS;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * The feed's quarter for this report: same fiscal quarter label as the row (both are Finnhub's), with a period that ended
 * before the report day and no more than 120 days before it, so a year-old quarter with the same label never matches.
 */
export function feedQuarterFor(row: { d: string; q: number; y: number }, list: unknown): FeedQuarter | undefined {
  if (!Array.isArray(list)) return undefined;
  return (list as FeedQuarter[]).find((f) => {
    if (!f || f.quarter !== row.q || f.year !== row.y || num(f.actual) == null || typeof f.period !== "string") return false;
    const gap = (Date.parse(row.d) - Date.parse(f.period)) / 86400000;
    return gap > 0 && gap <= 120;
  });
}

/** The row with the feed's actual (and the feed's estimate only where the row has none), marked `fa`. */
export function withFeedActual<T extends Row>(e: T, f: FeedQuarter | undefined): T {
  const a = num(f?.actual);
  if (!f || a == null) return e;
  const { fu: _fu, ...rest } = e as T & { fu?: 1 };
  return { ...rest, eA: a, eE: e.eE ?? num(f.estimate), fa: 1 as const } as unknown as T;
}
