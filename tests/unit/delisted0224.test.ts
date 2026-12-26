import { describe, expect, it } from "vitest";
import delistedFile from "../../data/delisted.json" with { type: "json" };
import nvda from "../fixtures/ticker-NVDA.json" with { type: "json" };
import { classifyDelisting, quoteDay, goneNote, goneRow, settleSheet, staleQuote, withoutGone, type DelistedFile } from "../../shared/delisted";
import { tickerShareTitle } from "../../shared/pending";
import type { TickerResponse } from "../../shared/types";

// 0224: Confluent (bought Mar 2026), Bio-Techne, Roku and AES (taken private) still sat on the February 2027 calendar with
// a live-looking price, because nothing checked whether a universe symbol still traded.

const FILE = delistedFile as unknown as DelistedFile;
const TODAY = "2026-12-24";

/** An EDGAR submissions file's `recent` block, newest first, as data.sec.gov serves it. */
const subs = (tickers: string[], rows: [string, string, string?][]) => ({
  tickers,
  filings: { recent: { filingDate: rows.map((r) => r[0]), form: rows.map((r) => r[1]), items: rows.map((r) => r[2] ?? "") } },
});

// Trimmed from the real filings (data.sec.gov/submissions, read 2026-12-24).
const TECH = subs(["TECH"], [["2026-12-14", "15-12G"], ["2026-12-02", "25-NSE"], ["2026-12-02", "8-K", "1.02,2.01,3.01,3.03,5.01,5.02,5.03,7.01,9.01"], ["2026-11-04", "8-K", "8.01,9.01"], ["2026-08-12", "8-K", "2.02,8.01,9.01"]]);
const CFLT = subs([], [["2026-03-27", "15-12G"], ["2026-03-17", "25-NSE"], ["2026-03-17", "8-K", "1.01,2.01,2.04,3.01,3.03,5.01,5.02,5.03,8.01,9.01"], ["2026-02-11", "8-K", "2.02,9.01"]]);
const KO = subs(["KO"], [["2026-12-14", "8-K", "5.02,9.01"], ["2026-10-27", "8-K", "2.02,9.01"], ["2026-09-22", "25-NSE"], ["2026-07-28", "8-K", "2.02,9.01"]]);
const OKE = subs(["OKE"], [["2026-10-27", "8-K", "2.02,7.01,9.01"], ["2026-09-28", "15-12G"], ["2026-09-18", "25-NSE"], ["2026-09-10", "8-K12B", "1.01,2.03,3.01,3.03,5.01,5.02,5.03,7.01,8.01,9.01"], ["2026-08-03", "8-K", "2.01,7.01,9.01"]]);
const LAZR = subs([], [["2026-04-07", "15-12G"], ["2026-04-07", "8-K", "1.03,3.02,3.03,5.01,5.02,9.01"], ["2026-02-04", "8-K", "1.02,2.01,9.01"], ["2026-01-23", "25-NSE"], ["2026-01-12", "8-K", "1.01,3.01,9.01"]]);
const ZI = subs(["GTM"], [["2026-11-04", "8-K", "2.02,9.01"], ["2026-08-05", "8-K", "2.02,9.01"]]);
// A 3.01 for a missed listing rule: no Form 25 or 15 follows, and the ticker stays.
const NOTICE = subs(["XYZ"], [["2026-11-02", "8-K", "3.01,9.01"], ["2026-08-05", "8-K", "2.02,9.01"]]);

