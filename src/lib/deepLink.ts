// 0025: a shared link (a ticker sheet, a day drawer, Hype Check, Today, a shared watchlist) must render what was
// shared. Landing on one of these never opens the "How do you invest?" picker; the lens defaults to
// Everyday with a small inline switch instead.
import { isRealDay, SHARE_DAY } from "../../shared/dayPath";

/** The share-URL ticker shape; App.tsx rewrites a matching /t/<sym> to /?t=<SYM>. */
export const SHARE_TICKER = /^\/t\/([A-Za-z.\-]{1,10})$/;

/** A real calendar day in the day drawer's share shape (YYYY-MM-DD); "2026-13-45" and "tuesday" aren't. 0065. */
export const isISODay = isRealDay;
/** 0009: the day share URL; App.tsx rewrites a real /d/<day> to /?day=<day>. */
export { SHARE_DAY };

// Exact routes, like App.tsx: a URL the app doesn't route as a share link (/t/123, /check/) keeps the picker.
export function isDeepLink(path: string, search: string): boolean {
  if (SHARE_TICKER.test(path) || /^\/w\/[^/]+/.test(path) || SHARE_DAY.test(path)) return true;
  if (path === "/check" || path === "/today" || path === "/w") return true; // 0016: /w?s= is a shared watchlist
  // 0065: the day drawer's own share URL (?day=YYYY-MM-DD) is a shared link too.
  if (path === "/") { const q = new URLSearchParams(search); return !!q.get("t") || isISODay(q.get("day")); }
  return false;
}

/**
 * 0130: a shared day link (?day=) moves the calendar to that day before its drawer opens. `rangeOf(anchor)` is the
 * range the recipient's view reads for an anchor (their month, week or day), and `fallback` the anchor with no ?d=.
 * When that range doesn't hold the shared day (last month's, next month's, or a ?d= the sender's month arrows
 * left that a week-view recipient can't see), returns the search with ?d= set to the day. Otherwise null: the day
 * is already on screen, so the range (and a reload of a padding-day drawer) stays where it was.
 */
export function sharedDaySearch(search: string, rangeOf: (anchor: string) => [string, string], fallback: string): string | null {
  const q = new URLSearchParams(search);
  const day = q.get("day");
  if (!isISODay(day)) return null;
  const d = q.get("d");
  const [from, to] = rangeOf(isISODay(d) ? d : fallback);
  if (from <= day && day <= to) return null;
  q.set("d", day);
  return `?${q}`;
}
