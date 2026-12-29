import { describe, expect, it } from "vitest";
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import reportDates from "../../data/report-dates.json" with { type: "json" };
import { eveningRelease, releaseDay, resultsFilings, settledEntry } from "../../shared/edgarHabits";
import { validateSettled, type SettledSessions } from "../../shared/settledSessions";
import { filedSession, knownReportDays, recordHabitBefore, validateReportDates, type FiledReport, type ReportDatesFile } from "../../shared/pastDates";

// 0239: Teradyne, UHS, NXP, Baker Hughes and Worthington Steel put out results in the evening and file the 8-K early the
// next morning. The 0127 rule read the acceptance (06:00 ET) as "before the open" on the next day, so the sheet dated
// every report a day late and TER's next report took a "bmo" habit. The release's own dateline, cross-checked with the
// 8-K's `reportDate`, names the earlier day; nothing in it says the session, so the session is left unsettled.

const SETTLED = settledFile as unknown as SettledSessions;
const DATES = reportDates as unknown as ReportDatesFile;
const TODAY = "2026-12-28";

const sub = (rows: [accepted: string, reportDate: string, acc: string][]) => ({
  filings: { recent: {
    form: rows.map(() => "8-K"), items: rows.map(() => "2.02,9.01"), acceptanceDateTime: rows.map((r) => r[0]),
    filingDate: rows.map((r) => r[0].slice(0, 10)), reportDate: rows.map((r) => r[1]), accessionNumber: rows.map((r) => r[2]),
    primaryDocument: rows.map(() => "x8k.htm"),
  } },
});

// Recorded ex. 99.1 openings (EDGAR, read 2026-12-29).
const TER_TEXT = " EX-99.1 2 ter-ex99_1.htm EX-99.1 EX-99.1 Exhibit 99.1 Teradyne Reports Third Quarter 2026 Results • Revenue up 70% and earnings up over 150% from Q3'25, exceeding the high end of our Q3 Guidance Q3'26 Q3'25 Q2'26 Revenue (mil) $ 1,306 $ 769 $ 1,329 GAAP EPS $ 2.17 $ 0.75 $ 2.38 Non-GAAP EPS $ 2.29 $ 0.85 $ 2.47 NORTH READING, Mass. – October 27, 2026 – Teradyne, Inc . (NASDAQ: TER) reported revenue of $1,306 million for the third quarter of 2026. Webcast A conference call to discuss the third quarter results, along with management’s business outlook, will follow at 8:30 a.m. ET, October 28, 2026.";
const WS_JUN_TEXT = " EX-99.1 2 ws-ex99_1.htm EX-99.1 EX-99.1 EXHIBIT 99.1 Worthington Steel Reports Fourth Quarter Fiscal 2026 Results COLUMBUS, Ohio, June 24, 2026 – Worthington Steel, Inc. (NYSE: WS), a market-leading, value-added metals processing company, today reported financial results.";
const WS_DEC_TEXT = " EXHIBIT 99.1 Worthington Steel Reports Second Quarter Fiscal 2026 Results COLUMBUS, Ohio, December 17, 2025 – Worthington Steel, Inc. (NYSE: WS), a market-leading, value-added metals processing company, today reported financial results.";
const UHS_TEXT = " EX-99.1 2 uhs-ex99_1.htm EX-99.1 EX-99.1 Exhibit 99.1 FOR IMMEDIATE RELEASE July 27, 2026 CONTACT: Darren Lehrich Vice President-Investor Relations UNIVERSAL HEALTH SERVICES, INC. ANNOUNCES FINANCIAL RESULTS FOR THE THREE AND SIX-MONTH PERIODS ENDED JUNE 30, 2026 Consolidated Results of Operations – Three-month periods ended June 30, 2026: Universal Health Services, Inc. today reported";
// BAX-style control: the first full date is the quarter's end, not a dateline.
const BAX_TEXT = " EX-99.1 Baxter Reports Third-Quarter 2026 Results Baxter International Inc. (NYSE: BAX) today reported results for the quarter ended September 30, 2026. DEERFIELD, Ill. – Baxter will host a conference call.";

