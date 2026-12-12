import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { validateFigures } from "../../shared/settledFigures";
import { tickerShareDesc } from "../../shared/reported";

// 0167: the critic's 2026-12-12 07:00 check. Oracle reports Dec 14, and its sheet graded last quarter (Sep 10) on Nasdaq's
// $1.63 against $1.39, a figure Oracle's 8-K never prints (GAAP $1.56, non-GAAP $1.92), and counted it in the beat
// record. The Jun 10 row's $1.79 isn't printed either (GAAP $1.45, non-GAAP $2.11). Both are settled from the 8-Ks; the
// Mar 10 row's $1.79 is the release's own non-GAAP figure and stays as the feeds give it.

const FIGS = figuresFile as unknown as Record<string, any[]>;

describe("data/settled-figures.json: ORCL (0167)", () => {
  it("settles Sep 10 at the 8-K's non-GAAP $1.92 and Jun 10 at $2.11, with the releases' revenue", () => {
    expect(FIGS.ORCL?.find((f) => f.date === "2026-09-10")).toMatchObject({ eps: 1.92, est: 1.74, currency: "USD", basis: "adjusted", rev: 19345000000, filing: "0001193125-26-387905" });
    expect(FIGS.ORCL?.find((f) => f.date === "2026-06-10")).toMatchObject({ eps: 2.11, est: 1.96, currency: "USD", basis: "adjusted", rev: 19184000000, filing: "0001193125-26-265848" });
    expect(FIGS.ORCL?.some((f) => f.date === "2026-03-10")).toBe(false);
    expect(validateFigures({ ORCL: FIGS.ORCL }, "2026-12-12")).toEqual([]);
  });
});

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
// Nasdaq's report history for ORCL as it reads on Dec 12 (api.nasdaq.com earnings-surprise).
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
const NQ = [nqh("Aug 2026", "9/10/2026", 1.63, "1.39", "17.27"), nqh("May 2026", "6/10/2026", 1.79, "1.58", "13.29"), nqh("Feb 2026", "3/10/2026", 1.43, "1.34", "6.72"), nqh("Nov 2025", "12/10/2025", 1.95, "1.29", "51.16")];
// The feed's quarters: its actuals are the releases' non-GAAP figures; no estimate for the two quarters 0167 settles.
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number | null) => ({ period, quarter, year, actual, estimate, surprisePercent: estimate ? ((actual - estimate) / Math.abs(estimate)) * 100 : null, symbol: "ORCL" });
const FH = [fh("2026-08-31", 1, 2027, 1.92, null), fh("2026-05-31", 4, 2026, 2.11, null), fh("2026-02-28", 3, 2026, 1.79, 1.7365), fh("2025-11-30", 2, 2026, 2.26, 1.64)];
let saved: any[] | undefined;

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T16:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  saved = FIGS.ORCL;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "ORCL", date: "2026-12-14", hour: "amc", quarter: 2, year: 2027, epsEstimate: 1.9338, epsActual: null, revenueEstimate: 21747851113, revenueActual: null },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Oracle Corporation", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (saved) FIGS.ORCL = saved; else delete FIGS.ORCL; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const json = async (path: string) => (await get(path)).json() as Promise<any>;
const row = (r: any, date: string) => (r.history as any[]).find((x) => x.date === date);

describe("0167 through the worker: Oracle's history quotes only figures its releases print", () => {
  it("without the entries, Nasdaq's unprinted $1.63 and $1.79 are the history (the bug)", async () => {
    delete FIGS.ORCL;
    const r = await json("/api/ticker/ORCL");
    expect(row(r, "2026-09-10")).toMatchObject({ epsA: 1.63 });
  });

  it("with the releases settled, Sep 10 reads $1.92 vs $1.74 and Jun 10 $2.11 vs $1.96; $1.63 is nowhere", async () => {
    const r = await json("/api/ticker/ORCL");
    expect(row(r, "2026-09-10")).toMatchObject({ epsE: 1.74, epsA: 1.92 });
    expect(row(r, "2026-06-10")).toMatchObject({ epsE: 1.96, epsA: 2.11 });
    expect(row(r, "2026-03-10")).toMatchObject({ epsA: 1.79 });
    const read = (r.read as string[]).join(" ");
    expect(read).toMatch(/\$1\.93 a share/);
    expect(read).toMatch(/\$1\.92 last quarter/);
    expect(read).not.toMatch(/1\.63/);
    expect(JSON.stringify(r)).not.toMatch(/"epsA":1\.63/);
    // The beat record counts the settled rows as beats (1.92 > 1.74, 2.11 > 1.96), with the other two rows.
    expect(r.beatRate).toEqual({ beats: 4, total: 4 });
    expect(read).toMatch(/beaten the estimate in 4 of its last 4/);
    // The unfurl (og:description) is built from the same response.
    const desc = tickerShareDesc(r.profile?.name ?? "Oracle Corporation", r);
    expect(desc).not.toMatch(/1\.63/);
    expect(desc).toMatch(/4 of (its )?last 4/);
  });
});
