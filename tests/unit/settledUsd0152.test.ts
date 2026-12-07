import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import settledDaysFile from "../../data/settled-days.json" with { type: "json" };
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import type { SettledDaysFile } from "../../shared/settledDays";

// 0152: a dollar filer's settled report. Edison International's Q3 2026 release (8-K ex. 99.1, Oct 29) prints GAAP EPS
// $1.88 and core EPS $1.92, the basis the $1.83 consensus is set on. Finnhub's `stock/earnings` quarter says $0.14, a
// figure the release doesn't print, and The Read quoted it ("versus $0.14 last quarter"); the ORD calendar copy graded
// it a 92% miss. Monolithic Power's settled day pairs its non-GAAP $8.19 with Nasdaq's GAAP-style $6.80 consensus
// (a +20% "beat"); its own consensus was $7.9065. A settled figure now wins on the dollar sheet's history and The
// Read, as it already did on the calendar and the non-dollar sheets (0139).

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const DAYS = settledDaysFile as unknown as SettledDaysFile; // the setup's empty copy, filled here
const FIGS = figuresFile as unknown as Record<string, any[]>;

let nqSurprise: any[] = [];
let surprises: any[] = [];
let calRows: any[] = [];
const row = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: calRows.filter((r) => !sym || r.symbol === sym) }));
    }
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Edison International", country: "US", currency: "USD", estimateCurrency: "USD", ticker: "EIX" }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(surprises));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete DAYS.days["2026-10-29"]; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("data/settled-figures.json: the 0152 entries", () => {
  it("EIX Q3 2026 is the release's core $1.92 against $1.83; MPWR is its non-GAAP $8.19 against $7.9065", () => {
    expect(FIGS.EIX?.find((f) => f.date === "2026-10-29")).toMatchObject({ eps: 1.92, est: 1.83, currency: "USD", basis: "adjusted" });
    expect(FIGS.MPWR?.find((f) => f.date === "2026-10-29")).toMatchObject({ eps: 8.19, est: 7.9065, currency: "USD", basis: "adjusted" });
  });
});

describe("worker /api/ticker/EIX (0152)", () => {
  it("The Read and the history quote the release's $1.92, never the feed's $0.14", async () => {
    calRows = [{ symbol: "EIX", date: "2027-02-24", hour: "amc", quarter: 4, year: 2026, epsEstimate: 1.33, epsActual: null, revenueEstimate: 4.6e9, revenueActual: null }];
    surprises = [
      { period: "2026-09-30", quarter: 3, year: 2026, estimate: 1.83, actual: 0.14 },
      { period: "2026-06-30", quarter: 2, year: 2026, estimate: 1.2, actual: 1.29 },
    ];
    nqSurprise = [row("Sep 2026", "10/29/2026", 1.92, "1.83", "4.92"), row("Jun 2026", "7/30/2026", 1.29, "1.2", "7.5")];
    const r = await get("/api/ticker/EIX");
    expect(r.history[0]).toMatchObject({ date: "2026-10-29", epsE: 1.83, epsA: 1.92 });
    expect(r.history[0].surprisePct).toBeGreaterThan(0);
    const read = (r.read as string[]).join(" ");
    expect(read).toContain("versus $1.92 last quarter");
    expect(read).not.toContain("0.14");
    expect(r.next?.lastA).toBeUndefined();
  });

  it("a settled figure replaces both feeds' pairs in the history, even where they agree with each other", async () => {
    calRows = [{ symbol: "EIX", date: "2027-02-24", hour: "amc", quarter: 4, year: 2026, epsEstimate: 1.33, epsActual: null, revenueEstimate: 4.6e9, revenueActual: null }];
    surprises = [{ period: "2026-09-30", quarter: 3, year: 2026, estimate: 1.9, actual: 1.88 }];
    nqSurprise = [row("Sep 2026", "10/29/2026", 1.88, "1.9", "-1.05")];
    const r = await get("/api/ticker/EIX");
    expect(r.history[0]).toMatchObject({ epsE: 1.83, epsA: 1.92 });
  });
});

describe("worker /api/ticker/EIX: the paths that don't go through Nasdaq's table (0152 review)", () => {
  const next = { symbol: "EIX", date: "2027-02-24", hour: "amc", quarter: 4, year: 2026, epsEstimate: 1.33, epsActual: null, revenueEstimate: 4.6e9, revenueActual: null };
  it("Nasdaq down: the feed's four quarters carry the settled $1.92", async () => {
    calRows = [next];
    surprises = [{ period: "2026-09-30", quarter: 3, year: 2026, estimate: 1.83, actual: 0.14 }, { period: "2026-06-30", quarter: 2, year: 2026, estimate: 1.2, actual: 1.29 }];
    nqSurprise = [];
    const r = await get("/api/ticker/EIX");
    expect(r.history.some((h: any) => h.epsA === 0.14)).toBe(false);
    expect((r.read as string[]).join(" ")).not.toContain("0.14");
  });
  it("Nasdaq hasn't listed the report yet: the feed's dated row carries the settled $1.92", async () => {
    calRows = [{ symbol: "EIX", date: "2026-10-29", hour: "amc", quarter: 3, year: 2026, epsEstimate: 1.83, epsActual: 0.14, revenueEstimate: 5.4e9, revenueActual: 4.9e9 }, next];
    surprises = [];
    nqSurprise = [row("Jun 2026", "7/30/2026", 1.29, "1.2", "7.5")];
    const r = await get("/api/ticker/EIX");
    expect(r.history.some((h: any) => h.epsA === 0.14)).toBe(false);
    const read = (r.read as string[]).join(" ");
    expect(read).not.toContain("0.14");
    expect(read).toContain("$1.92");
  });
});

describe("worker /api/calendar on a settled day (0152)", () => {
  it("EIX's $0.14 and MPWR's $6.80 consensus never grade: the settled pairs stand on every read", async () => {
    DAYS.days["2026-10-29"] = [
      { s: "EIX", d: "2026-10-29", h: "amc", q: 3, y: 2026, eE: 1.83, eA: 0.14, rE: 5412866235, rA: 4886000000, t: 1, pr: "n", nA: 1.92 },
      { s: "MPWR", d: "2026-10-29", h: "amc", q: 3, y: 2026, eE: 6.8, eA: 8.19, rE: 1168060690, rA: 1202409000, t: 1, pr: "n", nA: 6.03 },
    ] as any;
    const r = await get("/api/calendar?from=2026-10-29&to=2026-10-29");
    const ev = (s: string) => r.events.find((e: any) => e.s === s);
    expect(ev("EIX")).toMatchObject({ eA: 1.92, eE: 1.83 });
    expect(ev("MPWR")).toMatchObject({ eA: 8.19, eE: 7.9065 });
  });
});
