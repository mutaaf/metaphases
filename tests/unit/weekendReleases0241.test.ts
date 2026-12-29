import { describe, expect, it } from "vitest";
import reportDates from "../../data/report-dates.json" with { type: "json" };
import { eveningRelease, resultsFilings } from "../../shared/edgarHabits";
import { closedDayReport, contestedSession, reactionMove } from "../../shared/reaction";
import { nasdaqSessionLeads } from "../../shared/sessionLead";
import type { ReportDatesFile } from "../../shared/pastDates";

// 0241: a report dated on a day the market is shut (BRK.B's Saturdays, BKR's Sundays) has one reaction whatever its
// session: the last close before it → the first close after it. 0239 left such rows with no session, and every one
// lost its move. Berkshire's May 2, 2026 release (a Saturday) was filed May 7, five days later, outside 0239's window.

// A price series as the worker's closeOn reads it (worker/index.ts: the first bar on or after the day, then offset).
const series = (bars: [string, number][]) => (day: string, offset: number) => {
  let i = bars.findIndex(([d]) => d >= day);
  if (i < 0) return null;
  if (bars[i][0] !== day && offset === 0) return null;
  i += offset;
  return i >= 0 && i < bars.length ? bars[i][1] : null;
};
const BKR = series([["2026-07-23", 40], ["2026-07-24", 44], ["2026-07-27", 46.2], ["2026-07-28", 50]]);
const MLK = series([["2027-01-14", 10], ["2027-01-15", 20], ["2027-01-19", 21], ["2027-01-20", 30]]);

describe("0241: reactionMove on a closed day", () => {
  it("a Sunday release with no session: Friday's close → Monday's close", () => {
    expect(reactionMove("", "2026-07-26", BKR)).toBeCloseTo(5, 6);
    // Whatever the session says, there's only one reaction.
    expect(reactionMove("amc", "2026-07-26", BKR)).toBeCloseTo(5, 6);
    expect(reactionMove("bmo", "2026-07-26", BKR)).toBeCloseTo(5, 6);
    expect(reactionMove(undefined, "2026-07-25", BKR)).toBeCloseTo(5, 6);
  });

  it("a Sunday release before MLK Day measures Friday → Tuesday", () => {
    expect(reactionMove("", "2027-01-17", MLK)).toBeCloseTo(5, 6);
    expect(reactionMove("", "2027-01-18", MLK)).toBeCloseTo(5, 6); // on the holiday itself
  });

  it("a weekday report with no session still reads null (never guessed)", () => {
    expect(reactionMove("", "2026-07-24", BKR)).toBeNull();
    expect(reactionMove("bmo", "2026-07-24", BKR)).toBeCloseTo(10, 6);
    expect(reactionMove("amc", "2026-07-24", BKR)).toBeCloseTo(5, 6);
  });

  it("missing closes stay null", () => {
    expect(reactionMove("", "2026-08-01", BKR)).toBeNull();
  });

  it("closedDayReport: weekends and NYSE holidays only", () => {
    expect(closedDayReport("2026-07-26")).toBe(true);
    expect(closedDayReport("2026-11-07")).toBe(true);
    expect(closedDayReport("2027-01-18")).toBe(true);
    expect(closedDayReport("2026-07-24")).toBe(false);
    expect(closedDayReport("Q3")).toBe(false);
    expect(closedDayReport(undefined)).toBe(false);
  });

  it("a closed-day report is no evidence in a session contest (both sessions move the same)", () => {
    // Four weekday reports where the before-open day carries the move, plus a Saturday report first.
    const px = series([
      ["2026-01-05", 100], ["2026-01-06", 110], ["2026-01-07", 111],
      ["2026-04-06", 100], ["2026-04-07", 110], ["2026-04-08", 111],
      ["2026-07-06", 100], ["2026-07-07", 110], ["2026-07-08", 111],
      ["2026-10-02", 100], ["2026-10-05", 90],
    ]);
    const dates = ["2026-10-03", "2026-07-07", "2026-04-07", "2026-01-06"];
    // Only three dates are measurable; all back "bmo".
    expect(contestedSession("bmo", "amc", dates, px)).toBe("bmo");
    expect(nasdaqSessionLeads("amc", "bmo", dates, px)).toBe(true);
  });
});

describe("0241: weekend releases filed days later (shared/edgarHabits)", () => {
  const sub = (accepted: string, reportDate: string, acc: string) => ({
    filings: { recent: { form: ["8-K"], items: ["2.02,5.02,5.07,9.01"], acceptanceDateTime: [accepted], filingDate: [accepted.slice(0, 10)], reportDate: [reportDate], accessionNumber: [acc], primaryDocument: ["d74313d8k.htm"] } },
  });
  // Recorded ex. 99.1 opening (EDGAR 0001193125-26-212148, read 2026-12-29).
  const BRK_TEXT = " EX-99.1 3 d74313dex991.htm EX-99.1 EX-99.1 Exhibit 99.1 BERKSHIRE HATHAWAY INC. FIRST QUARTER 2026 EARNINGS RELEASE FOR IMMEDIATE RELEASE May 2, 2026 Omaha, NE (BRK.A; BRK.B) – Berkshire’s operating results for the first quarters of 2026 and 2025 are summarized in the following paragraphs.";

  it("a Saturday reportDate, accepted 5 days later at 16:33 ET: the Saturday", () => {
    const [f] = resultsFilings(sub("2026-05-07T20:33:12.000Z", "2026-05-02", "0001193125-26-212148"), "2026-12-29");
    expect(f.day).toBe("2026-05-07");
    expect(eveningRelease(f, BRK_TEXT)).toBe("2026-05-02");
  });

  it("only when the dateline is the reportDate, on a weekend, within a week", () => {
    const [late] = resultsFilings(sub("2026-05-12T20:33:12.000Z", "2026-05-02", "0001193125-26-212148"), "2026-12-29");
    expect(eveningRelease(late, BRK_TEXT)).toBeUndefined(); // 10 days
    const [weekday] = resultsFilings(sub("2026-05-11T20:33:12.000Z", "2026-05-04", "0001193125-26-212148"), "2026-12-29");
    expect(eveningRelease(weekday, BRK_TEXT.replace("May 2, 2026", "May 4, 2026"))).toBeUndefined(); // weekday gap > 4 days stays out
    const [off] = resultsFilings(sub("2026-05-07T20:33:12.000Z", "2026-05-02", "0001193125-26-212148"), "2026-12-29");
    expect(eveningRelease(off, BRK_TEXT.replace("May 2, 2026", "May 1, 2026"))).toBeUndefined(); // dateline ≠ reportDate, 6 days
  });

  it("the committed BRK.B row is the Saturday, tagged \"eve\", never May 7", () => {
    const rows = (reportDates as unknown as ReportDatesFile).dates["BRK.B"] ?? [];
    expect(rows.map((r) => r[0])).toEqual(["2026-11-07", "2026-08-08", "2026-05-02", "2026-02-28"]);
    expect(rows.every((r) => r[3] === "eve")).toBe(true);
  });
});
