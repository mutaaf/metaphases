import { describe, expect, it } from "vitest";
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { filingsHabit, plainText, releaseCallTime, releaseDocument, resultsFilings, settledEntry } from "../../shared/edgarHabits";
import { filedHabitBefore, validateSettled, type SettledSessions } from "../../shared/settledSessions";

// 0205: 23 of the 60 biggest unconfirmed reports from Jan 19 to Feb 12 read "After close" though the company's last four
// results 8-Ks were all (or 3 of 4) accepted before 9:30 a.m. ET. `npm run settle:habits` reads EDGAR for every universe
// symbol and commits the settled entries; the calendar (`applyFiledHabit`) and the sheet (0183/0202) already read them.

const SETTLED = settledFile as unknown as SettledSessions;
const TODAY = "2026-12-20";

describe("0205: shared/edgarHabits (the script's pure half)", () => {
  const sub = (rows: [form: string, items: string, accepted: string, acc: string][]) => ({
    filings: { recent: {
      form: rows.map((r) => r[0]), items: rows.map((r) => r[1]), acceptanceDateTime: rows.map((r) => r[2]),
      accessionNumber: rows.map((r) => r[3]), primaryDocument: rows.map(() => "x8k.htm"),
    } },
  });

  it("reads the newest four results 8-Ks (item 2.02), never an 8-K/A, another item or a deal 8-K, one per New York day (the earliest)", () => {
    const f = resultsFilings(sub([
      ["8-K", "5.02", "2026-12-01T12:00:00.000Z", "0000731766-26-000900"],
      ["8-K", "2.02,9.01", "2026-10-13T10:14:00.000Z", "0000731766-26-000800"],
      ["8-K/A", "2.02", "2026-10-14T10:14:00.000Z", "0000731766-26-000801"],
      ["8-K", "2.02,7.01", "2026-10-13T11:00:00.000Z", "0000731766-26-000799"], // same day, a later supplement
      ["8-K", "1.01,2.01,2.02,9.01", "2026-08-29T10:00:00.000Z", "0000731766-26-000750"], // a spin-off 8-K (Honeywell)
      ["8-K", "2.02", "2026-07-16T10:00:00.000Z", "0000731766-26-000700"],
      ["8-K", "2.02", "2026-04-21T10:02:00.000Z", "0000731766-26-000600"],
      ["8-K", "2.02", "2026-01-27T11:02:00.000Z", "0000731766-26-000500"],
      ["8-K", "2.02", "2025-10-14T10:02:00.000Z", "0000731766-25-000400"],
    ]), TODAY);
    expect(f.map((x) => x.day)).toEqual(["2026-10-13", "2026-07-16", "2026-04-21", "2026-01-27"]);
    expect(f[0]).toMatchObject({ filing: "0000731766-26-000800", accepted: "2026-10-13T10:14:00Z", min: 6 * 60 + 14 });
    expect(f[3].min).toBe(6 * 60 + 2); // EST in January
  });

  it("settles before the open from the acceptance time alone; after the close only with a same-day evening call", () => {
    const [bmo, eve] = resultsFilings(sub([
      ["8-K", "2.02", "2026-11-02T21:30:23.000Z", "0000320193-26-000024"],
      ["8-K", "2.02", "2026-10-13T10:14:00.000Z", "0000731766-26-000800"],
    ]), TODAY).reverse();
    expect(settledEntry(731766, bmo)).toMatchObject({ date: "2026-10-13", hour: "bmo", source: "https://www.sec.gov/Archives/edgar/data/731766/000073176626000800/" });
    expect(settledEntry(320193, eve)).toBeUndefined(); // no call read: an evening 8-K alone settles nothing (HP)
    expect(settledEntry(320193, eve, "8:00 a.m. ET")).toBeUndefined(); // next-morning call
    expect(settledEntry(320193, eve, "2:00 p.m. PT")).toMatchObject({ date: "2026-11-02", hour: "amc", call: "2:00 p.m. PT" });
  });

  it("reads the call time out of a release, entities and all (Apple's `2&#58;00 p.m. PT`)", () => {
    const apple = plainText("<p>Apple will provide live streaming of its Q4 2026 financial results conference call beginning at 2&#58;00&#160;p.m. PT on November 2, 2026</p>");
    expect(releaseCallTime(apple)).toBe("2:00 p.m. PT");
    expect(releaseCallTime("The company will host a conference call and webcast at 5 p.m. Eastern Time today.")).toBe("5 p.m. ET");
    expect(releaseCallTime("Webcast at 8:30 a.m. EDT tomorrow")).toBe("8:30 a.m. ET");
    expect(releaseCallTime("Our offices open at 9:00 a.m. ET.")).toBeUndefined(); // no call mentioned before it
    expect(releaseCallTime("Results for the quarter. No call.")).toBeUndefined();
  });

  it("the call must be on the filing's own day (Lucid's Oct 5 deliveries 8-K names a Nov 9 call)", () => {
    const lucid = "Lucid will host a conference call to discuss its financial results on November 9, 2026. Time: 2:30 pm PT";
    expect(releaseCallTime(lucid, "2026-10-05")).toBeUndefined();
    expect(releaseCallTime(lucid, "2026-11-09")).toBe("2:30 p.m. PT");
    expect(releaseCallTime("Apple will provide live streaming of its conference call beginning at 2:00 p.m. PT on November 2, 2026", "2026-11-02")).toBe("2:00 p.m. PT");
    expect(releaseCallTime("The company will host a conference call today at 5:00 p.m. ET.", "2026-11-02")).toBe("5:00 p.m. ET");
    // Apple: the dividend's dates in the sentence before aren't the call's.
    expect(releaseCallTime("The dividend is payable on November 13, 2026, to shareholders of record as of November 10, 2026. Apple will provide live streaming of its Q4 2026 financial results conference call beginning at 2:00 p.m. PT on November 2, 2026, at apple.com.", "2026-11-02")).toBe("2:00 p.m. PT");
    expect(releaseCallTime("The company will host a conference call at 5:00 p.m. ET.", "2026-11-02")).toBeUndefined(); // undated
    // The replay's time and date are another sentence: the call itself is today's.
    expect(releaseCallTime("Conference call today at 5:00 p.m. ET. A replay is available until 11:59 p.m. ET on Nov. 16", "2026-11-02")).toBe("5:00 p.m. ET");
    expect(releaseCallTime("A conference call will be held on November 3 at 5:00 p.m. ET.", "2026-11-02")).toBeUndefined(); // the next day
  });

  it("finds the exhibit 99.1 release among the filing's documents", () => {
    expect(releaseDocument(["0000320193-26-000024-index.html", "a8-kex991q4202609262026.htm", "aapl-20261102.htm", "R1.htm"], "aapl-20261102.htm")).toBe("a8-kex991q4202609262026.htm");
    expect(releaseDocument(["d123dex991.htm", "d123d8k.htm"], "d123d8k.htm")).toBe("d123dex991.htm");
    expect(releaseDocument(["x8k.htm"], "x8k.htm")).toBeUndefined();
  });

  it("a habit is 3 or more of the last four on one side, the newest among them", () => {
    const e = (hour: "bmo" | "amc") => ({ date: "2026-10-13", hour, filing: "x", accepted: "x", source: "x" });
    expect(filingsHabit([e("bmo"), e("bmo"), undefined, e("bmo")])).toBe("bmo");
    expect(filingsHabit([e("amc"), e("bmo"), e("amc"), e("bmo")])).toBeUndefined();
    expect(filingsHabit([e("amc"), undefined, e("amc"), undefined])).toBeUndefined();
    expect(filingsHabit([e("bmo"), e("amc"), e("amc"), e("amc")])).toBeUndefined(); // Zscaler: the habit moved
  });
});

