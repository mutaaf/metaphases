import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { windowDays } from "../../shared/crossCheck";
import { retryDelay, WARM_TRIES } from "../../src/lib/partial";

// 0177 bounce 1 (critique 2026-12-19 07:00): `/api/calendar?from=2027-01-11&to=2027-01-15`, read six times 20 s apart on
// one colo, came back 15, 6, 15, 15, 6, 15 rows; each 6 said "Couldn't load" for the week. The cause, on this budgeted
// harness: a cold read spent its 50 subrequests on the shared reads first (five KV documents at 3 calls each whenever
// their 60 s copies lapse, 15 cap reads once the window share is past 6 h), so the week's day writes came past the 50th
// and were refused. The colo never warmed, every read went back to the feed, and a read whose range call was refused too
// had no copy to fall back on. Now a read that finds a day uncached reads its week first, caps come from the share at any
// age, and the answer says `warming` (the client reads again, warm) and, per failed day, `causes`.
// Made-up feed symbols (LESSONS 2026-11-06); the bundled company dates in range (the banks) are real.

class MemCache {
  store = new Map<string, string>();
  async match(r: Request) { const v = this.store.get(r.url); return v === undefined ? undefined : new Response(v); }
  async put(r: Request, s: Response) { this.store.set(r.url, await s.text()); }
}
let BUDGET = 50;
let used = 0;
let fhAt: number[] = [];
const trace: string[] = []; const spend = (w = "") => { used++; trace.push(`${used} ${w}`); if (used > BUDGET) throw new Error("Too many subrequests."); };
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
let env: any;
let cache: MemCache;
let kv: Map<string, string>;
const failWeek = new Set<string>();
const kvDown = new Set<string>();
const fh = (symbol: string, date: string, hour = "bmo") => ({ symbol, date, hour, quarter: 4, year: 2026, epsEstimate: 1, epsActual: null, revenueEstimate: 4e10, revenueActual: null });
const FEED = [fh("QQAA", "2026-12-22"), fh("QQBB", "2026-12-23", "amc"), fh("QQJA", "2027-01-11"), fh("QQJB", "2027-01-12", "amc"), fh("QQJC", "2027-01-13"), fh("QQJD", "2027-01-14"), fh("QQJE", "2027-01-15", "amc")];
const WINDOW = windowDays("2026-12-19");

/** The window share as production keeps it: every window day (with sessions) fetched by some colo `ageH` hours ago. */
const seedShare = (ageH: number, c: Record<string, number> = { QQZZ: 12000 }) => {
  const at = Date.now() - ageH * 3600_000;
  kv.set("nqw:v1", JSON.stringify({ days: Object.fromEntries(WINDOW.map((d) => [d, { h: { QQZZ: "bmo", ...Object.fromEntries(FEED.filter((r) => r.date === d).map((r) => [r.symbol, r.hour])) }, c, at }])) }));
};
/** Cache keys this read matched, in order. */
let matched: string[] = [];
const capReads = () => matched.filter((u) => u.includes("nq:x:cap:v1:"));

beforeEach(() => {
  used = 0; fhAt = []; matched = []; waits = []; failWeek.clear(); kvDown.clear(); BUDGET = 50; trace.length = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-19T06:51:00Z")); // the 07:00 critique that bounced 0177
  cache = new MemCache(); // a cold colo: no day caches, no last good copies, no cap maps
  (globalThis as any).caches = { default: { match: async (r: Request) => { matched.push(decodeURIComponent(r.url)); spend("m " + decodeURIComponent(r.url).slice(33)); return cache.match(r); }, put: async (r: Request, s: Response) => { spend("p " + decodeURIComponent(r.url).slice(33)); return cache.put(r, s); } } };
  kv = new Map();
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: { get: async (k: string) => { spend("kv " + k); if (kvDown.has(k)) throw new Error("kv down"); return kv.get(k) ?? null; }, put: async (k: string, v: string) => { spend(); kv.set(k, v); } } };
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
afterEach(() => { if (process.env.TRACE) console.log(trace.join("\n")); vi.useRealTimers(); vi.unstubAllGlobals(); });

const read = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  const body = (await r.json()) as any;
  await Promise.allSettled(waits); waits = [];
  return body;
};
const RANGE = "/api/calendar?from=2027-01-11&to=2027-01-15"; // the bank week, as the browser chunks it
const couldnt = (r: any) => (r.warnings as string[]).filter((w) => w.startsWith("Couldn't load"));
const syms = (r: any) => (r.events as any[]).map((e) => e.s);

/** Subrequest positions of this read's day writes (day entry and last good copy). */
const dayPuts = () => trace.filter((t) => / p \/cal:(v3|stale:v3):/.test(t)).map((t) => +t.split(" ")[0]);
const again = () => { used = 0; fhAt = []; matched = []; trace.length = 0; };
const FEED_JAN = ["QQJA", "QQJB", "QQJC", "QQJD", "QQJE"];

