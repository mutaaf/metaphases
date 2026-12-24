import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import universe from "../../data/universe.json" with { type: "json" };
import { figuresWarning, isFiguresWarning, markUnreadFigures, unreadKey } from "../../shared/figuresUnread";
import { failedDays, missingDays, needsRetry } from "../../src/lib/partial";

// 0129 (critic 2026-11-30 19:00): on the first read of a range at a colo, a week-old company-dated report (DKS, BURL,
// ANF, KSS, URBN: Finnhub dates them Nov 23, the companies Nov 24, and only Nasdaq carries their figures) came back
// with no figures and no warning, so the day view said "No figures yet" under the report. The Nasdaq reads that fill
// them come late in an invocation that has spent Cloudflare's 50 subrequests, and a refused read looks like a miss.
// This suite runs the worker on a runtime that refuses the 51st call (as subrequestBudget0114) under a busy week.

class MemCache {
  store = new Map<string, { body: string; exp: number }>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined || v.exp <= Date.now() ? undefined : new Response(v.body); }
  async put(req: Request, res: Response) {
    const age = Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") ?? "")?.[1] ?? 86400);
    this.store.set(req.url, { body: await res.text(), exp: Date.now() + age * 1000 });
  }
}
class MemKv { store = new Map<string, string>(); async get(k: string) { return this.store.get(k) ?? null; } async put(k: string, v: string) { this.store.set(k, v); } }

const fh = (symbol: string, date: string, hour = "", eA: number | null = null) => ({ symbol, date, hour, quarter: 3, year: 2027, epsEstimate: 1.4, epsActual: eA, revenueEstimate: 3e9, revenueActual: eA == null ? null : 3.1e9 });
const FIVE: Record<string, [number, number]> = { DKS: [1.62, 1.94], BURL: [1.62, 1.73], ANF: [2.2, 2.5], KSS: [0.1, 0.32], URBN: [1.53, 1.6] };
const TRACKED = Object.keys(universe).slice(0, 120);
const FEED = [
  ...Object.keys(FIVE).map((s) => fh(s, "2026-11-23")),
  ...TRACKED.map((s, i) => fh(s, ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-20", "2026-11-19", "2026-11-18", "2026-11-17", "2026-12-01", "2026-12-02"][i % 10], i % 2 ? "bmo" : "amc", 1.5)),
];
const nqRow = (s: string) => ({ symbol: s, name: s, time: "time-pre-market", marketCap: "$9,000,000,000", eps: `$${FIVE[s][1].toFixed(2)}`, epsForecast: `$${FIVE[s][0].toFixed(2)}`, surprise: (((FIVE[s][1] - FIVE[s][0]) / FIVE[s][0]) * 100).toFixed(2) });

let nq24: Record<string, string>[] = [];
let history = true;
let kv: MemKv; let env: any; let colo = "ATL";
let colos: Record<string, MemCache> = {};
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
let BUDGET = 50; let used = 0; let peak = 0;
const spend = () => { used++; peak = Math.max(peak, used); if (used > BUDGET) throw new Error("Too many subrequests."); };

beforeEach(() => {
  waits = []; used = 0; peak = 0; colos = {}; BUDGET = 50; history = true; nq24 = Object.keys(FIVE).map(nqRow);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T19:00:00Z"));
  kv = new MemKv();
  const raw = async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") {
      const d = url.searchParams.get("date");
      const rows = d === "2026-11-24" ? nq24 : [{ symbol: "FILLER", name: "F", time: "time-not-supplied", marketCap: "$5,000,000,000", eps: "$1.00", epsForecast: "$1.00", surprise: "0" }];
      return new Response(JSON.stringify({ data: { asOf: "", headers: {}, rows } }));
    }
    if (url.hostname === "api.nasdaq.com") {
      const s = url.pathname.split("/")[3];
      const rows = FIVE[s] && history ? [{ fiscalQtrEnd: "Oct 2026", dateReported: "11/24/2026", eps: FIVE[s][1], consensusForecast: FIVE[s][0], percentageSurprise: 5 }] : [];
      return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows } } }));
    }
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      if (sym) return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => r.symbol === sym) }));
      const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => r.date >= from && r.date <= to) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response(JSON.stringify({}), { status: 200 });
  };
  vi.stubGlobal("fetch", async (u: any) => { spend(); return raw(String(u)); });
  (globalThis as any).caches = { get default() { const c = (colos[colo] ??= new MemCache()); return { match: async (r: Request) => { spend(); return c.match(r); }, put: async (r: Request, s: Response) => { spend(); return c.put(r, s); } }; } };
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: { get: async (k: string) => { spend(); return kv.get(k); }, put: async (k: string, v: string) => { spend(); return kv.put(k, v); } } };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const run = async (c: string, path: string) => {
  colo = c; used = 0;
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.allSettled(waits); waits = [];
  return r.json() as Promise<any>;
};

