import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { calendarFeedActual, epsVerdict, fillMovedFigures, pickConsensus } from "../../shared/compare";
import { justResult } from "../../shared/reported";
import type { EarningsEvent } from "../../shared/types";

// 0161: the critic's 2026-12-10 19:00 check. Broadcom's company-dated Dec 9 report had no pre-report snapshot on one
// colo, and the sheet's `symbol=` copy had no actual yet, so 0158's `movedPair` took Nasdaq's whole pair ($3.45 → $3.60)
// and the Read, the card and the og title quoted $3.60 a share, a figure the 8-K never prints (GAAP $3.22, non-GAAP
// $3.91), with no word of the feed's $3.91 that the calendar row held. The feed's actual on the calendar's cached row now
// counts as the feed's actual, and the release settles AVGO at $3.91 against the feed's $3.8908 on every surface.

const FIGS = figuresFile as unknown as Record<string, any[]>;

describe("0161 calendarFeedActual", () => {
  it("is the row's own feed actual beside a different Nasdaq actual (AVGO $3.91 vs $3.60)", () => {
    expect(calendarFeedActual({ eA: 3.91, pr: "n", nA: 3.6 }, 3.6)).toBe(3.91);
    expect(calendarFeedActual({ eA: 3.91, pr: "s" }, 3.6)).toBe(3.91);
    expect(calendarFeedActual({ eA: 3.91, pr: "n", nA: null }, 3.6)).toBe(3.91); // Nasdaq's day actual not posted yet
  });
  it("is none for a row on Nasdaq's own pair (THO $0.03 from fillMovedFigures), Nasdaq's figure, or no figure", () => {
    expect(calendarFeedActual({ eA: 0.03, pr: "n" }, 0.03)).toBeNull();
    expect(calendarFeedActual({ eA: 0.03, pr: "n" }, null)).toBeNull();
    expect(calendarFeedActual({ eA: 1.18, pr: "s" }, 1.18)).toBeNull(); // the snapshot fill carries Nasdaq's actual
    expect(calendarFeedActual({ eA: null }, 3.6)).toBeNull();
    expect(calendarFeedActual(null, 3.6)).toBeNull();
    expect(calendarFeedActual({ eA: 25.1, ec: "CNY" }, 3.6)).toBeNull();
  });
  it("is none for fillMovedFigures' snapshot fill even a cent off Nasdaq's surprise table (Nasdaq's day actual)", () => {
    const [filled] = fillMovedFigures([{ s: "XYZ", d: "2026-12-09", o: "https://example.com/ir", eE: 1.1, rE: 5e8, eA: null, rA: null } as unknown as EarningsEvent], "2026-12-09", { e: { XYZ: 1.12 }, a: { XYZ: 1.19 } }, () => true, undefined, () => ({ eE: 1.1, rE: 5e8 }));
    expect(filled).toMatchObject({ pr: "s", eA: 1.19 });
    expect(calendarFeedActual(filled, 1.18)).toBeNull();
    // A company-dated row whose snapshot bar sits beside the feed's own actuals (revenue printed too) keeps them.
    expect(calendarFeedActual({ eA: 3.91, pr: "s", o: "https://example.com/ir", rA: 35.4e9 }, 3.6)).toBe(3.91);
  });
  it("the sheet's pick with the feed's actual known is the calendar's graded pair, never Nasdaq's alone with no feed figure", () => {
    const p = pickConsensus({ estimate: 3.45, actual: 3.6, surprisePct: 4.35 }, { estimate: 3.8908, actual: 3.91 }, null);
    const row = { eE: 3.45, eA: 3.91, pr: "n", nA: 3.6 };
    expect(epsVerdict(row)).toMatchObject({ v: "beat", est: 3.45, act: 3.6 });
    expect({ epsE: p.epsE, epsA: p.epsA }).toEqual({ epsE: 3.45, epsA: 3.6 });
  });
});

describe("data/settled-figures.json: AVGO Q4 fiscal 2026 (0161)", () => {
  it("is the 8-K's non-GAAP $3.91 against the feed's $3.8908, revenue $35,442M", () => {
    expect(FIGS.AVGO?.find((f) => f.date === "2026-12-09")).toMatchObject({ eps: 3.91, est: 3.8908, currency: "USD", basis: "adjusted", rev: 35442000000, filing: "0001730168-26-000089" });
  });
});

