import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeFilings, dateQuarters, filedAnchor, OFFSET_FILED_ANCHOR_MAX_LAG, OFFSET_FILED_ANCHOR_MIN_AGE } from "../../shared/pastDates";
import reportDates from "../../data/report-dates.json" with { type: "json" };
import settledSessions from "../../data/settled-sessions.json" with { type: "json" };
import worker from "../../worker/index";

// 0244 bounce 1 (critic 2026-12-30 19:00): Roivant's fiscal year ends Mar 31, so the feed labels its quarter to Sep 30
// "Q2 2027" and `calendarPeriod` rejects every row. With Finnhub's February row not listed yet (`next: null`), nothing
// anchored the chain, and the sheet called all four filed days "unavailable". A feed quarter whose `period` is a calendar
// quarter-end date (Mar 31, Jun 30, Sep 30, Dec 31) still places the quarter in time, whatever its label, as long as
// every report day falls 1–60 days after its quarter-end: a feed one report behind then puts them 61+ days after, even
// where the period is rounded up a month (KB Home).

const TODAY = "2026-12-30";
const SRC = { settled: settledSessions as any, days: null, filed: reportDates as any };
// ROIV's live `stock/earnings` (production, 2026-12-30): fiscal labels, calendar quarter-end periods.
const ROIV_FEED = [
  { period: "2026-09-30", quarter: 2, year: 2027, estimate: -0.3871, actual: -0.29, surprisePercent: 25.084 },
  { period: "2026-06-30", quarter: 1, year: 2027, estimate: -0.336, actual: -0.26, surprisePercent: 22.619 },
  { period: "2026-03-31", quarter: 4, year: 2026, estimate: -0.3523, actual: -0.58, surprisePercent: -64.6324 },
  { period: "2025-12-31", quarter: 3, year: 2026, estimate: -0.324, actual: -0.38, surprisePercent: -17.284 },
];
const ROIV_DAYS = ["2026-11-09", "2026-08-06", "2026-05-20", "2026-02-06"];
const dates = (sym: string, rows: any[], src: any = SRC, today = TODAY) => {
  const a = filedAnchor(sym, rows, src, today, null);
  return a ? dateQuarters(sym, rows, src, today, { last: a }).map((x) => x?.date ?? null) : null;
};

