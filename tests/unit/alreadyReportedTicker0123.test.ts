import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";

// 0123: Zscaler reported its Oct 2026 quarter (fiscal Q1 2027) on Nov 23 with the CrowdStrike deal; Nasdaq's
// earnings-surprise dates it 11/23/2026, while Finnhub still projected Q1 2027 on Dec 2. The sheet showed
// "Around Wednesday, December 2 · in 3 days" beside the Nov 23 report in its own history.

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

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-29T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: calRows.filter((r) => !sym || r.symbol === sym) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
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
const cal = (symbol: string, date: string, hour: string, quarter: number, year: number, epsEstimate: number, epsActual: number | null) =>
  ({ symbol, date, hour, quarter, year, epsEstimate, epsActual, revenueEstimate: null, revenueActual: null });
const zsNq = () => [row("Oct 2026", "11/23/2026", -0.03, "0.12"), row("Jul 2026", "9/3/2026", 0.14, "0.06"), row("Apr 2026", "5/26/2026", -0.03, "0.01"), row("Jan 2026", "2/26/2026", 0.08, "0.05")];

describe("worker /api/ticker: no next report for a quarter that's already out (0123)", () => {
  // DDOG has no company date, so this is the rule on its own (ZS's committed override would also move the row).
  it("a feed projection 9 days after Nasdaq's newest report yields no next (the ZS vector on an un-dated symbol)", async () => {
    calRows = [cal("DDOG", "2026-12-02", "", 1, 2027, 1.1944, null)];
    nqSurprise = zsNq();
    const r = await get("/api/ticker/DDOG");
    expect(r.next == null || r.next.date >= "2027-02-01").toBe(true);
    expect(r.history[0].basis).toBe("differs");
  });

  it("on Dec 2 itself the dropped projection doesn't come back as a report-day row", async () => {
    vi.setSystemTime(new Date("2026-12-02T15:00:00Z"));
    calRows = [cal("DDOG", "2026-12-02", "", 1, 2027, 1.1944, null)];
    nqSurprise = zsNq();
    const r = await get("/api/ticker/DDOG");
    expect(r.next == null || r.next.date >= "2027-02-01").toBe(true);
    expect(r.reported ?? null).toBeNull();
  });

  it("the following quarter's projection is still the next report", async () => {
    calRows = [cal("DDOG", "2026-12-02", "", 1, 2027, 1.1944, null), cal("DDOG", "2027-03-03", "", 2, 2027, 0.2, null)];
    nqSurprise = zsNq();
    const r = await get("/api/ticker/DDOG");
    expect(r.next?.date).toBe("2027-03-03");
  });

  it("ZS: no next before February, and the share title never says 'around Wed, Dec 2'", async () => {
    calRows = [cal("ZS", "2026-12-02", "", 1, 2027, 1.1944, null)];
    nqSurprise = zsNq();
    const r = await get("/api/ticker/ZS");
    // Review: dropping the phantom must not lose 0096's guard: Nasdaq's GAAP-style pairs beside the feed's $1.19
    // adjusted estimate still read "basis differs", never a 0.12 → −0.03 miss.
    expect(r.history.filter((h: any) => h.date >= "2026-09-01").map((h: any) => h.basis)).toEqual(["differs", "differs"]);
    expect(r.history[0]).toMatchObject({ date: "2026-11-23", session: "bmo" });
    expect(r.next == null || r.next.date >= "2027-02-01").toBe(true);
    const html = await (await worker.fetch(new Request("https://mutaafaziz.com/metaphases/t/ZS"), { ...env, ASSETS: { fetch: async () => new Response("<html><head><title>x</title></head><body></body></html>", { headers: { "content-type": "text/html" } }) } }, ctx)).text();
    await Promise.all(waits); waits = [];
    expect(html).not.toMatch(/Dec 2/);
  });
});
