import { describe, it, expect } from "vitest";
import { validateOverrides } from "../../shared/dateOverrides";
import raw from "../../data/date-overrides.json" with { type: "json" };

const FILE = raw as Record<string, any>;
// 0196: re-read 2026-12-28 ET, all unchanged. A read on or after date − 16 days covers the whole 14-day tail.
const REREAD = ["WS", "STZ", "RPM", "MSM", "JEF", "PSMT", "LW", "AYI", "SNX"];

describe("0196 re-reads of the Jan 5–7 notices", () => {
  it("each keeps its company date and holds the 30-day gate through its tail (Jan 19–21)", () => {
    const sub = Object.fromEntries(REREAD.map((s) => [s, FILE[s]]));
    for (const s of REREAD) {
      expect(FILE[s].date >= "2027-01-05" && FILE[s].date <= "2027-01-07", s).toBe(true);
      expect(FILE[s].checked >= "2026-12-28", s).toBe(true);
      // The read covers the whole tail only when it falls on or after date − 16 days (tail 14 + gate 30).
      const from = new Date(Date.parse(FILE[s].date + "T12:00:00Z") - 16 * 864e5).toISOString().slice(0, 10);
      expect(FILE[s].checked >= from, `${s} read ${FILE[s].checked} before ${from}`).toBe(true);
    }
    for (let t = Date.parse("2026-12-28"); t <= Date.parse("2027-01-22"); t += 864e5) {
      const d = new Date(t).toISOString().slice(0, 10);
      expect(validateOverrides(sub, d), d).toEqual([]);
    }
  });
});
