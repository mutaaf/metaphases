import { describe, expect, it } from "vitest";
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import reportDates from "../../data/report-dates.json" with { type: "json" };
import { lateFiling, morningRelease, releaseCallTime, releaseDateline, releaseDocument, resultsFilings, settledEntry, type ResultsFiling } from "../../shared/edgarHabits";
import { applyFiledHabit, eveningBeforeSession, filedHabitBefore, validateSettled, type SettledSessions } from "../../shared/settledSessions";
import { dateQuarters, knownReportDays, validateReportDates, type ReportDatesFile } from "../../shared/pastDates";
import type { EarningsEvent } from "../../shared/types";

// 0210: PepsiCo, Danaher and Centene upload their results 8-K after 5:30 p.m. ET the evening before a 6–8 a.m. release.
// EDGAR's acceptance time is that evening (its filing date is the next business day), so the 0127 rule read nothing and
// the sheet's history (`pastDates`, minute ≥ 16:00) read "after close" a day early; the feed's `amc` stood on the grid.
// The release itself says when: dated the filing date, with a call or webcast before 9:30 a.m. ET that morning.

const SETTLED = settledFile as unknown as SettledSessions;
const DATES = reportDates as unknown as ReportDatesFile;
const TODAY = "2026-12-21";

const sub = (rows: [accepted: string, filed: string, acc: string][]) => ({
  filings: { recent: {
    form: rows.map(() => "8-K"), items: rows.map(() => "2.02,9.01"), acceptanceDateTime: rows.map((r) => r[0]),
    filingDate: rows.map((r) => r[1]), accessionNumber: rows.map((r) => r[2]), primaryDocument: rows.map(() => "x8k.htm"),
  } },
});

// PepsiCo's Oct 7 filing (0000077476-26-000050): accepted 5:57 p.m. ET, EDGAR filing date Oct 8.
const PEP_TEXT = "EX-99.1 PepsiCo Reports Third-Quarter 2026 Results • Net revenue increased 5.6% PURCHASE, N.Y. - October 8, 2026 - PepsiCo, Inc. (NASDAQ: PEP) today reported results for third-quarter 2026. Prepared Management Remarks and Live Question and Answer Webcast At approximately 6:00 a.m. (Eastern time) on October 8, 2026, the Company will post prepared management remarks (in pdf format) regarding its third quarter results. At 8:15 a.m. (Eastern time) on October 8, 2026, the Company will host a live question and answer session.";
// Alliant's Oct 29 filing: accepted 6:06 p.m. ET, a release dated that evening, the call the next morning.
const LNT_TEXT = "ALLIANT ENERGY ANNOUNCES THIRD QUARTER 2026 RESULTS MADISON, Wis. - October 29, 2026 - Alliant Energy Corporation (NASDAQ: LNT) today announced earnings. Earnings Conference Call A conference call to review the third quarter 2026 results is scheduled for Friday, October 30, 2026 at 9 a.m. Central Time.";
// Packaging Corp: a 9:00 a.m. ET call the next morning (before the open), but the release is dated the evening it was filed.
const PKG_TEXT = "PACKAGING CORPORATION OF AMERICA REPORTS THIRD QUARTER 2026 RESULTS Lake Forest, IL, October 21, 2026 – Packaging Corporation of America (NYSE: PKG) today reported third quarter 2026 net income. Earnings Conference Call WHEN: Thursday, October 22, 2026 at 9:00am Eastern Time";
// Centene: the call's own sentence also names the quarter's end ("ended September 30, 2026").
const CNC_TEXT = "ST. LOUIS, October 27, 2026 -- Centene Corporation (NYSE: CNC) announced today its financial results. Conference Call As previously announced, the Company will host a conference call Tuesday, October 27, 2026, at 8:30 a.m. ET to review the financial results for the third quarter ended September 30, 2026. A replay is available until 9 a.m. ET on Tuesday, November 3, 2026.";
// Duke: dated the morning after, but its call is at 10 a.m. ET (market hours): the release names no morning time.
const DUK_TEXT = "News Release November 5, 2026 Duke Energy reports third-quarter 2026 financial results CHARLOTTE, N.C. – Duke Energy (NYSE: DUK) today announced results. An earnings conference call for analysts is scheduled at 10 a.m. ET today to discuss third-quarter 2026 financial results.";