describe("0205: data/settled-sessions.json carries the filed habit of the critic's sample", () => {
  it("still passes validateSettled", () => {
    expect(validateSettled(settledFile)).toEqual([]);
  });

  // The critic's 23 before-the-open filers shown "after close" (KO and MCD by hand), each settled from EDGAR.
  const BMO = ["UNH", "CVS", "CI", "CVX", "ELV", "GM", "MPC", "HUM", "VZ", "BA", "UPS", "LMT", "ADM", "COP", "HCA", "PFE", "AAL", "MRK", "UBER", "GD", "KO", "MCD"];
  it.each(BMO)("%s settles before the open for its next report", (s) => {
    expect(filedHabitBefore(SETTLED, s, "2027-01-27", TODAY)).toBe("bmo");
  });

  it.each(["AAPL", "MSFT", "MCK", "CSCO"])("%s settles after the close (evening 8-K plus an evening call in its release)", (s) => {
    expect(filedHabitBefore(SETTLED, s, "2027-01-28", TODAY)).toBe("amc");
  });

  it.each(["TSLA", "ABBV"])("%s (mixed filings) settles nothing, so the feed's projected time stays", (s) => {
    expect(filedHabitBefore(SETTLED, s, "2027-01-27", TODAY)).toBeUndefined();
  });

  it("every scripted entry names its 8-K's archive folder", () => {
    const scripted = Object.entries(SETTLED).filter(([k]) => !k.startsWith("_")).flatMap(([, v]) => v).filter((v) => v.note?.startsWith("settle:habits"));
    expect(scripted.length).toBeGreaterThan(200);
    for (const v of scripted) expect(v.source).toMatch(/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+\/\d{18}\/$/);
  });
});
