import { describe, expect, it } from "vitest";
import { surpriseWords } from "../../shared/basisWords";
import { beatRecord, historyTone, justResult, reportedLine, resultChip, sameCents, surpriseCell } from "../../shared/reported";

// 0165: critic 2026-12-11 19:00. GME read "$0.30 a share against $0.30 expected, a beat of 1%" (hidden bar $0.298,
// +0.67%), SAIL "$0.08 against $0.08, a miss of 3%" ($0.0827), QXO "$0.13 against $0.13, a miss of 3%" ($0.1337).
// Two figures that print as the same cents are in line, whatever the percentage.
const usd = (v: number) => `$${v.toFixed(2)}`;
const pct = (a: number, e: number) => ((a - e) / Math.abs(e)) * 100;
// [estimate, actual]
const SAME: [number, number][] = [[0.298, 0.3], [0.0827, 0.08], [0.1337, 0.13], [0.4271, 0.43]];

describe("sameCents (0165)", () => {
  it("compares the figures as printed, to the cent", () => {
    for (const [e, a] of SAME) expect(sameCents(a, e)).toBe(true);
    expect(sameCents(3.91, 3.8908)).toBe(false);
    expect(sameCents(1.18, 1.1296)).toBe(false);
    expect(sameCents(-0.05, -0.0512)).toBe(true);
    expect(sameCents(0.05, -0.05)).toBe(false);
    expect(sameCents(null, 0.3)).toBe(false);
  });
});

describe("equal cents read in line on every surface (0165)", () => {
  it("the calendar chip", () => {
    for (const [e, a] of SAME) {
      const s = pct(a, e);
      expect(Math.abs(s)).toBeGreaterThanOrEqual(0.5); // the half-percent rule alone would grade these
      expect(resultChip(s > 0 ? "beat" : "miss", s, a, e)).toEqual({ text: "in line", tone: "inline" });
    }
    // Without the pair the chip keeps 0142's rule, and the pair never makes a real beat in line.
    expect(resultChip("beat", pct(0.3, 0.298))).toEqual({ text: "beat +1%", tone: "beat" });
    expect(resultChip("beat", pct(3.91, 3.8908), 3.91, 3.8908)).toEqual({ text: "in line", tone: "inline" });
    expect(resultChip("beat", pct(1.18, 1.1296), 1.18, 1.1296)).toEqual({ text: "beat +4%", tone: "beat" });
  });

  it("the sheet's card (justResult)", () => {
    for (const [e, a] of SAME) expect(justResult({ epsA: a, epsE: e })).toEqual({ text: "In line with the estimate", tone: "" });
    expect(justResult({ epsA: 3.91, epsE: 3.8908 }).text).toBe("In line with the estimate");
    expect(justResult({ epsA: 1.18, epsE: 1.1296 })).toEqual({ text: "Beat by 4%", tone: "pos" });
  });

  it("The Read, with the estimate as printed and no added decimals", () => {
    const gme = reportedLine("GameStop Corp", { date: "2026-12-09", session: "amc", quarter: 3, epsE: 0.298, epsA: 0.3 }, "2026-12-11", usd);
    expect(gme).toBe("GameStop Corp reported Q3 on Wednesday, Dec 9 after the close: $0.30 a share against $0.30 expected, in line with the estimate.");
    for (const [e, a] of SAME) {
      const line = reportedLine("X", { date: "2026-12-08", session: "bmo", quarter: 3, epsE: e, epsA: a }, "2026-12-11", usd);
      expect(line).toContain("in line with the estimate");
      expect(line).not.toMatch(/a beat of|a miss of/);
    }
    expect(reportedLine("X", { date: "2026-12-08", session: "bmo", quarter: 3, epsE: 1.1296, epsA: 1.18 }, "2026-12-11", usd)).toContain("a beat of 4%");
  });

  it("history tone and the beat record", () => {
    const rows = SAME.map(([e, a]) => ({ epsE: e, epsA: a, surprisePct: pct(a, e) }));
    for (const r of rows) {
      expect(historyTone(r)).toBe("inline");
      // The cell keeps the exact figure (0142), in the neutral colour historyTone gives it.
      expect(surpriseCell(r.surprisePct)).toMatch(/^[+-]\d+\.\d%$/);
    }
    expect(historyTone({ epsE: 3.8908, epsA: 3.91, surprisePct: pct(3.91, 3.8908) })).toBe("inline");
    const beat = { epsE: 1.1296, epsA: 1.18, surprisePct: pct(1.18, 1.1296) };
    expect(historyTone(beat)).toBe("beat");
    expect(beatRecord([...rows, beat])).toEqual({ beats: 1, inLine: 4, misses: 0, total: 5 });
  });

  it("Nasdaq's same-basis pair (act) is the pair judged: $0.302 against $0.30 is in line though the feed says $0.33", () => {
    const j = { epsA: 0.33, epsE: 0.3, nA: 0.302 };
    expect(justResult(j)).toEqual({ text: "In line with the estimate", tone: "" });
    expect(reportedLine("X", { date: "2026-12-08", session: "bmo", quarter: 3, epsE: 0.3, epsA: 0.33, nA: 0.302 }, "2026-12-11", usd)).toContain("$0.30 (Nasdaq's figures), in line with the estimate.");
  });

  it("near zero, no percentage: figures that print the same are in line too", () => {
    expect(reportedLine("X", { date: "2026-12-08", session: "bmo", quarter: 3, epsE: 0, epsA: 0.004 }, "2026-12-11", usd)).toContain("$0.00 a share against $0.00 expected, in line with the estimate.");
    expect(surpriseWords({ epsE: -0.0512, epsA: -0.05, surprisePct: null })).toBe("in line");
    expect(surpriseWords({ epsE: -0.05, epsA: -0.03, surprisePct: null })).toBe("smaller loss");
  });
});
