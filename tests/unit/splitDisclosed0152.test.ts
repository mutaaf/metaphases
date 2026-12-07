import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { readEstimate } from "../../shared/currency";

// 0152 (a): Alphabet's Q3 2026. Finnhub's `stock/earnings` pairs $2.67 (the release's $2.12 GAAP diluted plus the $0.55
// equity-securities loss it names, the consensus basis) against $3.1081; Nasdaq's table pairs the release's GAAP $2.12
// against $2.94. 0147 lets Finnhub's whole pair stand in for Nasdaq's miss, so the history row and The Read both said
// $2.67, and nothing on the sheet said a second source prints $2.12 for that quarter. The Read names it now.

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
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Alphabet Inc", country: "US", currency: "USD", estimateCurrency: "USD", ticker: "GOOGL" }));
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

const next = { symbol: "GOOGL", date: "2027-02-03", hour: "amc", quarter: 4, year: 2026, epsEstimate: 3.23, epsActual: null, revenueEstimate: 1.35e11, revenueActual: null };

describe("worker /api/ticker/GOOGL: an unsettled split that 0147 resolves to the feed's pair (0152 a)", () => {
  it("The Read quotes the feed's $2.67 on the estimate's basis and names Nasdaq's $2.12 for the same quarter", async () => {
    calRows = [next];
    surprises = [
      { period: "2026-09-30", quarter: 3, year: 2026, estimate: 3.1081, actual: 2.67 },
      { period: "2026-06-30", quarter: 2, year: 2026, estimate: 2.88, actual: 2.95 },
    ];
    nqSurprise = [row("Sep 2026", "10/28/2026", 2.12, "2.94", "-27.89"), row("Jun 2026", "7/23/2026", 2.95, "2.88", "2.43")];
    const r = await get("/api/ticker/GOOGL");
    // 0147 unchanged: the feed's whole pair is the history row.
    expect(r.history[0]).toMatchObject({ date: "2026-10-28", epsE: 3.1081, epsA: 2.67 });
    const read = (r.read as string[]).join(" ");
    expect(read).toContain("versus $2.67 last quarter on the same basis as that estimate");
    expect(read).toContain("Nasdaq's figure for that quarter is $2.12");
    expect(read).toContain("the two sources report different figures");
    // The history shows the feed's pair, so The Read never says Nasdaq's figure is the one "in the report history".
    expect(read).not.toContain("in the report history, is $2.12");
  });

  it("no split (the feeds agree on the actual): The Read stays one figure", async () => {
    calRows = [next];
    surprises = [{ period: "2026-09-30", quarter: 3, year: 2026, estimate: 2.94, actual: 2.12 }];
    nqSurprise = [row("Sep 2026", "10/28/2026", 2.12, "2.94", "-27.89")];
    const r = await get("/api/ticker/GOOGL");
    const read = (r.read as string[]).join(" ");
    expect(read).toContain("versus $2.12 last quarter.");
    expect(read).not.toContain("two sources");
  });
});

describe("worker /api/ticker/EIX: a split on a settled report (0152 a review)", () => {
  it("the settled pair wins and The Read names no second figure", async () => {
    calRows = [{ symbol: "EIX", date: "2027-02-24", hour: "amc", quarter: 4, year: 2026, epsEstimate: 1.33, epsActual: null, revenueEstimate: 4.6e9, revenueActual: null }];
    // Nasdaq's miss ($1.70 vs $1.83) splits from the feed's $1.95, so 0147 would swap in the feed's pair; the file settles $1.92.
    surprises = [{ period: "2026-09-30", quarter: 3, year: 2026, estimate: 1.83, actual: 1.95 }];
    nqSurprise = [row("Sep 2026", "10/29/2026", 1.7, "1.83", "-7.1")];
    const r = await get("/api/ticker/EIX");
    expect(r.history[0]).toMatchObject({ epsE: 1.83, epsA: 1.92 });
    const read = (r.read as string[]).join(" ");
    expect(read).toContain("versus $1.92 last quarter");
    expect(read).not.toContain("Nasdaq's figure");
    expect(read).not.toContain("1.70");
  });
});

describe("readEstimate: the second source's figure isn't the history's (0152 a)", () => {
  it("names Nasdaq's figure without pointing at the report history", () => {
    expect(readEstimate("Alphabet", 3.23, "USD", 2.67, 2.67, 2.12)).toBe(
      "Wall Street expects $3.23 a share, versus $2.67 last quarter on the same basis as that estimate. Nasdaq's figure for that quarter is $2.12: the two sources report different figures."
      + " The two quarters aren't like for like (one-off items or a seasonal swing can move a single quarter), so don't read the gap as a trend.",
    );
  });
  it("0136's wording is unchanged when the history row is Nasdaq's", () => {
    expect(readEstimate("Flex", 1.27, "USD", 1.18, 1.09)).toContain("Nasdaq's figure for that quarter, in the report history, is $1.09");
  });
});
