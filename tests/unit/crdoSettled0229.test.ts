import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { calendarSheetGaps, unsettledOffBasisDays, type SettledDaysFile } from "../../shared/settledDays";
import { applySettledFigures, settledEps, validateFigures, type SettledFigures } from "../../shared/settledFigures";

// 0229: Credo's Dec 1 8-K (0001628280-26-076473, ex. 99.1) prints revenue $540.2M ($540,189K), GAAP diluted EPS $0.80
// and non-GAAP $1.36. The sheet read $1.36 against the feed's $1.3129 (+3.6%). The committed calendar day still held
// Nasdaq's off-basis pair from 0138: $0.86 against $1.03, no revenue, marked "not comparable".

// The real file from disk (tests/unit/setup.ts mocks the import with an empty copy).
const DAYS = JSON.parse(readFileSync(new URL("../../data/settled-days.json", import.meta.url), "utf8")) as SettledDaysFile;
const FIGS = figuresFile as unknown as SettledFigures;
const TODAY = "2026-12-26";
const has = (figs: SettledFigures) => (s: string, d: string) => !!settledEps(figs, s, d, TODAY);

describe("0229 guard: no committed day keeps Nasdaq's off-basis pair unsettled", () => {
  it("every pr n + ob row in data/settled-days.json is settled in data/settled-figures.json", () => {
    expect(unsettledOffBasisDays(DAYS, has(FIGS))).toEqual([]);
  });

  it("flags Credo's committed Dec 1 row when its entry is missing (the bug)", () => {
    const { CRDO: _c, ...rest } = FIGS as Record<string, any>;
    expect(unsettledOffBasisDays(DAYS, has(rest as SettledFigures))).toContain("CRDO 2026-12-01");
  });

  it("calendarSheetGaps: $0.86 settled against the sheet's $1.36 is a gap; a cent apart or a tagged currency isn't", () => {
    const sheet = [{ s: "CRDO", date: "2026-12-01", epsA: 1.36 }, { s: "VFS", date: "2026-12-01", epsA: -0.36 }, { s: "LEN", date: "2026-12-16", epsA: 0.79 }];
    const rows = [
      { s: "CRDO", d: "2026-12-01", eA: 0.86, pr: "n", ob: 1 },
      { s: "VFS", d: "2026-12-01", eA: -12064.65, ac: "VND" },
      { s: "LEN", d: "2026-12-16", eA: 0.8 },
    ] as any[];
    expect(calendarSheetGaps(rows, sheet)).toEqual(["CRDO 2026-12-01: calendar 0.86 · sheet 1.36"]);
    expect(calendarSheetGaps([{ s: "CRDO", d: "2026-12-01", eA: 1.36 }] as any[], sheet)).toEqual([]);
  });
});

describe("data/settled-figures.json: CRDO (0229)", () => {
  it("settles Dec 1 at the release's non-GAAP $1.36 against the feed's $1.3129, with $540,189K revenue", () => {
    expect((FIGS as any).CRDO).toEqual([expect.objectContaining({ date: "2026-12-01", quarter: 2, year: 2027, eps: 1.36, est: 1.3129, rev: 540189000, currency: "USD", basis: "adjusted", filing: "0001628280-26-076473" })]);
    expect(validateFigures({ CRDO: (FIGS as any).CRDO }, TODAY)).toEqual([]);
  });

  it("the committed calendar row reads $1.36 against $1.3129 with the revenue, no ob, and agrees with the sheet", () => {
    const committed = DAYS.days["2026-12-01"].filter((e) => e.s === "CRDO");
    expect(committed).toHaveLength(1);
    const [row] = applySettledFigures(committed, FIGS, TODAY);
    expect(row).toMatchObject({ eA: 1.36, eE: 1.3129, rA: 540189000, rE: 542504676 });
    expect(row.ob).toBeUndefined();
    expect(row.pr).toBeUndefined();
    expect(((row.eA! - row.eE!) / row.eE!) * 100).toBeCloseTo(3.587, 2);
    // The sheet's history row as production served it on Dec 26 (/api/ticker/CRDO history[0]).
    expect(calendarSheetGaps([row], [{ s: "CRDO", date: "2026-12-01", epsA: 1.36 }])).toEqual([]);
  });
});
