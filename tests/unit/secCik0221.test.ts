import { describe, expect, it } from "vitest";
import datesFile from "../../data/report-dates.json" with { type: "json" };
import skippedFile from "../../data/report-dates-skipped.json" with { type: "json" };
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import universe from "../../data/universe.json" with { type: "json" };
import { preliminaryOnly, sideFiling, type ResultsFiling } from "../../shared/edgarHabits";
import { filedHabitBefore, type SettledSessions } from "../../shared/settledSessions";
import { NO_RESULTS_8K, secCiks, skipKind, type SkipKind } from "../../shared/secCik";

// 0221: SEC's ticker map points SYY at its new holding company (CIK 2134688, no results 8-Ks yet; they're still under
// SYSCO CORP, 96021) and has dropped TECH (BIO-TECHNE, 842023), so `settle:habits` never read either company's 8-Ks and
// their sheets had no reaction history and no usual time.

const DATES = (datesFile as unknown as { dates: Record<string, [string, string, number, string?][]> }).dates;
const SKIPPED = (skippedFile as unknown as { skipped: Record<string, SkipKind> }).skipped;

describe("0221: which CIK holds a symbol's results 8-Ks", () => {
  const map = new Map([["SYY", 2134688], ["XOM", 2115436], ["AAPL", 320193], ["BRK-B", 1067983]]);
  it("reads a reorganised company's old CIK too (SYY, like XOM), a dropped ticker by hand (TECH), and nothing for an unknown one", () => {
    expect(secCiks("SYY", map)).toEqual([2134688, 96021]);
    expect(secCiks("XOM", map)).toEqual([2115436, 34088]);
    expect(secCiks("TECH", map)).toEqual([842023]);
    expect(secCiks("AAPL", map)).toEqual([320193]);
    expect(secCiks("BRK.B", map)).toEqual([1067983]);
    expect(secCiks("ROKU", map)).toEqual([]);
  });

  it("tells a foreign filer (6-K/20-F/40-F) from a domestic CIK with no results 8-Ks", () => {
    const sub = (forms: [string, string][]) => ({ filings: { recent: { form: forms.map((f) => f[0]), filingDate: forms.map((f) => f[1]) } } });
    expect(skipKind([sub([["6-K", "2026-11-04"], ["20-F", "2026-03-01"]])], "2026-12-24")).toBe("foreign");
    expect(skipKind([sub([["10-Q", "2026-11-04"], ["8-K", "2026-11-04"]])], "2026-12-24")).toBe("no-results-8k");
    expect(skipKind([sub([])], "2026-12-24")).toBe("no-results-8k"); // SYY's new holding company before the fix
    expect(skipKind([sub([["20-F", "2024-03-01"]])], "2026-12-24")).toBe("no-results-8k"); // a 20-F years ago doesn't count
  });
});

describe("0221: a 2.02 filed days after its quarter ended is preliminary (Sysco's Mar 30 deal 8-K)", () => {
  const syy = "Item 2.02 Results of Operations and Financial Condition. The Press Release (as defined below) described in Item 7.01 below included certain information regarding Sysco Corporation’s (“ Sysco ”) results of operations for its third quarter of fiscal 2026, which ended on March 28, 2026. On March 30, 2026, Sysco provided supplemental information";
  const results = "Item 2.02 Results of Operations and Financial Condition. On April 28, 2026, Sysco Corporation issued a press release announcing its results for the third quarter of fiscal 2026, which ended on March 28, 2026.";
  const bank = "Item 2.02 Results of Operations and Financial Condition. On January 14, 2026, JPMorgan Chase & Co. reported its results for the quarter ended December 31, 2025.";
  it("only with the filing day: a quarter that ended under 10 days before can't have full results yet", () => {
    expect(preliminaryOnly(syy, "2026-03-30")).toBe(true);
    expect(preliminaryOnly(results, "2026-04-28")).toBe(false);
    expect(preliminaryOnly(bank, "2026-01-14")).toBe(false); // the fastest reporters are two weeks out
    expect(preliminaryOnly(syy)).toBe(false); // no filing day: the old first-sentence rule alone
    // Review: a later "week ended" aside in a real release doesn't make it a preview; only the quarter's own end counts.
    const aside = "Item 2.02 Results of Operations and Financial Condition. On January 8, 2026, Acme issued a press release announcing its results for the quarter ended November 30, 2025, and sales through the week ended January 3, 2026.";
    expect(preliminaryOnly(aside, "2026-01-08")).toBe(false);
  });
  it("so the pair keeps Apr 28 and drops Mar 30", () => {
    const f = (day: string, min: number): ResultsFiling => ({ filing: day, accepted: `${day}T12:00:00Z`, day, min, primaryDocument: "x.htm" });
    const [apr, mar] = [f("2026-04-28", 485), f("2026-03-30", 398)];
    expect(sideFiling(apr, mar, preliminaryOnly(results, apr.day), preliminaryOnly(syy, mar.day))).toBe(mar);
  });
});

describe("0221: committed data", () => {
  it("SYY and TECH have their morning results days, and Sysco's Mar 30 side 8-K isn't one", () => {
    // Review: containment, so Sysco's Jan 25 report (the next settle run) doesn't break this.
    expect(DATES.SYY.map((r) => r[0])).toEqual(expect.arrayContaining(["2026-11-03", "2026-08-04", "2026-04-28"]));
    expect(DATES.SYY.map((r) => r[0])).not.toContain("2026-03-30");
    expect(DATES.SYY.every((r) => r[2] < 9 * 60 + 30)).toBe(true);
    expect(DATES.TECH.map((r) => r[0])).toEqual(expect.arrayContaining(["2026-08-12", "2026-05-06"]));
    expect(DATES.TECH.every((r) => r[2] < 9 * 60 + 30)).toBe(true);
    const settled = settledFile as unknown as Record<string, { date: string; hour: string }[]>;
    expect(settled.SYY.map((e) => e.date)).not.toContain("2026-03-30");
    expect(settled.SYY.every((e) => e.hour === "bmo")).toBe(true);
    // So the calendar and the sheet read the usual time for Sysco's Jan 25, not "Time TBD". (Bio-Techne was acquired on
    // Dec 2, 2026: its 8-K that day carries items 2.01, 3.01 and 5.01, so it has no Nov report and no next one.)
    expect(filedHabitBefore(settledFile as unknown as SettledSessions, "SYY", "2027-01-25", "2026-12-24")).toBe("bmo");
  });

  it("every universe symbol settle:habits passed over without report days has a reason (a SYY/TECH-shaped gap fails here)", () => {
    const unexplained = Object.entries(SKIPPED).filter(([s, k]) => k !== "foreign" && !NO_RESULTS_8K[s]).map(([s, k]) => `${s} (${k})`);
    expect(unexplained).toEqual([]);
    // A skipped symbol is never dated too, and the current universe's missing symbols are all accounted for. (A symbol the
    // weekly refresh adds is neither until settle:habits next runs; that's fine, so only check the ones it has seen.)
    expect(Object.keys(SKIPPED).filter((s) => DATES[s])).toEqual([]);
    expect(Object.keys(universe).filter((s) => s in universe && !DATES[s] && !SKIPPED[s] && ["SYY", "XOM", "TECH"].includes(s))).toEqual([]);
  });
});