describe("0239: the release's own day (shared/edgarHabits)", () => {
  it("reads a city dateline with no \"today\" after it (Teradyne) and one before \"today\" (Worthington Steel)", () => {
    expect(releaseDay(TER_TEXT)).toBe("2026-10-27");
    expect(releaseDay(WS_JUN_TEXT)).toBe("2026-06-24");
    expect(releaseDay(WS_DEC_TEXT)).toBe("2025-12-17");
    // UHS: a "FOR IMMEDIATE RELEASE" letterhead (its first date before "today" is the quarter's end).
    expect(releaseDay(UHS_TEXT)).toBe("2026-07-27");
    // Review: a quarter-end, a dividend date or a period header is never read as a city dateline.
    expect(releaseDay(BAX_TEXT)).toBeUndefined();
    expect(releaseDay("Results THREE MONTHS ENDED, September 30, 2026 (unaudited) Revenue $1,000")).toBeUndefined();
    expect(releaseDay("Board declares a quarterly DIVIDEND PAYABLE ON, November 2, 2026 – to holders of record")).toBeUndefined();
    expect(releaseDay("Example Corp Update As announced on October 20, 2026, the board met. Revenue rose.")).toBeUndefined();
    // A mixed-case headline right before the city still reads the dateline itself.
    expect(releaseDay("Example Corp Reports Results COLUMBUS, Ohio, June 24, 2026 – Example Corp (NYSE: EX) reported results.")).toBe("2026-06-24");
  });

  it("a filing accepted 06:00 ET with reportDate and dateline the day before: the earlier day, never bmo", () => {
    const [ter] = resultsFilings(sub([["2026-10-28T10:00:37.000Z", "2026-10-27", "0001193125-26-434981"]]), TODAY);
    expect(ter).toMatchObject({ day: "2026-10-28", min: 6 * 60, reportDate: "2026-10-27" });
    expect(eveningRelease(ter, TER_TEXT)).toBe("2026-10-27");
    // The script settles nothing for it, and the session read from the stored row is unsettled.
    const row: FiledReport = ["2026-10-27", ter.filing, ter.min, "eve"];
    expect(filedSession(row)).toBeUndefined();
    expect(validateReportDates({ dates: { TER: [row] } })).toEqual([]);
  });

  it("WS: a two-day gap (Jun 24 release, 8-K Jun 25 06:30 ET, reportDate Jun 23) and an evening 8-K two days late (Dec 17 → Dec 19 16:23)", () => {
    const [jun] = resultsFilings(sub([["2026-06-25T10:30:23.000Z", "2026-06-23", "0001968487-26-000015"]]), TODAY);
    expect(eveningRelease(jun, WS_JUN_TEXT)).toBe("2026-06-24");
    const [dec] = resultsFilings(sub([["2025-12-19T21:23:11.000Z", "2025-12-17", "0001193125-25-326924"]]), "2026-06-01");
    expect(eveningRelease(dec, WS_DEC_TEXT)).toBe("2025-12-17");
  });

  it("keeps today's rule when the release has no dateline near reportDate (BAX quarter-end) or names the acceptance day", () => {
    const [bax] = resultsFilings(sub([["2026-10-30T10:30:00.000Z", "2026-10-29", "0001193125-26-400001"]]), TODAY);
    expect(eveningRelease(bax, BAX_TEXT)).toBeUndefined();
    expect(settledEntry(10456, bax)?.hour).toBe("bmo");
    // A morning release whose dateline is the acceptance day (VTRS, COR) stays where it is.
    const [same] = resultsFilings(sub([["2026-10-29T10:30:00.000Z", "2026-10-28", "0001193125-26-400002"]]), TODAY);
    expect(eveningRelease(same, "NEW YORK, October 29, 2026 – Example Corp (NYSE: EX) today reported results.")).toBeUndefined();
    // A dateline more than 3 days from reportDate isn't the release's day.
    const [far] = resultsFilings(sub([["2026-10-29T10:30:00.000Z", "2026-10-20", "0001193125-26-400003"]]), TODAY);
    expect(eveningRelease(far, "NEW YORK, October 27, 2026 – Example Corp (NYSE: EX) today reported results.")).toBeUndefined();
    // No reportDate at all: nothing to cross-check.
    const [none] = resultsFilings(sub([["2026-10-29T10:30:00.000Z", "", "0001193125-26-400004"]]), TODAY);
    expect(eveningRelease(none, "NEW YORK, October 28, 2026 – Example Corp (NYSE: EX) today reported results.")).toBeUndefined();
  });

  it("validateSettled: a dateline earlier than the acceptance day never settles bmo", () => {
    const errs = validateSettled({ TER: [{ date: "2026-10-27", hour: "bmo", filing: "0001193125-26-434981", accepted: "2026-10-28T10:00:37Z", source: "https://www.sec.gov/Archives/edgar/data/97210/000119312526434981/", dateline: "2026-10-27" }] });
    expect(errs.join("\n")).toMatch(/settles nothing, not bmo/);
  });

  it("validateReportDates: \"eve\" is the only other tag", () => {
    expect(validateReportDates({ dates: { X: [["2026-10-27", "0001193125-26-434981", 360, "amc"]] } } as unknown as ReportDatesFile)).toHaveLength(1);
  });
});

describe("0239: the committed files", () => {
  const filed = DATES.dates;
  it("TER, UHS, NXPI, BKR and WS store the release's day, tagged \"eve\"", () => {
    const has = (s: string, d: string) => (filed[s] ?? []).some((x) => x[0] === d && x[3] === "eve");
    expect(has("TER", "2026-10-27") && has("TER", "2026-07-28") && has("TER", "2026-04-28") && has("TER", "2026-02-02")).toBe(true);
    expect(has("UHS", "2026-07-27") && has("UHS", "2026-04-27")).toBe(true);
    expect(has("NXPI", "2026-02-02")).toBe(true);
    expect(has("BKR", "2026-07-26")).toBe(true);
    for (const d of ["2026-10-06", "2026-06-24", "2026-03-25", "2025-12-17"]) expect(has("WS", d)).toBe(true);
    for (const d of ["2026-10-07", "2026-06-25", "2026-03-26", "2025-12-19"]) expect((filed.WS ?? []).some((x) => x[0] === d)).toBe(false);
  });

  it("no settled-sessions entry stands on an 8-K whose release was dated the evening before", () => {
    const eve = new Set(Object.values(filed).flatMap((l) => l.filter((x) => x[3] === "eve").map((x) => x[1])));
    const bad = Object.entries(SETTLED).filter(([k]) => !k.startsWith("_")).flatMap(([s, l]) => (Array.isArray(l) ? l : []).filter((e) => eve.has(e.filing)).map((e) => `${s} ${e.date}`));
    expect(bad).toEqual([]);
  });

  it("the sheet's known days for WS are the release days, with no bmo; TER's habit is no longer bmo", () => {
    const src = { settled: SETTLED, days: null, filed: DATES };
    const ws = knownReportDays("WS", src, TODAY).slice(0, 4);
    expect(ws.map((d) => d.date)).toEqual(["2026-10-06", "2026-06-24", "2026-03-25", "2025-12-17"]);
    expect(ws.some((d) => d.session === "bmo")).toBe(false);
    expect(SETTLED.TER ?? []).toEqual([]);
    expect(recordHabitBefore("TER", src, "2027-02-01", TODAY)).not.toBe("bmo");
  });
});
