import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";

// The calendar used to make one Finnhub call per weekday, so paging a few months ahead tripped the
// free tier's ~60 calls/min and every later month came back empty ("can't go past Feb 2027").
// It now makes at most one range call per week and serves cached days without any call.

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}

// 0041: one company reports at most once a week, so a test that needs a row on every day uses a different
// tracked company per day of the month (the calendar collapses one symbol's rows within a week into one report).
// None may carry a `data/date-overrides.json` entry live in a tested range, or it moves the synthetic row (0200: JPM, PG, NFLX → WDAY, HPQ, TJX, which report in late February).
const DAILY = ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "WDAY", "V", "MA", "WMT", "HPQ", "KO", "PEP", "COST", "HD", "DIS", "TJX", "ADBE", "CRM", "ORCL", "INTC", "AMD", "QCOM", "CSCO", "IBM", "NKE", "MCD", "SBUX", "BA", "CAT"];
const daily = (date: string) => DAILY[Number(date.slice(8, 10)) - 1];
const row = (symbol: string, date: string) => ({ symbol, date, hour: "amc", quarter: 1, year: 2027, epsEstimate: 1, epsActual: null, revenueEstimate: 5e9, revenueActual: null });
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {} } as any;
let pending: Promise<unknown>[] = [];
let calls: string[] = [];
let rowsFor: (from: string, to: string) => any[] = () => [];

beforeEach(() => {
  pending = []; calls = [];
  // Months before every range below, so the 0024 per-symbol supplement (next ~120 days) stays out of these
  // range-call counts; it has its own tests in calendarSupplement.test.ts.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    calls.push(url.search);
    return new Response(JSON.stringify({ earningsCalendar: rowsFor(url.searchParams.get("from")!, url.searchParams.get("to")!) }), { status: 200 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (from: string, to: string, retry = "") => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases/api/calendar?from=${from}&to=${to}${retry}`), env, ctx);
  await Promise.all(pending); pending = [];
  return r.json() as Promise<{ events: { s: string; d: string }[]; warnings: string[]; loadingDays?: string[] }>;
};

describe("calendar fetching", () => {
  it("makes one upstream call per week, not per day, and splits rows back into days", async () => {
    rowsFor = (from, to) => [row(daily(from), from), row(daily(to), to)];
    const r = await get("2027-04-26", "2027-05-21"); // four weeks
    expect(calls.length).toBe(4);
    expect(r.warnings).toEqual([]);
    expect(r.events.map((e) => e.d)).toContain("2027-04-26");
    expect(r.events.map((e) => e.d)).toContain("2027-04-30");
  });

  it("serves cached days without calling upstream again", async () => {
    rowsFor = (from) => [row("AAPL", from)];
    await get("2027-03-01", "2027-03-31");
    const first = calls.length;
    const again = await get("2027-03-01", "2027-03-31");
    expect(calls.length).toBe(first);
    expect(again.events.length).toBeGreaterThan(0);
  });

  it("falls back to per-day calls when a range looks truncated", async () => {
    rowsFor = (from, to) => (from === to ? [row(daily(from), from)] : Array.from({ length: 1500 }, (_, i) => row(`X${i}`, from)));
    const r = await get("2027-02-01", "2027-02-05");
    expect(calls.length).toBe(1 + 5);
    expect(new Set(r.events.map((e) => e.d)).size).toBe(5);
  });

  it("caps in-flight per-day calls when a busy week is truncated", async () => {
    let inFlight = 0, peak = 0;
    rowsFor = (from, to) => (from === to ? [row(daily(from), from)] : Array.from({ length: 1500 }, (_, i) => row(`X${i}`, from)));
    const base = (globalThis.fetch as any).getMockImplementation();
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      inFlight++; peak = Math.max(peak, inFlight);
      await new Promise((ok) => setTimeout(ok, 5));
      try { return await base(u); } finally { inFlight--; }
    }));
    const r = await get("2027-01-04", "2027-01-22"); // three busy weeks
    expect(new Set(r.events.map((e) => e.d)).size).toBe(15);
    expect(peak).toBeLessThanOrEqual(6);
  });

  it("a failed range call serves the last good copy without fanning out into per-day calls", async () => {
    rowsFor = () => ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05"].map((d) => row(daily(d), d));
    await get("2027-03-01", "2027-03-05"); // warm the stale copies
    (globalThis as any).caches.default.store.forEach((_: string, k: string) => {
      if (!k.includes("stale")) (globalThis as any).caches.default.store.delete(k);
    });
    calls = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => { calls.push(new URL(u).search); return new Response("down", { status: 500 }); }));
    const r = await get("2027-03-01", "2027-03-05");
    expect(calls.length).toBe(1);
    expect(r.warnings).toEqual([]);
    expect(r.events.length).toBe(5);
  });

  it("a failed range call with no stale copy says so for each day and caches nothing as empty", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => { calls.push(new URL(u).search); return new Response("down", { status: 500 }); }));
    // 0198: the client's last quiet re-read (`_r=2`) is where a day that still can't load says so.
    const r = await get("2027-06-07", "2027-06-11", "&_r=2");
    expect(calls.length).toBe(1);
    expect(r.warnings.length).toBe(5);
    expect(r.loadingDays).toBeUndefined();
    expect(r.events).toEqual([]);
    const keys = [...(globalThis as any).caches.default.store.keys()].filter((k: string) => k.includes("cal%3Av2%3A2027-06"));
    expect(keys).toEqual([]);
  });
});
