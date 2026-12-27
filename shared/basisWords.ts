import { sameCents } from "./reported";
import type { Reaction } from "./types";

/**
 * 0094: a judged quarter with no percentage (a negative or near-zero base) says what happened in words.
 * null when the row has a percentage, isn't judged ("basis differs") or lacks a figure.
 */
export function surpriseWords(r: Pick<Reaction, "epsE" | "epsA" | "surprisePct" | "basis">): string | null {
  if (r.basis || r.surprisePct != null || r.epsE == null || r.epsA == null) return null;
  const e = r.epsE, a = r.epsA;
  // 0151 + 0165: figures that print as the same cents are in line, as the chips say, never a beat.
  if (sameCents(a, e)) return "in line";
  if (e < 0 && a > 0) return "turned a profit";
  if (e < 0 && a === 0) return "broke even";
  if (e < 0 && a < 0 && a !== e) return a > e ? "smaller loss" : "bigger loss";
  if (e >= 0 && a < 0) return "posted a loss";
  return a > e ? "beat" : "missed";
}


/** 0094: why a quarter reads "basis differs". FFO is named only for a REIT; no other company is told it reported FFO or per ADR. */
export function basisFootnote(reit: boolean): string {
  return reit
    ? "for example funds from operations (FFO) against net income a share"
    : "the estimate and the result look like different measures, such as adjusted profit against GAAP profit";
}

/** 0173: the footnote for a history row with an actual but no estimate (a settled report with no feed-basis bar, JBL
 *  Sep 30: Nasdaq's $3.89 isn't the $4.40's basis), so its "—" never reads as a figure that failed to load. */
export function noBarFootnote(history: Pick<Reaction, "epsE" | "epsA" | "basis">[]): string | null {
  return history.some((r) => !r.basis && r.epsA != null && r.epsE == null)
    ? "\"—\" before an actual: our sources didn't carry an estimate on the same basis as the company's figure for that report, so it isn't a beat or a miss and isn't in the beat record."
    : null;
}

/** 0173 review: the calendar row's "—" estimate beside an actual, explained in its title (the sheet has the footnote). */
export const NO_BAR_TITLE = "Our sources didn't carry an estimate on the same basis as the company's figure for this report, so it isn't a beat or a miss.";

/** 0195: the sheet's footnote for each quarter the company prints no figure for (its row reads "—"), with the company's reason. */
export function unprintedNotes(history: Pick<Reaction, "date" | "period" | "epsA" | "unprinted">[], label: (r: Pick<Reaction, "date" | "period">) => string): { key: string; text: string }[] {
  return history.filter((r) => r.unprinted && r.epsA == null).map((r) => ({ key: `np-${r.date}`, text: `"—" for ${label(r)}: ${r.unprinted}` }));
}
