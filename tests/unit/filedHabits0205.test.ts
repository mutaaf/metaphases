import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";

// 0205: the critic's sweep (Jan 19 to Feb 12, biggest unconfirmed rows) found UnitedHealth, Pfizer, Boeing, Verizon,
// Coca-Cola and 18 more drawn "after close (projected)" while every recent results 8-K was accepted before 9:30 a.m. ET.
// `npm run settle:habits` committed those filings; with Nasdaq's past dates failing, the grid and the sheet both read
// the filed habit, marked as the usual time. Mixed filers (TSLA, ABBV) keep the feed's word.

const TODAY = "2026-12-20";
function flat() {
  const timestamp: number[] = [], close: number[] = [];
  for (let t = Date.parse("2025-11-03T20:00:00Z"); t <= Date.parse("2026-12-18T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    timestamp.push(t / 1000); close.push(100 + (timestamp.length % 7));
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
// The critic's 2026-12-20 sample as the feed draws it: every row "after close (projected)".
const FEED = [
  { symbol: "UNH", date: "2027-01-26", hour: "amc" },
  { symbol: "PFE", date: "2027-02-02", hour: "amc" },
  { symbol: "BA", date: "2027-01-27", hour: "amc" },
  { symbol: "VZ", date: "2027-01-26", hour: "amc" },
  { symbol: "KO", date: "2027-02-09", hour: "amc" },
  { symbol: "AAPL", date: "2027-01-28", hour: "amc" },
  { symbol: "MSFT", date: "2027-01-27", hour: "amc" },
  { symbol: "TSLA", date: "2027-01-27", hour: "amc" },
  { symbol: "ABBV", date: "2027-01-29", hour: "bmo" },
].map((r) => ({ ...r, quarter: 4, year: 2026, epsEstimate: 1.42, epsActual: null, revenueEstimate: 8.2e9, revenueActual: null }));

// Nasdaq's day calendar by date (empty unless a test lists rows).
let NQ_DAY: Record<string, any[]> = {};
let env: any, cache: MemCache, kv: MemKv, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
function stub() {
  const chart = flat();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: NQ_DAY[url.searchParams.get("date") ?? ""] ?? [] } }));
    // Nasdaq's past report dates are down (the 0202 condition): every earnings-surprise read errors.
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 503 });
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response("{}", { status: 404 });
  }));
}
const at = (today: string) => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${today}T15:00:00Z`));
  cache = new MemCache(); kv = new MemKv();
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: kv };
  (globalThis as any).caches = { default: cache };
  stub();
};
beforeEach(() => at(TODAY));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); NQ_DAY = {}; });
const fetchPath = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const get = async (path: string) => (await fetchPath(path)).json() as Promise<any>;
const sessions = async (from: string, to: string) => Object.fromEntries(((await get(`/api/calendar?from=${from}&to=${to}`)).events as any[]).map((e) => [e.s, e.h]));

describe("0205: before-the-open filers read before the open on the grid and the sheet, Nasdaq or not", () => {
  it("UNH, PFE, BA, VZ and KO: the usual time before the open on both, never the feed's after close", async () => {
    const cal = await sessions("2027-01-19", "2027-02-12");
    for (const s of ["UNH", "PFE", "BA", "VZ", "KO"]) {
      const t = await get(`/api/ticker/${s}`);
      expect(t.warnings.join(" ")).toMatch(/past report dates/i); // the Nasdaq read really failed
      expect(t.next.session, s).toBe("bmo");
      expect(t.next.hs, s).toBe("h"); // the usual time, never the company's word
      expect(cal[s], s).toBe("bmo");
    }
  });

  it("AAPL and MSFT (evening filers) keep after close, and the sheet agrees with the grid", async () => {
    const cal = await sessions("2027-01-19", "2027-02-12");
    for (const s of ["AAPL", "MSFT"]) {
      expect((await get(`/api/ticker/${s}`)).next.session, s).toBe("amc");
      expect(cal[s], s).toBe("amc");
    }
  });

  it("mixed filers (TSLA, ABBV) keep the feed's time on both, still projected, never a made-up session", async () => {
    const cal = await sessions("2027-01-19", "2027-02-12");
    expect(cal.TSLA).toBe("amc");
    expect(cal.ABBV).toBe("bmo");
    const t = await get(`/api/ticker/TSLA`);
    expect(t.next.session).toBe("amc");
    expect(t.next.hs).toBeUndefined();
    expect(t.next.projected).toBe(true);
  });
});
