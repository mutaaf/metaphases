import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import settledDaysFile from "../../data/settled-days.json" with { type: "json" };
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import type { SettledDaysFile } from "../../shared/settledDays";

// 0152 sweep: of the Oct 26–Nov 6 rows where the feed's actual and Nasdaq's split, two sheets quoted an EPS figure the
// company's own release never prints. Williams (8-K ex. 99.1, Nov 2) prints GAAP $0.56 and adjusted $0.54; the feed
// served $0.51, a −7.5% "miss" that The Read called "last quarter". Centrus (8-K ex. 99.1, Nov 4) prints GAAP diluted
// $1.41 and an adjusted loss of $0.46 a share; the feed served −$0.66, and the settled day paired Nasdaq's GAAP $1.41
// with the adjusted −$0.36 consensus. Both are settled on the consensus's (adjusted) basis.

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const DAYS = settledDaysFile as unknown as SettledDaysFile;
const FIGS = figuresFile as unknown as Record<string, any[]>;
const saved: Record<string, unknown> = {};

let profile: Record<string, string> = {};
let nqSurprise: any[] = [];
let surprises: any[] = [];
let calRows: any[] = [];
const row = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });

beforeEach(() => {
  waits = [];
  for (const d of ["2026-11-02", "2026-11-04"]) saved[d] = DAYS.days[d];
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
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ country: "US", currency: "USD", estimateCurrency: "USD", ...profile }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(surprises));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => {
  vi.useRealTimers(); vi.unstubAllGlobals();
  for (const [d, v] of Object.entries(saved)) { if (v === undefined) delete DAYS.days[d]; else DAYS.days[d] = v as any; }
});

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("data/settled-figures.json: the 0152 sweep entries", () => {
  it("WMB Q3 2026 is the release's adjusted $0.54 against $0.5516; LEU is its adjusted −$0.46 against −$0.36", () => {
    expect(FIGS.WMB?.find((f) => f.date === "2026-11-02")).toMatchObject({ eps: 0.54, est: 0.5516, currency: "USD", basis: "adjusted" });
    expect(FIGS.LEU?.find((f) => f.date === "2026-11-04")).toMatchObject({ eps: -0.46, est: -0.36, currency: "USD", basis: "adjusted", rev: 55500000 });
  });
});

describe("worker /api/calendar on the settled days (0152 sweep)", () => {
  it("WMB's $0.51 and LEU's GAAP $1.41 against an adjusted consensus never grade", async () => {
    DAYS.days["2026-11-02"] = [{ s: "WMB", d: "2026-11-02", h: "amc", q: 3, y: 2026, eE: 0.55, eA: 0.51, rE: 2922083772, rA: 3223000000, t: 1, pr: "n", nA: 0.54 }] as any;
    DAYS.days["2026-11-04"] = [{ s: "LEU", d: "2026-11-04", h: "amc", q: 3, y: 2026, eE: -0.36, eA: -0.66, rE: 55879613, rA: 55500000, t: 1, pr: "n", nA: 1.41 }] as any;
    const wmb = (await get("/api/calendar?from=2026-11-02&to=2026-11-02")).events.find((e: any) => e.s === "WMB");
    expect(wmb).toMatchObject({ eA: 0.54, eE: 0.5516 });
    expect(wmb.nA).toBeUndefined();
    expect(wmb.pr).toBeUndefined();
    // The release prints the feed's revenue ("Total revenues 3,223"), so the row keeps it (review).
    expect(wmb).toMatchObject({ rA: 3223000000, rE: 2922083772 });
    const leu = (await get("/api/calendar?from=2026-11-04&to=2026-11-04")).events.find((e: any) => e.s === "LEU");
    expect(leu).toMatchObject({ eA: -0.46, eE: -0.36 });
    expect(leu.nA).toBeUndefined();
    expect(leu.pr).toBeUndefined();
    expect(leu.rA).toBe(55500000);
  });
});

describe("worker /api/ticker (0152 sweep)", () => {
  it("WMB: The Read and the history quote the release's $0.54, never the feed's $0.51", async () => {
    profile = { name: "The Williams Companies, Inc.", ticker: "WMB" };
    calRows = [{ symbol: "WMB", date: "2027-02-08", hour: "amc", quarter: 4, year: 2026, epsEstimate: 0.61, epsActual: null, revenueEstimate: 3.1e9, revenueActual: null }];
    surprises = [
      { period: "2026-09-30", quarter: 3, year: 2026, estimate: 0.5516, actual: 0.51 },
      { period: "2026-06-30", quarter: 2, year: 2026, estimate: 0.5148, actual: 0.67 },
    ];
    nqSurprise = [row("Sep 2026", "11/02/2026", 0.54, "0.55", "-1.82"), row("Jun 2026", "8/03/2026", 0.67, "0.51", "31.37")];
    const r = await get("/api/ticker/WMB");
    expect(r.history[0]).toMatchObject({ date: "2026-11-02", epsE: 0.5516, epsA: 0.54 });
    const read = (r.read as string[]).join(" ");
    expect(read).toContain("versus $0.54 last quarter");
    expect(read).not.toContain("0.51");
  });

  it("LEU: The Read quotes the release's adjusted −$0.46, never −$0.66, and the history no longer pairs GAAP $1.41 with it", async () => {
    profile = { name: "Centrus Energy Corp.", ticker: "LEU" };
    calRows = [{ symbol: "LEU", date: "2027-02-08", hour: "amc", quarter: 4, year: 2026, epsEstimate: 1.47, epsActual: null, revenueEstimate: 1.5e8, revenueActual: null }];
    surprises = [
      { period: "2026-09-30", quarter: 3, year: 2026, estimate: -0.36, actual: -0.66 },
      { period: "2026-06-30", quarter: 2, year: 2026, estimate: 0.74, actual: 0.77 },
    ];
    nqSurprise = [row("Sep 2026", "11/04/2026", 1.41, "-0.36", "N/M"), row("Jun 2026", "8/05/2026", 0.77, "0.74", "4.05")];
    const r = await get("/api/ticker/LEU");
    expect(r.history[0]).toMatchObject({ date: "2026-11-04", epsE: -0.36, epsA: -0.46 });
    const read = (r.read as string[]).join(" ");
    expect(read).toContain("-$0.46 last quarter");
    expect(read).not.toContain("0.66");
    expect(read).not.toContain("1.41");
  });
});

describe("validateFigures: rev (0152 sweep review)", () => {
  it("refuses a revenue in millions, a zero or a string", async () => {
    const { validateFigures } = await import("../../shared/settledFigures");
    const base = { date: "2026-11-02", quarter: 3, year: 2026, eps: 0.54, est: 0.5516, currency: "USD", basis: "adjusted", filing: "0000107263-26-000035", source: "https://www.sec.gov/x.htm", checked: "2026-12-07" };
    expect(validateFigures({ WMB: [{ ...base, rev: 3223000000 }] }, "2026-12-07")).toEqual([]);
    for (const rev of [3223, 0, "3,223"]) expect(validateFigures({ WMB: [{ ...base, rev }] }, "2026-12-07")).toHaveLength(1);
  });
});
