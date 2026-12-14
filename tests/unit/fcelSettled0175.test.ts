import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { applySettledFigures, validateFigures } from "../../shared/settledFigures";
import { tickerShareDesc } from "../../shared/reported";

// 0175: FuelCell reports Dec 17. Its sheet's history quoted Nasdaq's -$0.67 for fiscal Q3 2026 (Sep 2), a figure the
// 8-K never prints (GAAP and adjusted net loss per share are both -$0.64), graded it a 91% miss of Nasdaq's -$0.35, and
// the Read said "the two sources report different figures". It is settled from the 8-K's ex. 99.1 at -$0.64. No bar on
// the feed's basis is known for a report this old, and Nasdaq's -$0.35 is another vendor's basis, so `est` is null (0173).

const FIGS = figuresFile as unknown as Record<string, any[]>;

describe("data/settled-figures.json: FCEL (0175)", () => {
  it("settles Sep 2 at the 8-K's -$0.64 with the release's revenue and no bar", () => {
    // 0176 added Jun 8 beside it; Sep 2 is still exactly one entry.
    expect(FIGS.FCEL.filter((f) => f.date === "2026-09-02")).toEqual([expect.objectContaining({ date: "2026-09-02", quarter: 3, year: 2026, eps: -0.64, est: null, rev: 33001000, filing: "0001104659-26-104498", currency: "USD" })]);
    expect(FIGS.FCEL.find((f) => f.date === "2026-09-02").source).toMatch(/fcel-20260902xex99d1\.htm$/);
    expect(validateFigures({ FCEL: FIGS.FCEL.filter((f) => f.date === "2026-09-02") }, "2026-12-13")).toEqual([]);
  });

  it("a calendar row on the settled day shows -$0.64 with no estimate, so no verdict", () => {
    const [row] = applySettledFigures([{ s: "FCEL", d: "2026-09-02", h: "bmo", eA: -0.67, eE: -0.35, pr: "n" } as any], { FCEL: FIGS.FCEL } as any, "2026-12-13");
    expect(row).toMatchObject({ eA: -0.64, eE: null, rA: 33001000 });
    expect(row.pr).toBeUndefined();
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
// Nasdaq's report history for FCEL as production served it on Dec 13 (api.nasdaq.com earnings-surprise).
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
const NQ = [nqh("Jul 2026", "9/2/2026", -0.67, "-0.35", "-91.43"), nqh("Apr 2026", "6/8/2026", -0.66, "-0.53", "-24.53"), nqh("Jan 2026", "3/9/2026", -0.52, "-0.68", "23.53"), nqh("Oct 2025", "12/18/2025", -0.83, "-0.97", "14.43")];
// The feed's quarters: Jul 2026 is the release's -$0.64 (the Read's "versus -$0.64 last quarter"), with no estimate known.
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number | null) => ({ period, quarter, year, actual, estimate, surprisePercent: null, symbol: "FCEL" });
const FH: any[] = [fh("2026-07-31", 3, 2026, -0.64, null), fh("2026-04-30", 2, 2026, -0.53, -0.5253), fh("2026-01-31", 1, 2026, -0.52, null), fh("2025-10-31", 4, 2025, -0.83, null)];
let saved: any[] | undefined;

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-13T16:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  saved = FIGS.FCEL;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "FCEL", date: "2026-12-17", hour: "bmo", quarter: 4, year: 2026, epsEstimate: -0.3999, epsActual: null, revenueEstimate: 45000000, revenueActual: null },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Fuelcell Energy Inc", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (saved) FIGS.FCEL = saved; else delete FIGS.FCEL; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const json = async (path: string) => (await get(path)).json() as Promise<any>;
const row = (r: any, date: string) => (r.history as any[]).find((x) => x.date === date);

describe("0175 through the worker: FuelCell's history quotes only figures its releases print", () => {
  it("without the entry, Nasdaq's unprinted -$0.67 is the history, graded against -$0.35, and the Read hedges (the bug)", async () => {
    delete FIGS.FCEL;
    const r = await json("/api/ticker/FCEL");
    expect(row(r, "2026-09-02")).toMatchObject({ epsA: -0.67, epsE: -0.35 });
    expect((r.read as string[]).join(" ")).toMatch(/two sources report different figures/);
  });

  it("with Sep 2 settled, it reads -$0.64 with no bar or surprise, out of the beat record; -$0.67 and the hedge are gone", async () => {
    const r = await json("/api/ticker/FCEL");
    const sep = row(r, "2026-09-02");
    expect(sep).toMatchObject({ epsA: -0.64, epsE: null });
    expect(sep.surprisePct ?? null).toBeNull();
    const read = (r.read as string[]).join(" ");
    expect(read).toMatch(/-\$0\.40 a share/);
    expect(read).toMatch(/-\$0\.64 last quarter/);
    expect(read).not.toMatch(/two sources report different figures/);
    expect(JSON.stringify(r)).not.toMatch(/-0\.67\b|-0\.35\b/);
    // The other three rows keep their pairs, and the record counts only them.
    expect(row(r, "2026-03-09")).toMatchObject({ epsA: -0.52 });
    expect(row(r, "2025-12-18")).toMatchObject({ epsA: -0.83 });
    expect(r.beatRate).toMatchObject({ total: 3 });
    const desc = tickerShareDesc(r.profile?.name ?? "Fuelcell Energy Inc", r);
    expect(desc).not.toMatch(/0\.67/);
    // 0175 review: the og card is built from the same sheet, so it never names -$0.67 either.
    const svg = await (await get("/og/t/FCEL.svg")).text();
    expect(svg).toMatch(/<svg/);
    expect(svg).not.toMatch(/0\.67/);
  });
});
