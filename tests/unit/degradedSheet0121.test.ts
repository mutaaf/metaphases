import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";

// 0121: the critic's 2026-11-28 19:00 check. With Finnhub's per-symbol calls rate-limited (all five warnings), UPST's
// sheet read Nov 3 "after the close, 0.23 → 0.40, beat by 74%", a session guessed from price moves and Nasdaq's pair
// on another basis. The calendar's cached row for that day said before the open, 0.6448 → 0.62 (a miss), as did the
// healthy sheet a few minutes later. Upstart's own release: call 8:00 a.m. ET Nov 3.
// Prices below make the day after each report the big move, so a move test would say "after the close".

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;

const REPORTS = ["2026-11-03", "2026-08-05", "2026-05-05", "2026-02-10"];
const nq = [
  { fiscalQtrEnd: "Sep 2026", dateReported: "11/3/2026", eps: 0.4, consensusForecast: "0.23", percentageSurprise: "73.91" },
  { fiscalQtrEnd: "Jun 2026", dateReported: "8/5/2026", eps: 0.36, consensusForecast: "0.3", percentageSurprise: "20" },
  { fiscalQtrEnd: "Mar 2026", dateReported: "5/5/2026", eps: 0.3, consensusForecast: "0.25", percentageSurprise: "20" },
  { fiscalQtrEnd: "Dec 2025", dateReported: "2/10/2026", eps: 0.25, consensusForecast: "0.2", percentageSurprise: "25" },
];
const upstNov3 = { symbol: "UPST", date: "2026-11-03", hour: "bmo", quarter: 3, year: 2026, epsEstimate: 0.6448, epsActual: 0.62, revenueEstimate: null, revenueActual: null };
const surprises = [
  { period: "2026-09-30", quarter: 3, year: 2026, estimate: 0.6448, actual: 0.62, surprisePercent: -3.8 },
  { period: "2026-06-30", quarter: 2, year: 2026, estimate: 0.5, actual: 0.6, surprisePercent: 20 },
  { period: "2026-03-31", quarter: 1, year: 2026, estimate: 0.4, actual: 0.45, surprisePercent: 12.5 },
  { period: "2025-12-31", quarter: 4, year: 2025, estimate: 0.3, actual: 0.35, surprisePercent: 16.7 },
];

/** Weekday bars for a year: 100, except 110 on the trading day after each report. */
function chart() {
  const ts: number[] = [], c: number[] = [];
  const after = new Set(REPORTS.map((d) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); }));
  for (let x = new Date("2025-11-03T20:00:00Z"); x < new Date("2026-11-28T00:00:00Z"); x.setUTCDate(x.getUTCDate() + 1)) {
    const wd = x.getUTCDay();
    if (wd === 0 || wd === 6) continue;
    ts.push(Math.floor(x.getTime() / 1000));
    c.push(after.has(x.toISOString().slice(0, 10)) ? 110 : 100);
  }
  return { chart: { result: [{ timestamp: ts, indicators: { quote: [{ open: c, high: c, low: c, close: c }] } }] } };
}

/** Finnhub's per-symbol paths answer 429 while this is set; the range calendar keeps answering. */
let limited = false;
/** Only these per-symbol paths answer 429 (when `limited` is off). */
let limitedPaths = new Set<string>();
let fhSheetCalls = 0;

beforeEach(() => {
  waits = []; limited = false; limitedPaths = new Set(); fhSheetCalls = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-28T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify(chart()));
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nq } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    const path = url.pathname.replace("/api/v1/", "");
    const sym = url.searchParams.get("symbol");
    if (path === "calendar/earnings" && !sym) {
      const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
      return new Response(JSON.stringify({ earningsCalendar: [upstNov3].filter((r) => r.date >= from && r.date <= to) }));
    }
    fhSheetCalls++;
    if (limited || limitedPaths.has(path)) return new Response("API limit reached", { status: 429 });
    if (path === "calendar/earnings") return new Response(JSON.stringify({ earningsCalendar: [upstNov3] }));
    if (path === "stock/earnings") return new Response(JSON.stringify(surprises));
    if (path === "stock/profile2") return new Response(JSON.stringify({ name: "Upstart Holdings", country: "US", currency: "USD" }));
    if (path === "stock/metric") return new Response(JSON.stringify({ metric: {}, series: { quarterly: {} } }));
    if (path === "stock/recommendation") return new Response(JSON.stringify([]));
    if (path === "quote") return new Response(JSON.stringify({ c: 40, d: 0, dp: 0, pc: 40, t: 1795000000 }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("a degraded sheet never makes up a session or flips a verdict (0121)", () => {
  it("healthy: Nov 3 before the open, 0.6448 → 0.62, a miss", async () => {
    const r = await get("/api/ticker/UPST");
    const nov = r.history.find((h: any) => h.date === "2026-11-03");
    expect(nov).toMatchObject({ session: "bmo", epsE: 0.6448, epsA: 0.62 });
    expect(nov.surprisePct).toBeLessThan(0);
  });

  it("Finnhub rate-limited, the calendar's cached day holds UPST: the sheet takes its session and pair", async () => {
    await get("/api/calendar?from=2026-11-02&to=2026-11-06");
    limited = true;
    const r = await get("/api/ticker/UPST");
    expect(r.warnings).toContain("Earnings history unavailable.");
    const nov = r.history.find((h: any) => h.date === "2026-11-03");
    expect(nov).toMatchObject({ session: "bmo", epsE: 0.6448, epsA: 0.62 });
    expect(nov.surprisePct).toBeLessThan(0);
    expect(r.history.every((h: any) => h.session !== "amc")).toBe(true);
    expect(r.beatRate).toBeNull();
  });

  it("Finnhub rate-limited, nothing cached: the session is unknown, no move, no beat record, no +74%", async () => {
    limited = true;
    const r = await get("/api/ticker/UPST");
    const nov = r.history.find((h: any) => h.date === "2026-11-03");
    expect(nov.session).toBe("");
    expect(nov.move).toBeNull();
    expect(nov.surprisePct ?? null).toBeNull();
    expect(r.history.every((h: any) => h.session === "" && h.move == null)).toBe(true);
    expect(r.beatRate).toBeNull();
    expect(JSON.stringify(r.read ?? "")).not.toMatch(/beaten the estimate/);
  });

  it("only the history call failed: the beat record is the last good copy's, never a recount", async () => {
    const good = await get("/api/ticker/UPST");
    expect(good.beatRate).not.toBeNull();
    // Everything but the 24 h last good copy expires.
    const c = (globalThis as any).caches.default as MemCache;
    for (const k of [...c.store.keys()]) if (!k.includes(encodeURIComponent("tk:stale:"))) c.store.delete(k);
    limitedPaths = new Set(["stock/earnings"]);
    const r = await get("/api/ticker/UPST");
    expect(r.beatRate).toEqual(good.beatRate);
    expect(r.history.find((h: any) => h.date === "2026-11-03")).toMatchObject({ session: "bmo", epsE: 0.6448, epsA: 0.62 });
  });

  it("no new Finnhub calls per sheet: six per-symbol calls, healthy or degraded", async () => {
    await get("/api/ticker/UPST");
    const healthy = fhSheetCalls;
    (globalThis as any).caches = { default: new MemCache() };
    fhSheetCalls = 0; limited = true;
    await get("/api/ticker/UPST");
    expect(healthy).toBe(6);
    expect(fhSheetCalls).toBeLessThanOrEqual(6 * 4); // each 429 path may retry; no new paths
  });
});