describe("0177 bounce 1: a cold colo's week warms it, inside 50 subrequests", () => {
  for (const ageH of [3, 8]) {
    it(`share ${ageH} h old: the range call and all ten day writes land inside the first 43 subrequests`, async () => {
      seedShare(ageH);
      const r = await read(RANGE);
      expect(couldnt(r)).toEqual([]);
      expect(syms(r)).toEqual(expect.arrayContaining(FEED_JAN));
      expect(fhAt).toHaveLength(1);
      // Every 60 s copy lapsed at once (the worst case). Production spends more before the week than this harness
      // models (Dec 19's reads lost whole weeks), so the writes keep a margin. On main they came at 42-51 (3 h) and
      // 48-57 (8 h): the last ones refused, so the colo never warmed.
      expect(dayPuts()).toHaveLength(10);
      expect(Math.max(...dayPuts())).toBeLessThanOrEqual(BUDGET - 7);
      // The cold read says so, isn't kept for 10 minutes, and the client asks once more.
      expect(r.warming).toEqual(["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"]);
    });
  }

  it("the next read is warm: no feed call, no `warming`, the same rows", async () => {
    seedShare(8);
    const first = await read("/api/calendar?from=2026-12-21&to=2026-12-25");
    again();
    const next = await read("/api/calendar?from=2026-12-21&to=2026-12-25");
    expect(fhAt).toEqual([]); // on main this read went back to the feed: the first read's writes had been refused
    expect(next.warming).toBeUndefined();
    expect(syms(next).sort()).toEqual(syms(first).sort());
  });

  it("ten reads 20 s apart (the client's cadence, memos lapsing every 60 s) all return the same row set, none says Couldn't load", async () => {
    seedShare(8);
    const sets: string[] = [];
    for (let k = 0; k < 10; k++) {
      again();
      const r = await read(RANGE);
      expect(couldnt(r), `read ${k + 1}`).toEqual([]);
      sets.push(syms(r).sort().join(","));
      vi.setSystemTime(new Date(Date.now() + 20_000));
    }
    expect(new Set(sets).size).toBe(1);
    expect(sets[0].split(",")).toEqual(expect.arrayContaining(FEED_JAN));
  });

  it("a two-week read warms over two reads at most", async () => {
    seedShare(8);
    await read("/api/calendar?from=2026-12-21&to=2027-01-01");
    again();
    await read("/api/calendar?from=2026-12-21&to=2027-01-01");
    again();
    const third = await read("/api/calendar?from=2026-12-21&to=2027-01-01");
    expect(fhAt).toEqual([]);
    expect(third.warming).toBeUndefined();
  });

  it("a cold read whose contest memos can't be read holds the feed's sessions on the days it warmed (time being checked)", async () => {
    seedShare(8);
    kvDown.add("xc:v1");
    const r = await read(RANGE);
    const jb = (r.events as any[]).find((e) => e.s === "QQJB");
    expect(jb).toMatchObject({ h: "", fh: "amc", hu: 1 });
    kvDown.clear();
    again();
    vi.setSystemTime(new Date(Date.now() + 5_000));
    const next = await read(RANGE);
    expect((next.events as any[]).find((e) => e.s === "QQJB")).toMatchObject({ h: "amc" });
  });
});

describe("0177 bounce 1: the answer says what refused a day", () => {
  it("the feed refusing the week: each day says Couldn't load, and `causes` names the feed's status", async () => {
    seedShare(3);
    failWeek.add("2027-01-11");
    const r = await read(`${RANGE}&_r=2`); // 0198: the client's last quiet re-read
    expect(couldnt(r)).toHaveLength(5);
    expect(r.causes).toEqual(Object.fromEntries(["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15"].map((d) => [d, "feed 403"])));
    expect(syms(r)).not.toContain("QQJA");
  });

  it("the subrequest budget refusing the range call: `causes` says subrequests", async () => {
    seedShare(3);
    BUDGET = 12; // spent before the week's range call
    const r = await read(`${RANGE}&_r=2`); // 0198: the client's last quiet re-read
    expect(couldnt(r)).toHaveLength(5);
    expect(new Set(Object.values(r.causes))).toEqual(new Set(["subrequests"]));
  });

  it("a clean read carries no `causes`", async () => {
    seedShare(3);
    const r = await read(RANGE);
    expect(r.causes).toBeUndefined();
  });
});

describe("0177 bounce 1: the client re-reads a warming answer quietly, twice at most", () => {
  it("retryDelay", () => {
    const warm = { warnings: [], warming: ["2027-01-11"] };
    expect(retryDelay(warm, 0)).toBeGreaterThan(0);
    expect(retryDelay(warm, 0)).toBeLessThanOrEqual(10_000);
    expect(retryDelay(warm, WARM_TRIES)).toBeNull();
    expect(retryDelay({ warnings: [] }, 0)).toBeNull();
  });

  it("a warming answer past its re-reads still gets the Nasdaq re-checks when days are unchecked", () => {
    const both = { warnings: [], warming: ["2026-12-21"], uncheckedDays: ["2026-12-21"] };
    expect(retryDelay(both, WARM_TRIES, true)).toBe(40_000);
    expect(retryDelay(both, WARM_TRIES, false)).toBeNull();
  });
});
