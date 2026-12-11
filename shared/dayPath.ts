// 0009: the day share URL. `/d/YYYY-MM-DD` opens that day's drawer (the client rewrites it to `/?day=`) and unfurls
// with the day's card. Tiny on purpose: the client's main bundle imports it.

/** The day share URL's path shape (the captured part may not be a real day: check with `isRealDay`). */
export const SHARE_DAY = /^\/d\/([^/]*)\/?$/;

/** A real calendar day in YYYY-MM-DD ("2026-13-45" and "tuesday" aren't). 0065. */
export function isRealDay(v: string | null | undefined): v is string {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
