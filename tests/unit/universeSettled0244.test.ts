import { describe, expect, it } from "vitest";
import datesFile from "../../data/report-dates.json" with { type: "json" };
import skippedFile from "../../data/report-dates-skipped.json" with { type: "json" };
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import universe from "../../data/universe.json" with { type: "json" };
import { filedSession, unsettledUniverse, type FiledReport } from "../../shared/pastDates";
import { filedHabitBefore, type SettledSessions } from "../../shared/settledSessions";

// 0244: the Dec 27 refresh added LNG, ROIV, RKT and SN to the universe, but `settle:habits` never ran for them, so their
// sheets had no filed report days (Cheniere's Oct 29 before-the-open report read after close, with the next day's move).

const DATES = (datesFile as unknown as { dates: Record<string, FiledReport[]> }).dates;
const SKIPPED = (skippedFile as unknown as { skipped: Record<string, string> }).skipped;
const U = universe as Record<string, unknown>;

describe("0244: every universe company has filed report history or a recorded reason", () => {
  it("names a symbol in neither report-dates file (a refresh's new member before settle:habits runs)", () => {
    expect(unsettledUniverse({ ...U, ZZZZ: {} }, DATES, SKIPPED)).toContain("ZZZZ");
    expect(unsettledUniverse({ AAPL: {}, ARM: {}, NEW: {} }, { AAPL: [] }, { ARM: "foreign" })).toEqual(["NEW"]);
  });

  it("the committed universe has none (run `npm run settle:habits -- --only SYM` after a refresh adds one)", () => {
    expect(unsettledUniverse(U, DATES, SKIPPED)).toEqual([]);
  });
});

describe("0244: the four Dec 27 additions read their 8-Ks", () => {
  it("LNG's last four reports are dated and before the open (Oct 29, Aug 6, May 7, Feb 26)", () => {
    const lng = DATES.LNG.slice(0, 4);
    expect(lng.map((f) => f[0])).toEqual(["2026-10-29", "2026-08-06", "2026-05-07", "2026-02-26"]);
    expect(lng.map((f) => filedSession(f))).toEqual(["bmo", "bmo", "bmo", "bmo"]);
  });

  it("each settles a habit that overrides the feed's hour (LNG, ROIV, SN before the open; RKT after the close)", () => {
    const s = settledFile as unknown as SettledSessions;
    const habit = (sym: string) => filedHabitBefore(s, sym, "2027-02-24", "2026-12-30");
    expect(habit("LNG")).toBe("bmo");
    expect(habit("ROIV")).toBe("bmo");
    expect(habit("SN")).toBe("bmo");
    expect(habit("RKT")).toBe("amc");
  });
});
