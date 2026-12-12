import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { validateFigures, type SettledFigures } from "../../shared/settledFigures";
import { tickerShareTitle } from "../../shared/pending";
import type { EarningsEvent } from "../../shared/types";

// 0172: Birkenstock (a foreign filer reporting in euros) released fiscal Q4 before the open on Thu Dec 10 (6-K
// 0001193125-26-492602, ex. 99.1): "Revenue of EUR 610 million" (610,283 thousand in the statement of profit) and
// "Adjusted EPS of EUR 0.52, compared to EUR 0.51". Two days later the sheet still said "Figures not in yet" with no
// estimate, while the calendar's Dec 10 row graded nothing against a €0.4793 bar. Nasdaq lists the report as 0.60
// against 0.51, apparently in dollars: never a figure for a euro row.

const FIG = figuresFile as unknown as SettledFigures;

describe("data/settled-figures.json: BIRK Q4 fiscal 2026 (0172)", () => {
  it("is the 6-K's adjusted €0.52 and €610,283,000 against the feed's euro bar, and passes the gate", () => {
    expect(FIG.BIRK?.find((f) => f.date === "2026-12-10")).toMatchObject({
      quarter: 4, year: 2026, eps: 0.52, est: 0.4793, currency: "EUR", basis: "adjusted", rev: 610283000, filing: "0001193125-26-492602",
    });
    expect(validateFigures({ BIRK: FIG.BIRK }, "2026-12-12")).toEqual([]);
  });
});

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

const setup = (now: string, cached: boolean) => {
  waits = [];
  NQ = [nqh("Sep 2026", "12/10/2026", 0.6, "0.51"), ...NQ_OLD];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(now));
  const cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  if (cached) cache.store.set(CAL("cal:v3:2026-12-10"), JSON.stringify([BIRK_ROW]));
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
  describe(`0172 through the worker on Dec 12, ${label}`, () => {
    beforeEach(() => setup("2026-12-12T15:00:00Z", cached));

    it("the sheet's justReported is €0.52 against the €0.4793 bar, in euros, and the history row matches", async () => {
      const r = await json("/api/ticker/BIRK");
      expect(r.justReported).toMatchObject({ date: "2026-12-10", quarter: 4, epsA: 0.52, epsE: 0.4793, currency: "EUR" });
      const h = (r.history as any[]).find((x) => x.date === "2026-12-10");
      expect(h).toMatchObject({ epsA: 0.52, epsE: 0.4793 });
    });

    it("the Read's first line names €0.52 and the estimate in euros; no dollar figure from Nasdaq anywhere", async () => {
      const r = await json("/api/ticker/BIRK");
      const first = (r.read as string[])[0];
      expect(first).toContain("€0.52 a share");
      expect(first).toContain("€0.48 expected");
      expect(first).not.toMatch(/isn't in our data yet/);
      const all = JSON.stringify({ j: r.justReported, h: r.history?.[0], read: r.read });
      expect(all).not.toMatch(/0\.6\b|\$0\.60|€0\.60/);
    });

    it("og:title names the result in euros, not the bare 'reported Q4'", async () => {
      const r = await json("/api/ticker/BIRK");
      expect(tickerShareTitle("BIRK", "Birkenstock", r.next, r.justReported)).toBe("BIRK reported Q4: €0.52 a share vs €0.48 expected · Metaphases");
    });

    it("the calendar's Dec 10 row has €0.52, €610,283,000 and the same bar as the sheet", async () => {
      const r = await json("/api/ticker/BIRK");
      const e = ((await json("/api/calendar?from=2026-12-07&to=2026-12-13")).events as EarningsEvent[]).find((x) => x.s === "BIRK" && x.d === "2026-12-10");
      expect(e).toMatchObject({ eA: 0.52, rA: 610283000, eE: 0.4793 });
      expect(e!.eE).toBe(r.justReported.epsE);
      expect(e!.ec ?? "EUR").toBe("EUR");
    });
  });
}