describe("0224: which symbols left the market, from EDGAR", () => {
  it("an acquisition's 8-K (2.01 + 3.01) with a Form 25 or 15 after it stops the stock on the 8-K's day", () => {
    expect(classifyDelisting("TECH", TECH, false, TODAY)).toEqual({ day: "2026-12-02", form: "15-12G", reason: "acquired" });
    expect(classifyDelisting("CFLT", CFLT, false, TODAY)).toEqual({ day: "2026-03-17", form: "15-12G", reason: "acquired" });
  });
  it("a delisting notice, its Form 25 and a ticker the filer no longer lists stop it on the Form 25's day", () => {
    expect(classifyDelisting("LAZR", LAZR, false, TODAY)).toEqual({ day: "2026-01-23", form: "25-NSE", reason: "delisted" });
  });
  it("a debt-only Form 25 (KO's notes) is never a delisting", () => {
    expect(classifyDelisting("KO", KO, true, TODAY)).toBeNull();
  });
  it("a holding-company reorganisation that keeps reporting under the same ticker (OKE) isn't one", () => {
    expect(classifyDelisting("OKE", OKE, true, TODAY)).toBeNull();
  });
  it("…even before its next results, while SEC and the filer still give it the ticker (review)", () => {
    expect(classifyDelisting("OKE", OKE, true, "2026-10-20")).toBeNull();
  });
  it("a debt Form 25 and Form 15 beside an unrelated 3.01 isn't one while the ticker stays (review)", () => {
    const ko = subs(["KO"], [["2026-10-01", "15-12B"], ["2026-09-22", "25-NSE"], ["2026-09-01", "8-K", "3.01,9.01"], ["2026-07-28", "8-K", "2.02,9.01"]]);
    expect(classifyDelisting("KO", ko, true, TODAY)).toBeNull();
  });
  it("a dotted share class counts as listed under EDGAR's dashed ticker (BRK.B ↔ BRK-B)", () => {
    const brk = subs(["BRK-A", "BRK-B"], [["2026-09-22", "25-NSE"], ["2026-09-01", "8-K", "3.01,9.01"]]);
    expect(classifyDelisting("BRK.B", brk, true, TODAY)).toBeNull();
    expect(classifyDelisting("BRK.B", brk, false, TODAY)).toBeNull();
  });
  it("an acquisition is found whether or not SEC's map still lists the ticker the filer dropped", () => {
    expect(classifyDelisting("CFLT", CFLT, true, TODAY)).toEqual({ day: "2026-03-17", form: "15-12G", reason: "acquired" });
  });
  it("a listing-rule notice with no Form 25 isn't one", () => {
    expect(classifyDelisting("XYZ", NOTICE, true, TODAY)).toBeNull();
  });
  it("a ticker SEC dropped whose filer now lists another is a rename (ZI → GTM)", () => {
    expect(classifyDelisting("ZI", ZI, false, TODAY)).toEqual({ renamed: "GTM" });
    expect(classifyDelisting("ZI", ZI, true, TODAY)).toBeNull();
  });
  it("the committed file names the four the critic found, and the rename", () => {
    for (const s of ["CFLT", "TECH", "ROKU", "AES"]) expect(FILE.symbols[s], s).toHaveProperty("day");
    expect(FILE.symbols.ZI).toEqual({ renamed: "GTM", name: "ZoomInfo Intermediate Inc" });
    for (const s of ["KO", "OKE", "PG", "IBM", "VZ"]) expect(FILE.symbols[s], s).toBeUndefined();
  });
});

describe("0224: the calendar drops a gone company's rows after its stop day", () => {
  it("every gone symbol in data/delisted.json is absent from a calendar whose feed still carries its February row", () => {
    const gone = Object.entries(FILE.symbols).filter(([, e]) => "day" in e).map(([s]) => s);
    expect(gone.length).toBeGreaterThanOrEqual(4);
    const feed = [...gone.map((s) => ({ s, d: "2027-02-09", t: 1 })), { s: "AAPL", d: "2027-01-28", t: 1 }, { s: "ZI", d: "2027-02-10", t: 1 }];
    const out = withoutGone(feed, FILE);
    expect(out.map((e) => e.s)).toEqual(["AAPL", "ZI"]);
  });
  it("a row on or before the stop day stays (it's history)", () => {
    expect(goneRow(FILE, "TECH", "2026-11-04")).toBe(false);
    expect(goneRow(FILE, "TECH", "2026-12-02")).toBe(false);
    expect(goneRow(FILE, "TECH", "2027-02-02")).toBe(true);
    expect(goneRow(FILE, "AAPL", "2027-02-02")).toBe(false);
  });
});