describe("0244: an offset fiscal year on calendar quarter-ends anchors on its filed days", () => {
  it("ROIV: next null, all four quarters dated from the 8-Ks, in order", () => {
    expect(dateQuarters("ROIV", ROIV_FEED, SRC, TODAY, { next: null }).every((x) => x === null)).toBe(true);
    expect(dates("ROIV", ROIV_FEED)).toEqual(ROIV_DAYS);
  });
  it("a feed one report behind dates nothing", () => {
    expect(dates("ROIV", ROIV_FEED.slice(1))).toBeNull();
  });
  it("a period rounded up a month (KB Home's Aug 31 quarter read as Sep 30) one report behind never anchors", () => {
    // Reports ~22 days after a fiscal month-end the feed rounds up 30 days: one report behind reads 83 days on.
    const filed = { dates: { KBX: [["2026-12-22", "a", 970], ["2026-09-22", "b", 970], ["2026-06-23", "c", 970], ["2026-03-24", "d", 970]] } };
    const rows = [["2026-09-30", 3, 2026], ["2026-06-30", 2, 2026], ["2026-03-31", 1, 2026], ["2025-12-31", 4, 2025]].map(([period, q, y]) => ({ period, quarter: (q as number) === 4 ? 1 : (q as number) + 1, year: y, actual: 1 }));
    expect(filedAnchor("KBX", rows, { settled: {}, days: null, filed } as any, TODAY)).toBeNull();
    expect(OFFSET_FILED_ANCHOR_MAX_LAG).toBeLessThanOrEqual(60);
  });
  it("review: a feed rounding a fiscal quarter-end up 2 or 3 months, one report behind, fails closed", () => {
    // Retailer: quarters to Jul 31 / Apr 30 / Jan 31 / Oct 31 read Sep 30 / Jun 30 / Mar 31 / Dec 31; Nov 20 not listed yet.
    const retail = { settled: {}, days: null, filed: { dates: { RTL: [["2026-11-20", "a", 400], ["2026-08-20", "b", 400], ["2026-05-20", "c", 400], ["2026-02-20", "d", 400]] } } } as any;
    const rrows = [["2026-09-30", 2, 2026], ["2026-06-30", 1, 2026], ["2026-03-31", 4, 2025], ["2025-12-31", 3, 2025]].map(([period, quarter, year]) => ({ period, quarter, year, actual: 1 }));
    for (const today of ["2026-11-21", "2026-12-17"]) expect(filedAnchor("RTL", rrows, retail, today)).toBeNull();
    // 52/53-week year: quarters to Jul 2 / Oct 1 read as Sep 30 / Jun 30 / ...; Oct 29 not listed yet.
    const wk = { settled: {}, days: null, filed: { dates: { WK: [["2026-10-29", "a", 1000], ["2026-07-30", "b", 1000], ["2026-04-30", "c", 1000], ["2026-01-29", "d", 1000]] } } } as any;
    const wrows = [["2026-09-30", 4, 2026], ["2026-06-30", 3, 2026], ["2026-03-31", 2, 2026], ["2025-12-31", 1, 2026]].map(([period, quarter, year]) => ({ period, quarter, year, actual: 1 }));
    expect(filedAnchor("WK", wrows, wk, "2026-11-10")).toBeNull();
    expect(OFFSET_FILED_ANCHOR_MIN_AGE).toBeGreaterThanOrEqual(28);
    // ROIV inside the window after its Nov 9 report fails closed too.
    expect(filedAnchor("ROIV", ROIV_FEED, SRC, "2026-11-20")).toBeNull();
  });
  it("a file missing its newest 8-K dates nothing", () => {
    const filed = { dates: { ROIV: (reportDates as any).dates.ROIV.slice(1) } };
    expect(dates("ROIV", ROIV_FEED, { settled: {}, days: null, filed })).toBeNull();
  });
  it("periods that aren't calendar quarter-ends still never anchor (HD, NVDA: 0216's rule stands)", () => {
    const hd = ["2026-10-31", "2026-07-31", "2026-04-30", "2026-01-31"].map((period, i) => ({ period, quarter: [3, 2, 1, 4][i], year: i < 3 ? 2026 : 2025, actual: 1 }));
    expect(filedAnchor("HD", hd, SRC, TODAY)).toBeNull();
    const nvda = ["2026-10-26", "2026-07-27", "2026-04-26", "2026-01-25"].map((period, i) => ({ period, quarter: [3, 2, 1, 4][i], year: i < 3 ? 2027 : 2026, actual: 1 }));
    expect(filedAnchor("NVDA", nvda, SRC, TODAY)).toBeNull();
  });
});

describe("0244 bounce 1: two results filings closer than a quarter are named (COR, RKT)", () => {
  it("closeFilings: Cencora's Oct 21 deal 8-K beside its Nov 4 results; Rocket's Feb 3 beside Feb 26", () => {
    expect(closeFilings("COR", SRC, TODAY)).toEqual(["2026-10-21", "2026-11-04"]);
    expect(closeFilings("RKT", SRC, TODAY, "2026-05-07")).toEqual(["2026-02-03", "2026-02-26"]);
    expect(closeFilings("ROIV", SRC, TODAY)).toBeNull();
  });
  it("review: a pair that isn't next in line is never named (RKT with nothing dated: its newest day is lone)", () => {
    expect(closeFilings("RKT", SRC, TODAY)).toBeNull();
    expect(closeFilings("RKT", SRC, TODAY, "2026-08-06")).toBeNull();
  });
});