describe("0210: the classifier (shared/edgarHabits)", () => {
  const [pep] = resultsFilings(sub([["2026-10-07T21:57:12.000Z", "2026-10-08", "0000077476-26-000050"]]), TODAY);
  const [lnt] = resultsFilings(sub([["2026-10-29T22:06:40.000Z", "2026-10-30", "0000352541-26-000045"]]), TODAY);
  const [pkg] = resultsFilings(sub([["2026-10-21T22:07:00.000Z", "2026-10-22", "0001193125-26-428056"]]), TODAY);
  const [cnc] = resultsFilings(sub([["2026-10-26T23:05:38.000Z", "2026-10-27", "0001071739-26-000194"]]), TODAY);
  const [duk] = resultsFilings(sub([["2026-11-04T22:56:00.000Z", "2026-11-05", "0001326160-26-000048"]]), TODAY);

  it("records EDGAR's filing date beside the acceptance minute", () => {
    expect(pep).toMatchObject({ day: "2026-10-07", min: 17 * 60 + 57, filed: "2026-10-08" });
    expect(lateFiling(pep)).toBe(true);
    const sameDay: ResultsFiling = { ...pep, min: 16 * 60 + 5, filed: "2026-10-07" };
    expect(lateFiling(sameDay)).toBe(false); // an ordinary evening filing (Apple at 4:30 p.m.)
  });

  it("reads the release's dateline", () => {
    expect(releaseDateline(PEP_TEXT)).toBe("2026-10-08");
    expect(releaseDateline(LNT_TEXT)).toBe("2026-10-29");
    expect(releaseDateline(CNC_TEXT)).toBe("2026-10-27");
    expect(releaseDateline(DUK_TEXT)).toBe("2026-11-05"); // a letterhead date above the headline
    expect(releaseDateline("ARES REPORTS RESULTS NEW YORK--Ares (NYSE:ARES) today reported results for the quarter ended September 30, 2026.")).toBeUndefined();
  });

  it("a PEP-shaped filing (accepted 17:57 ET, filed the next day, \"6:00 a.m.\") settles bmo on the filing date", () => {
    const m = morningRelease(pep, PEP_TEXT);
    expect(m).toMatchObject({ dateline: "2026-10-08", call: "6:00 a.m. ET" });
    expect(m!.quote).toContain("At approximately 6:00 a.m. (Eastern time) on October 8, 2026");
    const e = settledEntry(77476, pep, undefined, m);
    expect(e).toMatchObject({ date: "2026-10-08", hour: "bmo", dateline: "2026-10-08", accepted: "2026-10-07T21:57:12Z", call: "6:00 a.m. ET" });
    expect(validateSettled({ PEP: [e] })).toEqual([]);
  });

  it("an LNT-shaped filing (accepted 18:06, release dated that evening, call the next morning) stays an evening filing", () => {
    expect(morningRelease(lnt, LNT_TEXT)).toBeUndefined();
    expect(morningRelease(pkg, PKG_TEXT)).toBeUndefined(); // a 9:00 a.m. ET call, yet the release is the evening's
    expect(settledEntry(352541, lnt, releaseCallTime(LNT_TEXT, lnt.day))).toBeUndefined();
  });

  it("Centene's quarter-end date in the call's sentence doesn't hide its 8:30 a.m. call", () => {
    expect(morningRelease(cnc, CNC_TEXT)).toMatchObject({ dateline: "2026-10-27", call: "8:30 a.m. ET" });
  });

  it("review: a call's date near the top is never read as the release's dateline", () => {
    const evening = [
      "XYZ REPORTS Q3 RESULTS; CONFERENCE CALL OCTOBER 22, 2026 AT 9:00 A.M. ET. Lake Forest, IL - XYZ today reported results. The conference call is on October 22, 2026 at 9:00 a.m. ET.",
      "XYZ to Host Conference Call on October 22, 2026 XYZ Corp today announced results. A conference call will be held October 22, 2026 at 8:00 a.m. ET.",
      "Conference call: October 22, 2026, 8:00 a.m. ET. Results for the third quarter.",
    ];
    for (const t of evening) {
      expect(releaseDateline(t)).not.toBe("2026-10-22");
      expect(morningRelease(pkg, t)).toBeUndefined();
    }
  });

  it("review: the named-release fallback never picks exhibit 99.2 or a second candidate", () => {
    expect(releaseDocument(["er-20260930xearningsreleas.htm", "duk-20261105.htm"], "duk-20261105.htm")).toBe("er-20260930xearningsreleas.htm");
    expect(releaseDocument(["ex99-2earningsrelease.htm", "x8k.htm"], "x8k.htm")).toBeUndefined();
    expect(releaseDocument(["pressrelease_dividend.htm", "ex992.htm", "x8k.htm"], "x8k.htm")).toBeUndefined();
    expect(releaseDocument(["q3pressrelease.htm", "q3earningsrelease.htm", "x8k.htm"], "x8k.htm")).toBeUndefined();
  });

  it("a release dated the morning after with a market-hours call settles nothing (Duke, 10 a.m. ET)", () => {
    expect(morningRelease(duk, DUK_TEXT)).toBeUndefined();
  });
});

