import { describe, expect, it } from "vitest";
import { closeFilings, dateQuarters, undatedPair } from "../../shared/pastDates";
import reportDates from "../../data/report-dates.json" with { type: "json" };
import settledSessions from "../../data/settled-sessions.json" with { type: "json" };

// 0248 (critic 2026-12-31 07:00): with Nasdaq's past dates down, a second item 2.02 8-K within a quarter of a company's
// results (COR's Oct 21 deal 8-K, EOG/EQT/FANG/OXY's quarterly operations pre-release, MCHP's Jan 5 pre-announcement)
// stopped `dateQuarters` at that pair and left every older quarter undated too. The committed filed days already settle
// most pairs: the results day sits about a quarter from its dated neighbour, at the company's usual acceptance minute.

const TODAY = "2026-12-31";
const SRC = { settled: settledSessions as any, days: null, filed: reportDates as any };
type Q = [period: string, quarter: number, year: number];
const CAL: Q[] = [["2026-09-30", 3, 2026], ["2026-06-30", 2, 2026], ["2026-03-31", 1, 2026], ["2025-12-31", 4, 2025]];
const feed = (qs: Q[]) => qs.map(([period, quarter, year], i) => ({ period, quarter, year, estimate: 1, actual: 1 + i / 100 }));
// The calendar's last report (with its actual) is the feed's newest quarter: the newest filed day anchors the chain.
const dated = (sym: string, qs: Q[] = CAL, src: any = SRC) => {
  const rows = feed(qs);
  const newest = (src.filed.dates[sym] as any[])[0][0];
  return dateQuarters(sym, rows, src, TODAY, { last: { date: newest, quarter: rows[0].quarter, year: rows[0].year, epsActual: rows[0].actual } }).map((x) => x?.date ?? null);
};

