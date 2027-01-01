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

// 0196: re-read 2026-12-29 ET, all unchanged: the Jan 14 banks (checked 12-21) and CNXC, DAL (Jan 12, checked 12-23).
const REREAD_1229 = ["JPM", "C", "WFC", "MS", "CNXC", "DAL"];

describe("0196 re-reads of the Jan 12–14 notices", () => {
  it("each keeps its company date and holds the 30-day gate through its tail (Jan 26–28)", () => {
    const sub = Object.fromEntries(REREAD_1229.map((s) => [s, FILE[s]]));
    for (const s of REREAD_1229) {
      expect(FILE[s].date >= "2027-01-12" && FILE[s].date <= "2027-01-14", s).toBe(true);
      expect(FILE[s].checked >= "2026-12-29", s).toBe(true);
      const from = new Date(Date.parse(FILE[s].date + "T12:00:00Z") - 16 * 864e5).toISOString().slice(0, 10);
      expect(FILE[s].checked >= from, `${s} read ${FILE[s].checked} before ${from}`).toBe(true);
    }
    for (let t = Date.parse("2026-12-29"); t <= Date.parse("2027-01-29"); t += 864e5) {
      const d = new Date(t).toISOString().slice(0, 10);
      expect(validateOverrides(sub, d), d).toEqual([]);
    }
  });
});

// 0196: re-read 2027-01-01 ET, all unchanged: the Jan 15 reporters CFG, STT (checked 12-18), PNC (12-19), BNY, USB (12-21).
const REREAD_0101 = ["CFG", "STT", "PNC", "BNY", "USB"];

describe("0196 re-reads of the Jan 15 notices", () => {
  it("each keeps its company date and holds the 30-day gate through its tail (Jan 29)", () => {
    const sub = Object.fromEntries(REREAD_0101.map((s) => [s, FILE[s]]));
    for (const s of REREAD_0101) {
      expect(FILE[s].date, s).toBe("2027-01-15");
      expect(FILE[s].checked >= "2027-01-01", s).toBe(true);
      const from = new Date(Date.parse(FILE[s].date + "T12:00:00Z") - 16 * 864e5).toISOString().slice(0, 10);
      expect(FILE[s].checked >= from, `${s} read ${FILE[s].checked} before ${from}`).toBe(true);
    }
    // Start at the latest read, so a later re-read can't make earlier days report "checked is in the future".
    const start = REREAD_0101.map((s) => FILE[s].checked as string).sort().at(-1)!;
    for (let t = Date.parse(start); t <= Date.parse("2027-02-01"); t += 864e5) {
      const d = new Date(t).toISOString().slice(0, 10);
      expect(validateOverrides(sub, d), d).toEqual([]);
    }
  });
});