// The worker, Nasdaq down and no calendar row for ROIV (as on production).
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
// Cencora (year to Sep 30) and Rocket as production lists them, with their next calendar rows.
const q = (period: string, quarter: number, year: number, actual: number) => ({ period, quarter, year, estimate: actual - 0.05, actual, surprisePercent: 2 });
const FEEDS: Record<string, any[]> = {
  ROIV: ROIV_FEED,
  COR: [q("2026-09-30", 4, 2026, 4.2), q("2026-06-30", 3, 2026, 4.1), q("2026-03-31", 2, 2026, 4.4), q("2025-12-31", 1, 2026, 4.0)],
  RKT: [q("2026-09-30", 3, 2026, 0.1), q("2026-06-30", 2, 2026, 0.07), q("2026-03-31", 1, 2026, 0.08), q("2025-12-31", 4, 2025, 0.04)],
  HOOD: [q("2026-09-30", 3, 2026, 0.6), q("2026-06-30", 2, 2026, 0.42), q("2026-03-31", 1, 2026, 0.37), q("2025-12-31", 4, 2025, 0.3)],
};
const CAL = [
  { symbol: "COR", date: "2027-02-02", hour: "bmo", quarter: 1, year: 2027, epsEstimate: 4.5, epsActual: null, revenueEstimate: 8e10, revenueActual: null },
  { symbol: "RKT", date: "2027-02-24", hour: "amc", quarter: 4, year: 2026, epsEstimate: 0.1, epsActual: null, revenueEstimate: 2e9, revenueActual: null },
  { symbol: "HOOD", date: "2027-02-10", hour: "amc", quarter: 4, year: 2026, epsEstimate: 0.5, epsActual: null, revenueEstimate: 1e9, revenueActual: null },
];
let env: any, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: new MemKv() };
  (globalThis as any).caches = { default: new MemCache() };
  const timestamp: number[] = [], close: number[] = [];
  let px = 30;
  for (let t = Date.parse("2025-11-03T21:00:00Z"); t <= Date.parse("2026-12-29T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    px *= 1.001;
    timestamp.push(t / 1000); close.push(px);
  }
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 520 });
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp, indicators: { quote: [{ open: close, high: close, low: close, close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: CAL.filter((r) => r.symbol === url.searchParams.get("symbol")) }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FEEDS[url.searchParams.get("symbol") ?? ""] ?? []));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
describe("0244 bounce 1 → 0248: a close pair is settled where the filings can, and named where they can't", () => {
  it("0248 COR: the 06:37 results beat the agent's 07:48 deal 8-K; all four rows dated with moves, no note", async () => {
    const t = await get("/api/ticker/COR");
    expect(t.history.map((h: any) => h.date)).toEqual(["2026-11-04", "2026-08-05", "2026-05-06", "2026-02-04"]);
    expect(t.history.every((h: any) => typeof h.move === "number")).toBe(true);
    expect(t.warnings.join(" ")).not.toMatch(/Report dates? for .* unavailable|two possible report days/);
  });
  it("0248 RKT: Feb 26 at Rocket's 5:22 p.m. habit, not Feb 3's 4:37; four rows dated", async () => {
    const t = await get("/api/ticker/RKT");
    expect(t.history.map((h: any) => h.date)).toEqual(["2026-10-29", "2026-08-06", "2026-05-07", "2026-02-26"]);
    expect(t.warnings.join(" ")).not.toMatch(/two possible report days/);
  });
  it("HOOD: Jan 30 and Feb 10 (same minute, a fourth quarter): that row stays undated and the note names the pair", async () => {
    const t = await get("/api/ticker/HOOD");
    expect(t.history.slice(0, 3).map((h: any) => h.date)).toEqual(["2026-10-27", "2026-07-29", "2026-04-28"]);
    expect(t.warnings.join(" ")).toMatch(/Report date for Q4 unavailable — its move skipped\. We have two possible report days 11 days apart \(Jan 30 and Feb 10\)/);
  });
});

describe("0244 bounce 1: /api/ticker/ROIV with Nasdaq down and no calendar row", () => {
  it("four ISO-dated rows, each with a move, and no report-dates 'unavailable' note", async () => {
    const r = await worker.fetch(new Request("https://mutaafaziz.com/metaphases/api/ticker/ROIV"), env, ctx);
    await Promise.all(waits);
    const t = await r.json() as any;
    expect(t.history.map((h: any) => h.date)).toEqual(ROIV_DAYS);
    expect(t.history.every((h: any) => typeof h.move === "number")).toBe(true);
    expect(t.history.map((h: any) => h.epsA)).toEqual(ROIV_FEED.map((f) => f.actual));
    expect(t.warnings.join(" ")).not.toMatch(/Report dates for .* unavailable/);
  });
});
