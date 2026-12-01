// 0053: how a quarter is named on screen.
//
// Finnhub numbers every company's fiscal quarters with the year its fiscal year *ends* ("Q3 2027" for Home Depot's
// quarter to Nov 1, 2026), but many retailers name the fiscal year by the year it *starts* (Home Depot, Ross, Lowe's,
// Target: "fiscal 2026 third quarter"), while others (TJX, Walmart, NVIDIA) use the year it ends. One label can't
// follow both, so we never print the feed's year: a quarter is named by its number and the month it ends
// ("Q3, quarter ending Oct 2026"), which no company's release contradicts. The months come from Nasdaq's
// `fiscalQtrEnd` on the company's newest report, counted forward or back by the time between report dates. The
// feed's `year` stays a matching key only (overrides, caches).

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const KEY = /^(\d{4})-(\d{2})$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-10" → "Oct 2026"; anything else → "". */
export function periodWords(key: string | null | undefined): string {
  const m = typeof key === "string" ? KEY.exec(key) : null;
  return m && +m[2] >= 1 && +m[2] <= 12 ? `${MONTHS[+m[2] - 1]} ${m[1]}` : "";
}

/** "Q3, quarter ending Oct 2026", or just "Q3" when the months aren't known. Never the feed's fiscal year. */
export function quarterLabel(quarter: number, periodEnd?: string | null): string {
  const w = periodWords(periodEnd);
  return w ? `Q${quarter}, quarter ending ${w}` : `Q${quarter}`;
}

/** Farthest a report may be from the anchor (in quarters) and still be counted from it. */
const MAX_QUARTERS = 4;

type Seq = { quarter?: unknown; year?: unknown };
const seqOf = (x: Seq | null | undefined) =>
  x && Number.isInteger(x.year) && Number.isInteger(x.quarter) && (x.quarter as number) >= 1 && (x.quarter as number) <= 4 ? (x.year as number) * 4 + (x.quarter as number) - 1 : null;

/**
 * The fiscal month (YYYY-MM) that the quarter reported on `date` ends in, counted from `anchor`: Nasdaq's newest
 * report (`key` = its `fiscalQtrEnd` as YYYY-MM, `reported` = the day it came out, and the feed's own `quarter`/`year`
 * for it when known). The feed numbers one company's quarters consistently, so with both numbers the count is exact;
 * otherwise it rounds the gap between report days / 91.3 (as `matchQuarters` does), which a 45-day or 140-day gap
 * would misread. Null with no anchor, no date, or more than a year away.
 */
export function periodEndOf(anchor: ({ key: string | null; reported: string } & Seq) | null | undefined, date: string | null | undefined, target?: Seq): string | null {
  if (!anchor || !anchor.key || !DAY.test(anchor.reported) || typeof date !== "string" || !DAY.test(date)) return null;
  const m = KEY.exec(anchor.key);
  if (!m) return null;
  const a = seqOf(anchor), t = seqOf(target);
  const k = a != null && t != null ? t - a : Math.round((Date.parse(date) - Date.parse(anchor.reported)) / 86400000 / 91.3);
  if (!Number.isFinite(k) || Math.abs(k) > MAX_QUARTERS) return null;
  const idx = +m[1] * 12 + (+m[2] - 1) + 3 * k;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

/** 0053: a history label built before this change ("Q3 2027", the feed's fiscal year) loses the year; others pass. */
export const periodText = (p: string) => p.replace(/^(Q[1-4]) \d{4}$/, "$1");