const SHAPES = [["2026-11-23", "2026-11-27"], ["2026-11-24", "2026-11-28"], ["2026-11-18", "2026-11-24"], ["2026-11-22", "2026-11-25"], ["2026-11-17", "2026-11-24"], ["2026-11-24", "2026-11-26"], ["2026-11-21", "2026-11-25"], ["2026-11-20", "2026-11-24"]];
const DAY = "2026-11-24";

describe("0129: a cold read never drops a company-dated report's figures silently", () => {
  for (const [from, to] of SHAPES) {
    it(`cold ${from}..${to}: each of the five has Nasdaq's actual, or is marked and its day named in a warning`, async () => {
      const r = await run("MRS", `/api/calendar?from=${from}&to=${to}`);
      expect(peak).toBeGreaterThan(BUDGET); // the case: the budget really ran out
      for (const [s, [, eA]] of Object.entries(FIVE)) {
        const rows = r.events.filter((e: any) => e.s === s);
        expect(rows, s).toHaveLength(1);
        const [e] = rows;
        expect(e.d, s).toBe(DAY);
        if (e.eA != null) { expect(e.eA, s).toBeCloseTo(eA, 2); expect(e.fu, s).toBeUndefined(); continue; }
        expect(e.fu, `${s} bare with no mark`).toBe(1);
        expect(r.warnings, s).toContain(figuresWarning(DAY));
      }
      // The client retries (0026), but the calendar never calls the whole day missing: its rows did load. Totals
      // built from the day (season strip, Retrace) do count it as partial (0131).
      expect(needsRetry(r)).toBe(true);
      expect(failedDays(r.warnings.filter(isFiguresWarning), from, to)).toEqual([]);
      if (r.warnings.includes(figuresWarning(DAY))) expect(missingDays(r.warnings.filter(isFiguresWarning), from, to)).toContain(DAY);
    });
  }

  it("with budget to spare the same cold reads fill all five and warn about nothing (no false alarm)", async () => {
    BUDGET = 1e6;
    for (const [from, to] of SHAPES) {
      colos = {};
      const r = await run("MRS", `/api/calendar?from=${from}&to=${to}`);
      for (const [s, [eE, eA]] of Object.entries(FIVE)) expect(r.events.find((e: any) => e.s === s), `${s} ${from}`).toMatchObject({ d: DAY, eE, eA, pr: "n" });
      expect(r.events.filter((e: any) => Object.keys(FIVE).includes(e.s) && e.fu)).toEqual([]);
      expect(r.warnings.filter((w: string) => w.includes(DAY))).toEqual([]);
    }
  });

  it("a report Nasdaq lists but hasn't judged yet is a real 'no figures yet' once its history has answered, not a failure", async () => {
    BUDGET = 1e6;
    nq24 = Object.keys(FIVE).map((s) => ({ ...nqRow(s), eps: "", surprise: "N/A" }));
    history = false; // nor posted to its history yet
    // A read checks at most PAST_FETCH_MAX histories; the client's retry reads the rest (cached ones cost no call).
    let r = await run("MRS", "/api/calendar?from=2026-11-24&to=2026-11-24");
    r = await run("MRS", "/api/calendar?from=2026-11-24&to=2026-11-24");
    for (const s of Object.keys(FIVE)) {
      const e = r.events.find((x: any) => x.s === s);
      expect(e, s).toMatchObject({ d: DAY, eA: null });
      expect(e.fu, s).toBeUndefined();
    }
    expect(r.warnings).not.toContain(figuresWarning(DAY));
  });
});

