import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";

// 0241 (worker): with Nasdaq's table down (production since Dec 25), BKR's sheet dates its reports from its 8-Ks
// (data/report-dates.json). Its Sunday releases (Jul 26, Jan 25: "eve", no session) read "—" and "Report times for
// Q2, Q4 unknown — their moves skipped." A Sunday release has one reaction day: Friday's close → Monday's close.

const TODAY = "2026-12-29";
// Moves on the first trading day after each closed-day release: BKR +4% (Jul 27), −6% (Jan 26); BRK.B +3% (May 4).
const BUMPS: Record<string, number> = { "2026-07-27": 4, "2026-01-26": -6, "2026-05-04": 3 };
function closes() {
  const timestamp: number[] = [], close: number[] = [];
  let px = 100;
  for (let t = Date.parse("2025-11-03T21:00:00Z"); t <= Date.parse("2026-12-28T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    const iso = d.toISOString().slice(0, 10);
    if (BUMPS[iso]) px *= 1 + BUMPS[iso] / 100;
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
let FEED: any[] = [];
const BASE_FEED = [
  { symbol: "BKR", date: "2027-01-25", hour: "" },
  { symbol: "BRK.B", date: "2027-02-26", hour: "" },
].map((r) => ({ ...r, quarter: 4, year: 2026, epsEstimate: 5.1, epsActual: null, revenueEstimate: 4.5e10, revenueActual: null }));
const quarters = (periods: string[]) => periods.map((period, i) => ({ period, quarter: [3, 2, 1, 4][i], year: i < 3 ? 2026 : 2025, estimate: 5, actual: 5.2, surprisePercent: 4 }));
let EARNINGS: Record<string, any[]> = {};
let env: any, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
function stub() {
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 503 }); // the 0206 condition
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(EARNINGS[url.searchParams.get("symbol") ?? ""] ?? []));
    return new Response("{}", { status: 404 });
  }));
}
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: new MemKv() };
  (globalThis as any).caches = { default: new MemCache() };
  const q = quarters(["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"]);
  EARNINGS = { BKR: q, "BRK.B": q };
  FEED = [...BASE_FEED];
  stub();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("0241: closed-day releases keep their move on the sheet", () => {
  it("BKR: the Sunday rows carry Friday → Monday moves, and no \"Report times unknown\" note", async () => {
    const t = await get("/api/ticker/BKR");
    const row = (d: string) => t.history.find((h: any) => h.date === d);
    expect(row("2026-07-26")?.session).toBe("");
    expect(row("2026-07-26")?.move).toBeCloseTo(4, 4);
    expect(row("2026-01-25")?.move).toBeCloseTo(-6, 4);
    // The feed-quarters branch (Nasdaq down): no report-time or report-date note, so no "Partial picture" from history.
    expect(t.history.map((h: any) => h.period)).toEqual(["Q3", "Q2", "Q1", "Q4"]);
    expect(t.warnings.filter((w: string) => /^Report /.test(w))).toEqual([]);
    expect(t.warnings.join(" ")).not.toMatch(/Report times? for .* unknown/);
  });

  it("BRK.B: May 2 (a Saturday), not May 7 after the close", async () => {
    const t = await get("/api/ticker/BRK.B");
    const dates = t.history.map((h: any) => h.date);
    expect(dates).toContain("2026-05-02");
    expect(dates).not.toContain("2026-05-07");
    expect(t.history.find((h: any) => h.date === "2026-05-02")?.move).toBeCloseTo(3, 4);
    expect(t.history.some((h: any) => h.session === "amc")).toBe(false);
    expect(t.warnings.join(" ")).not.toMatch(/Report times? for .* unknown/);
  });
});
