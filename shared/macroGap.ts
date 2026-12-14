// 0166: FRED publishes next year's release schedule late, so past a point the economic calendar simply doesn't
// know the jobs, CPI and retail-sales dates yet. `knownThrough` is where FRED's schedule stops vouching for them:
// - no later than the last date FRED returned for any release (Dec 17-22 sit before the known Dec 23 PCE/GDP, so
//   they're covered, not unpublished);
// - no later than 21 days past each of jobs, CPI and retail's last date (monthly releases can't be missing within
//   three weeks of the last one), so one agency's early 2027 schedule can't hide another's gap;
// - unknown (null) when any of those three came back empty, or when FRED reaches within 35 days of the window we
//   ask it for: then the edge is our query's, not FRED's, and "not published" would be false.
// FOMC dates are ours (shared/market.ts) and never count.
import type { MacroEvent } from "./types";
import { HOLIDAYS } from "./market";

export const MACRO_UNPUBLISHED = "Jobs, inflation and retail-sales dates for this stretch aren't published yet.";
export const KNOWN_KEYS = ["jobs", "cpi", "retail"] as const;
const MONTHLY_SLACK = 21;
const HORIZON_SLACK = 35;

type Ev = Pick<MacroEvent, "key" | "date">;

/** Where FRED's schedule stops vouching for jobs/CPI/retail dates, or null when that's unknown (see above). */
export function macroKnownThrough(events: Ev[], horizon?: string): string | null {
  const fred = events.filter((e) => e.key !== "fomc");
  if (!fred.length) return null;
  let kt = fred.reduce((a, e) => (e.date > a ? e.date : a), fred[0].date);
  for (const k of KNOWN_KEYS) {
    const ds = fred.filter((e) => e.key === k).map((e) => e.date).sort();
    if (!ds.length) return null;
    const cap = addDays(ds[ds.length - 1], MONTHLY_SLACK);
    if (cap < kt) kt = cap;
  }
  if (horizon && kt >= addDays(horizon, -HORIZON_SLACK)) return null;
  return kt;
}

const closed = (d: string) => { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); return w === 0 || w === 6 || HOLIDAYS.some((h) => h.date === d); };

/** The unpublished stretch: the first trading day after `knownThrough` up to the day before the next FOMC after it
 *  (open-ended when no FOMC follows). Null when nothing is known, so a failed FRED read shows its own warning only. */
export function macroUnpublishedRange(knownThrough: string | null | undefined, events: Ev[]): { from: string; until: string | null } | null {
  if (!knownThrough) return null;
  let from = addDays(knownThrough, 1);
  while (closed(from)) from = addDays(from, 1);
  const until = events.filter((e) => e.key === "fomc" && e.date > knownThrough).map((e) => e.date).sort()[0] ?? null;
  if (until != null && from >= until) return null;
  return { from, until };
}

/** Does trading day `day` fall in the unpublished stretch and carry no real release of its own? */
export function macroUnpublishedOn(day: string, knownThrough: string | null | undefined, events: Ev[]): boolean {
  const r = macroUnpublishedRange(knownThrough, events);
  if (!r || closed(day) || day < r.from || (r.until != null && day >= r.until)) return false;
  return !events.some((e) => e.date === day);
}

/** Any trading day of `days` in the stretch. */
export function macroUnpublishedAny(days: string[], knownThrough: string | null | undefined, events: Ev[]): boolean {
  return days.some((d) => macroUnpublishedOn(d, knownThrough, events));
}

function addDays(d: string, n: number): string {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
