import { describe, expect, it } from "vitest";
import { justResult, reportedLine, resultChip, surpriseCell } from "../../shared/reported";

// 0142: a surprise that rounds to 0% read "BEAT +0%" in green. Under half a percent is "in line", neutral.
const usd = (v: number) => `$${v.toFixed(2)}`;
const SIGNED_ZERO = /[+\-−]0%/;

describe("resultChip (0142)", () => {
  it("under half a percent: 'in line', neutral, never ±0%", () => {
    for (const [r, s] of [["beat", 0.34], ["miss", -0.4], ["mixed", 0.03], ["beat", 0], ["miss", -0.49]] as const) {
      const c = resultChip(r, s);
      expect(c).toEqual({ text: "in line", tone: "inline" });
      expect(c.text).not.toMatch(SIGNED_ZERO);
    }
  });
  it("half a percent and up is unchanged", () => {
    expect(resultChip("beat", 0.5)).toEqual({ text: "beat +1%", tone: "beat" });
    expect(resultChip("miss", -0.5)).toEqual({ text: "miss -1%", tone: "miss" });
    expect(resultChip("beat", 9.5)).toEqual({ text: "beat +10%", tone: "beat" });
    expect(resultChip("mixed", -2.4)).toEqual({ text: "mixed -2%", tone: "mixed" });
    expect(resultChip("miss", -11.2)).toEqual({ text: "miss -11%", tone: "miss" });
  });
  it("no percentage: the verdict alone", () => {
    expect(resultChip("beat", null)).toEqual({ text: "beat", tone: "beat" });
  });
});

describe("the Read and the sheet say 'in line' for the same pairs (0142)", () => {
  it("RY $2.94 → $2.95 (+0.34%) and −0.4%", () => {
    const ry = reportedLine("Royal Bank of Canada", { date: "2026-12-03", session: "bmo", quarter: 4, epsE: 2.94, epsA: 2.95 }, "2026-12-04", usd);
    expect(ry).toContain("in line with the estimate");
    expect(ry).not.toMatch(SIGNED_ZERO);
    expect(ry).not.toMatch(/beat of 0%/);
    const m = reportedLine("X", { date: "2026-12-03", session: "amc", quarter: 3, epsE: 2.5, epsA: 2.49 }, "2026-12-04", usd);
    expect(m).toContain("in line with the estimate");
    expect(justResult({ epsA: 2.95, epsE: 2.94 })).toEqual({ text: "In line with the estimate", tone: "" });
    expect(justResult({ epsA: 2.49, epsE: 2.5 })).toEqual({ text: "In line with the estimate", tone: "" });
  });
});

describe("surpriseCell (0142 review)", () => {
  it("history rows never read +0.0% or -0.0%", () => {
    expect(surpriseCell(0.03)).toBe("in line");
    expect(surpriseCell(-0.04)).toBe("in line");
    expect(surpriseCell(0)).toBe("in line");
    expect(surpriseCell(0.34)).toBe("+0.3%");
    expect(surpriseCell(-2.34)).toBe("-2.3%");
    expect(surpriseCell(null)).toBe("—");
  });
});
