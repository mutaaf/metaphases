import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import datesFile from "../../data/report-dates.json" with { type: "json" };
import skippedFile from "../../data/report-dates-skipped.json" with { type: "json" };
import overrides from "../../data/date-overrides.json" with { type: "json" };
import { companyDatedSymbols } from "../../shared/pastDates";
import { NO_RESULTS_8K, type SkipKind } from "../../shared/secCik";
import worker from "../../worker/index";

// 0223 (critique 2026-12-24): ten of the first twelve January reporters (RPM, MSM, WS, JEF, CMC, LW, AYI, SNX, PSMT, CNXC)
// are company-dated but outside the universe, so data/report-dates.json never read their 8-Ks and, with Nasdaq failing,
// each sheet opened on "Partial picture" with 0 of 4 moves dated.

const FILE = datesFile as unknown as { asOf: string; partialAsOf?: string; dates: Record<string, [string, string, number, string?][]> };
const SKIPPED = (skippedFile as unknown as { skipped: Record<string, SkipKind> }).skipped;
const OVERRIDES = overrides as unknown as Record<string, { date?: string }>;

describe("0223: which company-dated reports get their 8-K days read", () => {
  it("takes overrides from 14 days behind to 45 ahead, universe or not, and nothing else", () => {
    const o = { _readme: "x", A: { date: "2026-12-10" }, B: { date: "2026-12-09" }, C: { date: "2027-02-07" }, D: { date: "2027-02-08" }, E: {} };
    expect(companyDatedSymbols(o, "2026-12-24")).toEqual(["A", "C"]);
  });

  it("every company-dated report in the window around the dates file's asOf has report days or a named skip reason", () => {
    // 0225: a partial run (`--only SYM`) records its own day; the window follows the later of the two.
    const ranOn = FILE.partialAsOf && FILE.partialAsOf > FILE.asOf ? FILE.partialAsOf : FILE.asOf;
    const missing = companyDatedSymbols(OVERRIDES, ranOn).filter((s) => {
      if (FILE.dates[s]?.length) return false;
      const kind = SKIPPED[s];
      return !(kind === "foreign" || (kind && NO_RESULTS_8K[s]));
    });
    // The window follows the file's asOf, never the wall clock: it only moves when someone runs the script, and then this
    // names what else came into it.
    expect(missing, `run \`npm run settle:habits -- --only ${missing.join(",")}\` (or a full run)`).toEqual([]);
  });

  it("the early-January reporters outside the universe are all covered with four or more report days", () => {
    for (const s of ["RPM", "MSM", "WS", "JEF", "CMC", "LW", "AYI", "SNX", "PSMT", "CNXC"]) {
      expect(FILE.dates[s]?.length ?? 0, s).toBeGreaterThanOrEqual(4);
    }
  });
});

// The worker with Nasdaq's earnings-surprise failing: RPM (Tue Jan 5, before the open) dates its moves from its own 8-Ks.
const TODAY = "2026-12-24";
function closes() {
  const timestamp: number[] = [], close: number[] = [];
  let px = 100;
  for (let t = Date.parse("2025-11-03T21:00:00Z"); t <= Date.parse("2026-12-23T21:00:00Z"); t += 86400000) {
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
// Finnhub's quarters for each company's last four reports, by its own fiscal year (all offset from the calendar: the
// synthetic-feed sweeps in filedAnchor0216 and justReported0218 can't model them, so the real periods are checked here).
const q = (rows: [string, number, number][]) => rows.map(([period, quarter, year], i) => ({ period, quarter, year, estimate: 1, actual: 1.1 + i / 10, surprisePercent: 4 }));
const LAST4: Record<string, [string, number, number][]> = {
  RPM: [["2026-08-31", 1, 2027], ["2026-05-31", 4, 2026], ["2026-02-28", 3, 2026], ["2025-11-30", 2, 2026]], // FY May
  CAG: [["2026-08-31", 1, 2027], ["2026-05-31", 4, 2026], ["2026-02-28", 3, 2026], ["2025-11-30", 2, 2026]], // FY May
  WS: [["2026-08-31", 1, 2027], ["2026-05-31", 4, 2026], ["2026-02-28", 3, 2026], ["2025-11-30", 2, 2026]], // FY May
  CMC: [["2026-08-31", 4, 2026], ["2026-05-31", 3, 2026], ["2026-02-28", 2, 2026], ["2025-11-30", 1, 2026]], // FY Aug
  MSM: [["2026-08-31", 4, 2026], ["2026-05-31", 3, 2026], ["2026-02-28", 2, 2026], ["2025-11-30", 1, 2026]], // FY Aug
  PSMT: [["2026-08-31", 4, 2026], ["2026-05-31", 3, 2026], ["2026-02-28", 2, 2026], ["2025-11-30", 1, 2026]], // FY Aug
  WGO: [["2026-11-30", 1, 2027], ["2026-08-31", 4, 2026], ["2026-05-31", 3, 2026], ["2026-02-28", 2, 2026]], // FY Aug
  HEI: [["2026-10-31", 4, 2026], ["2026-07-31", 3, 2026], ["2026-04-30", 2, 2026], ["2026-01-31", 1, 2026]], // FY Oct
};
const NEXT: Record<string, [string, string, number, number]> = {
  RPM: ["2027-01-05", "bmo", 2, 2027], CAG: ["2027-01-06", "bmo", 2, 2027], WS: ["2027-01-06", "amc", 2, 2027],
  CMC: ["2027-01-07", "", 1, 2027], MSM: ["2027-01-06", "", 1, 2027], PSMT: ["2027-01-06", "amc", 1, 2027],
  WGO: ["2027-03-24", "bmo", 2, 2027], HEI: ["2027-02-24", "amc", 1, 2027],
};
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: new MemKv() };
  (globalThis as any).caches = { default: new MemCache() };
  const FEED = Object.entries(NEXT).map(([symbol, [date, hour, quarter, year]]) => ({ symbol, date, hour, quarter, year, epsEstimate: 1, epsActual: null, revenueEstimate: 1e9, revenueActual: null }));
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 503 });
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(q(LAST4[url.searchParams.get("symbol") ?? ""] ?? [])));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const sheet = async (sym: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases/api/ticker/${sym}`), env, ctx);
  await Promise.all(waits); waits = [];
  return (await r.json()) as any;
};

describe("0223: the early-January sheets with Nasdaq down", () => {
  it("RPM dates all four moves from its own 8-Ks, before the open, with no 'unavailable' note", async () => {
    const t = await sheet("RPM");
    expect(t.history.map((h: any) => h.date)).toEqual(["2026-10-06", "2026-07-22", "2026-04-08", "2026-01-08"]);
    expect(t.history.map((h: any) => h.session)).toEqual(["bmo", "bmo", "bmo", "bmo"]); // its 8-Ks all land before 7 a.m. ET
    expect(t.history.every((h: any) => typeof h.move === "number")).toBe(true);
    expect(t.warnings.join(" ")).not.toMatch(/report dates? for|moves skipped/i);
  });

  for (const sym of ["CAG", "WS", "CMC", "MSM", "PSMT", "WGO", "HEI"]) {
    it(`${sym} (an offset fiscal year) dates at least three moves on its own 8-K days`, async () => {
      const t = await sheet(sym);
      const dated = t.history.filter((h: any) => /^\d{4}-/.test(h.date) && typeof h.move === "number");
      expect(dated.length).toBeGreaterThanOrEqual(3);
      const days = new Set(FILE.dates[sym].map((x) => x[0]));
      expect(dated.every((h: any) => days.has(h.date))).toBe(true);
    });
  }
});
