import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { applySettledFigures, validateFigures } from "../../shared/settledFigures";
import { tickerShareDesc } from "../../shared/reported";

// 0167: Oracle's sheet graded its Sep 10 quarter on Nasdaq's $1.63, a figure the 8-K never prints (GAAP $1.56,
// non-GAAP $1.92), and its Jun 10 quarter on $1.79 (GAAP $1.45, non-GAAP $2.11 printed). Both count toward "beaten the
// estimate in 4 of its last 4". They're settled from the 8-Ks' ex. 99.1 on the non-GAAP basis the feed's consensus uses.
// No feed-basis bar is known for reports this old, and Nasdaq's estimates are another vendor's basis (0170 lesson), so
// both entries take `est: null` (0173's path): the rows show the printed figure with no surprise and leave the beat
// record. Dec 14 already matches the release ($2.04 non-GAAP) and is settled with its committed bar so no colo drifts.

const FIGS = figuresFile as unknown as Record<string, any[]>;
const TODAY = "2026-12-17";

describe("data/settled-figures.json: ORCL (0167)", () => {
  it("settles Dec 14, Sep 10 and Jun 10 at the 8-Ks' non-GAAP figures and revenue; Mar 10 matches and has no entry", () => {
    const by = (d: string) => FIGS.ORCL.find((f) => f.date === d);
    expect(by("2026-12-14")).toMatchObject({ quarter: 2, year: 2027, eps: 2.04, est: 1.9338, rev: 22089000000, filing: "0001193125-26-495937", basis: "adjusted", currency: "USD" });
    expect(by("2026-09-10")).toMatchObject({ quarter: 1, year: 2027, eps: 1.92, est: null, rev: 19345000000, filing: "0001193125-26-387905", basis: "adjusted", currency: "USD" });
    expect(by("2026-06-10")).toMatchObject({ quarter: 4, year: 2026, eps: 2.11, est: null, rev: 19184000000, filing: "0001193125-26-265848", basis: "adjusted", currency: "USD" });
    expect(by("2026-03-10")).toBeUndefined();
    expect(validateFigures({ ORCL: FIGS.ORCL }, TODAY)).toEqual([]);
  });

  it("a Dec 14 calendar row carrying a vendor pair reads the release's $2.04 against the committed 1.9338", () => {
    const [row] = applySettledFigures([{ s: "ORCL", d: "2026-12-14", h: "amc", eA: 1.97, eE: 1.93, pr: "n" } as any], { ORCL: FIGS.ORCL } as any, TODAY);
    expect(row).toMatchObject({ eA: 2.04, eE: 1.9338, rA: 22089000000 });
    expect(row.pr).toBeUndefined();
  });

  it("a Sep 10 calendar row with Nasdaq's $1.63 reads $1.92 with no estimate, so no verdict", () => {
    const [row] = applySettledFigures([{ s: "ORCL", d: "2026-09-10", h: "amc", eA: 1.63, eE: 1.39, pr: "n" } as any], { ORCL: FIGS.ORCL } as any, TODAY);
    expect(row).toMatchObject({ eA: 1.92, eE: null, rA: 19345000000 });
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
// Nasdaq's report history for ORCL as production served it on Dec 17 (api.nasdaq.com earnings-surprise).
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
const NQ = [nqh("Nov 2026", "12/14/2026", 2.04, "1.93", "5.7"), nqh("Aug 2026", "9/10/2026", 1.63, "1.39", "17.27"), nqh("May 2026", "6/10/2026", 1.79, "1.58", "13.29"), nqh("Feb 2026", "3/10/2026", 1.79, "1.70", "5.29")];
// The feed's quarters: production's history pairs (Sep and Jun carry Nasdaq's unprinted actuals beside its estimates).
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number | null) => ({ period, quarter, year, actual, estimate, surprisePercent: null, symbol: "ORCL" });
const FH: any[] = [fh("2026-11-30", 2, 2027, 2.04, 1.9338), fh("2026-08-31", 1, 2027, 1.63, 1.39), fh("2026-05-31", 4, 2026, 1.79, 1.58), fh("2026-02-28", 3, 2026, 1.79, 1.7365)];
let saved: any[] | undefined;

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-17T16:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  saved = FIGS.ORCL;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "ORCL", date: "2027-03-08", hour: "amc", quarter: 3, year: 2027, epsEstimate: 2.0668, epsActual: null, revenueEstimate: 23812035884, revenueActual: null },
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
  it("without the entries, Nasdaq's unprinted $1.63 and $1.79 are graded as beats, 4 of 4 (the bug)", async () => {
    delete FIGS.ORCL;
    const r = await json("/api/ticker/ORCL");
    expect(row(r, "2026-09-10")).toMatchObject({ epsA: 1.63, epsE: 1.39 });
    expect(row(r, "2026-06-10")).toMatchObject({ epsA: 1.79, epsE: 1.58 });
    expect(r.beatRate).toMatchObject({ beats: 4, total: 4 });
  });

  it("with the entries, Sep 10 reads $1.92 and Jun 10 $2.11 with no bar or surprise, out of the beat record", async () => {
    const r = await json("/api/ticker/ORCL");
    const sep = row(r, "2026-09-10");
    const jun = row(r, "2026-06-10");
    expect(sep).toMatchObject({ epsA: 1.92, epsE: null });
    expect(jun).toMatchObject({ epsA: 2.11, epsE: null });
    expect(sep.surprisePct ?? null).toBeNull();
    expect(jun.surprisePct ?? null).toBeNull();
    expect(row(r, "2026-12-14")).toMatchObject({ epsA: 2.04, epsE: 1.9338 });
    expect(row(r, "2026-03-10")).toMatchObject({ epsA: 1.79 });
    // Only Dec 14 and Mar 10 keep a bar on the feed's basis; both are beats.
    expect(r.beatRate).toMatchObject({ beats: 2, total: 2 });
    const all = JSON.stringify(r);
    expect(all).not.toMatch(/1\.63|1\.39\b|"epsE":1\.58/);
    const read = (r.read as string[]).join(" ");
    expect(read).not.toMatch(/\$1\.63|two sources report different figures/);
    expect(read).toMatch(/2 of its last 2/);
    expect(tickerShareDesc(r.profile?.name ?? "Oracle Corporation", r)).not.toMatch(/1\.63/);
  });

  it("a drifted feed pair for Dec 14 still reads the release's $2.04 against the committed bar (the entry pins it)", async () => {
    const was = FH[0];
    FH[0] = { ...was, actual: 1.97, estimate: 1.93 };
    NQ[0] = { ...NQ[0], eps: 1.97 };
    try {
      const r = await json("/api/ticker/ORCL");
      expect(row(r, "2026-12-14")).toMatchObject({ epsA: 2.04, epsE: 1.9338 });
      expect(JSON.stringify(r.history)).not.toMatch(/1\.97/);
    } finally { FH[0] = was; NQ[0] = { ...NQ[0], eps: 2.04 }; }
  });
});
