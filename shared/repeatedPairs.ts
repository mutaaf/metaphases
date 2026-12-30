// 0245: two reports of one company never carry the same estimate AND the same actual. When the history holds such a
// pair twice, one of the rows has borrowed another quarter's figures (Delta, Nasdaq down: Finnhub's `stock/earnings`
// gave its Dec 2025 quarter the Mar 2026 quarter's 0.5783 → 0.64, so Jan 13 read +10.7% when Delta printed $1.55).
// Nothing in our sources says which row owns the pair, so neither keeps it: both read "—" (no grade, out of the beat
// count) and the sheet says why. Dates, sessions and price moves are untouched: they come from other sources.
import type { Reaction } from "./types";

const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** The rows whose non-null estimate/actual pair another row repeats (in history order). */
export function repeatedPairRows(history: readonly Reaction[]): Reaction[] {
  const out: Reaction[] = [];
  history.forEach((h, i) => {
    if (h.epsE == null || h.epsA == null || h.cur) return;
    const twin = history.some((o, j) => j !== i && o.epsE != null && o.epsA != null && !o.cur && same(o.epsE, h.epsE as number) && same(o.epsA, h.epsA as number));
    if (twin) out.push(h);
  });
  return out;
}

/** The sheet's note for blanked rows: names their quarters (or days), and blames our sources, never the company (0231). */
export function repeatedPairNote(rows: readonly Reaction[]): string | null {
  if (rows.length < 2) return null;
  const names = rows.map((h) => (/^\d{4}-\d{2}-\d{2}$/.test(h.date) ? `${h.period} (${dayWords(h.date)})` : h.period));
  return `Our sources gave ${listWords(names)} the same EPS estimate and actual, so one of them belongs to another quarter. We can't tell which, so neither is shown or counted.`;
}

/** Blanks every repeated pair in place (estimate, actual, surprise, basis flag, printed figure) and returns the note, if any. */
export function blankRepeatedPairs(history: Reaction[]): string | null {
  const rows = repeatedPairRows(history);
  for (const h of rows) {
    h.epsE = null; h.epsA = null; h.surprisePct = null;
    delete h.basis; delete h.why; delete h.printed; delete h.excludes;
  }
  return repeatedPairNote(rows);
}

function dayWords(d: string): string {
  return new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
function listWords(xs: string[]): string {
  return xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}
