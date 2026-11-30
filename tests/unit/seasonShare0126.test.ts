import { describe, expect, it } from "vitest";
import { missesSeasonStart, seasonOpened } from "../../shared/feedHorizon";

// 0126 (critic 2026-11-29): on Nov 29 the strip headlined "at least 61% of the S&P 500 reported · counting since
// Oct 28". The feed's month of history misses the banks and mega-caps (mid-October), so the bold % read "the season
// is half done" when it was nearly over. A window that starts after the season opened shows a count, never a share.

describe("seasonOpened", () => {
  it("is the 12th of the quarter's first month, on or before today", () => {
    expect(seasonOpened("2026-11-29")).toBe("2026-10-12");
    expect(seasonOpened("2026-10-12")).toBe("2026-10-12");
    expect(seasonOpened("2026-10-11")).toBe("2026-07-12");
    expect(seasonOpened("2026-12-31")).toBe("2026-10-12");
    expect(seasonOpened("2027-01-05")).toBe("2026-10-12");
    expect(seasonOpened("2027-02-20")).toBe("2027-01-12");
    expect(seasonOpened("2027-01-11")).toBe("2026-10-12");
    expect(seasonOpened("2027-01-12")).toBe("2027-01-12");
    expect(seasonOpened("2027-04-11")).toBe("2027-01-12");
    expect(seasonOpened("2027-04-12")).toBe("2027-04-12");
    expect(seasonOpened("2027-07-11")).toBe("2027-04-12");
    expect(seasonOpened("2027-07-12")).toBe("2027-07-12");
  });
});

describe("missesSeasonStart", () => {
  it("Nov 29, counting since Oct 28 (the feed's horizon): the share isn't the season's", () => {
    expect(missesSeasonStart("2026-10-28", "2026-11-29")).toBe(true);
  });
  it("Nov 29, a full 42-day window from Oct 18 still starts after the banks", () => {
    expect(missesSeasonStart("2026-10-18", "2026-11-29")).toBe(true);
  });
  it("early season is unchanged: the frozen clock's Oct 31 counting since Oct 12, or from Sep 19", () => {
    expect(missesSeasonStart("2026-10-12", "2026-10-31")).toBe(false);
    expect(missesSeasonStart("2026-10-13", "2026-10-31")).toBe(true);
    expect(missesSeasonStart("2026-09-19", "2026-10-31")).toBe(false);
  });
  it("late January counts from December: the whole season is in the window", () => {
    expect(missesSeasonStart("2026-12-14", "2027-01-25")).toBe(false);
  });
});
