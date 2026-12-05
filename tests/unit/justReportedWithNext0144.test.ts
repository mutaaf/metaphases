import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { justResult, tickerShareDesc } from "../../shared/reported";
import { tickerShareTitle } from "../../shared/pending";

// 0144: Salesforce reported after the close on Wed, Dec 2 (8-K ex. 99.1: non-GAAP $4.14; Nasdaq 12/2/2026 · 4.14 vs
// 3.47). The day after, Finnhub's `symbol=` already projected the next quarter ("around Feb 23"), so 0141's fallback
// (no feed row at all) never ran: `justReported` was null and the sheet, the Read and the unfurl led with February.
// CIBC (CAD) the same on Dec 3, where only the release's settled C$2.58 vs C$2.5943 may be shown, never Nasdaq's dollars.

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
let calRows: any[] = [];
let fhSurprises: any[] = [];
let profile: any = {};

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: calRows.filter((r) => !sym || r.symbol === sym) }));
    }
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
const row = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number) => ({ period, quarter, year, actual, estimate, surprisePercent: ((actual - estimate) / Math.abs(estimate)) * 100, symbol: "X" });
const future = (symbol: string, date: string, quarter: number, year: number, epsEstimate: number) => ({ symbol, date, hour: "", quarter, year, epsEstimate, epsActual: null, revenueEstimate: null, revenueActual: null });

describe("worker /api/ticker: a report out this week with the next quarter already projected (0144)", () => {
  beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-03T15:00:00Z"));
    profile = { name: "Salesforce Inc", currency: "USD", estimateCurrency: "USD", country: "US" };
    nqSurprise = [row("Oct 2026", "12/2/2026", 4.14, "3.47"), row("Jul 2026", "9/2/2026", 2.91, "2.78"), row("Apr 2026", "5/27/2026", 2.58, "2.55"), row("Jan 2026", "2/25/2026", 2.78, "2.61")];
    fhSurprises = [fh("2026-10-31", 3, 2027, 4.14, 3.4717), fh("2026-07-31", 2, 2027, 2.91, 2.78), fh("2026-04-30", 1, 2027, 2.58, 2.55), fh("2026-01-31", 4, 2026, 2.78, 2.61)];
    calRows = [future("CRM", "2027-02-23", 4, 2027, 3.6)];
  });

  it("leads with the report just out, matching its history row, before the projected next quarter", async () => {
    const r = await get("/api/ticker/CRM");
    expect(r.justReported).toMatchObject({ date: "2026-12-02", quarter: 3, epsA: 4.14 });
    expect(r.justReported.epsE).toBe(r.history[0].epsE);
    expect(r.next).toMatchObject({ date: "2027-02-23", projected: true });
    expect(r.read[0]).toMatch(/^Salesforce Inc reported Q3 (yesterday|on Wednesday, Dec 2)[^:]*: \$4\.14 a share against \$3\.4\d expected, a beat of 19%\./);
    // The projection follows as the *next* report, said to be unconfirmed.
    expect(r.read[1]).toMatch(/^Salesforce Inc's next report is expected around Tuesday, Feb 23, but we haven't found the company's announcement/);
    expect(justResult(r.justReported).text).toBe("Beat by 19%");
  });

  it("the unfurl names the result first, never the February projection", async () => {
    const r = await get("/api/ticker/CRM");
    expect(tickerShareTitle("CRM", "Salesforce Inc", r.next, r.justReported)).toMatch(/^CRM reported Q3: \$4\.14 a share/);
    const desc = tickerShareDesc("Salesforce Inc", r);
    expect(desc).toMatch(/^Salesforce Inc — Reported Q3 on Wed, Dec 2: \$4\.14 EPS/);
    expect(desc).not.toMatch(/expected around|Feb 23/);
  });

  it("after JUST_DAYS trading days the projection leads again", async () => {
    vi.setSystemTime(new Date("2026-12-10T15:00:00Z"));
    const r = await get("/api/ticker/CRM");
    expect(r.justReported ?? null).toBeNull();
    expect(r.read[0]).toMatch(/^Salesforce Inc's Q4 report is expected around Tuesday, Feb 23/);
  });

  it("a next row within weeks of the report is that report misdated (0123): one card, never a next report for it", async () => {
    calRows = [future("CRM", "2026-12-09", 3, 2027, 3.47)];
    const r = await get("/api/ticker/CRM");
    expect(r.justReported).toMatchObject({ date: "2026-12-02", quarter: 3, epsA: 4.14 });
    expect(r.next?.date).not.toBe("2026-12-09");
  });
});

describe("worker /api/ticker: a non-dollar filer's report out this week, next quarter projected (0144)", () => {
  beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-04T15:00:00Z"));
    // Nasdaq's history is in US dollars (US$1.84 vs 1.73): never the card's pair.
    nqSurprise = [row("Oct 2026", "12/3/2026", 1.84, "1.73"), row("Jul 2026", "8/28/2026", 1.86, "1.75"), row("Apr 2026", "5/29/2026", 1.70, "1.62"), row("Jan 2026", "2/26/2026", 1.75, "1.68")];
    fhSurprises = [fh("2026-10-31", 4, 2026, 2.624576, 2.5943), fh("2026-07-31", 3, 2026, 2.6, 2.4), fh("2026-04-30", 2, 2026, 2.3, 2.2), fh("2026-01-31", 1, 2026, 2.4, 2.3)];
  });

  it("with a settled figure: the release's C$2.58 against the settled C$2.5943, in CAD", async () => {
    profile = { name: "Canadian Imperial Bank of Commerce", currency: "CAD", estimateCurrency: "CAD", country: "CA" };
    calRows = [future("CM", "2027-02-24", 1, 2027, 2.7)];
    const r = await get("/api/ticker/CM");
    expect(r.justReported).toMatchObject({ date: "2026-12-03", quarter: 4, year: 2026, epsA: 2.58, epsE: 2.5943, currency: "CAD" });
    expect(r.read[0]).toMatch(/^Canadian Imperial Bank of Commerce reported Q4 (yesterday|on Thursday, Dec 3)/);
    expect(r.read[0]).not.toMatch(/US\$|1\.84|1\.73/);
    expect(r.read.join(" ")).not.toMatch(/a beat/);
  });

  it("without one: figures pending, never Nasdaq's dollar pair", async () => {
    profile = { name: "Maple Bank", currency: "CAD", estimateCurrency: "CAD", country: "CA" };
    calRows = [future("MAPL", "2027-02-24", 1, 2027, 2.7)];
    const r = await get("/api/ticker/MAPL");
    expect(r.justReported).toMatchObject({ date: "2026-12-03", epsA: null, currency: "CAD" });
    expect(justResult(r.justReported).text).toBe("Figures not in yet");
    expect(r.read[0]).toMatch(/^Maple Bank reported Q4 .*the per-share result isn't in our data yet\./);
    expect(tickerShareTitle("MAPL", "Maple Bank", r.next, r.justReported)).toBe("MAPL reported Q4 · Metaphases");
    // Review: the dollar pair isn't counted or shown beside "not in yet".
    expect(r.history[0]).toMatchObject({ date: "2026-12-03", epsA: null, epsE: null, surprisePct: null });
    expect(JSON.stringify(r.history[0])).not.toMatch(/1\.84|1\.73/);
    if (r.beatRate) expect(r.beatRate.total).toBe(3);
  });
});
