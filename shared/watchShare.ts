// 0016: a watchlist shared as a link (/w?s=AAPL,MSFT,…). The client and the worker both read the list through
// `parseWatchShare`, so the page and its unfurl always agree on which companies are in it. No accounts: the list
// lives only in the URL.
import { cmp } from "./clock";

/** The most symbols a shared list carries (the ticket's cap; the unfurl reads one cached feed call per symbol). */
export const WATCH_SHARE_MAX = 40;
/** How many of a list's symbols the unfurl reads dates for (it names three; see `feedNext` for the budget). */
export const WATCH_SHARE_LOOKUP = 8;
const SYM = /^[A-Z][A-Z.\-]{0,9}$/;

/** Upper-cased, de-duplicated symbols the universe knows, in the order given, at most `WATCH_SHARE_MAX`.
 *  Junk, unknown and repeated symbols are dropped; an empty or missing list gives []. */
export function parseWatchShare(raw: string | null | undefined, known: (s: string) => boolean): string[] {
  const out: string[] = [];
  for (const part of (raw ?? "").toUpperCase().split(/[,\s]+/)) {
    if (out.length >= WATCH_SHARE_MAX) break;
    if (SYM.test(part) && !out.includes(part) && known(part)) out.push(part);
  }
  return out;
}

/** The app path of a shared list, base-relative ("/w?s=AAPL,MSFT"); feed it to `href()` for a full link. */
export const watchSharePath = (syms: string[]) => `/w?s=${syms.slice(0, WATCH_SHARE_MAX).join(",")}`;

export interface ShareNext { s: string; date: string; projected?: boolean }

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Thu Jan 28" with no Intl (LESSONS 2026-11-02: Intl in a per-item loop is slow on Workers). */
export function shortDay(day: string): string {
  const d = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)));
  return `${WD[d.getUTCDay()]} ${MO[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

const names = (syms: string[]) => (syms.length <= 3 ? syms.join(", ") : `${syms.slice(0, 3).join(", ")} and ${syms.length - 3} more`);

/**
 * The unfurl's words. `next` is each symbol's next report on or after today, or null when the dates couldn't be
 * read (then the description names the companies and claims nothing about dates). A projected date is said as
 * "around … (not confirmed)", never as a fact. Only the first `WATCH_SHARE_LOOKUP` symbols are read, so a longer list
 * says "among the first 8".
 */
export function watchShareText(syms: string[], next: ShareNext[] | null, today: string): { title: string; desc: string } {
  const n = syms.length;
  const title = `${n} ${n === 1 ? "earnings report" : "earnings"} to watch · Metaphases`;
  const tail = "A shared watchlist on Metaphases: when each company reports, how it has moved before. Explained, never advice.";
  if (!next) return { title, desc: `${names(syms)}. ${tail}` };
  const up = next.filter((x) => x.date >= today && syms.includes(x.s)).sort((a, b) => cmp(a.date, b.date) || syms.indexOf(a.s) - syms.indexOf(b.s));
  // Past the lookup, "no dates" would only be true of the first few: claim nothing then.
  if (!up.length && n > WATCH_SHARE_LOOKUP) return { title, desc: `${names(syms)}. ${tail}` };
  if (!up.length) return { title, desc: `${names(syms)}. No report dates are out yet for ${n === 1 ? "it" : "these"}. ${tail}` };
  const say = (x: ShareNext) => (x.projected ? `${x.s} around ${shortDay(x.date)} (not confirmed)` : `${x.s} ${x.date === today ? "today" : shortDay(x.date)}`);
  const among = n > WATCH_SHARE_LOOKUP ? ` among the first ${WATCH_SHARE_LOOKUP}` : "";
  return { title, desc: `Next up${among}: ${up.slice(0, 3).map(say).join(", ")}. ${tail}` };
}
