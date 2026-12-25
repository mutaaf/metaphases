import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dateQuarters, knownReportDays, REPORT_STEP } from "../../shared/pastDates";
import universeFile from "../../data/universe.json" with { type: "json" };
import reportDates from "../../data/report-dates.json" with { type: "json" };
import settledSessions from "../../data/settled-sessions.json" with { type: "json" };
import fiscalChanges from "../../data/fiscal-changes.json" with { type: "json" };
import worker from "../../worker/index";

// 0218 (critique 2026-12-23): the morning after Paychex reported (Dec 22, before the open), its sheet read "Report dates
// for Q1, Q4, Q3, Q2 unavailable — their moves skipped". Finnhub's `stock/earnings` still ended at Q1 (the quarter before
// the report that's out), the calendar's next row was March's Q3 and data/report-dates.json didn't hold Dec 22 yet, so no
// anchor fitted. The report that's just out now anchors the chain as the quarter after the feed's newest.

const day = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);
const dn = (d: string) => Date.parse(d) / 864e5;
// Paychex's feed as production showed it on Dec 23: fiscal year to May 31, labelled by fiscal quarter.
const PAYX_FEED = [
  { period: "2026-08-31", quarter: 1, year: 2027, estimate: 1.31, actual: 1.34, surprisePercent: 2.3 },
  { period: "2026-05-31", quarter: 4, year: 2026, estimate: 1.3, actual: 1.32, surprisePercent: 1.5 },
  { period: "2026-02-28", quarter: 3, year: 2026, estimate: 1.68, actual: 1.71, surprisePercent: 1.8 },
  { period: "2025-11-30", quarter: 2, year: 2026, estimate: 1.24, actual: 1.26, surprisePercent: 1.6 },
];
const PAYX_DAYS = ["2026-09-23", "2026-06-24", "2026-03-25", "2025-12-19"];
const SRC = { settled: settledSessions as any, days: null, filed: reportDates as any };
const JUST_OUT = { date: "2026-12-22", quarter: 2, year: 2027 };

