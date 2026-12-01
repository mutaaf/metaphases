import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";

// 0133 (critic 2026-12-01): one VIE read of the Nov 3–9 week came back with every row of Nov 4 and Nov 5 missing and
// `warnings: []`, so the season strip stated a short count as fact. A past trading day with no rows is never served as
// a quiet day unless a second read confirms it. Made-up symbols (LESSONS 2026-11-06).

class MemCache {
  store = new Map<string, { body: string; exp: number; headers: [string, string][] }>();
  async match(req: Request) {
    const v = this.store.get(req.url);
    return v === undefined || v.exp <= Date.now() ? undefined : new Response(v.body, { headers: v.headers });
  }
  async put(req: Request, res: Response) {
    const age = Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") ?? "")?.[1] ?? 86400);
    this.store.set(req.url, { body: await res.text(), exp: Date.now() + age * 1000, headers: [...res.headers.entries()] });
  }
}
const fh = (symbol: string, date: string, revenueEstimate = 5e10) => ({ symbol, date, hour: "amc", quarter: 3, year: 2026, epsEstimate: 1, epsActual: 1.1, revenueEstimate, revenueActual: revenueEstimate });
const ROWS = [
  fh("QQMO", "2026-11-23"), fh("QQTU", "2026-11-24"), fh("QQWE", "2026-11-25"), fh("QQWF", "2026-11-25"),
  fh("QQSM", "2026-11-24", 1e6), // a tiny company, so the feed has rows on every day
  fh("QQS2", "2026-11-25", 1e6),
];
/** Days the range call leaves out, as the VIE read did. A day call still answers for them unless `dayAlsoEmpty`. */
let rangeDrops = new Set<string>();
let dayAlsoEmpty = new Set<string>();
/** Days whose first day call comes back empty (a hiccup); later day calls answer. */
let dayDropOnce = new Set<string>();
/** Rows enough to make a range answer look truncated, so the worker reads day by day. */
let busy: ReturnType<typeof fh>[] = [];
let rangeCalls = 0, dayCalls = 0;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const env: any = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: { get: async () => null, put: async () => {} } };
const call = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.allSettled(waits); waits = [];
  return r.json() as Promise<any>;
};
const syms = (r: any, d: string) => (r.events as any[]).filter((e) => e.d === d && e.s.startsWith("QQ")).map((e) => e.s).sort();
const cache = () => (globalThis as any).caches.default as MemCache;
const keyOf = (k: string) => `https://cache.metaphases.internal/${encodeURIComponent(k)}`;
const dayKey = (d: string) => keyOf(`cal:v3:${d}`);
const staleKey = (d: string) => keyOf(`cal:stale:v3:${d}`);
/** Days the answer admits it couldn't load. (Real override rows in these weeks add "Figures … didn't load" notes in
 *  this stub; those are 0129's and say nothing about the day's rows.) */
const failed = (r: any) => (r.warnings as string[]).filter((w) => w.startsWith("Couldn't load")).map((w) => w.match(/\d{4}-\d{2}-\d{2}/)![0]).sort();
const later = (s: number) => vi.setSystemTime(new Date(Date.now() + s * 1000));
const WEEK = "/api/calendar?from=2026-11-23&to=2026-11-25";