describe("0210: validateSettled re-checks the evening-before route", () => {
  const ok = { date: "2026-10-08", hour: "bmo", filing: "0000077476-26-000050", accepted: "2026-10-07T21:57:12Z", source: "https://www.sec.gov/Archives/edgar/data/77476/000007747626000050/", call: "6:00 a.m. ET", dateline: "2026-10-08" };
  it("accepts the PepsiCo entry", () => {
    expect(eveningBeforeSession(ok)).toBe("bmo");
    expect(validateSettled({ PEP: [ok] })).toEqual([]);
  });
  it.each([
    ["a dateline that isn't the report day", { dateline: "2026-10-07" }],
    ["an 8-K accepted before 5:30 p.m. ET", { accepted: "2026-10-07T21:10:00Z" }],
    ["an 8-K two business days early", { accepted: "2026-10-06T21:57:12Z" }],
    ["an 8-K accepted the same day", { accepted: "2026-10-08T21:57:12Z" }],
    ["a market-hours call", { call: "10:00 a.m. ET" }],
    ["an evening call", { call: "5:00 p.m. ET" }],
    ["a hand-set amc", { hour: "amc" }],
    ["a Saturday report day", { date: "2026-10-10", dateline: "2026-10-10", accepted: "2026-10-09T21:57:12Z" }],
    ["a Thursday filing read past Good Friday (EDGAR is open)", { date: "2026-04-06", dateline: "2026-04-06", accepted: "2026-04-02T21:57:12Z" }],
  ])("rejects %s", (_why, patch) => {
    expect(validateSettled({ PEP: [{ ...ok, ...patch }] }).length).toBeGreaterThan(0);
  });
  it("review: one 8-K can't settle two reports", () => {
    expect(validateSettled({ PEP: [ok, { ...ok, date: "2026-10-07", dateline: undefined, hour: "bmo", accepted: "2026-10-07T12:00:00Z" }] }).join()).toMatch(/two reports/);
  });
  it("review: report-dates' bmo form needs an evening acceptance", () => {
    expect(validateReportDates({ dates: { PEP: [["2026-10-08", "0000077476-26-000050", 600, "bmo"]] } })).toHaveLength(1);
  });
  it("a Friday-evening filing settles the Monday report; with a Monday holiday, Tuesday", () => {
    expect(eveningBeforeSession({ ...ok, date: "2026-10-19", dateline: "2026-10-19", accepted: "2026-10-16T22:00:00Z" })).toBe("bmo");
    expect(eveningBeforeSession({ ...ok, date: "2026-09-08", dateline: "2026-09-08", accepted: "2026-09-04T22:00:00Z" })).toBe("bmo");
  });
});