describe("0129 review: the report history is the other source", () => {
  it("listed but not judged in the day's copy, with the history read refused by the budget: marked and warned, never bare", async () => {
    nq24 = Object.keys(FIVE).map((s) => ({ ...nqRow(s), eps: "", surprise: "N/A" }));
    for (const [from, to] of SHAPES) {
      colos = {};
      const r = await run("MRS", `/api/calendar?from=${from}&to=${to}`);
      for (const [s, [, eA]] of Object.entries(FIVE)) {
        const e = r.events.find((x: any) => x.s === s);
        if (e.eA != null) { expect(e.eA, s).toBeCloseTo(eA, 2); continue; }
        expect(e.fu, `${s} ${from} bare with no mark`).toBe(1);
        expect(r.warnings, s).toContain(figuresWarning(DAY));
      }
    }
  });

  it("the client's retries at the same colo bring the five in, and their day's warning goes", async () => {
    const R = "/api/calendar?from=2026-11-23&to=2026-11-27";
    let r = await run("MRS", R);
    for (let i = 0; i < 3; i++) { vi.setSystemTime(new Date(Date.now() + 5000)); r = await run("MRS", R); }
    for (const [s, [eE, eA]] of Object.entries(FIVE)) expect(r.events.find((e: any) => e.s === s), s).toMatchObject({ eE, eA, pr: "n" });
    expect(r.events.filter((e: any) => Object.keys(FIVE).includes(e.s) && e.fu)).toEqual([]);
  });
});

describe("0129 markUnreadFigures", () => {
  const today = "2026-11-30";
  const row = { s: "DKS", d: DAY, eA: null, rA: null, o: "https://x" };
  const unread = new Map([[unreadKey("DKS", DAY), true]]);
  it("marks a bare company-dated past row whose source wasn't read, and names its day once", () => {
    const out = markUnreadFigures([row, { ...row, s: "BURL" }], new Map([...unread, [unreadKey("BURL", DAY), true]]), today);
    expect(out.events.map((e) => e.fu)).toEqual([1, 1]);
    expect(out.warnings).toEqual([figuresWarning(DAY)]);
  });
  it("leaves a row another step filled, a feed-dated row, a holiday projection, today's row and a source that answered", () => {
    for (const [e, keys] of [[{ ...row, eA: 1.94 }, unread], [{ ...row, rA: 5e9 }, unread], [{ ...row, o: undefined }, unread], [{ ...row, c: "Thanksgiving" }, unread],
      [{ ...row, d: today }, new Map([[unreadKey("DKS", today), true]])], [row, new Map<string, boolean>()], [row, new Map([[unreadKey("BURL", DAY), true]])]] as const) {
      const out = markUnreadFigures([e], keys, today);
      expect(out.events[0].fu, JSON.stringify(e)).toBeUndefined();
      expect(out.warnings).toEqual([]);
    }
  });
  it("a row Nasdaq itself failed is marked (never 'No figures yet') but warns nothing: retrying won't help (0072)", () => {
    const out = markUnreadFigures([row], new Map([[unreadKey("DKS", DAY), false]]), today);
    expect(out.events[0].fu).toBe(1);
    expect(out.warnings).toEqual([]);
  });
  it("the warning makes the client retry but never reads as a day that didn't load on the calendar", () => {
    expect(needsRetry({ warnings: [figuresWarning(DAY)] })).toBe(true);
    expect(failedDays([figuresWarning(DAY)], "2026-11-23", "2026-11-27")).toEqual([]);
  });
});

