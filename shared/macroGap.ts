// 0166: FRED publishes next year's release schedule late, so past a point the economic calendar simply doesn't
// know the jobs, CPI and retail-sales dates yet. `knownThrough` is the last date FRED returned for any of its releases
// (FOMC dates are ours, from shared/market.ts, so they never count). Taking the last of them, not just jobs/CPI/retail,
// keeps the line off days FRED does cover (Dec 17-22 sit before the known Dec 23 PCE/GDP). A day after it, and before
// the next FOMC, says so instead of reading as a quiet stretch.
import type { MacroEvent } from "./types";

export const MACRO_UNPUBLISHED = "Jobs, inflation and retail-sales dates for this stretch aren't published yet.";

/** Last FRED release date in the events, or null when there are none (FRED failed or returned nothing). */
export function macroKnownThrough(events: Pick<MacroEvent, "key" | "date">[]): string | null {
  let last: string | null = null;
  for (const e of events) if (e.key !== "fomc" && (last == null || e.date > last)) last = e.date;
  return last;
}

/** The unpublished stretch: the day after `knownThrough` up to the day before the next FOMC after it (open-ended
 *  when no FOMC follows). Null when nothing is known, so a failed FRED read shows its own warning, not this. */
export function macroUnpublishedRange(knownThrough: string | null | undefined, events: Pick<MacroEvent, "key" | "date">[]): { from: string; until: string | null } | null {
  if (!knownThrough) return null;
  const fomc = events.filter((e) => e.key === "fomc" && e.date > knownThrough).map((e) => e.date).sort()[0] ?? null;
  return { from: nextDay(knownThrough), until: fomc };
}

/** Does `day` fall in the unpublished stretch and carry no real release of its own? */
export function macroUnpublishedOn(day: string, knownThrough: string | null | undefined, events: Pick<MacroEvent, "key" | "date">[]): boolean {
  const r = macroUnpublishedRange(knownThrough, events);
  if (!r || day < r.from || (r.until != null && day >= r.until)) return false;
  return !events.some((e) => e.date === day);
}

function nextDay(d: string): string {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}
