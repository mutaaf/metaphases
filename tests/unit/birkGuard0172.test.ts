import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EarningsEvent } from "../../shared/types";

// 0172 guard: before a euro report is settled from its release (no BIRK entry in data/settled-figures.json), Nasdaq's
// figure for it (0.60 against 0.51, a dollar conversion of the 6-K's €0.52) is never shown on the sheet or the calendar
// as the euro row's actual, and the sheet's estimate is the bar the calendar row shows, so the two never disagree on
// whether there was an estimate.
vi.mock("../../data/settled-figures.json", async (orig) => {
  const real = ((await orig()) as any).default;
  const { BIRK: _b, ...rest } = real;
  return { default: rest };
});
const { default: worker } = await import("../../worker/index");

// Through the worker on Sat Dec 12, two days after: the company dated the report (date-overrides), the calendar's Dec 10
// row is cached with the feed's euro bar and no figures, and Nasdaq lists the report in dollars.
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const CAL = (k: string) => `https://cache.metaphases.internal/${encodeURIComponent(k)}`;
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
const NQ_OLD = [nqh("Jun 2026", "8/13/2026", 0.99, "1.0"), nqh("Mar 2026", "5/7/2026", 0.71, "0.72"), nqh("Dec 2025", "2/12/2026", 0.13, "0.13")];
let NQ: any[] = [];
const BIRK_ROW = { s: "BIRK", d: "2026-12-10", h: "bmo", q: 4, y: 2026, eE: 0.4793, eA: null, rE: 620259144, rA: null, t: 1, pr: "s", o: "https://www.sec.gov/Archives/edgar/data/0001977102/000119312526445377/birk-ex99_1.htm" } as Partial<EarningsEvent>;

const setup = (now: string, cached: boolean, row: Partial<EarningsEvent> = BIRK_ROW, day = "2026-12-10") => {
  waits = [];
  NQ = [nqh("Sep 2026", "12/10/2026", 0.6, "0.51"), ...NQ_OLD];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(now));
  const cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  if (cached) cache.store.set(CAL(`cal:v3:${day}`), JSON.stringify([{ ...row, d: day }]));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "BIRK", date: "2027-02-10", hour: "", quarter: 1, year: 2027, epsEstimate: 0.2785, epsActual: null, revenueEstimate: 467453943, revenueActual: null },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify([]));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Birkenstock Holding PLC", currency: "EUR", estimateCurrency: "EUR", country: "GB" }));
    return new Response("{}", { status: 404 });
  }));
};
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const json = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

for (const [label, cached] of [["warm (the calendar's day cached)", true], ["cold (no cached day)", false]] as const) {
  describe(`0172 guard, no settled entry, Dec 12, ${label}`, () => {
    beforeEach(() => setup("2026-12-12T15:00:00Z", cached));

    it("the sheet never takes Nasdaq's dollar 0.60 for the euro report: figures pending, honest wording", async () => {
      const r = await json("/api/ticker/BIRK");
      expect(r.justReported).toMatchObject({ date: "2026-12-10", epsA: null, currency: "EUR" });
      expect((r.history as any[]).find((x) => x.date === "2026-12-10")?.epsA ?? null).toBeNull();
      expect(r.read[0]).toMatch(/isn't in our data yet/);
      expect(JSON.stringify(r.read)).not.toMatch(/0\.60|0\.6\b/);
    });

    it("the calendar row shows no actual either, and the sheet's estimate is the row's bar", async () => {
      const r = await json("/api/ticker/BIRK");
      const e = ((await json("/api/calendar?from=2026-12-07&to=2026-12-13")).events as EarningsEvent[]).find((x) => x.s === "BIRK" && x.d === "2026-12-10");
      expect(e?.eA ?? null).toBeNull();
      expect(r.justReported.epsE ?? null).toBe(e?.eE ?? null);
    });
  });
}

describe("0172 guard: the pending card's bar is never another currency's or another day's", () => {
  const epsE = async () => (await json("/api/ticker/BIRK")).justReported?.epsE ?? null;
  it("Nasdaq's dollar pair on the cached row (pr: n) gives no bar", async () => {
    setup("2026-12-12T15:00:00Z", true, { ...BIRK_ROW, pr: "n", eE: 0.51 });
    expect(await epsE()).toBeNull();
  });
  it("a row in another currency (ec: USD) gives no bar", async () => {
    setup("2026-12-12T15:00:00Z", true, { ...BIRK_ROW, ec: "USD", eE: 0.55 } as Partial<EarningsEvent>);
    expect(await epsE()).toBeNull();
  });
  it("the feed's row a day either side counts; two days off doesn't", async () => {
    setup("2026-12-12T15:00:00Z", true, BIRK_ROW, "2026-12-11");
    expect(await epsE()).toBe(0.4793);
    setup("2026-12-12T15:00:00Z", true, BIRK_ROW, "2026-12-08");
    expect(await epsE()).toBeNull();
  });
});
