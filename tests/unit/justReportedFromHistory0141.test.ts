import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { justResult, tickerShareDesc } from "../../shared/reported";
import { tickerShareTitle } from "../../shared/pending";

// 0141: PVH reported its Oct 2026 quarter before the open on Thu, Dec 3 (8-K, Nasdaq 12/3/2026 · 2.87). The day
// after, Finnhub's `symbol=` (future dates only) had no row at all, so the sheet had `next: null` and
// `justReported: null`: no report card, a Read that never named the report, and an unfurl "PVH Corp.. Beat 4 …".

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
let profileName = "PVH Corp.";
let fhDown = false;

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (fhDown) return new Response("{}", { status: 429 });
      const sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: calRows.filter((r) => !sym || r.symbol === sym) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(fhSurprises));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: profileName, currency: "USD", estimateCurrency: "USD", country: "US" }));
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
const pvhNq = () => [row("Oct 2026", "12/3/2026", 2.87, "2.60"), row("Jul 2026", "8/27/2026", 2.94, "2.60"), row("Apr 2026", "6/4/2026", 2.30, "2.20"), row("Jan 2026", "3/31/2026", 3.27, "3.05")];
const pvhFh = () => [fh("2026-10-31", 3, 2027, 2.87, 2.6763), fh("2026-07-31", 2, 2027, 2.94, 2.6), fh("2026-04-30", 1, 2027, 2.3, 2.2), fh("2026-01-31", 4, 2026, 3.27, 3.05)];

describe("worker /api/ticker: a report out this week with no next row on the feed (0141)", () => {
  beforeEach(() => { calRows = []; nqSurprise = pvhNq(); fhSurprises = pvhFh(); profileName = "PVH Corp."; fhDown = false; });

  it("leads with the newest report from the history, as a just-reported card", async () => {
    const r = await get("/api/ticker/PVH");
    expect(r.justReported).toMatchObject({ date: "2026-12-03", session: "bmo", quarter: 3, epsA: 2.87 });
    // One report, one pair: the card quotes exactly what the history row beside it judges.
    expect(r.justReported.epsE).toBe(r.history[0].epsE);
    expect(r.read[0]).toMatch(/^PVH Corp\. reported Q3 (yesterday|on Thu(rsday)?, Dec 3) before the opening bell: \$2\.87 a share/);
  });

  it("says plainly that the next date isn't known, and never talks about the next report as if it were dated", async () => {
    const r = await get("/api/ticker/PVH");
    expect(r.next).toBeNull();
    expect(r.read.some((l: string) => /next report date isn't known yet/.test(l))).toBe(true);
    // A report that's out: no "going into the report" swing line.
    expect(r.read.join(" ")).not.toMatch(/swing to be ready for/);
  });

  it("the unfurl names the report, with no doubled period after a name ending in '.'", async () => {
    const r = await get("/api/ticker/PVH");
    expect(tickerShareTitle("PVH", "PVH Corp.", r.next, r.justReported)).toMatch(/^PVH reported Q3: \$2\.87 a share/);
    const desc = tickerShareDesc("PVH Corp.", r);
    expect(desc).toMatch(/^PVH Corp\. — Reported Q3 on Thu, Dec 3: \$2\.87 EPS/);
    expect(desc).not.toMatch(/\.\./);
  });

  it("a report older than a few trading days isn't 'just reported'", async () => {
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
    const r = await get("/api/ticker/PVH");
    expect(r.justReported ?? null).toBeNull();
    expect(r.read.some((l: string) => /next report date isn't known yet/.test(l))).toBe(true);
  });

  it("a feed with a future row keeps its projection (the other 14 companies are untouched)", async () => {
    calRows = [{ symbol: "PVH", date: "2027-03-31", hour: "", quarter: 4, year: 2027, epsEstimate: 3.1, epsActual: null, revenueEstimate: null, revenueActual: null }];
    const r = await get("/api/ticker/PVH");
    expect(r.next?.date).toBe("2027-03-31");
    expect(r.read.some((l: string) => /isn't known yet/.test(l))).toBe(false);
  });
});

describe("tickerShareDesc: a name that ends in '.' (0141)", () => {
  const base = { next: null, justReported: undefined, beatRate: { beats: 4, total: 4 }, expectedMove: 5.2, setup: { grade: null } as any, compass: { grade: null } as any };
  it("never writes '..'", () => {
    expect(tickerShareDesc("PVH Corp.", base as any)).toMatch(/^PVH Corp\. Beat 4 of its last 4/);
    expect(tickerShareDesc("Apple Inc", base as any)).toMatch(/^Apple Inc\. Beat 4/);
  });
});

describe("0141 review: the latest report's session, verdict and the 'isn't known' line", () => {
  beforeEach(() => { calRows = []; fhDown = false; profileName = "Gap Inc."; });

  it("with no company date, the session isn't inferred: the card states no time (never the habit as fact)", async () => {
    nqSurprise = pvhNq(); fhSurprises = pvhFh();
    const r = await get("/api/ticker/GAP");
    expect(r.justReported).toMatchObject({ date: "2026-12-03", quarter: 3, session: "" });
    expect(r.read[0]).toMatch(/^Gap Inc\. reported Q3 (yesterday|on Thursday, Dec 3): \$2\.87 a share/);
  });

  it("a turnaround on Nasdaq's own pair reads as the history row judges it, never 'different basis' above a counted beat", async () => {
    nqSurprise = [row("Oct 2026", "12/3/2026", 0.09, "-0.15"), row("Jul 2026", "8/27/2026", 0.5, "0.4"), row("Apr 2026", "6/4/2026", 0.3, "0.2"), row("Jan 2026", "3/31/2026", 1.2, "1.1")];
    fhSurprises = [{ period: "2026-10-31", quarter: 3, year: 2027, actual: null, estimate: null, surprisePercent: null }];
    const r = await get("/api/ticker/GAP");
    expect(r.history[0].basis).toBeUndefined();
    expect(r.beatRate?.beats).toBe(r.beatRate?.total);
    expect(r.justReported).toMatchObject({ epsA: 0.09, epsE: -0.15, same: "nasdaq" });
    expect(r.read[0]).not.toMatch(/same basis/);
    expect(r.read[0]).toMatch(/above the estimate|beat/);
    expect(justResult(r.justReported).text).not.toBe("Different basis");
  });

  it("never says the feed lists no next date when the feed didn't answer", async () => {
    nqSurprise = pvhNq(); fhSurprises = pvhFh(); fhDown = true;
    const r = await get("/api/ticker/GAP");
    expect(r.read.some((l: string) => /isn't known yet/.test(l))).toBe(false);
  });
});
