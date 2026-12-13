import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { validateFigures } from "../../shared/settledFigures";
import { tickerShareDesc } from "../../shared/reported";

// 0170: Micron reports Dec 17. Its sheet's history quoted Nasdaq's $33.19 for fiscal Q4 2026 (Sep 30), a figure the 8-K
// never prints (GAAP $32.87, non-GAAP $33.42), and the Read said "the two sources report different figures". The three
// older rows are vendor figures too: $24.89 (printed non-GAAP $25.11), $12.08 ($12.20) and $4.61 ($4.78). All four are
// settled from the 8-Ks' ex. 99.1, against the bar each row already shows (no feed snapshot exists for reports this old).

const FIGS = figuresFile as unknown as Record<string, any[]>;
const SETTLED = [
  { date: "2026-09-30", eps: 33.42, est: 31.41, rev: 54229000000, filing: "0000723125-26-000018", quarter: 4, year: 2026 },
  { date: "2026-06-24", eps: 25.11, est: 20.98, rev: 41456000000, filing: "0000723125-26-000013", quarter: 3, year: 2026 },
  { date: "2026-03-18", eps: 12.2, est: 8.64, rev: 23860000000, filing: "0000723125-26-000004", quarter: 2, year: 2026 },
  { date: "2025-12-17", eps: 4.78, est: 3.67, rev: 13643000000, filing: "0000723125-25-000044", quarter: 1, year: 2026 },
];

describe("data/settled-figures.json: MU (0170)", () => {
  it("settles each of the last four reports at the 8-K's non-GAAP diluted EPS, with the releases' revenue", () => {
    for (const s of SETTLED) expect(FIGS.MU?.find((f) => f.date === s.date)).toMatchObject({ ...s, currency: "USD", basis: "adjusted" });
    expect(validateFigures({ MU: FIGS.MU }, "2026-12-13")).toEqual([]);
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
// Nasdaq's report history for MU as production read it on Dec 12 (api.nasdaq.com earnings-surprise).
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
const NQ = [nqh("Aug 2026", "9/30/2026", 33.19, "31.41", "5.67"), nqh("May 2026", "6/24/2026", 24.89, "20.98", "18.64"), nqh("Feb 2026", "3/18/2026", 12.08, "8.64", "39.81"), nqh("Nov 2025", "12/17/2025", 4.61, "3.67", "25.61")];
// The feed's quarters: its actuals are the releases' non-GAAP figures; no estimates (none are known for these quarters).
const fh = (period: string, quarter: number, year: number, actual: number) => ({ period, quarter, year, actual, estimate: null, surprisePercent: null, symbol: "MU" });
const FH = [fh("2026-08-31", 4, 2026, 33.42), fh("2026-05-31", 3, 2026, 25.11), fh("2026-02-28", 2, 2026, 12.2), fh("2025-11-30", 1, 2026, 4.78)];
let saved: any[] | undefined;

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T16:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  saved = FIGS.MU;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "MU", date: "2026-12-17", hour: "amc", quarter: 1, year: 2027, epsEstimate: 39.3915, epsActual: null, revenueEstimate: 63819965208, revenueActual: null },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Micron Technology, Inc.", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (saved) FIGS.MU = saved; else delete FIGS.MU; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const json = async (path: string) => (await get(path)).json() as Promise<any>;
const row = (r: any, date: string) => (r.history as any[]).find((x) => x.date === date);

describe("0170 through the worker: Micron's history quotes only figures its releases print", () => {
  it("without the entries, Nasdaq's unprinted $33.19 is the history and the Read hedges (the bug)", async () => {
    delete FIGS.MU;
    const r = await json("/api/ticker/MU");
    expect(row(r, "2026-09-30")).toMatchObject({ epsA: 33.19 });
  });

  it("with the releases settled, every row is a printed figure; $33.19 and the two-sources hedge are gone", async () => {
    const r = await json("/api/ticker/MU");
    for (const s of SETTLED) expect(row(r, s.date)).toMatchObject({ epsE: s.est, epsA: s.eps });
    const read = (r.read as string[]).join(" ");
    expect(read).toMatch(/\$39\.39 a share/);
    expect(read).toMatch(/\$33\.42 last quarter/);
    expect(read).not.toMatch(/33\.19|24\.89|12\.08|4\.61/);
    expect(read).not.toMatch(/two sources report different figures/);
    expect(JSON.stringify(r.history)).not.toMatch(/"epsA":(33\.19|24\.89|12\.08|4\.61)\b/);
    expect(r.beatRate).toEqual({ beats: 4, total: 4 });
    const desc = tickerShareDesc(r.profile?.name ?? "Micron Technology, Inc.", r);
    expect(desc).not.toMatch(/33\.19/);
  });
});
