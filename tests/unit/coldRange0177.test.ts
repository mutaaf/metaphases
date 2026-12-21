import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";

// 0177 (critic 2026-12-14, twice): the first `/api/calendar?from=2026-12-14&to=2026-12-24` read on a cold colo returned
// every row and nine warnings, "Couldn't load 2026-12-14" through "Couldn't load 2026-12-24". Reproduced on this budgeted
// harness: each week's `nasdaqCaps` re-read all ten window days' cap maps, the fail flag, the caps record and the window
// share, so the second week's copy of those reads pushed both Finnhub range calls past the 50th subrequest. Both weeks
// were rejected whole, and the rows that showed were only the company-dated ones. The weeks now share one copy of those
// reads per invocation, and a day the window share already sized costs no cap read.
// Made-up feed symbols (LESSONS 2026-11-06); the bundled company dates in range are real.

class MemCache {
  store = new Map<string, string>();
  async match(r: Request) { const v = this.store.get(r.url); return v === undefined ? undefined : new Response(v); }
  async put(r: Request, s: Response) { this.store.set(r.url, await s.text()); }
}
const BUDGET = 50;
let used = 0;
let fhAt: number[] = [];
const trace: string[] = []; const spend = (w = "") => { used++; if (process.env.TRACE) trace.push(`${used} ${w}`); if (used > BUDGET) throw new Error("Too many subrequests."); };
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
let env: any;
let cache: MemCache;
let kv: Map<string, string>;
const failWeek = new Set<string>();
const fh = (symbol: string, date: string, hour = "bmo") => ({ symbol, date, hour, quarter: 4, year: 2026, epsEstimate: 1, epsActual: null, revenueEstimate: 4e10, revenueActual: null });
const FEED = [fh("QQAA", "2026-12-15"), fh("QQBB", "2026-12-16", "amc"), fh("QQCC", "2026-12-18"), fh("QQDD", "2026-12-21"), fh("QQEE", "2026-12-23", "amc")];
const WINDOW = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-28"];

/** The window share as production keeps it: every window day (with sessions) fetched by some colo `ageH` hours ago. */
const seedShare = (ageH: number, c: Record<string, number> = { QQZZ: 12000 }) => {
  const at = Date.now() - ageH * 3600_000;
  kv.set("nqw:v1", JSON.stringify({ days: Object.fromEntries(WINDOW.map((d) => [d, { h: { QQZZ: "bmo", ...Object.fromEntries(FEED.filter((r) => r.date === d).map((r) => [r.symbol, r.hour])) }, c, at }])) }));
};
/** Cache keys this read matched, in order. */
let matched: string[] = [];
const capReads = () => matched.filter((u) => u.includes("nq:x:cap:v1:"));

beforeEach(() => {
  used = 0; fhAt = []; matched = []; waits = []; failWeek.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T18:51:00Z")); // the 19:00 critique's first read
  cache = new MemCache(); // a cold colo: no day caches, no last good copies, no cap maps
  (globalThis as any).caches = { default: { match: async (r: Request) => { matched.push(decodeURIComponent(r.url)); spend("m " + decodeURIComponent(r.url).slice(33)); return cache.match(r); }, put: async (r: Request, s: Response) => { spend("p " + decodeURIComponent(r.url).slice(33)); return cache.put(r, s); } } };
  kv = new Map();
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: { get: async (k: string) => { spend("kv " + k); return kv.get(k) ?? null; }, put: async (k: string, v: string) => { spend(); kv.set(k, v); } } };
  vi.stubGlobal("fetch", async (u: string) => {
    spend("f " + String(u).slice(0, 90));
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [] } } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
      if (!sym) fhAt.push(used);
      if (!sym && failWeek.has(from)) return new Response("down", { status: 403 });
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym : true) && r.date >= from && r.date <= to) }));
    }
    return new Response("[]");
  });
});
afterEach(() => { if (process.env.TRACE) console.log(trace.join("\n")); trace.length = 0; vi.useRealTimers(); vi.unstubAllGlobals(); });

const read = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  const body = (await r.json()) as any;
  await Promise.allSettled(waits); waits = [];
  return body;
};
const RANGE = "/api/calendar?from=2026-12-14&to=2026-12-24";
const couldnt = (r: any) => (r.warnings as string[]).filter((w) => w.startsWith("Couldn't load"));
const syms = (r: any) => (r.events as any[]).map((e) => e.s);

describe("0177: a cold colo's two-week read inside 50 subrequests", () => {
  // Past the share's 6 h this colo's own cap copies are read again (own copy first), which costs more of the budget.
  for (const [ageH, room] of [[0.5, 8], [3, 8], [8, 3]] as const) {
    it(`share ${ageH} h old: both weeks load, no "Couldn't load", the feed's rows are there`, async () => {
      seedShare(ageH);
      const r = await read(RANGE);
      expect(couldnt(r)).toEqual([]);
      expect(syms(r)).toEqual(expect.arrayContaining(["QQAA", "QQBB", "QQCC", "QQDD", "QQEE"]));
      // Both range calls made it inside the budget, with room left for the day writes after them.
      expect(fhAt).toHaveLength(2);
      expect(Math.max(...fhAt)).toBeLessThanOrEqual(BUDGET - room);
    });
  }

  it("caps the share sized are not read again (bounce 1: at any age); empty shared caps leave this colo's own copy first", async () => {
    seedShare(3);
    await read(RANGE);
    expect(capReads()).toEqual([]);
    // 0177 bounce 1: past the share's 6 h its caps stand too (45-day data): those reads put a cold week's range call and
    // day writes past the budget.
    cache.store.clear(); matched = []; used = 0; fhAt = [];
    seedShare(7);
    await read(RANGE);
    expect(capReads()).toEqual([]);
    cache.store.clear(); matched = []; used = 0; fhAt = [];
    seedShare(3, {});
    await read(RANGE);
    // Read once per day, not once per week (the per-invocation memo).
    expect(capReads().length).toBeGreaterThan(0);
    expect(new Set(capReads()).size).toBe(capReads().length);
  });

  it("a day that truly failed (feed down, no copy, no company row) still says Couldn't load (0026)", async () => {
    seedShare(3);
    failWeek.add("2026-12-21");
    // 0198: on the client's last quiet re-read (`_r=2`); earlier reads list these days as still loading.
    const r = await read(`${RANGE}&_r=2`);
    expect(couldnt(r)).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"].map((d) => `Couldn't load ${d} — showing the rest.`));
    expect(syms(r)).toEqual(expect.arrayContaining(["QQAA", "QQBB", "QQCC"]));
    expect(syms(r)).not.toContain("QQDD");
  });

  it("the client's 7-day chunks stay well inside the budget too", async () => {
    seedShare(3);
    const r = await read("/api/calendar?from=2026-12-14&to=2026-12-20");
    expect(couldnt(r)).toEqual([]);
    expect(Math.max(...fhAt)).toBeLessThanOrEqual(BUDGET - 15);
    // And its day writes now fit after the range call, so the colo warms itself: the next read needs no Finnhub call
    // (on main every day write was refused, and each read of a cold colo went back to the feed).
    used = 0;
    const again = await read("/api/calendar?from=2026-12-14&to=2026-12-20");
    expect(couldnt(again)).toEqual([]);
    expect(fhAt).toHaveLength(1);
  });
});
