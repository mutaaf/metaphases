import type { TickerResponse } from "../../shared/types";
import { MONTHS, parse } from "./dates";

/** "Mar 22" in a sentence (fmtShort is the uppercase eyebrow form). */
const mmmD = (d: string) => { const p = parse(d); return `${MONTHS[p.getMonth()].slice(0, 3)} ${p.getDate()}`; };

/**
 * 0237: a stock held directly that isn't in `data/universe.json` and has no row in Compass's nine-week window. Before,
 * every one read "We don't follow X yet", even KB Home, which has a full sheet and simply reports after the window.
 * Its sheet says which case it is, so the line says what's true.
 */
export type OutsideKind =
  | { kind: "pending" }
  | { kind: "recent" }
  | { kind: "unreached" }
  | { kind: "unfollowed" }
  | { kind: "later"; date: string; projected: boolean }
  | { kind: "unlisted"; date: string; projected: boolean }
  | { kind: "undated"; around?: string };

type Sheet = Pick<TickerResponse, "profile" | "next" | "history"> & Partial<Pick<TickerResponse, "quote" | "chart" | "warnings">>;

/**
 * Review: the worker settles every upstream, so a Finnhub outage returns an empty sheet with these warnings. An empty
 * sheet means "we have nothing on it" only when none of them is there (an unknown symbol gets clean empty answers).
 */
const DOWN = ["Company profile unavailable.", "Upcoming date unavailable.", "Earnings history unavailable."];

/**
 * `to`: the window's last day. `calendarPartial`: the calendar still has days loading or failed, so a missing in-window
 * row may just not be read yet (said nothing until it settles).
 */
export function classifyOutside(sheet: Sheet | null | undefined, error: string | null | undefined, today: string, to: string, calendarPartial = false): OutsideKind {
  if (!sheet) return error ? { kind: "unreached" } : { kind: "pending" };
  const n = sheet.next;
  // A report from the last day or two whose figures aren't in: its sheet says so; no "next date" line here. Live check:
  // `justReported` alone isn't that (KB Home carries its Dec 22 report, figures in, beside a known Mar 22 next date).
  if (n?.status) return { kind: "recent" };
  if (!sheet.profile && !n && !sheet.history?.length && !sheet.quote && !sheet.chart) {
    return sheet.warnings?.some((w) => DOWN.includes(w)) ? { kind: "unreached" } : { kind: "unfollowed" };
  }
  if (n?.date && !n.undated && !n.overdue && n.date >= today) {
    const projected = !!(n.projected || n.closed);
    if (n.date > to) return { kind: "later", date: n.date, projected };
    return calendarPartial ? { kind: "pending" } : { kind: "unlisted", date: n.date, projected };
  }
  return { kind: "undated", ...(n?.around ? { around: n.around } : {}) };
}

/** The line for every kind but "unfollowed" (those are grouped), "pending" and "recent" (nothing to say here). */
export function outsideLine(s: string, k: OutsideKind, to: string): string | null {
  const day = (d: string, p: boolean) => `${p ? "around " : ""}${mmmD(d)}`;
  switch (k.kind) {
    case "later": return `${s} doesn't report by ${mmmD(to)} (next: ${day(k.date, k.projected)}).`;
    case "unlisted": return `${s} reports ${k.projected ? "around" : "on"} ${mmmD(k.date)}, but it isn't in this list, so its money isn't counted above.`;
    case "undated": return `We haven't found ${s}'s next report date yet.${k.around ? ` It usually reports ${k.around}.` : ""}`;
    case "unreached": return `We couldn't look up ${s}'s next report just now.`;
    default: return null;
  }
}