beforeEach(() => {
  waits = []; rangeCalls = 0; dayCalls = 0; rangeDrops = new Set(); dayAlsoEmpty = new Set(); dayDropOnce = new Set(); busy = [];
  (globalThis as any).caches = { default: new MemCache() };
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T18:00:00Z"));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [] } } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [] }));
      const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
      const one = from === to;
      if (one) dayCalls++; else rangeCalls++;
      const drop = new Set(one ? dayAlsoEmpty : rangeDrops);
      if (one && dayDropOnce.delete(from)) drop.add(from);
      return new Response(JSON.stringify({ earningsCalendar: [...ROWS, ...busy].filter((r) => r.date >= from && r.date <= to && !drop.has(r.date)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response(JSON.stringify({}), { status: 200 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("0133: a range answer missing whole past weekdays", () => {
  it("re-reads the missing days instead of serving them as quiet", async () => {
    rangeDrops = new Set(["2026-11-24", "2026-11-25"]);
    const r = await call(WEEK);
    expect(syms(r, "2026-11-24")).toEqual(["QQTU"]);
    expect(syms(r, "2026-11-25")).toEqual(["QQWE", "QQWF"]);
    expect(failed(r)).toEqual([]);
    expect(dayCalls).toBe(2);
  });

  it("serves the last good copy when it has rows, and never writes [] over it", async () => {
    await call(WEEK); // a good read: Nov 24/25 have rows, kept as the last good copy
    later(7 * 3600); // past the 6 h day cache
    rangeDrops = new Set(["2026-11-24", "2026-11-25"]);
    dayAlsoEmpty = new Set(["2026-11-24", "2026-11-25"]);
    const r = await call(WEEK);
    expect(syms(r, "2026-11-24")).toEqual(["QQTU"]);
    expect(syms(r, "2026-11-25")).toEqual(["QQWE", "QQWF"]);
    for (const d of ["2026-11-24", "2026-11-25"]) for (const k of [dayKey(d), staleKey(d)]) expect(JSON.parse(cache().store.get(k)!.body).length).toBeGreaterThan(0);
  });

  it("past the week's two confirming reads, a third unlisted empty day warns instead of reading quiet", async () => {
    // Three empty days in one week, two confirming reads allowed: the third must warn, never fulfil [].
    rangeDrops = new Set(["2026-11-23", "2026-11-24", "2026-11-25"]);
    const r = await call(WEEK);
    const loaded = ["2026-11-23", "2026-11-24", "2026-11-25"].filter((d) => syms(r, d).length);
    const warned = failed(r);
    expect(loaded.length + warned.length).toBe(3);
    expect(warned.length).toBeGreaterThan(0);
    for (const d of warned) expect(cache().store.get(dayKey(d))).toBeUndefined();
  });

  it("a failed confirming read is a warning, not an empty day", async () => {
    rangeDrops = new Set(["2026-11-24"]);
    const base = (globalThis.fetch as any).getMockImplementation();
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings") && url.searchParams.get("from") === url.searchParams.get("to") && !url.searchParams.get("symbol")) return new Response("busy", { status: 500 });
      return base(u);
    }));
    const r = await call(WEEK);
    expect(syms(r, "2026-11-24")).toEqual([]);
    expect(failed(r)).toEqual(["2026-11-24"]);
  });

  it("a genuinely quiet weekday stays empty after one confirming read, and isn't re-read every time", async () => {
    rangeDrops = new Set(["2026-11-24"]);
    dayAlsoEmpty = new Set(["2026-11-24"]);
    const r = await call(WEEK);
    expect(syms(r, "2026-11-24")).toEqual([]);
    expect(failed(r)).toEqual([]);
    expect(dayCalls).toBe(1);
    await call(WEEK);
    expect(dayCalls).toBe(1);
    expect(rangeCalls).toBe(1);
  });
});

describe("0133: a week too busy for one range call (day by day)", () => {
  it("a day call that comes back with nothing at all is read once more, not cached as quiet", async () => {
    busy = Array.from({ length: 1500 }, (_, i) => fh(`QZ${i}`, "2026-11-23", 1e6));
    dayDropOnce = new Set(["2026-11-24"]);
    const r = await call(WEEK);
    expect(syms(r, "2026-11-24")).toEqual(["QQTU"]);
    expect(failed(r)).toEqual([]);
    expect(rangeCalls).toBe(1);
    expect(dayCalls).toBe(4); // Nov 23, 24 (empty), 24 again, 25
  });
});

describe("0133: a cached empty past weekday", () => {
  it("serves the last good copy's rows instead of the empty cache entry", async () => {
    await call(WEEK);
    // An empty day entry (written by an older build from a short answer) over a good last copy.
    const k = dayKey("2026-11-24");
    cache().store.set(k, { body: "[]", exp: Date.now() + 21600e3, headers: [["content-type", "application/json"]] });
    const r = await call(WEEK);
    expect(syms(r, "2026-11-24")).toEqual(["QQTU"]);
    expect(failed(r)).toEqual([]);
  });

  it("with no last good copy, re-reads the day rather than trusting the empty entry", async () => {
    await call(WEEK);
    const k = dayKey("2026-11-24");
    cache().store.set(k, { body: "[]", exp: Date.now() + 21600e3, headers: [["content-type", "application/json"]] });
    cache().store.delete(staleKey("2026-11-24"));
    const r = await call(WEEK);
    expect(syms(r, "2026-11-24")).toEqual(["QQTU"]);
  });

  it("a stale copy of [] is not a last good copy when the range call fails", async () => {
    // seed a [] stale copy, then make every Finnhub calendar call fail
    await call(WEEK);
    cache().store.set(staleKey("2026-11-24"), { body: "[]", exp: Date.now() + 86400e3, headers: [] });
    cache().store.delete(dayKey("2026-11-24"));
    const base = (globalThis.fetch as any).getMockImplementation();
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings") && !url.searchParams.get("symbol")) return new Response("busy", { status: 429 });
      return base(u);
    }));
    const r = await call(WEEK);
    expect(failed(r)).toContain("2026-11-24");
  });
});
