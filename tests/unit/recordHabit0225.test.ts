import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import reportDates from "../../data/report-dates.json" with { type: "json" };
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { recordHabitBefore, type ReportDatesFile } from "../../shared/pastDates";
import { applyFiledHabit, type SettledSessions } from "../../shared/settledSessions";
import type { SettledDaysFile } from "../../shared/settledDays";
import type { EarningsEvent } from "../../shared/types";

// 0225 (critique 2026-12-25): Visa, Lam Research, Seagate, Atmos and KB Home read "Time TBD" though their last four
// results 8-Ks all land after the close: 0219's record rule needed the newest day to be one we settled, with a committed
// session. Paychex's Dec 22 results 8-K was missing from data/report-dates.json (a partial run had moved `asOf`), so its
// March row lost its habit. Four of four quarter-spaced filings in one session now settle it, unless a committed session
// of ours disagrees.

const TODAY = "2026-12-25";
const SETTLED = settledFile as unknown as SettledSessions;
// settled-days is mocked empty in unit setup: read the real one from disk.
const DAYS = JSON.parse(readFileSync(new URL("../../data/settled-days.json", import.meta.url), "utf8")) as SettledDaysFile;
const FILE = reportDates as unknown as ReportDatesFile;
const SRC = { settled: SETTLED, days: DAYS, filed: FILE };
const row = (s: string, d: string): EarningsEvent => ({ s, d, h: "", eE: 1, eA: null, rE: 1e9, rA: null } as EarningsEvent);

const ROWS: [string, string, "bmo" | "amc"][] = [
  ["V", "2027-01-27", "amc"], ["LRCX", "2027-01-26", "amc"], ["STX", "2027-01-25", "amc"],
  ["ATO", "2027-02-01", "amc"], ["KBH", "2027-03-22", "amc"], ["PAYX", "2027-03-23", "bmo"],
];

describe("0225: four same-session results 8-Ks settle the usual time", () => {
  it("data/report-dates.json holds Paychex's Dec 22 results 8-K, and a partial run left asOf alone", () => {
    expect(FILE.dates.PAYX?.[0]?.[0]).toBe("2026-12-22");
    const partial = (FILE as { partialAsOf?: string }).partialAsOf;
    if (partial) expect(partial > FILE.asOf!).toBe(true);
  });

  it.each(ROWS)("%s %s reads %s", (s, d, h) => {
    expect(recordHabitBefore(s, SRC, d, TODAY)).toBe(h);
  });

  it("the blank calendar rows take that time as the usual one (hs h, hb 1, still blank to the projection test)", () => {
    const out = applyFiledHabit(ROWS.map(([s, d]) => row(s, d)), SETTLED, TODAY, undefined, (s, d) => recordHabitBefore(s, SRC, d, TODAY));
    for (const [i, [s, , h]] of ROWS.entries()) expect(out[i], s).toMatchObject({ s, h, hs: "h", hb: 1 });
  });

  it("no settled day: four after-close filings read amc, but a committed row that disagrees keeps it blank", () => {
    const filed = { dates: { ZZ: [["2026-10-27", "0000000001-26-000004", 965], ["2026-07-28", "0000000001-26-000003", 965], ["2026-04-28", "0000000001-26-000002", 966], ["2026-01-29", "0000000001-26-000001", 964]] } } as unknown as ReportDatesFile;
    expect(recordHabitBefore("ZZ", { settled: {}, days: { days: {} } as SettledDaysFile, filed }, "2027-01-27", TODAY)).toBe("amc");
    // A committed calendar row (no figures) that says before the open vetoes it.
    const days = { days: { "2026-07-28": [{ s: "ZZ", d: "2026-07-28", h: "bmo", eE: 1, eA: null, rE: 1e9, rA: null }] } } as unknown as SettledDaysFile;
    expect(recordHabitBefore("ZZ", { settled: {}, days, filed }, "2027-01-27", TODAY)).toBeUndefined();
    // So does a settled-sessions hour.
    const settled = { ZZ: [{ date: "2026-04-28", hour: "bmo" }] } as unknown as SettledSessions;
    expect(recordHabitBefore("ZZ", { settled, days: { days: {} } as SettledDaysFile, filed }, "2027-01-27", TODAY)).toBeUndefined();
    // A committed row with no session (Visa's Oct 27) neither vetoes nor blocks.
    const blank = { days: { "2026-10-27": [{ s: "ZZ", d: "2026-10-27", h: "", eE: 1, eA: 1.1, rE: 1e9, rA: 1e9 }] } } as unknown as SettledDaysFile;
    expect(recordHabitBefore("ZZ", { settled: {}, days: blank, filed }, "2027-01-27", TODAY)).toBe("amc");
  });

  it("review: evening filers (PG&E: 8-Ks at 8-9 p.m., next-morning releases) need a committed session; the filings alone settle nothing", () => {
    const late = { dates: { ZZ: [["2026-10-27", "0000000001-26-000004", 1264], ["2026-07-28", "0000000001-26-000003", 1221], ["2026-04-28", "0000000001-26-000002", 1216], ["2026-01-29", "0000000001-26-000001", 1257]] } } as unknown as ReportDatesFile;
    expect(recordHabitBefore("ZZ", { settled: {}, days: { days: {} } as SettledDaysFile, filed: late }, "2027-01-27", TODAY)).toBeUndefined();
    expect(recordHabitBefore("PCG", SRC, "2027-02-18", TODAY)).toBeUndefined();
  });

  it("review: a settled day off its 8-K borrows the one filing within 30 days, never two or a market-hours one", () => {
    const base = [["2026-07-28", "0000000001-26-000003", 965], ["2026-04-28", "0000000001-26-000002", 966], ["2026-01-29", "0000000001-26-000001", 964]];
    const days = { days: { "2026-11-09": [{ s: "ZZ", d: "2026-11-09", h: "amc", eE: 1, eA: 1.1, rE: 1e9, rA: 1e9 }] } } as unknown as SettledDaysFile;
    const at = (f: unknown[][]) => recordHabitBefore("ZZ", { settled: {}, days, filed: { dates: { ZZ: [...f, ...base] } } as unknown as ReportDatesFile }, "2027-02-05", TODAY);
    expect(at([["2026-10-28", "0000000001-26-000004", 965]])).toBe("amc"); // ATO-shaped: borrows the evening 8-K
    expect(at([["2026-10-28", "0000000001-26-000004", 700]])).toBeUndefined(); // market hours: no session to borrow
    expect(at([["2026-11-20", "0000000001-26-000005", 965], ["2026-10-28", "0000000001-26-000004", 965]])).toBeUndefined(); // two: ambiguous
  });
});
