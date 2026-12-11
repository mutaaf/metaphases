import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { justResult, recordLine, recordShort, tickerShareDesc } from "../../shared/reported";
import { tickerShareTitle } from "../../shared/pending";

// 0157 bounce 1 (critic 2026-12-11): two day-after reports with none of 0157's first entry conditions.
// COST reported Thu Dec 10 after the close (the feed's row reads $4.93 against $5.0201). No company date, Nasdaq's history
// still ends Sep 24, and the feed's next is Q2 in March: the sheet led with "around Wednesday, March 3". ZZCO is that shape.
// CHWY reported Wed Dec 9 before the open (its real company date in data/date-overrides.json). Nasdaq lists Dec 9, but on
// another basis from the feed's estimate (the calendar's "Basis differs"), so 0141's card dropped it and the Read opened
// "next report date isn't known yet".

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
let nqSurprise: any[] = [];
let symbolRows: any[] = [];
let fhSurprises: any[] = [];
let profile: any = {};

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T15:00:00Z")); // 10 am ET, the day after
  cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    // `symbol=` lists future dates only.
    if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: symbolRows.filter((r) => r.date >= "2026-12-10") }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(fhSurprises));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify(profile));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const nq = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
const fh = (symbol: string, period: string, quarter: number, year: number, actual: number, estimate: number) => ({ period, quarter, year, actual, estimate, surprisePercent: ((actual - estimate) / Math.abs(estimate)) * 100, symbol });

const cosSetup = (sym: string) => {
  profile = { name: "Costco Wholesale Corporation", currency: "USD", estimateCurrency: "USD", country: "US" };
  nqSurprise = [nq("Aug 2026", "9/24/2026", 5.87, "5.80"), nq("May 2026", "5/28/2026", 4.28, "4.24"), nq("Feb 2026", "3/5/2026", 4.02, "4.10"), nq("Nov 2025", "12/11/2025", 4.5, "4.27")];
  fhSurprises = [fh(sym, "2026-08-31", 4, 2026, 5.87, 5.8), fh(sym, "2026-05-31", 3, 2026, 4.28, 4.24), fh(sym, "2026-02-28", 2, 2026, 4.02, 4.1), fh(sym, "2025-11-30", 1, 2026, 4.5, 4.27)];
  symbolRows = [
    { symbol: sym, date: "2026-12-10", hour: "amc", quarter: 1, year: 2027, epsEstimate: 5.0201, epsActual: 4.93, revenueEstimate: 7.5e10, revenueActual: 75.767e9 },
    { symbol: sym, date: "2027-03-03", hour: "", quarter: 2, year: 2027, epsEstimate: 4.6, epsActual: null, revenueEstimate: 7.0e10, revenueActual: null },
  ];
};

