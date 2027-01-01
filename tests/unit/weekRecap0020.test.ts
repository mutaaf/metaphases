// 0020: the weekly recap story card ("My week in earnings").
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { CalendarResponse, EarningsEvent } from "../../shared/types";
import { biggestReported, isRecapDay, JUDGED, parseRecapSymbols, recapLine, recapNote, recapRows, recapWeek, reportedThisWeek, rowTone, weekRecap, RECAP_MAX, type RecapRow } from "../../shared/weekRecap";
import { storyRecapSvg } from "../../shared/story";
import { resultChip } from "../../shared/reported";
import { epsOf, nameOf, reitOf, resultOf, rowCur, UNIVERSE } from "../../src/lib/data";
import { withRecap, type Story } from "../../src/lib/stories";

const CAL = JSON.parse(readFileSync(new URL("../fixtures/calendar-2026-10.json", import.meta.url), "utf8")) as CalendarResponse;
const SAT = "2026-10-31";
const info = { reit: reitOf, cur: rowCur, mcap: (s: string) => UNIVERSE[s]?.mc ?? 0 };
const row = (p: Partial<EarningsEvent>): EarningsEvent => ({ s: "AAA", d: "2026-10-27", h: "amc", q: 3, y: 2026, eE: 1, eA: 1.2, rE: null, rA: null, t: 1, ...p });

describe("the recap's week", () => {
  it("shows Friday to Sunday only", () => {
    expect(["2026-10-30", "2026-10-31", "2026-11-01"].map(isRecapDay)).toEqual([true, true, true]);
    expect(["2026-10-26", "2026-10-28", "2026-10-29"].map(isRecapDay)).toEqual([false, false, false]);
  });
  it("covers Monday through today, Friday at the latest; Sunday recaps the week just ended", () => {
    expect(recapWeek("2026-10-30")).toEqual({ from: "2026-10-26", to: "2026-10-30" });
    expect(recapWeek(SAT)).toEqual({ from: "2026-10-26", to: "2026-10-30" });
    expect(recapWeek("2026-11-01")).toEqual({ from: "2026-10-26", to: "2026-10-30" });
    expect(recapWeek("2027-01-01")).toEqual({ from: "2026-12-28", to: "2027-01-01" });
  });
});

describe("only real reported results", () => {
  it("drops rows with no actual, a projection that never happened, a holiday projection and other weeks", () => {
    const evs = [
      row({ s: "OK1" }),
      row({ s: "NOA", eA: null }),
      row({ s: "OD", od: true }),
      row({ s: "HOL", c: "Thanksgiving" }),
      row({ s: "OLD", d: "2026-10-23" }),
      row({ s: "NEXT", d: "2026-11-02" }),
    ];
    expect(reportedThisWeek(evs, SAT).map((e) => e.s)).toEqual(["OK1"]);
  });
  it("keeps one row per company", () => {
    expect(reportedThisWeek([row({ s: "TW", d: "2026-10-26" }), row({ s: "TW", d: "2026-10-28" })], SAT).map((e) => e.d)).toEqual(["2026-10-28"]);
    expect(reportedThisWeek([row({ s: "TW", d: "2026-10-28" }), row({ s: "TW", d: "2026-10-26" })], SAT).map((e) => e.d)).toEqual(["2026-10-28"]);
  });
  it("judges every reported row exactly as the calendar's chip does", () => {
    const rep = reportedThisWeek(CAL.events, SAT);
    expect(rep.length).toBeGreaterThan(5);
    for (const e of rep) {
      const r = resultOf(e);
      const j = epsOf(e);
      const t = rowTone(e, reitOf(e.s), rowCur(e));
      if (r) expect(t, e.s).toBe(resultChip(r, j.pct, j.act ?? e.eA, j.est).tone);
      else expect(JUDGED, e.s).not.toContain(t);
    }
  });
  it("never calls a basis mix a beat (PSA's FFO against a GAAP estimate)", () => {
    const psa = CAL.events.find((e) => e.s === "PSA" && e.d === "2026-10-26")!;
    expect(rowTone(psa, reitOf("PSA"), rowCur(psa))).toBe("basis");
  });
  it("names why a report isn't judged, as the calendar's chip does", () => {
    expect(rowTone(row({ eE: null }), false, "USD")).toBe("noest");
    expect(rowTone(row({ ac: "VND" }), false, "USD")).toBe("fx");
    expect(rowTone(row({ pr: "n", nA: null }), false, "USD")).toBe("pending");
    expect(rowTone(row({ eE: 1, eA: 4 }), false, "USD")).toBe("basis");
  });
});

describe("whose week", () => {
  it("her companies that reported, in her order", () => {
    const r = weekRecap(CAL.events, ["AAPL", "NUE", "VZ", "NVDA"], SAT, info);
    expect(r.mine).toBe(true);
    expect(r.rows.map((x) => x.s)).toEqual(["NUE", "VZ"]);
  });
  it("falls back to the week's biggest tracked reports when none of hers reported", () => {
    // Caps pinned here: the weekly refresh changes the live universe's order (LESSONS 0242).
    const CAP: Record<string, number> = { VZ: 9, WELL: 8, CDNS: 7, PSA: 6, NUE: 5, HIG: 4 };
    const r = weekRecap(CAL.events, ["AAPL", "NVDA", "DIS"], SAT, { ...info, mcap: (s) => CAP[s] ?? 1 });
    expect(r.mine).toBe(false);
    expect(r.rows.map((x) => x.s)).toEqual(["VZ", "WELL", "CDNS", "PSA", "NUE", "HIG"]);
    expect(biggestReported(CAL.events, SAT, info.mcap)).not.toContain("AMKR"); // untracked
  });
  it("a quiet week has no rows", () => {
    expect(weekRecap([], ["AAPL"], SAT, info)).toEqual({ mine: false, rows: [], noneOfHers: true });
    expect(weekRecap([], [], SAT, info)).toEqual({ mine: false, rows: [] });
  });
  it("caps the card at 12 companies", () => {
    const evs = Array.from({ length: 20 }, (_, i) => row({ s: `S${String.fromCharCode(65 + i)}` }));
    expect(recapRows(evs, evs.map((e) => e.s), SAT, info)).toHaveLength(RECAP_MAX);
  });
});

