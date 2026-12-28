import { describe, expect, it } from "vitest";
import { streetSegments } from "../../shared/streetBar";

// 0238: KB Home's bar read "11% b | 13 | 11": a percent beside two bare counts, the first clipped.
describe("streetSegments (0238)", () => {
  it("labels every segment in the same unit: a count of analysts with its rating", () => {
    const segs = streetSegments({ buy: 3, hold: 13, sell: 11 });
    expect(segs.map((s) => s.label)).toEqual(["3 buy", "13 hold", "11 sell"]);
    for (const s of segs) expect(s.label).toMatch(/^\d+ (buy|hold|sell)$/);
    expect(segs.map((s) => s.label).join(" ")).not.toContain("%");
  });
  it("gives an empty rating no segment weight and no label", () => {
    const segs = streetSegments({ buy: 40, hold: 0, sell: 1 });
    expect(segs.map((s) => [s.key, s.n, s.label])).toEqual([["buy", 40, "40 buy"], ["hold", 0, ""], ["sell", 1, "1 sell"]]);
  });
  it("names the rating in a tooltip even when the label won't fit", () => {
    expect(streetSegments({ buy: 1, hold: 1, sell: 1 }).map((s) => s.title)).toEqual(["1 analyst rates it buy", "1 analyst rates it hold", "1 analyst rates it sell"]);
    expect(streetSegments({ buy: 2, hold: 0, sell: 0 })[0].title).toBe("2 analysts rate it buy");
  });
});
