import type { Session } from "../../shared/types";
import { PHASE_LABEL, sessionText } from "./sessionText";

/** 0008: the calendar's "Time of day" filter. "" = any time; "tba" = no session announced. */
export type TimeFilter = "" | "bmo" | "dmh" | "amc" | "tba";

export const TIME_FILTERS: { key: TimeFilter; label: string }[] = [
  { key: "", label: "Any time" },
  { key: "bmo", label: PHASE_LABEL.bmo },
  { key: "dmh", label: PHASE_LABEL.dmh },
  { key: "amc", label: PHASE_LABEL.amc },
  { key: "tba", label: PHASE_LABEL[""] },
];

/** A saved value that isn't one of the filters (an older or hand-edited save) is no filter. */
export const cleanTime = (t: unknown): TimeFilter => (TIME_FILTERS.some((f) => f.key === t) ? (t as TimeFilter) : "");

/** Whether a row with session `h` passes the time filter. An unknown saved value filters nothing. */
export function keepTime(t: TimeFilter, h: Session): boolean {
  if (t === "tba") return h === "";
  if (t === "bmo" || t === "dmh" || t === "amc") return h === t;
  return true;
}

/** The filter button's suffix ("" when no time filter is on). Short: the button must fit at 390px. */
export const timeFilterLabel = (t: TimeFilter): string => (t === "tba" ? PHASE_LABEL[""] : t === "bmo" || t === "dmh" || t === "amc" ? PHASE_LABEL[t] : "");

/**
 * A row's time of day in words, for accessible names and tooltips. A blank session is "time not announced",
 * unless it's blank only because the feed's session is held back for a re-check (0114, `hu`) or contested by
 * the two calendars (0062, `fh`).
 */
export function timeWords(e: { h: Session; hs?: "n" | "h"; fh?: Session; hu?: 1 }): string {
  if (e.h) return sessionText(e.h, e.hs).toLowerCase();
  return e.hu ? "time being checked" : e.fh ? "time unconfirmed" : "time not announced";
}