describe("0157 bounce 1: a feed-only report Nasdaq hasn't listed (COST-shaped, Dec 10 after the close)", () => {
  beforeEach(() => cosSetup("ZZCO"));

  it("leads with the report just out, never the March projection", async () => {
    const r = await get("/api/ticker/ZZCO");
    expect(r.justReported).toMatchObject({ date: "2026-12-10", session: "amc", quarter: 1, year: 2027, epsE: 5.0201, epsA: 4.93 });
    expect(r.read[0]).toMatch(/^Costco Wholesale Corporation reported Q1 (yesterday|on Thursday, Dec 10) after the close: \$4\.93 a share/);
    expect(r.read[1]).toMatch(/^Costco Wholesale Corporation's next report is expected around Wednesday, Mar 3/);
    expect(r.history[0]).toMatchObject({ date: "2026-12-10", epsA: 4.93 });
    expect(r.read.join(" ")).not.toMatch(/\$5\.87 last quarter/);
  });

  it("the unfurl names the report", async () => {
    const r = await get("/api/ticker/ZZCO");
    const title = tickerShareTitle("ZZCO", "Costco Wholesale Corporation", r.next, r.justReported);
    expect(title).toMatch(/^ZZCO reported Q1/);
    expect(title).not.toMatch(/expected around/);
    expect(tickerShareDesc("Costco Wholesale Corporation", r)).toMatch(/^Costco Wholesale Corporation — Reported Q1 on Thu, Dec 10: \$4\.93 EPS/);
  });

  it("once Nasdaq lists it, 0141/0144's path takes over (one card, same report)", async () => {
    nqSurprise = [nq("Nov 2026", "12/10/2026", 4.93, "5.02"), ...nqSurprise];
    const r = await get("/api/ticker/ZZCO");
    expect(r.justReported).toMatchObject({ date: "2026-12-10", epsA: 4.93 });
    expect(r.history.filter((h: any) => h.date === "2026-12-10")).toHaveLength(1);
  });

  it("review: a feed 'next' for the same quarter isn't overruled (no 'reported Q1' beside 'next Q1')", async () => {
    symbolRows[1] = { ...symbolRows[1], date: "2026-12-15", quarter: 1 };
    const r = await get("/api/ticker/ZZCO");
    expect(r.justReported ?? null).toBeNull();
  });

  it("review: never for an ADR (its cached pair can be per ordinary share, 0103)", async () => {
    cosSetup("BABA");
    profile = { name: "Alibaba Group Holding Limited", currency: "USD", estimateCurrency: "USD", country: "CN" };
    const r = await get("/api/ticker/BABA");
    expect(r.justReported ?? null).toBeNull();
  });

  it("a passed feed row with no figures is still not a report (0038's overdue path)", async () => {
    symbolRows[0] = { ...symbolRows[0], epsActual: null, revenueActual: null };
    const r = await get("/api/ticker/ZZCO");
    expect(r.justReported ?? null).toBeNull();
  });

  it("after JUST_DAYS trading days the projection leads again", async () => {
    vi.setSystemTime(new Date("2026-12-17T15:00:00Z"));
    const r = await get("/api/ticker/ZZCO");
    expect(r.justReported ?? null).toBeNull();
  });
});

describe("0157 bounce 1: a report Nasdaq lists on another basis (CHWY, Dec 9 before the open)", () => {
  beforeEach(() => {
    profile = { name: "Chewy, Inc.", currency: "USD", estimateCurrency: "USD", country: "US" };
    nqSurprise = [nq("Oct 2026", "12/9/2026", 0.39, "0.19"), nq("Jul 2026", "9/9/2026", 0.36, "0.33"), nq("Apr 2026", "6/10/2026", 0.35, "0.33"), nq("Jan 2026", "3/25/2026", 0.22, "0.2")];
    fhSurprises = [fh("CHWY", "2026-07-31", 2, 2027, 0.2, 0.18), fh("CHWY", "2026-04-30", 1, 2027, 0.18, 0.17), fh("CHWY", "2026-01-31", 4, 2026, 0.12, 0.11)];
    symbolRows = [];
  });

  it("carries justReported, ungraded, and the Read opens with the report", async () => {
    const r = await get("/api/ticker/CHWY");
    expect(r.history[0]).toMatchObject({ date: "2026-12-09", basis: "differs" });
    expect(r.justReported).toMatchObject({ date: "2026-12-09", session: "bmo", quarter: 3, year: 2027, ob: 1 });
    expect(justResult(r.justReported).tone).toBe("");
    expect(justResult(r.justReported).text).not.toMatch(/beat|miss/i);
    expect(r.read[0]).toMatch(/^Chewy, Inc\. reported Q3 /);
    expect(r.read.join(" ")).not.toMatch(/^Chewy, Inc\.'s next report date isn't known yet/);
    const title = tickerShareTitle("CHWY", "Chewy, Inc.", r.next, r.justReported);
    expect(title).toMatch(/^CHWY reported Q3: \$0\.39 a share/);
    expect(r.read.join(" ")).not.toMatch(/estimate it was measured against/);
  });
});
