import type { TickerResponse } from "../../shared/types";
import { MONTHS, parse } from "./dates";

/** "Mar 22" in a sentence (fmtShort is the uppercase eyebrow form). */
const mmmD = (d: string) => `${MONTHS[parse(d).getMonth()].slice(0, 3)} ${parse(d).getDate()}`;

/**
 * 0237: a stock held directly that isn't in `data/universe.json` and has no row in Compass's nine-week window. Before,
 * every one read "We don't follow X yet", even KB Home, which has a full sheet and simply reports after the window.
 * Its sheet says which case it is, so the line says what's true.
 */
export type OutsideKind =
  | { kind: "pending" }
  | { kind: "unreached" }
  | { kind: "unfollowed" }
  | { kind: "later"; date: string; projected: boolean }
  | { kind: "unlisted"; date: string; projected: boolean }
  | { kind: "undated"; around?: string };

type Sheet = Pick<TickerResponse, "profile" | "next" | "history"> | null | undefined;

export function classifyOutside(sheet: Sheet, error: string | null | undefined, today: string, to: string): OutsideKind {
  if (!sheet) return error ? { kind: "unreached" } : { kind: "pending" };
  const n = sheet.next;
  if (!sheet.profile && !n && !(sheet.history?.length)) return { kind: "unfollowed" };
  if (n?.date && !n.undated && !n.overdue && n.date >= today) {
    const projected = !!(n.projected || n.closed);
    return n.date > to ? { kind: "later", date: n.date, projected } : { kind: "unlisted", date: n.date, projected };
  }
  return { kind: "undated", ...(n?.around ? { around: n.around } : {}) };
}

/** The line for every kind but "unfollowed" (those are grouped) and "pending" (nothing yet). */
export function outsideLine(s: string, k: OutsideKind): string | null {
  const day = (d: string, p: boolean) => `${p ? "around " : ""}${mmmD(d)}`;
  switch (k.kind) {
    case "later": return `${s} doesn't report in the next two months (next: ${day(k.date, k.projected)}).`;
    case "unlisted": return `${s} reports ${k.projected ? "around" : "on"} ${mmmD(k.date)}, but it isn't on our calendar, so its money isn't counted above.`;
    case "undated": return `We haven't found ${s}'s next report date yet.${k.around ? ` It usually reports ${k.around}.` : ""}`;
    case "unreached": return `We couldn't look up ${s}'s next report just now.`;
    default: return null;
  }
}