describe("the share image", () => {
  it("takes tickers only from the query", () => {
    expect(parseRecapSymbols("aapl, nvda,<script>,AAPL,1X,brk.b")).toEqual(["AAPL", "NVDA", "BRK.B"]);
    expect(parseRecapSymbols(Array.from({ length: 20 }, (_, i) => `S${String.fromCharCode(65 + i)}`).join(","))).toHaveLength(RECAP_MAX);
    expect(parseRecapSymbols(null)).toEqual([]);
  });
  it("counts in one line", () => {
    const rows: RecapRow[] = [{ s: "A", tone: "beat" }, { s: "B", tone: "beat" }, { s: "C", tone: "miss" }, { s: "D", tone: "basis" }, { s: "E", tone: "pending" }];
    expect(recapLine(rows)).toBe("5 reported · 2 beat · 1 missed · 2 not judged");
    expect(recapLine([])).toBe("No reports this week");
  });
  it("fits 12 companies inside the 1080×1920 frame, above the footer", () => {
    const rows: RecapRow[] = Array.from({ length: 12 }, (_, i) => ({ s: ["GOOGL", "BRK.B", "MSFT", "AAPL"][i % 4] + (i > 3 ? "X" : ""), tone: (["beat", "miss", "mixed", "inline", "basis"] as const)[i % 5] }));
    const svg = storyRecapSvg({ mine: true, rows }, () => "AT&T Inc. and its many subsidiaries");
    const ys = [...svg.matchAll(/<text x="\d+" y="(\d+)"[^>]*font-size="(\d+)"/g)].map((m) => +m[1]);
    const rowYs = [...svg.matchAll(/<text x="96" y="(\d+)"[^>]*font-size="46"/g)].map((m) => +m[1]);
    expect(rowYs).toHaveLength(12);
    expect(Math.max(...rowYs)).toBeLessThan(1590); // above the footnote and the 1700 rule
    expect(Math.min(...rowYs)).toBeGreaterThan(780); // below the count line
    expect(ys.every((y) => y < 1920)).toBe(true);
    expect(svg).toContain("MY WEEK IN EARNINGS");
    expect(svg).toContain("12 reported");
    expect(svg).toContain("AT&amp;T Inc. and its man…"); // names escaped and cut, never past the result word
    expect(svg).not.toMatch(/\b(buy|sell)\b/i);
  });
  it("says so when there's nothing to show", () => {
    expect(storyRecapSvg({ mine: false, rows: [] }, nameOf)).toContain("A quiet week");
  });
});

describe("Today", () => {
  it("puts the recap just before the closing card", () => {
    const st: Story[] = [{ kind: "mood", score: 50, label: "Neutral" }, { kind: "cta" }];
    expect(withRecap(st, { mine: false, rows: [] }).map((s) => s.kind)).toEqual(["mood", "recap", "cta"]);
    expect(withRecap(st, null)).toBe(st);
  });
});

describe("the share image's count line", () => {
  it("stays on two lines, clear of the rows, even with every kind of result", () => {
    const rows: RecapRow[] = Array.from({ length: 12 }, (_, i) => ({ s: `S${i}`, tone: (["beat", "miss", "mixed", "inline", "basis"] as const)[i % 5] }));
    const svg = storyRecapSvg({ mine: true, rows }, () => "X");
    const countYs = [...svg.matchAll(/<text x="96" y="(\d+)" font-size="52"/g)].map((m) => +m[1]);
    const firstRow = Math.min(...[...svg.matchAll(/<text x="96" y="(\d+)"[^>]*font-size="46"/g)].map((m) => +m[1]));
    expect(countYs.length).toBeLessThanOrEqual(2);
    expect(firstRow - Math.max(...countYs)).toBeGreaterThanOrEqual(70);
  });
});

describe("the note under the rows", () => {
  it("explains only the results shown, and never says sales beat when only earnings were compared", () => {
    expect(recapNote([{ s: "A", tone: "beat" }])).toBe("Beat or missed: earnings a share against Wall Street's estimate, and sales too where they can be compared.");
    expect(recapNote([{ s: "A", tone: "inline" }])).toBe("In line: within half a percent of the estimate.");
    expect(recapNote([{ s: "A", tone: "pending" }, { s: "B", tone: "fx" }])).toContain("Not graded yet");
    expect(recapNote([{ s: "A", tone: "beat" }])).not.toContain("Basis");
  });
  it("fits under the rows on the card with every result shown", () => {
    const tones = ["beat", "miss", "mixed", "inline", "pending", "fx", "basis", "noest"] as const;
    const svg = storyRecapSvg({ mine: true, rows: Array.from({ length: 12 }, (_, i) => ({ s: `S${i}`, tone: tones[i % 8] })) }, () => "X");
    const noteYs = [...svg.matchAll(/<text x="96" y="(\d+)" font-size="24"/g)].map((m) => +m[1]);
    expect(noteYs.length).toBeGreaterThan(0);
    expect(Math.max(...noteYs)).toBeLessThan(1700);
  });
});
