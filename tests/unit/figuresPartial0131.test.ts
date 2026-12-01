import { describe, expect, it } from "vitest";
import { failedDays, missingDays } from "../../src/lib/partial";
import { figuresWarning } from "../../shared/figuresUnread";

// 0131 (critic 2026-12-01): a cold read whose Nasdaq figures didn't load warns "Figures for <day> didn't load" (0129),
// but missingDays only knew "Couldn't load", so the season strip stated "262 S&P 500 reports · 84% beat" as fact
// while 44 reports' figures were missing. Totals now count those days as partial; the calendar's day marks don't.

describe("missingDays counts a day whose figures didn't load (0131)", () => {
  it("names the day from the worker's exact wording", () => {
    expect(missingDays(["Figures for 2026-11-24 didn't load — showing the rest."], "2026-11-20", "2026-11-30")).toEqual(["2026-11-24"]);
    expect(missingDays([figuresWarning("2026-11-24")], "2026-11-20", "2026-11-30")).toEqual(["2026-11-24"]);
  });
  it("dedupes with a whole-day failure and stays inside the window", () => {
    const w = [figuresWarning("2026-11-24"), "Couldn't load 2026-11-24 — showing the rest.", figuresWarning("2026-11-25"), figuresWarning("2026-11-10")];
    expect(missingDays(w, "2026-11-20", "2026-11-30")).toEqual(["2026-11-24", "2026-11-25"]);
  });
  it("the calendar's failed days still count only days whose rows didn't load", () => {
    const w = [figuresWarning("2026-11-24"), "Couldn't load 2026-11-25 — showing the rest."];
    expect(failedDays(w, "2026-11-20", "2026-11-30")).toEqual(["2026-11-25"]);
  });
  it("ignores progress notes and other warnings", () => {
    expect(missingDays(["Still checking 3 overseas names", "Some other warning"], "2026-11-20", "2026-11-30")).toEqual([]);
  });
});