const sheet = () => structuredClone(nvda) as unknown as TickerResponse;
// 1796083200 = 2026-12-01 16:00 ET-ish: Bio-Techne's last trading day.
const LAST_TECH = 1796083200;

describe("0224: the sheet for a gone company or an old quote", () => {
  it("a gone company has no next report, a note naming the stop day, and its quote is a last trade", () => {
    const d = { ...sheet(), quote: { price: 72.99, change: 0.11, changePct: 0.15, prevClose: 72.88, asOf: LAST_TECH } };
    const out = settleSheet(d, "TECH", "Bio-Techne", FILE, TODAY);
    expect(out.next).toBeNull();
    expect(out.gone?.note).toBe("Bio-Techne stopped trading on Dec 2, 2026 (acquired). There's no next report.");
    expect(out.read).toEqual([out.gone!.note]);
    expect(out.quote?.stale).toBe(true);
    expect(out.setup.grade).toBeNull();
    expect(quoteDay(LAST_TECH)).toBe("2026-12-01");
    expect(quoteDay(Date.parse("2026-12-23T20:59:00Z") / 1000)).toBe("2026-12-23");
    expect(tickerShareTitle("TECH", "Bio-Techne", out.next, out.justReported)).not.toContain("earnings expected");
  });
  it("a quote more than 5 trading days old is a last trade with one warning; a fresh one is untouched", () => {
    expect(staleQuote(LAST_TECH, TODAY)).toBe(true);
    // Fri Dec 18 → Thu Dec 24: 4 trading days (Christmas Eve trades). Not stale.
    expect(staleQuote(Date.parse("2026-12-18T21:00:00Z") / 1000, TODAY)).toBe(false);
    // Thu Dec 17: 5 trading days since, still not stale; Wed Dec 16: 6, a last trade.
    expect(staleQuote(Date.parse("2026-12-17T21:00:00Z") / 1000, TODAY)).toBe(false);
    expect(staleQuote(Date.parse("2026-12-16T21:00:00Z") / 1000, TODAY)).toBe(true);
    const d = { ...sheet(), quote: { price: 10, change: 1, changePct: 11, prevClose: 9, asOf: LAST_TECH } };
    const out = settleSheet(d, "NVDA", "NVIDIA", FILE, TODAY);
    expect(out.quote?.stale).toBe(true);
    expect(out.next).toEqual(d.next);
    expect(out.warnings.filter((w) => /last trade/.test(w))).toHaveLength(1);
    expect(settleSheet(out, "NVDA", "NVIDIA", FILE, TODAY).warnings).toEqual(out.warnings);
    const fresh = { ...sheet(), quote: { price: 10, change: 1, changePct: 11, prevClose: 9, asOf: Date.parse("2026-12-24T18:00:00Z") / 1000 } };
    expect(settleSheet(fresh, "NVDA", "NVIDIA", FILE, TODAY)).toBe(fresh);
  });
  it("a renamed ticker points to its new one", () => {
    const out = settleSheet({ ...sheet(), next: null }, "ZI", "ZoomInfo", FILE, TODAY);
    expect(out.gone).toEqual({ note: "ZoomInfo now trades as GTM. This page's ticker is its old one.", to: "GTM" });
  });
  it("the note reads plainly for each kind of stop", () => {
    expect(goneNote("Luminar", { day: "2026-01-23", form: "25-NSE", reason: "delisted" })).toBe("Luminar was delisted (its shares were removed from the exchange on Jan 23, 2026). There's no next report.");
  });
});

describe("0224: the unfurl", () => {
  it("names the stop or the new ticker, never 'earnings expected'", async () => {
    const { goneTitle } = await import("../../shared/delisted");
    expect(goneTitle("TECH", { note: "Bio-Techne stopped trading on Dec 2, 2026 (acquired). There's no next report.", day: "2026-12-02" })).toBe("TECH: Bio-Techne stopped trading on Dec 2, 2026 (acquired) · Metaphases");
    expect(goneTitle("ZI", { note: "x", to: "GTM" })).toBe("ZI now trades as GTM · Metaphases");
  });
});