describe("0210: the committed data", () => {
  it("both files still pass their gates", () => {
    expect(validateSettled(settledFile)).toEqual([]);
    expect(validateReportDates(reportDates)).toEqual([]);
  });

  it.each([["DHR", "2027-01-26"], ["PEP", "2027-02-01"], ["CNC", "2027-02-09"], ["HRL", "2027-02-25"], ["LDOS", "2027-02-10"]])("%s settles before the open for its %s report", (s, d) => {
    expect(filedHabitBefore(SETTLED, s, d, TODAY)).toBe("bmo");
  });

  it.each(["LNT", "PKG"])("%s (an evening release) settles no morning", (s) => {
    expect(filedHabitBefore(SETTLED, s, "2027-01-28", TODAY)).not.toBe("bmo");
    expect(DATES.dates[s].every((x) => x[3] === undefined)).toBe(true);
  });

  it("report-dates stores PepsiCo's and Danaher's filing dates as before-the-open days", () => {
    expect(DATES.dates.PEP.slice(0, 2)).toEqual([["2026-10-08", "0000077476-26-000050", 1077, "bmo"], ["2026-07-09", "0000077476-26-000037", 1075, "bmo"]]);
    expect(DATES.dates.DHR[0]).toEqual(["2026-10-21", "0000313616-26-000201", 1063, "bmo"]);
  });

  it("the peak-week grid: the feed's projected `amc` for PEP, DHR and CNC takes the filed habit", () => {
    const row = (s: string, d: string): EarningsEvent => ({ s, d, h: "amc", n: s } as unknown as EarningsEvent);
    const out = applyFiledHabit([row("DHR", "2027-01-26"), row("PEP", "2027-02-01"), row("CNC", "2027-02-09")], SETTLED, TODAY);
    for (const e of out) expect(e).toMatchObject({ h: "bmo", hs: "h" });
  });
});

describe("0210: the sheet's history (pastDates) uses the stored day and session", () => {
  const src = (settled: SettledSessions = {}) => ({ settled, days: null, filed: DATES });
  it("a stored bmo on the filing date wins over the minute (Nasdaq failing, nothing settled)", () => {
    const k = knownReportDays("PEP", src(), TODAY);
    expect(k.slice(0, 2)).toEqual([{ date: "2026-10-08", from: "edgar", session: "bmo" }, { date: "2026-07-09", from: "edgar", session: "bmo" }]);
  });
  it("a day our settled file holds takes that entry's session", () => {
    const k = knownReportDays("DHR", src(SETTLED), TODAY);
    expect(k[0]).toEqual({ date: "2026-10-21", from: "settled", session: "bmo" });
  });
  it("PepsiCo's feed quarters are dated on the filing days, before the open", () => {
    const rows = [
      { period: "2026-09-30", quarter: 3, year: 2026, actual: 2.29 }, { period: "2026-06-30", quarter: 2, year: 2026, actual: 2.12 },
      { period: "2026-03-31", quarter: 1, year: 2026, actual: 1.48 }, { period: "2025-12-31", quarter: 4, year: 2025, actual: 1.96 },
    ];
    const out = dateQuarters("PEP", rows, src(SETTLED), TODAY, { next: { date: "2027-02-01", quarter: 4, year: 2026 } });
    expect(out.map((x) => x && `${x.date} ${x.session}`)).toEqual(["2026-10-08 bmo", "2026-07-09 bmo", "2026-04-16 bmo", "2026-02-03 bmo"]);
  });
});

