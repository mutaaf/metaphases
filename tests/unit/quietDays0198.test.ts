import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { LOAD_RETRIES, loadingNotFailed } from "../../worker/index";
import { windowDays } from "../../shared/crossCheck";
import { failedDays, loadingOf, missingDays, retryDelay } from "../../src/lib/partial";

// 0198: on 2026-12-18 at 02:40 UTC a cold read of `/api/calendar?from=2026-12-18&to=2026-12-31` said "Couldn't load" for
// ten days, and a read 20 s later still said it for Dec 28–31: quiet holiday days with no feed rows and no company date,
// so 0177's "last good copy or company-dated rows" had nothing to serve and the answer called them failed. A visitor
// saw a failed-day banner over days that were simply quiet. Now a refused day with nothing on it is "still loading"
// (`loadingDays`, and unchecked) while the client's quiet re-reads are coming; the last of them (`_r=2`) says
// "Couldn't load" if the day still can't be read (0026). Same budgeted cold-colo harness as 0177 bounce 1.
// Made-up feed symbols (LESSONS 2026-11-06); the bundled company dates in range (Dec 22) are real.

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
// Feed rows only in week one (Dec 18 and the week of Dec 21); Dec 28–31 have none, as production had on Dec 18.
const FEED = [fh("QQQA", "2026-12-18"), fh("QQAA", "2026-12-22"), fh("QQBB", "2026-12-23", "amc")];
const WINDOW = windowDays("2026-12-17");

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
  vi.setSystemTime(new Date("2026-12-18T02:40:00Z")); // the read 0198 was filed from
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
const again = () => { used = 0; fhAt = []; matched = []; trace.length = 0; };
const RANGE = "/api/calendar?from=2026-12-18&to=2026-12-31";
const couldnt = (r: any) => (r.warnings as string[]).filter((w) => w.startsWith("Couldn't load"));
const syms = (r: any) => (r.events as any[]).map((e) => e.s);
const QUIET = ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"];

describe("0198: a quiet week the feed refused reads as loading, not failed, until the client's last re-read", () => {
  it("cold colo, rows only in week one, week two refused: 0 Couldn't load; Dec 28–31 loading and unchecked", async () => {
    seedShare(3);
    failWeek.add("2026-12-28");
    const r = await read(RANGE);
    expect(couldnt(r)).toEqual([]); // on main: four "Couldn't load", one per quiet day
    expect(r.loadingDays).toEqual(QUIET);
    expect(r.uncheckedDays).toEqual(expect.arrayContaining(QUIET));
    expect(r.causes).toBeUndefined();
    expect(syms(r)).toEqual(expect.arrayContaining(["QQQA", "QQAA", "QQBB"]));
    // The client: not a failed day, but incomplete, and asked again quickly.
    expect(failedDays(r.warnings, "2026-12-18", "2026-12-31")).toEqual([]);
    expect(missingDays(r.warnings, "2026-12-18", "2026-12-31", r.loadingDays)).toEqual(QUIET);
    expect(retryDelay(r, 0, true)).toBe(4000);
  });

  it("the first quiet re-read (`_r=1`) still says loading; the last (`_r=2`) says Couldn't load (0026)", async () => {
    seedShare(3);
    failWeek.add("2026-12-28");
    const one = await read(`${RANGE}&_r=1`);
    expect(couldnt(one)).toEqual([]);
    expect(one.loadingDays).toEqual(QUIET);
    expect(retryDelay(one, 1, true)).toBe(8000);
    again();
    const last = await read(`${RANGE}&_r=${LOAD_RETRIES}`);
    expect(couldnt(last)).toEqual(QUIET.map((d) => `Couldn't load ${d} — showing the rest.`));
    expect(last.loadingDays).toBeUndefined();
    expect(Object.keys(last.causes)).toEqual(QUIET);
    expect(failedDays(last.warnings, "2026-12-18", "2026-12-31")).toEqual(QUIET);
    expect(retryDelay(last, LOAD_RETRIES, false)).toBeNull(); // final: "didn't load", with Try again
  });

  it("once the feed answers, the re-read is clean: no warnings, nothing loading", async () => {
    seedShare(3);
    failWeek.add("2026-12-28");
    await read(RANGE);
    failWeek.clear();
    again();
    const r = await read(`${RANGE}&_r=1`);
    expect(couldnt(r)).toEqual([]);
    expect(r.loadingDays).toBeUndefined();
  });

  it("a refused day with a company-dated row on it keeps its warning: that row alone would read as the whole day", async () => {
    seedShare(3);
    failWeek.add("2026-12-21");
    const r = await read("/api/calendar?from=2026-12-21&to=2026-12-25");
    const shown = new Set((r.events as any[]).map((e) => e.d));
    expect(shown.has("2026-12-22")).toBe(true); // the bundled company dates
    expect(couldnt(r)).toEqual(["Couldn't load 2026-12-22 — showing the rest."]);
    expect(r.loadingDays).toEqual(["2026-12-21", "2026-12-23", "2026-12-24", "2026-12-25"]);
    // Christmas is closed: the client never shows it as loading.
    expect(loadingOf(r.loadingDays)).toEqual(["2026-12-21", "2026-12-23", "2026-12-24"]);
  });

  it("an answer that is loading isn't kept for 10 minutes", async () => {
    seedShare(3);
    failWeek.add("2026-12-28");
    const res = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${RANGE}`), env, ctx);
    await Promise.allSettled(waits); waits = [];
    expect(res.headers.get("Cache-Control") ?? "").not.toMatch(/max-age=600\b/);
  });
});

describe("0198: loadingNotFailed", () => {
  const no = (reason: unknown) => ({ status: "rejected", reason }) as PromiseSettledResult<unknown>;
  const ok = { status: "fulfilled", value: [] } as PromiseSettledResult<unknown>;
  const days = ["2026-12-28", "2026-12-29", "2026-12-30"];
  it("only refused days with no row, and only before the last re-read", () => {
    const rows = [{ s: "QQX", d: "2026-12-29" }] as any[];
    expect(loadingNotFailed(days, [no(new Error("finnhub.io 429")), no(new Error("x")), ok], rows, 0)).toEqual(["2026-12-28"]);
    expect(loadingNotFailed(days, [no(new Error("finnhub.io 429")), ok, ok], [], 1)).toEqual(["2026-12-28"]);
    expect(loadingNotFailed(days, [no(new Error("finnhub.io 429")), ok, ok], [], LOAD_RETRIES)).toEqual([]);
  });
  it("retryDelay: a loading day is re-read on the failure cadence, twice", () => {
    const r = { warnings: [], loadingDays: ["2026-12-28"] };
    expect(retryDelay(r, 0)).toBe(4000);
    expect(retryDelay(r, 1)).toBe(8000);
    expect(retryDelay(r, 2)).toBeNull();
    // A holiday alone never triggers a re-read.
    expect(retryDelay({ warnings: [], loadingDays: ["2026-12-25"] }, 0)).toBeNull();
  });
});