describe("0218: dateQuarters with the report that's just out as the anchor", () => {
  it("PAYX: the feed's four quarters take the four filed days before Dec 22", () => {
    expect(dateQuarters("PAYX", PAYX_FEED, SRC, "2026-12-23", { next: JUST_OUT }).map((x) => x?.date ?? null)).toEqual(PAYX_DAYS);
  });
  it("PAYX: the same once the calendar has the actual (the last anchor a quarter after the feed's newest)", () => {
    expect(dateQuarters("PAYX", PAYX_FEED, SRC, "2026-12-23", { last: { ...JUST_OUT, epsActual: 1.3 } }).map((x) => x?.date ?? null)).toEqual(PAYX_DAYS);
  });
  it("PAYX: and once the dates file (or our settled sessions) already holds Dec 22, that day is skipped, not paired", () => {
    const filed = { dates: { PAYX: [["2026-12-22", "0000723531-26-000011", 515], ...(reportDates as any).dates.PAYX.filter((x: [string]) => x[0] !== "2026-12-22")] } };
    expect(dateQuarters("PAYX", PAYX_FEED, { settled: SRC.settled, days: null, filed } as any, "2026-12-23", { next: JUST_OUT }).map((x) => x?.date ?? null)).toEqual(PAYX_DAYS);
  });
  it("a feed two reports behind, or labels that don't follow on, date nothing", () => {
    expect(dateQuarters("PAYX", PAYX_FEED.slice(1), SRC, "2026-12-23", { next: JUST_OUT }).every((x) => x === null)).toBe(true);
    expect(dateQuarters("PAYX", PAYX_FEED.slice(1), SRC, "2026-12-23", { last: { ...JUST_OUT, epsActual: 1.3 } }).every((x) => x === null)).toBe(true);
    expect(dateQuarters("PAYX", PAYX_FEED, SRC, "2026-12-23", { next: { ...JUST_OUT, year: 2026 } }).every((x) => x === null)).toBe(true);
  });
  it("review: a current feed beside the same report labelled a quarter later never pairs quarters with the report before", () => {
    // The feed already lists Dec 22's quarter (actual 1.30); the calendar calls that report "Q2" a quarter on.
    const current = [{ period: "2026-11-30", quarter: 1, year: 2027, actual: 1.3 }, ...PAYX_FEED.slice(0, 3)];
    const mislabelled = { date: "2026-12-22", quarter: 2, year: 2027, epsActual: 1.3 };
    const filed = { dates: { PAYX: [["2026-12-22", "0000723531-26-000011", 515], ...(reportDates as any).dates.PAYX.filter((x: [string]) => x[0] !== "2026-12-22")] } };
    for (const src of [SRC, { settled: {}, days: null, filed }] as any[]) {
      expect(dateQuarters("PAYX", current, src, "2026-12-23", { last: mislabelled }).every((x) => x === null)).toBe(true);
      expect(dateQuarters("PAYX", current, src, "2026-12-23", { next: mislabelled }).every((x) => x === null)).toBe(true);
    }
    // A calendar-quarter feed whose newest quarter ends after the day it would take is the same report: nothing dated.
    const cq = [{ period: "2026-09-30", quarter: 3, year: 2026, actual: 2 }, { period: "2026-06-30", quarter: 2, year: 2026, actual: 1.9 }];
    const f = { dates: { XYZ: [["2026-10-20", "0000000001-26-000001", 400], ["2026-07-22", "0000000001-26-000002", 400], ["2026-04-21", "0000000001-26-000003", 400]] } };
    expect(dateQuarters("XYZ", cq, { settled: {}, days: null, filed: f } as any, "2026-10-21", { next: { date: "2026-10-20", quarter: 4, year: 2026 } }).every((x) => x === null)).toBe(true);
    // Labelled right (Q3 out Oct 20, feed ending at Q2): dated.
    expect(dateQuarters("XYZ", cq.slice(1), { settled: {}, days: null, filed: f } as any, "2026-10-21", { next: { date: "2026-10-20", quarter: 3, year: 2026 } }).map((x) => x?.date ?? null)).toEqual(["2026-07-22"]);
  });
  it("a file missing the quarter before the report dates nothing (the step would be two quarters)", () => {
    // 0225: the file now holds Dec 22 too; drop it and Sep 23 (the quarter before) to keep the case.
    const filed = { dates: { PAYX: (reportDates as any).dates.PAYX.filter((x: [string]) => x[0] < "2026-09-01") } };
    expect(dateQuarters("PAYX", PAYX_FEED, { settled: {}, days: null, filed } as any, "2026-12-23", { next: JUST_OUT }).every((x) => x === null)).toBe(true);
  });
});

