import { describe, expect, it } from "vitest";
import { notInFilingsYet, quarterTrendNote } from "../../shared/depth";
import type { Reaction } from "../../shared/types";

// 0236: the quarterly card's footnote points at the reaction table that renders ABOVE it, says its EPS is derived
// (it matches neither the printed basic nor diluted figure), and says when the newest reported quarter isn't filed yet.

const r = (date: string, period: string, surprisePct: number | null = 1): Reaction => ({ date, session: "amc", period, epsE: 1, epsA: 1.01, surprisePct, move: 1 });

describe("quarterTrendNote", () => {
  it("never sends readers to a table 'below' (the reaction table renders above the card)", () => {
    const note = quarterTrendNote(true);
    expect(note).not.toMatch(/below/);
    expect(note).toContain("reaction table above");
  });
  it("calls EPS derived, not straight from the filings, and keeps the revenue caveat", () => {
    const note = quarterTrendNote(false);
    expect(note).toMatch(/approximate/);
    expect(note).toMatch(/may not match the basic or diluted EPS the company prints/);
    expect(note).toContain("sales per share × shares outstanding");
    expect(note).not.toMatch(/reaction table/);
  });
});

describe("notInFilingsYet", () => {
  it("KBH: reported the Nov 2026 quarter on Dec 17, card ends at Aug 31 → names the Nov ’26 quarter", () => {
    expect(notInFilingsYet("2026-08-31", [r("2026-12-17", "Nov 2026"), r("2026-09-23", "Aug 2026")])).toBe("The Nov ’26 quarter isn’t in these figures yet: they come from filings, which can trail the results release.");
  });
  it("NVDA: newest report is the card's last quarter (Jul 2026 vs Jul 26) → nothing", () => {
    expect(notInFilingsYet("2026-07-26", [r("2026-08-26", "Jul 2026"), r("2026-05-20", "Apr 2026")])).toBeNull();
  });
  it("a 52/53-week quarter Nasdaq labels a month earlier (Jan 3 → 'Dec 2025') is not pending", () => {
    expect(notInFilingsYet("2026-01-03", [r("2026-02-10", "Dec 2025")])).toBeNull();
  });
  it("a fallback label ('Q3') falls back to the gap: a later report than the last period's own names its date", () => {
    expect(notInFilingsYet("2026-08-31", [r("2026-12-17", "Q4"), r("2026-09-23", "Q3")])).toBe("The quarter reported Dec 17 isn’t in these figures yet: they come from filings, which can trail the results release.");
    expect(notInFilingsYet("2026-08-31", [r("2026-09-23", "Q3")])).toBeNull();
  });
  it("an undated fallback row (date = its label) never hides the line (review)", () => {
    expect(notInFilingsYet("2026-08-31", [r("Q3", "Q3"), r("2026-12-17", "Q4"), r("2026-09-23", "Q3")])).toMatch(/^The quarter reported Dec 17 /);
    expect(notInFilingsYet("2026-08-31", [r("Quarter to 2026-06", "Quarter to 2026-06")])).toBeNull();
  });
  it("a 20-F filer reporting the card's own quarter 105 days later under 'Q4' is not pending (review)", () => {
    expect(notInFilingsYet("2025-12-31", [r("2026-04-15", "Q4"), r("2025-11-10", "Q3")])).toBeNull();
    expect(notInFilingsYet("2025-12-31", [r("2026-05-20", "Q1")])).toMatch(/^The quarter reported May 20 /);
  });
  it("never claims the quarter is unfiled (a currency-break card drops a filed quarter, 0098)", () => {
    expect(notInFilingsYet("2026-06-30", [r("2026-11-20", "Sep 2026")])).not.toMatch(/isn’t in the filings/);
  });
  it("uses the newest report whatever the order, and nothing without history", () => {
    expect(notInFilingsYet("2026-08-31", [r("2026-09-23", "Aug 2026"), r("2026-12-17", "Nov 2026")])).toBe("The Nov ’26 quarter isn’t in these figures yet: they come from filings, which can trail the results release.");
    expect(notInFilingsYet("2026-08-31", [])).toBeNull();
  });
});
