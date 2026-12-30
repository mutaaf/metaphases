// 0245: two reports of one company never carry the same estimate AND the same actual. When the history holds such a
// pair twice, one of the rows has borrowed another quarter's figures (Delta, Nasdaq down: Finnhub's `stock/earnings`
// gave its Dec 2025 quarter the Mar 2026 quarter's 0.5783 → 0.64, so Jan 13 read +10.7% when Delta printed $1.55).
// A row whose pair our own settled sources (the company's release, a settled day) or the report just out supply keeps
// it, and only the other rows lose it. With no such row nothing says which row owns the pair, so none keeps it. Blanked
// rows read "—" (no grade, out of the beat count) and the sheet says why. Dates, sessions and price moves are untouched:
// they come from other sources.
import type { Reaction } from "./types";

const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const pairOf = (h: Reaction) => (h.epsE == null || h.epsA == null || h.cur ? null : [h.epsE, h.epsA] as const);

/** Groups of rows (history order) that share a non-null estimate/actual pair; own-currency rows never take part. */
export function repeatedPairGroups(history: readonly Reaction[]): Reaction[][] {
  const groups: Reaction[][] = [];
  const seen = new Set<Reaction>();
  history.forEach((h, i) => {
    const p = pairOf(h);
    if (!p || seen.has(h)) return;
    const g = [h, ...history.slice(i + 1).filter((o) => { const q = pairOf(o); return !!q && same(q[0], p[0]) && same(q[1], p[1]); })];
    if (g.length > 1) { g.forEach((x) => seen.add(x)); groups.push(g); }
  });
  return groups;
}

/** The rows a repeat leaves without figures (every row of a group, except those `verified` supplies). */
export function repeatedPairRows(history: readonly Reaction[], verified: ReadonlySet<Reaction> = new Set()): Reaction[] {
  return repeatedPairGroups(history).flatMap((g) => { const v = g.filter((h) => verified.has(h)); return v.length ? g.filter((h) => !verified.has(h)) : g; });
}

/**
 * Blanks every repeated pair in place (estimate, actual, surprise, basis flag, printed figure) and returns the blanked rows
 * and one note per repeat, blaming our sources, never the company (0231).
 */
export function blankRepeatedPairs(history: Reaction[], verified: ReadonlySet<Reaction> = new Set()): { rows: Reaction[]; notes: string[] } {
  const rows: Reaction[] = [], notes: string[] = [];
  for (const g of repeatedPairGroups(history)) {
    const kept = g.filter((h) => verified.has(h));
    const out = kept.length ? g.filter((h) => !verified.has(h)) : g;
    if (!out.length) continue; // two verified rows: our own sources stand
    notes.push(kept.length
      ? `Our sources gave ${listWords(out.map(name))} the EPS estimate and actual of ${name(kept[0])}, so ${out.length > 1 ? "those figures aren't" : "that figure isn't"} shown or counted.`
      : `Our sources gave ${listWords(g.map(name))} the same EPS estimate and actual, which two reports never share. We can't tell which report they belong to, so they're not shown or counted.`);
    for (const h of out) {
      h.epsE = null; h.epsA = null; h.surprisePct = null;
      delete h.basis; delete h.why; delete h.printed; delete h.excludes;
      rows.push(h);
    }
  }
  return { rows, notes };
}

/** "Q1 (Apr 8, 2026)"; an undated feed row is its label alone. */
function name(h: Reaction): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(h.date)) return h.period;
  const day = new Date(h.date + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `${h.period} (${day})`;
}
function listWords(xs: string[]): string {
  return xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}
