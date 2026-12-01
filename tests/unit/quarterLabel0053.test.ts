import { describe, expect, it } from "vitest";
import { periodEndOf, quarterLabel, periodWords } from "../../shared/quarterLabel";

// 0053: Finnhub's `year` names a retailer's fiscal year by the year it ends ("Q3 2027" for Home Depot's quarter to
// Nov 1, 2026, which HD itself calls "fiscal 2026 third quarter"). We label the quarter by the month it ends instead,
// counted from Nasdaq's newest `fiscalQtrEnd`, and never print the feed's year.
describe("0053 quarter labels", () => {
  it("names a quarter by its months, never the feed's fiscal year", () => {
    expect(quarterLabel(3, "2026-10")).toBe("Q3, quarter ending Oct 2026");
    expect(quarterLabel(3, null)).toBe("Q3");
    expect(quarterLabel(3, undefined)).not.toMatch(/20\d\d/);
    expect(periodWords("2026-01")).toBe("Jan 2026");
  });

  const anchor = (key: string, reported: string) => ({ key, reported });
  it("HD, ROST, TGT, LOW: the quarter reported in Nov 2026 ends in Oct 2026", () => {
    // Nasdaq's newest row is the report itself.
    expect(periodEndOf(anchor("2026-10", "2026-11-17"), "2026-11-17")).toBe("2026-10"); // HD
    expect(periodEndOf(anchor("2026-10", "2026-11-19"), "2026-11-19")).toBe("2026-10"); // ROST
    // Nasdaq hasn't listed it yet: one quarter after its newest (Jul 2026, reported Aug 20).
    expect(periodEndOf(anchor("2026-07", "2026-08-20"), "2026-11-19")).toBe("2026-10");
    // The next one, in late February, ends in January 2027.
    expect(periodEndOf(anchor("2026-10", "2026-11-17"), "2027-02-23")).toBe("2027-01"); // HD, NVDA, TJX, WMT
  });

  it("calendar-year and offset companies read the months they cover", () => {
    expect(quarterLabel(1, periodEndOf(anchor("2026-09", "2026-11-02"), "2027-01-27"))).toBe("Q1, quarter ending Dec 2026"); // AAPL fiscal Q1 FY2027
    expect(quarterLabel(4, periodEndOf(anchor("2026-10", "2026-11-17"), "2027-02-23"))).toBe("Q4, quarter ending Jan 2027"); // NVDA Q4 FY2027
    expect(periodEndOf(anchor("2026-12", "2027-02-01"), "2027-04-28")).toBe("2027-03"); // across a year end
  });

  it("no anchor, no date or a far-off date: no months (the label stays 'Q3')", () => {
    expect(periodEndOf(null, "2026-11-17")).toBeNull();
    expect(periodEndOf(anchor("2026-10", "2026-11-17"), "")).toBeNull();
    expect(periodEndOf({ key: null, reported: "2026-11-17" }, "2026-11-17")).toBeNull();
    expect(periodEndOf(anchor("2026-10", "2026-11-17"), "2028-11-17")).toBeNull();
  });
});

describe("0053 review: count by the feed's own quarter numbers when both ends have them", () => {
  it("a 45-day gap (late 10-K, then Q1) still moves one quarter on", () => {
    // Q4 FY2026 out Mar 14 (Nasdaq: Dec 2026); Q1 FY2027 out Apr 28: by days alone that's k = 0.
    const a = { key: "2026-12", reported: "2027-03-14", quarter: 4, year: 2026 };
    expect(periodEndOf(a, "2027-04-28", { quarter: 1, year: 2027 })).toBe("2027-03");
    expect(periodEndOf({ key: "2026-12", reported: "2027-03-14" }, "2027-04-28")).toBe("2026-12"); // the days-only fallback
  });
  it("a delayed report ~140 days on is still the next quarter", () => {
    const a = { key: "2026-07", reported: "2026-08-20", quarter: 2, year: 2027 };
    expect(periodEndOf(a, "2027-01-07", { quarter: 3, year: 2027 })).toBe("2026-10");
  });
  it("WMT and TJX (fiscal year named by its end) read the same months as their releases", () => {
    // Walmart Q3 FY27 (quarter to Oct 31, 2026) out Nov 19; feed: quarter 3, year 2027.
    expect(quarterLabel(3, periodEndOf({ key: "2026-07", reported: "2026-08-20", quarter: 2, year: 2027 }, "2026-11-19", { quarter: 3, year: 2027 }))).toBe("Q3, quarter ending Oct 2026");
    expect(quarterLabel(4, periodEndOf({ key: "2026-10", reported: "2026-11-18", quarter: 3, year: 2027 }, "2027-02-24", { quarter: 4, year: 2027 }))).toBe("Q4, quarter ending Jan 2027"); // TJX
  });
  it("an old cached history label loses the feed's year; Nasdaq's months pass", async () => {
    const { periodText } = await import("../../shared/quarterLabel");
    expect(periodText("Q3 2027")).toBe("Q3");
    expect(periodText("Oct 2026")).toBe("Oct 2026");
    expect(periodText("Quarter to 2026-09")).toBe("Quarter to 2026-09");
  });
});
