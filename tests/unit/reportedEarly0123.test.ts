import { describe, expect, it } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToEvents, applyToRows, reportedEarly, type DateOverrides } from "../../shared/dateOverrides";
import { alreadyReported } from "../../shared/pending";
import type { EarningsEvent } from "../../shared/types";

// 0123: CrowdStrike pulled its fiscal Q3 2027 report forward to Nov 23 (with its deal to buy Zscaler), replacing
// the Dec 1 date its Nov 4 notice gave. The Dec 1 override matched the real Nov 23 row (same quarter), moved it to
// Dec 1 and blanked its actual: the report vanished and a "Confirmed by the company" Dec 1 card appeared.
const FILE = overridesFile as unknown as DateOverrides;
const OLD_SRC = "https://finviz.com/news/415373/crowdstrike-announces-date-of-fiscal-third-quarter-2027-financial-results-conference-call";
// The entry as it stood before the company moved the report (so the rule is tested, not the data fix).
const STALE: DateOverrides = { CRWD: { date: "2026-12-01", hour: "amc", quarter: 3, year: 2027, source: OLD_SRC, checked: "2026-11-15" } };
const today = "2026-11-29";

const ev = (d: string, eA: number | null, q = 3, y = 2027): EarningsEvent => ({ s: "CRWD", d, h: "", q, y, eE: 0.3176, eA, rE: 1.3e9, rA: eA == null ? null : 1.32e9, t: 1 });
const row = (date: string, epsActual: number | null, quarter = 3, year = 2027) => ({ symbol: "CRWD", date, hour: "", quarter, year, epsEstimate: 0.3176, epsActual, revenueEstimate: 1.3e9, revenueActual: epsActual == null ? null : 1.32e9 });

describe("0123 a report that has happened outranks an announced date", () => {
  it("reportedEarly: an actual for the override's quarter dated 8 days before it (CRWD Nov 23 vs Dec 1)", () => {
    expect(reportedEarly([{ date: "2026-11-23", quarter: 3, year: 2027, actual: 0.05 }], STALE.CRWD, today)).toBe(true);
    // No actual yet: just a feed projecting early, the company's date still wins.
    expect(reportedEarly([{ date: "2026-11-23", quarter: 3, year: 2027, actual: null }], STALE.CRWD, today)).toBe(false);
    // Another quarter's figures (last quarter's report) say nothing about this one.
    expect(reportedEarly([{ date: "2026-11-23", quarter: 2, year: 2027, actual: 0.05 }], STALE.CRWD, today)).toBe(false);
    // PATH's phantom: misfiled figures three weeks before the company's date stay a phantom (0080/0081).
    expect(reportedEarly([{ date: "2026-11-10", quarter: 3, year: 2027, actual: 0.11 }], STALE.CRWD, today)).toBe(false);
  });

  it("calendar: CRWD stays on Nov 23 with its actual, and no Dec 1 row is made", () => {
    const out = applyToEvents([ev("2026-11-23", 0.05)], STALE, "2026-11-23", "2026-12-04", today);
    const crwd = out.filter((e) => e.s === "CRWD");
    expect(crwd).toHaveLength(1);
    expect(crwd[0]).toMatchObject({ d: "2026-11-23", eA: 0.05 });
    expect(crwd[0].o).toBeUndefined();
  });

  it("calendar: a projected twin of the reported quarter is dropped beside the real report", () => {
    const out = applyToEvents([ev("2026-11-23", 0.05), ev("2026-12-01", null)], STALE, "2026-11-23", "2026-12-04", today);
    expect(out.filter((e) => e.s === "CRWD").map((e) => e.d)).toEqual(["2026-11-23"]);
  });

  it("sheet: applyToRows leaves the Nov 23 row with its actual and makes no Dec 1 row", () => {
    const rows = applyToRows("CRWD", [row("2026-11-23", 0.05), row("2026-12-01", null)], STALE, today);
    expect(rows.map((r) => r.date)).toEqual(["2026-11-23"]);
    expect(rows[0]).toMatchObject({ epsActual: 0.05 });
    expect(rows[0].source).toBeUndefined();
  });

  it("the company's date still wins when the feed only projects early, with no figures (the 0013 case)", () => {
    const rows = applyToRows("CRWD", [row("2026-11-23", null)], STALE, today);
    expect(rows).toEqual([expect.objectContaining({ date: "2026-12-01", hour: "amc", source: OLD_SRC })]);
  });

  it("the committed file dates CRWD and ZS on Nov 23 before the open (the joint release, 8:00 a.m. ET call)", () => {
    const cal = applyToEvents([ev("2026-11-23", 0.05), { ...ev("2026-12-02", null, 1, 2027), s: "ZS", eE: 1.1944 }], FILE, "2026-11-23", "2026-12-04", today);
    expect(cal.filter((e) => e.s === "CRWD" || e.s === "ZS").map((e) => [e.s, e.d, e.h])).toEqual([["CRWD", "2026-11-23", "bmo"], ["ZS", "2026-11-23", "bmo"]]);
    expect(cal.find((e) => e.s === "CRWD")?.eA).toBe(0.05);
    const later = applyToEvents([{ ...ev("2026-12-02", null, 1, 2027), s: "ZS" }], FILE, "2026-11-30", "2026-12-04", today);
    expect(later.filter((e) => e.s === "ZS" || e.s === "CRWD")).toEqual([]);
  });
});

describe("0123 no phantom next report for a quarter that's already out", () => {
  // ZS: Nasdaq's newest report is the Oct 2026 quarter on 11/23/2026; Finnhub still projects Q1 2027 on Dec 2.
  const reported = ["2026-11-23", "2026-09-03", "2026-05-26"];
  it("a projected row 9 days after the newest report is that report (ZS Dec 2)", () => {
    expect(alreadyReported({ date: "2026-12-02", epsActual: null, revenueActual: null }, reported, today)).toBe(true);
  });
  it("the next quarter's projection (ZS early March) is a real next report", () => {
    expect(alreadyReported({ date: "2027-03-02", epsActual: null, revenueActual: null }, reported, today)).toBe(false);
  });
  it("on the phantom's own day it is still no report (review: never 'reports today' for a quarter that's out)", () => {
    expect(alreadyReported({ date: "2026-12-02", epsActual: null, revenueActual: null }, reported, "2026-12-02")).toBe(true);
  });
  it("a late filer catching up (two reports 40 days apart) keeps its next report", () => {
    expect(alreadyReported({ date: "2026-12-01", epsActual: null, revenueActual: null }, ["2026-11-10", "2026-10-01"], today)).toBe(false);
  });
  it("a company-dated row, a row with figures, or a late feed's report-day row is never dropped", () => {
    expect(alreadyReported({ date: "2026-12-02", source: "https://example.com/notice", epsActual: null, revenueActual: null }, reported, today)).toBe(false);
    expect(alreadyReported({ date: "2026-12-02", epsActual: 0.1, revenueActual: null }, reported, today)).toBe(false);
    // A feed a day or so behind Nasdaq on the report itself (0039's "figures pending") is not a phantom.
    expect(alreadyReported({ date: "2026-11-25", epsActual: null, revenueActual: null }, ["2026-11-24", "2026-08-26"], "2026-11-25")).toBe(false);
    expect(alreadyReported({ date: "2026-11-26", epsActual: null, revenueActual: null }, ["2026-11-24", "2026-08-26"], "2026-11-25")).toBe(false);
  });
});
