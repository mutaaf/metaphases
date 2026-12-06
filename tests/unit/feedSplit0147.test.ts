import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { feedActualsSplit as actualsSplit } from "../../shared/compare";

// 0147: Chewy's Sep 9 report. Nasdaq's `earnings-surprise` pair is $0.18 → $0.16 (−11%), but the company's 8-K
// (Q2 FY26 ex. 99.1) says GAAP diluted EPS $0.20 and adjusted $0.36, and Finnhub's `stock/earnings` quarter is
// $0.18 → $0.20, on the basis of its own upcoming $0.1893 estimate. 0.16 against 0.20 is inside sameActual's 20%
// band, so the join took the two actuals for one figure and graded Nasdaq's: a false miss in the beat record.

describe("actualsSplit: two feeds' actuals for one quarter that aren't one figure (0147)", () => {
  it("CHWY: Nasdaq $0.16 against Finnhub $0.20 is a split", () => expect(actualsSplit(0.16, 0.2)).toBe(true));
  it("rounding and vendor cents are not (Finnhub's 4-decimal figures, a cent or two)", () => {
    expect(actualsSplit(0.14, 0.1412)).toBe(false);
    expect(actualsSplit(0.26, 0.28)).toBe(false);
    expect(actualsSplit(-0.13, -0.1301)).toBe(false);
  });
  it("a few cents on a large figure is the same measure (under 5%)", () => {
    expect(actualsSplit(3.1, 3.14)).toBe(false);
    expect(actualsSplit(7.4, 7.25)).toBe(false);
  });
  it("missing figures decide nothing", () => {
    expect(actualsSplit(null, 0.2)).toBe(false);
    expect(actualsSplit(0.16, undefined)).toBe(false);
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
let nqSurprise: any[] = [];
let surprises: any[] = [];
let calRows: any[] = [];
let profCur = "USD";

beforeEach(() => {
  waits = [];
  profCur = "USD";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: calRows.filter((r) => !sym || r.symbol === sym) }));
    }
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Chewy, Inc.", country: "US", currency: profCur, estimateCurrency: profCur, ticker: "CHWY" }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(surprises));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const row = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
// Chewy's next report as production shows it (company notice: Wed Dec 9 before the open).
const chwyNext = [{ symbol: "CHWY", date: "2026-12-09", hour: "bmo", quarter: 3, year: 2027, epsEstimate: 0.1893, epsActual: null, revenueEstimate: 3408179529, revenueActual: null }];
// Nasdaq's table exactly as api.nasdaq.com served it on 2026-12-06.
const chwyNq = [
  row("Jul 2026", "9/9/2026", 0.16, "0.18", "-11.11"), row("Apr 2026", "6/10/2026", 0.26, "0.24", "8.33"),
  row("Jan 2026", "3/25/2026", 0.09, "0.09", "0"), row("Oct 2025", "12/10/2025", 0.14, "0.12", "16.67"),
];

describe("worker /api/ticker/CHWY (0147)", () => {
  it("the Sep 9 row is Finnhub's $0.18 → $0.20 (the estimate's basis), never Nasdaq's $0.16 miss; beat record 3 of 4, 1 in line (0151)", async () => {
    calRows = chwyNext;
    surprises = [
      { period: "2026-09-30", quarter: 2, year: 2027, estimate: 0.18, actual: 0.2 },
      { period: "2026-06-30", quarter: 1, year: 2027, estimate: 0.24, actual: 0.26 },
      { period: "2026-03-31", quarter: 4, year: 2026, estimate: 0.09, actual: 0.09 },
      { period: "2025-12-31", quarter: 3, year: 2026, estimate: 0.12, actual: 0.14 },
    ];
    nqSurprise = chwyNq;
    const r = await get("/api/ticker/CHWY");
    const sep = r.history.find((h: any) => h.date === "2026-09-09");
    expect(sep).toMatchObject({ epsE: 0.18, epsA: 0.2 });
    expect(sep.surprisePct).toBeGreaterThan(0);
    expect(r.history.some((h: any) => h.epsA === 0.16)).toBe(false);
    expect(r.beatRate).toEqual({ beats: 3, total: 4, inLine: 1 }); // was 3 of 4 with the false Sep 9 miss; 0151: Mar 25 $0.09 → $0.09 is in line, not a beat
  });

  it("Finnhub has the actual but no estimate for the quarter: 'basis differs', out of the record, never a miss", async () => {
    calRows = chwyNext;
    surprises = [
      { period: "2026-09-30", quarter: 2, year: 2027, estimate: null, actual: 0.2 },
      { period: "2026-06-30", quarter: 1, year: 2027, estimate: 0.24, actual: 0.26 },
    ];
    nqSurprise = chwyNq;
    const r = await get("/api/ticker/CHWY");
    const sep = r.history.find((h: any) => h.date === "2026-09-09");
    expect(sep.basis).toBe("differs");
    expect(sep.surprisePct).toBeNull();
    expect(r.history.filter((h: any) => h.surprisePct != null && h.surprisePct < 0)).toEqual([]);
  });

  it("a cent of rounding between the feeds keeps Nasdaq's own pair (0094/0096 unchanged)", async () => {
    calRows = chwyNext;
    surprises = [{ period: "2026-09-30", quarter: 2, year: 2027, estimate: 0.2, actual: 0.17 }];
    nqSurprise = chwyNq;
    const r = await get("/api/ticker/CHWY");
    expect(r.history.find((h: any) => h.date === "2026-09-09")).toMatchObject({ epsE: 0.18, epsA: 0.16 });
  });

  it("Finnhub's own pair is a miss too: the report stays a miss (both feeds agree on the verdict)", async () => {
    calRows = chwyNext;
    surprises = [{ period: "2026-09-30", quarter: 2, year: 2027, estimate: 0.22, actual: 0.2 }];
    nqSurprise = chwyNq;
    const r = await get("/api/ticker/CHWY");
    const sep = r.history.find((h: any) => h.date === "2026-09-09");
    expect(sep).toMatchObject({ epsE: 0.22, epsA: 0.2 });
    expect(sep.surprisePct).toBeLessThan(0);
  });

  it("review: a non-dollar filer never gets Finnhub's home-currency pair in place of Nasdaq's dollars", async () => {
    profCur = "TWD";
    calRows = chwyNext;
    surprises = [{ period: "2026-09-30", quarter: 2, year: 2027, estimate: 14, actual: 15 }];
    nqSurprise = chwyNq;
    const r = await get("/api/ticker/CHWY");
    expect(r.history.some((h: any) => h.epsA === 15 || h.epsE === 14)).toBe(false);
  });
});