describe("0218: every universe company keeps its older quarters on the day it reports", () => {
  // For each company with four unambiguous committed days: its newest day is the report that's just out, the dates file
  // and our settled sessions don't hold it yet, and the feed ends at the quarter before. The three older days must date.
  const QE = ["03-31", "06-30", "09-30", "12-31"];
  const quarterBefore = (d: string) => {
    let y = +d.slice(0, 4), q = 3;
    while (q >= 0 && Date.parse(`${y}-${QE[q]}`) > Date.parse(d) - 5 * 864e5) q--;
    if (q < 0) { y--; q = 3; }
    return { y, q };
  };
  const feed = (newestReport: string, n: number) => {
    const { y, q } = quarterBefore(newestReport);
    return Array.from({ length: n }, (_, i) => {
      const qi = q - i, yy = y + Math.floor(qi / 4), qq = ((qi % 4) + 4) % 4;
      return { period: `${yy}-${QE[qq]}`, quarter: qq + 1, year: yy, estimate: 1, actual: 1.1, surprisePercent: 10 };
    });
  };
  const OFFSET_FY = new Set(["CLSK", "CTAS", "J", "NDSN", "STZ", "TSN"]);
  const UNIVERSE = universeFile as Record<string, unknown>;
  it("dropping the newest day and anchoring on the report that's out dates every older quarter the full file dates (3+ of 4)", () => {
    const TODAY = "2026-12-22";
    const fc = fiscalChanges as any;
    const failed: string[] = [];
    let checked = 0, full = 0;
    for (const [sym, list] of Object.entries((reportDates as any).dates as Record<string, [string][]>)) {
      // 0223: the file also holds company-dated reporters outside the universe (most with offset fiscal years a
      // calendar-shaped feed can't model): tests/unit/companyDated0223.test.ts checks those on their real periods.
      if (!(sym in UNIVERSE) || fc.companies?.[sym] || fc[sym] || OFFSET_FY.has(sym)) continue;
      const days = knownReportDays(sym, SRC, TODAY).slice(0, 4);
      if (days.length < 4 || list.length < 4) continue;
      if (days.some((d, i) => i > 0 && dn(days[i - 1].date) - dn(d.date) < REPORT_STEP.min)) continue;
      checked++;
      const out = days[0].date, { y, q } = quarterBefore(out);
      const justOut = { date: out, quarter: q + 1, year: y };
      const today = day(dn(out) + 1);
      // Baseline: the file already holds the report that's out, and the feed lists its quarter (the 0206 last anchor).
      const rows5 = feed(out, 5);
      const base = dateQuarters(sym, rows5, SRC, today, { last: { ...justOut, epsActual: 1.1 } }).slice(1).map((x) => x?.date ?? null);
      // The report day: neither our settled sessions nor the file hold it yet, and the feed ends at the quarter before.
      const settled = { ...(SRC.settled as any), [sym]: ((SRC.settled as any)[sym] ?? []).filter((e: any) => Math.abs(dn(e.date) - dn(out)) > 3) };
      const filed = { dates: { [sym]: list.filter((x) => Math.abs(dn(x[0]) - dn(out)) > 3) } };
      const src = { settled, days: null, filed } as any;
      const rows = rows5.slice(1);
      const viaNext = dateQuarters(sym, rows, src, today, { next: justOut }).map((x) => x?.date ?? null);
      const viaLast = dateQuarters(sym, rows, src, today, { last: { ...justOut, epsActual: 1.2 } }).map((x) => x?.date ?? null);
      if (base.filter(Boolean).length >= 3) full++;
      if (JSON.stringify(viaNext) !== JSON.stringify(base) || JSON.stringify(viaLast) !== JSON.stringify(base) || (base.filter(Boolean).length >= 3 && viaNext.filter(Boolean).length < 3)) {
        failed.push(`${sym}: ${JSON.stringify(viaNext)} vs ${JSON.stringify(base)} from ${days.map((d) => d.date).join(", ")}`);
      }
    }
    expect(checked).toBeGreaterThan(400);
    expect(full).toBeGreaterThan(400);
    expect(failed).toEqual([]);
  });
});

// The worker on Dec 23 at 10:00 ET, Nasdaq's earnings-surprise answering 503, the feed one quarter behind.
function closes() {
  const timestamp: number[] = [], close: number[] = [];
  let px = 100;
  for (let t = Date.parse("2025-11-03T21:00:00Z"); t <= Date.parse("2026-12-22T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    px *= 1.001;
    timestamp.push(t / 1000); close.push(px);
  }
  return { timestamp, close };
}
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
class MemKv {
  store = new Map<string, string>();
  async get(k: string) { return this.store.get(k) ?? null; }
  async put(k: string, v: string) { this.store.set(k, v); }
}
let env: any, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const FEED = [
  { symbol: "PAYX", date: "2026-12-22", hour: "bmo", quarter: 2, year: 2027, epsEstimate: 1.2992, epsActual: null, revenueEstimate: 1.62e9, revenueActual: null },
  { symbol: "PAYX", date: "2027-03-23", hour: "", quarter: 3, year: 2027, epsEstimate: 1.902, epsActual: null, revenueEstimate: 1.95e9, revenueActual: null },
];
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: new MemKv() };
  (globalThis as any).caches = { default: new MemCache() };
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 503 });
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      // `symbol=` lists future dates only (CLAUDE.md).
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym && r.date >= "2026-12-23" : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(url.searchParams.get("symbol") === "PAYX" ? PAYX_FEED : []));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("0218: /api/ticker/PAYX the morning after its report", () => {
  it("five rows: Dec 22 with its move, then the four filed days with theirs, and no 'unavailable' note", async () => {
    const t = await get("/api/ticker/PAYX");
    expect(t.history.map((h: any) => h.date)).toEqual(["2026-12-22", ...PAYX_DAYS]);
    expect(t.history.map((h: any) => h.session)).toEqual(["bmo", "bmo", "bmo", "bmo", "bmo"]);
    expect(t.history.every((h: any) => typeof h.move === "number")).toBe(true);
    expect(t.history.slice(1).map((h: any) => h.epsA)).toEqual(PAYX_FEED.map((r) => r.actual));
    expect(t.warnings.join(" ")).not.toMatch(/unavailable — (their|its) moves? skipped/i);
  });
});
