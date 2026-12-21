// 0026: which days of a window didn't load. Calendar warnings name a failed day ("Couldn't load 2026-10-27 — …",
// from the worker) or a failed week chunk ("Couldn't load 2026-10-10–2026-10-16 — …", from src/lib/api.ts).
// Chunks overlap and repeat each other's warnings, so days are deduped; weekends and NYSE holidays never count.
import { HOLIDAYS } from "../../shared/market";
import { isGoneWarning } from "../../shared/feedHorizon";
import { isFiguresWarning } from "../../shared/figuresUnread";
const CLOSED = new Set(HOLIDAYS.map((h) => h.date));
const DAY = /(\d{4}-\d{2}-\d{2})(?:\s*[–-]\s*(\d{4}-\d{2}-\d{2}))?/;
const next = (d: string) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const weekday = (d: string) => { const w = new Date(d + "T12:00:00Z").getUTCDay(); return w !== 0 && w !== 6; };

const isLoadWarning = (w: string) => /^Couldn't load/.test(w);

function daysOf(warnings: readonly string[], from: string, to: string, keep: (w: string) => boolean): string[] {
  const out = new Set<string>();
  for (const w of warnings) {
    if (!keep(w)) continue;
    const m = DAY.exec(w);
    if (!m) continue;
    const end = m[2] ?? m[1];
    for (let d = m[1]; d <= end; d = next(d)) if (d >= from && d <= to && weekday(d) && !CLOSED.has(d)) out.add(d);
  }
  return [...out].sort();
}

/**
 * Days whose numbers are incomplete: the day didn't load at all ("Couldn't load …"), or its rows loaded but some
 * company-dated figures didn't ("Figures for <day> didn't load", 0129). Anything that totals reports (the season
 * strip and scoreboard, Retrace) is then only a floor and says "at least" and "partial" (0131).
 */
export const missingDays = (warnings: readonly string[], from: string, to: string, loading?: readonly string[]): string[] =>
  [...new Set([...daysOf(warnings, from, to, (w) => isLoadWarning(w) || isFiguresWarning(w)), ...loadingOf(loading).filter((d) => d >= from && d <= to)])].sort();

/** 0129/0131: days whose rows themselves didn't load. The calendar marks only these; a figures-only day lists its rows. */
export const failedDays = (warnings: readonly string[], from: string, to: string): string[] => daysOf(warnings, from, to, isLoadWarning);

/** 0047: only a real failure is worth a quiet retry. A pending count (overseas names still being checked) isn't one. */
/** 0118: a day the data feed has dropped can't come back by asking again, so it alone never triggers a retry. */
export const needsRetry = (data: { warnings?: readonly string[] } | null | undefined) => (data?.warnings ?? []).some((w) => !isGoneWarning(w));

/** 0061: re-reads while the Nasdaq cross-check fills the days on screen (its builder takes 2 days per colo per minute,
 *  so a cold 10-day window takes about 5 minutes). */
export const CHECK_TRIES = 8;
/** 0177 bounce 1: re-reads of an answer marked `warming`. */
export const WARM_TRIES = 2;
const WARM_DELAY = 5000;
const CHECK_DELAY = 40_000;

/**
 * When useApi should quietly ask again, or null when the answer is final. A partial failure is retried twice,
 * quickly (0026). With `recheck` (the calendar page only), a calendar whose days on screen haven't been
 * cross-checked yet (`uncheckedDays`) is re-read every 40 s, a few times at most, so the flags and
 * Nasdaq-filled sessions arrive without a reload (0061).
 */
export function retryDelay(data: { warnings?: readonly string[]; uncheckedDays?: readonly string[]; loadingDays?: readonly string[]; warming?: readonly string[]; next?: { unchecked?: true } | null } | null | undefined, attempt: number, recheck = false): number | null {
  // 0198: a day still loading is asked for on the same two quick re-reads as a failure; the worker answers the second
  // (`_r=2`) with "Couldn't load" if the day still can't be read, so the last word is never "loading" forever.
  if (needsRetry(data) || loadingOf(data?.loadingDays).length) return attempt < 2 ? 4000 * (attempt + 1) : null;
  // 0177 bounce 1: a calendar read that found its days uncached read them first and the rest after; the next read is
  // warm and complete. Twice at most (a two-week range can warm over two reads).
  // Past those, the answer still gets the Nasdaq re-checks below (self-review: a third warming answer stopped them).
  if ((data?.warming?.length ?? 0) > 0 && attempt < WARM_TRIES) return WARM_DELAY;
  // 0114: a sheet whose next report's time couldn't be checked against Nasdaq's day yet asks again too.
  if (recheck && ((data?.uncheckedDays?.length ?? 0) > 0 || !!data?.next?.unchecked)) return attempt < CHECK_TRIES ? CHECK_DELAY : null;
  return null;
}

/** 0061: the unchecked days worth mentioning (a market holiday has nothing to compare). */
export const checkingOf = (days: readonly string[] | undefined) => (days ?? []).filter((d) => weekday(d) && !CLOSED.has(d));
/** 0198: the days still loading worth showing as such (a market holiday is closed whether or not the feed answered). */
export const loadingOf = (days: readonly string[] | undefined) => checkingOf(days);

/**
 * 0114 bounce 3: Nasdaq's cross-check days are fetched in a request of their own (`/api/xcheck/fill`), because a
 * calendar read already uses the worker's 50 subrequests. Ask when an answer is marked `fill`, at most once a minute
 * per tab (the worker also takes one fill per data centre per minute).
 */
export const FILL_EVERY_MS = 60_000;
export const shouldAskFill = (body: { fill?: 1 } | null | undefined, now: number, last: number) => !!body?.fill && now - last >= FILL_EVERY_MS;
export const fillPath = (base: string, from: string, to: string) => `${base}/api/xcheck/fill?from=${from}&to=${to}`;