describe("0248: a close pair of results 8-Ks settles on the results day, and never stops the chain", () => {
  it("COR: the deal 8-K (agent-filed, 07:48 ET) loses to the 06:37 results; all four quarters dated", () => {
    const cor: Q[] = [["2026-09-30", 4, 2026], ["2026-06-30", 3, 2026], ["2026-03-31", 2, 2026], ["2025-12-31", 1, 2026]];
    expect(dated("COR", cor)).toEqual(["2026-11-04", "2026-08-05", "2026-05-06", "2026-02-04"]);
    // No calendar actual yet, only the next report (Feb 2): the same days.
    const rows = feed(cor);
    expect(dateQuarters("COR", rows, SRC, TODAY, { next: { date: "2027-02-02", quarter: 1, year: 2027 } }).map((x) => x?.date ?? null)).toEqual(["2026-11-04", "2026-08-05", "2026-05-06", "2026-02-04"]);
  });
  it("EOG: Aug 4 (a quarter after May 5, a quarter before Nov 5), never the Jul 9 operations update", () => {
    expect(dated("EOG")).toEqual(["2026-11-05", "2026-08-04", "2026-05-05", null]);
  });
  it("MCHP: Feb 5, not the Jan 5 pre-announcement (fiscal year to March)", () => {
    const mchp: Q[] = [["2026-09-30", 2, 2027], ["2026-06-30", 1, 2027], ["2026-03-31", 4, 2026], ["2025-12-31", 3, 2026]];
    expect(dated("MCHP", mchp)).toEqual(["2026-11-05", "2026-08-06", "2026-05-07", "2026-02-05"]);
  });
  it("the rest of the critic's list: at least 3 of 4, and only a pair nothing settles stays undated", () => {
    expect(dated("EQT")).toEqual(["2026-10-27", "2026-07-21", "2026-04-21", null]); // Feb's 8-K is past the six kept
    expect(dated("FANG")).toEqual(["2026-11-02", "2026-08-03", "2026-05-04", null]);
    expect(dated("OXY")).toEqual(["2026-11-09", "2026-08-05", "2026-05-05", null]);
    expect(dated("ES")).toEqual(["2026-11-04", "2026-07-30", "2026-05-06", "2026-02-12"]);
    expect(dated("REGN")).toEqual(["2026-10-30", "2026-07-30", "2026-04-29", "2026-01-30"]);
    expect(dated("CCI")).toEqual(["2026-10-21", "2026-07-22", "2026-04-22", "2026-02-04"]); // Jan 12 filed at 4:37 p.m.; the habit is 4:17
    expect(dated("HON")).toEqual(["2026-10-22", "2026-07-23", "2026-04-23", "2026-01-29"]);
    expect(dated("RKT")).toEqual(["2026-10-29", "2026-08-06", "2026-05-07", "2026-02-26"]);
    const hpq: Q[] = [["2026-10-31", 4, 2026], ["2026-07-31", 3, 2026], ["2026-04-30", 2, 2026], ["2026-01-31", 1, 2026]];
    expect(dated("HPQ", hpq)).toEqual(["2026-11-24", "2026-08-26", "2026-05-27", "2026-02-24"]);
    // HOOD: Feb 10 and Jan 30, both 4:05 p.m., both a fair step from Apr 28 (a fourth quarter's step is never read
    // as "about 91 days"): that quarter stays undated, and the sheet names the pair.
    expect(dated("HOOD")).toEqual(["2026-10-27", "2026-07-29", "2026-04-28", null]);
    expect(closeFilings("HOOD", SRC, TODAY, "2026-04-28")).toEqual(["2026-01-30", "2026-02-10"]);
  });
  it("an older unambiguous quarter is dated even when a newer pair can't be settled, and that pair is named", () => {
    // Aug 10 / Jul 25 (same minute, 87 and 103 days from Nov 5, 96 and 80 from May 6): nothing settles it.
    const filed = { dates: { XYZ: [["2026-11-05", "a", 978], ["2026-08-10", "b", 978], ["2026-07-25", "c", 978], ["2026-05-06", "d", 978], ["2026-02-05", "e", 978]] } };
    const src = { settled: {}, days: null, filed } as any;
    const out = dated("XYZ", CAL, src);
    expect(out).toEqual(["2026-11-05", null, "2026-05-06", "2026-02-05"]);
    expect(undatedPair("XYZ", src, TODAY, out.filter((x): x is string => !!x))).toEqual(["2026-07-25", "2026-08-10"]);
    // The old rule (the pair before the oldest dated row) can't see it.
    expect(closeFilings("XYZ", src, TODAY, "2026-02-05")).toBeNull();
  });
  it("never guesses: a pair whose step and minute disagree stays undated", () => {
    // Jul 20 sits a clean quarter from Oct 20 but at another minute; Aug 3 at the habit minute but 78 days on.
    const filed = { dates: { DIS: [["2026-10-20", "a", 400], ["2026-08-03", "b", 400], ["2026-07-20", "c", 470], ["2026-04-21", "d", 400], ["2026-01-20", "e", 400]] } };
    const out = dated("DIS", CAL, { settled: {}, days: null, filed } as any);
    expect(out[1]).toBeNull();
    expect(out[0]).toBe("2026-10-20");
  });
  it("review: a pair that could be two late reports never shifts the older rows", () => {
    const src = (d: string[]) => ({ settled: {}, days: null, filed: { dates: { TWO: d.map((x, i) => [x, String(i), 978]) } } }) as any;
    // Settled on Aug 5 by the step from Nov 5, but Jun 25 (41 days) could be a late Q1 report and Apr 10 Q4's.
    expect(dated("TWO", CAL, src(["2026-11-05", "2026-08-05", "2026-06-25", "2026-04-10"]))).toEqual(["2026-11-05", null, null, null]);
    // Unsettled (Nov 5 votes Aug 5, Apr 10 votes Jul 1), 35 days apart: no older row is dated past it.
    expect(dated("TWO", CAL, src(["2026-11-05", "2026-08-05", "2026-07-01", "2026-04-10", "2026-01-08"]))).toEqual(["2026-11-05", null, null, null]);
    // A settled pair whose loser sits nearer a quarter from the next report than its winner stops the chain too.
    // (Aug 3 settled by the step from Nov 5; Jul 15 is 84 days from Apr 22, Aug 3 103.)
    expect(dated("TWO", CAL, src(["2026-11-05", "2026-08-03", "2026-07-15", "2026-04-22"]))).toEqual(["2026-11-05", null, null, null]);
  });
  it("review: with the newest row undated, the note names the pair behind it", () => {
    const filed = { dates: { NEW: [["2026-11-05", "a", 400], ["2026-10-20", "b", 978], ["2026-08-05", "c", 978], ["2026-05-06", "d", 978]] } };
    expect(undatedPair("NEW", { settled: {}, days: null, filed } as any, TODAY, ["2026-08-05", "2026-05-06"], true)).toEqual(["2026-10-20", "2026-11-05"]);
  });
  it("a pair further apart than a side filing ever sits (two late reports?) still stops the chain", () => {
    const filed = { dates: { LTE: [["2026-11-05", "a", 978], ["2026-08-20", "b", 978], ["2026-07-01", "c", 978], ["2026-05-06", "d", 978]] } };
    expect(dated("LTE", CAL, { settled: {}, days: null, filed } as any)).toEqual(["2026-11-05", null, null, null]);
  });
});
