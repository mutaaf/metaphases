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