describe("0217: a day whose Nasdaq read failed lately is quiet on a week read too, not only on a cheap day read", () => {
  // Live, Dec 23: the one-day read of Dec 22 saw the remembered failure (quiet, `fu`), but the week read warned "Figures for
  // 2026-12-22 didn't load" every time: it reached the remembered-failure check after spending its subrequests, the refused
  // read looked like no failure, the refused fetch like a miss, and the client retried a read that can't help.
  it("the remembered failure is read ahead of the week, so the week marks the rows quietly", async () => {
    const real = (globalThis as any).fetch;
    vi.stubGlobal("fetch", async (u: any) => {
      const url = new URL(String(u));
      if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings" && url.searchParams.get("date") === DAY) { spend(); return new Response("down", { status: 503 }); }
      return real(u);
    });
    // The day after the report (as PAYX on Dec 23): too early for the report-history check, so the day read is the only source.
    vi.setSystemTime(new Date("2026-11-25T19:00:00Z"));
    BUDGET = 1e6;
    let r = await run("MRS", `/api/calendar?from=${DAY}&to=${DAY}`); // Nasdaq answers with an error: remembered 15 min
    for (const s of Object.keys(FIVE)) expect(r.events.find((e: any) => e.s === s)?.fu, s).toBe(1);
    expect(r.warnings).not.toContain(figuresWarning(DAY));
    BUDGET = 50;
    for (const [from, to] of SHAPES) {
      vi.setSystemTime(new Date(Date.now() + 1000));
      r = await run("MRS", `/api/calendar?from=${from}&to=${to}`);
      for (const s of Object.keys(FIVE)) {
        const e = r.events.find((x: any) => x.s === s);
        if (e?.eA == null) expect(e?.fu, `${s} ${from}`).toBe(1);
      }
      expect(r.warnings, `${from}..${to}`).not.toContain(figuresWarning(DAY));
    }
  });

  it("review: a week read alone, with no failure remembered (the marker lapsed), tries the day early and stays quiet", async () => {
    const real = (globalThis as any).fetch;
    let dayCalls = 0;
    vi.stubGlobal("fetch", async (u: any) => {
      const url = new URL(String(u));
      if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings" && url.searchParams.get("date") === DAY) { spend(); dayCalls++; return new Response("down", { status: 503 }); }
      return real(u);
    });
    vi.setSystemTime(new Date("2026-11-25T19:00:00Z"));
    BUDGET = 50;
    for (const [from, to] of SHAPES) {
      colos = {}; // cold each time: no copy, no marker
      const r = await run("MRS", `/api/calendar?from=${from}&to=${to}`);
      for (const s of Object.keys(FIVE)) {
        const e = r.events.find((x: any) => x.s === s);
        if (e?.eA == null) expect(e?.fu, `${s} ${from}`).toBe(1);
      }
      expect(r.warnings, `${from}..${to}`).not.toContain(figuresWarning(DAY));
    }
    expect(dayCalls).toBeGreaterThan(0);
  });

  it("review: a day Nasdaq answers early fills the rows on a cold, budgeted week read", async () => {
    vi.setSystemTime(new Date("2026-11-25T19:00:00Z"));
    BUDGET = 50;
    for (const [from, to] of SHAPES) {
      colos = {};
      const r = await run("MRS", `/api/calendar?from=${from}&to=${to}`);
      for (const [s, [, eA]] of Object.entries(FIVE)) expect(r.events.find((x: any) => x.s === s)?.eA, `${s} ${from}`).toBeCloseTo(eA, 2);
      // (Other real company-dated rows near these days can still warn through the eve path, 0143; not these five.)
      for (const s of Object.keys(FIVE)) expect(r.events.find((x: any) => x.s === s)?.fu, s).toBeUndefined();
    }
  });
});