// Through the worker on Dec 10, the day after: no snapshot anywhere, the `symbol=` copy without an actual, the calendar's
// Dec 9 row cached with the feed's $3.91 and Nasdaq's $3.60 (`nA`), Nasdaq's history listing the report at $3.60.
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
let cache: MemCache;
let calDay: Partial<EarningsEvent>[] = [];
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
const NQ = [nqh("Oct 2026", "12/9/2026", 3.6, "3.45"), nqh("Jul 2026", "9/2/2026", 3.03, "2.83"), nqh("Apr 2026", "6/4/2026", 2.6, "2.5"), nqh("Jan 2026", "3/5/2026", 2.3, "2.2")];
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number) => ({ period, quarter, year, actual, estimate, surprisePercent: ((actual - estimate) / Math.abs(estimate)) * 100, symbol: "AVGO" });
const FH = [fh("2026-07-31", 3, 2026, 3.32, 3.2), fh("2026-04-30", 2, 2026, 2.9, 2.8), fh("2026-01-31", 1, 2026, 2.6, 2.5)];
const AVGO_ROW = { s: "AVGO", d: "2026-12-09", h: "amc", q: 4, y: 2026, eE: 3.45, eA: 3.91, rE: 35587977826, rA: 35442000000, t: 1, pr: "n", nA: 3.6, o: "https://finviz.com/news/418980/broadcom-inc-to-announce-fourth-quarter-and-fiscal-year-2026-financial-results-on-wednesday-december-9-2026" } as Partial<EarningsEvent>;
let saved: any[] | undefined;

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T20:00:00Z"));
  cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  calDay = [AVGO_ROW];
  cache.store.set(CAL("cal:v3:2026-12-09"), JSON.stringify(calDay));
  saved = FIGS.AVGO;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      // `symbol=`: the Dec 9 report still listed, its actual not in yet (the copy the sheet read), and the next one.
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "AVGO", date: "2026-12-09", hour: "amc", quarter: 4, year: 2026, epsEstimate: 3.8908, epsActual: null, revenueEstimate: 35587977826, revenueActual: null },
        { symbol: "AVGO", date: "2027-03-02", hour: "amc", quarter: 1, year: 2027, epsEstimate: 4.17, epsActual: null, revenueEstimate: 3.8e10, revenueActual: null },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Broadcom Inc", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (saved) FIGS.AVGO = saved; else delete FIGS.AVGO; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const json = async (path: string) => (await get(path)).json() as Promise<any>;

describe("0161 through the worker: AVGO never quotes Nasdaq's unprinted $3.60 alone", () => {
  it("without the settled entry, the sheet grades the calendar's pair and keeps the feed's $3.91 in view (not movedPair)", async () => {
    delete FIGS.AVGO;
    const r = await json("/api/ticker/AVGO");
    const h = (r.history as any[]).find((x) => x.date === "2026-12-09");
    expect(h).toMatchObject({ epsE: 3.45, epsA: 3.6 }); // the calendar's graded pair (nA against eE), one verdict
    expect(epsVerdict(AVGO_ROW as any).est).toBe(h.epsE);
    expect(r.read.join(" ")).toMatch(/\$3\.91/); // the feed's figure, the one the release prints, is named
  });

  it("with the release settled, the calendar, the sheet, the Read and the og title all say $3.91 against $3.89", async () => {
    const e = ((await json("/api/calendar?from=2026-12-07&to=2026-12-13")).events as EarningsEvent[]).find((x) => x.s === "AVGO" && x.d === "2026-12-09");
    expect(e).toMatchObject({ eA: 3.91, eE: 3.8908 });
    const r = await json("/api/ticker/AVGO");
    const h = (r.history as any[]).find((x) => x.date === "2026-12-09");
    expect(h).toMatchObject({ epsE: 3.8908, epsA: 3.91 });
    expect(r.read[0]).toMatch(/\$3\.91 a share against \$3\.89 expected/);
    expect(r.read[0]).not.toMatch(/\$3\.60 a share/);
    if (r.justReported) expect(justResult(r.justReported).text).not.toMatch(/4%/);
    const page = await (await get("/t/AVGO")).text();
    expect(page).not.toMatch(/3\.60 a share/);
  });
});