describe("0210 bounce 1: a 16-week fourth quarter (PepsiCo Oct 8 → Feb 10, 125 days) still anchors", () => {
  const src = { settled: {}, days: null, filed: DATES };
  const rows = [
    { period: "2026-09-30", quarter: 3, year: 2026, actual: 2.29 }, { period: "2026-06-30", quarter: 2, year: 2026, actual: 2.12 },
    { period: "2026-03-31", quarter: 1, year: 2026, actual: 1.48 }, { period: "2025-12-31", quarter: 4, year: 2025, actual: 1.96 },
  ];
  const at = (next: { date: string; quarter: number; year: number }, r = rows, f = src) => dateQuarters("PEP", r, f, TODAY, { next }).map((x) => x && `${x.date} ${x.session}`);
  it("no settled-day row, the feed's next is Feb 10: all four dated before the open", () => {
    expect(at({ date: "2027-02-10", quarter: 4, year: 2026 })).toEqual(["2026-10-08 bmo", "2026-07-09 bmo", "2026-04-16 bmo", "2026-02-03 bmo"]);
  });
  it("the longer step is only into a fourth quarter, and never across a missing report", () => {
    // A 125-day step into any other quarter is still refused (shape only: a Q3 next after a Q2 row).
    const q2 = rows.map((r) => ({ ...r, quarter: r.quarter === 1 ? 4 : r.quarter - 1, year: r.quarter === 1 ? 2025 : 2026 }));
    expect(at({ date: "2027-02-10", quarter: 3, year: 2026 }, q2)).toEqual([null, null, null, null]);
    // A report missing between the newest known day and a Q4 next (Jul 9 → Feb 10, 216 days) dates nothing.
    const noOct = { ...src, filed: { dates: { PEP: (DATES.dates.PEP ?? []).slice(1) } } };
    expect(at({ date: "2027-02-10", quarter: 4, year: 2026 }, rows, noOct)).toEqual([null, null, null, null]);
    expect(at({ date: "2027-03-01", quarter: 4, year: 2026 })).toEqual([null, null, null, null]); // 144 days
    expect(at({ date: "2027-02-14", quarter: 4, year: 2026 })).toEqual([null, null, null, null]); // 129 days: over the Q4 limit
  });
  it("inside the chain, the step down from a Q4 report may be as long (Feb 10 → Oct 8)", () => {
    const f = { ...src, filed: { dates: { PEP: [["2027-02-10", "0000077476-27-000009", 1092, "bmo"], ...(DATES.dates.PEP ?? [])] as any } } };
    const r = [{ period: "2026-12-31", quarter: 4, year: 2026, actual: 2.0 }, ...rows.slice(0, 3)];
    expect(dateQuarters("PEP", r, f, "2027-03-01", { next: { date: "2027-04-21", quarter: 1, year: 2027 } }).map((x) => x?.date ?? null)).toEqual(["2027-02-10", "2026-10-08", "2026-07-09", "2026-04-16"]);
  });
  it("review: inside the chain, a 125-day step into a non-Q4 report still stops the chain", () => {
    // Same days, but the feed calls the Feb 10 report a Q1 (an offset year): Feb 10 → Oct 8 is no longer into a Q4.
    const f = { ...src, filed: { dates: { PEP: [["2027-02-10", "0000077476-27-000009", 1092, "bmo"], ...(DATES.dates.PEP ?? [])] as any } } };
    const r = [{ period: "2026-12-31", quarter: 1, year: 2027, actual: 2.0 }, ...rows.slice(0, 3).map((x) => ({ ...x, quarter: x.quarter + 1, year: 2026 }))];
    expect(dateQuarters("PEP", r, f, "2027-03-01", { next: { date: "2027-04-21", quarter: 2, year: 2027 } }).map((x) => x?.date ?? null)).toEqual(["2027-02-10", null, null, null]);
  });
});
