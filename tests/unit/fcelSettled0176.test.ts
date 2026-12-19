import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { applySettledFigures, validateFigures } from "../../shared/settledFigures";
import { tickerShareDesc } from "../../shared/reported";
import { sameCents } from "../../shared/reported";

// 0176: FuelCell reports Dec 17. 0175 settled its Sep 2 row; the next one down, Jun 8 (Q2 FY26), still quoted Nasdaq's
// -$0.66, a figure the 8-K never prints (adjusted net loss per share -$0.53, GAAP -$1.45), and graded it a 26% miss of
// the feed's -0.5253. The ticket approves -0.5253 as the bar: it is the feed's pre-report consensus, on the adjusted
// basis the feed's own -0.53 actual for that quarter is on.

const FIGS = figuresFile as unknown as Record<string, any[]>;
const jun = () => FIGS.FCEL.find((f) => f.date === "2026-06-08");

describe("data/settled-figures.json: FCEL Jun 8 (0176)", () => {
  it("settles Jun 8 at the 8-K's adjusted -$0.53 against the feed's -0.5253, with the release's revenue", () => {
    expect(jun()).toMatchObject({ quarter: 2, year: 2026, eps: -0.53, est: -0.5253, basis: "adjusted", rev: 35589000, filing: "0001104659-26-071181", currency: "USD" });
    expect(jun().source).toMatch(/000110465926071181\/fcel-20260608xex99d1\.htm$/);
    expect(jun().note).toMatch(/\(0\.53\)/);
    expect(jun().note).toMatch(/\(1\.45\)/);
    // The entries known on Dec 14 (0201 added the Dec 17 report, validated in feedActual0201.test.ts).
    expect(validateFigures({ FCEL: FIGS.FCEL.filter((f) => f.date <= "2026-12-14") }, "2026-12-14")).toEqual([]);
  });

  it("leaves 0175's Sep 2 entry as it was (-$0.64, no bar)", () => {
    expect(FIGS.FCEL.find((f) => f.date === "2026-09-02")).toMatchObject({ eps: -0.64, est: null });
  });

  it("-$0.53 against -0.5253 prints as the same cents, so it reads in line (0165), not a 26% miss", () => {
    expect(sameCents(-0.53, -0.5253)).toBe(true);
  });

  it("a calendar row on Jun 8 shows -$0.53 against -0.5253", () => {
    const [row] = applySettledFigures([{ s: "FCEL", d: "2026-06-08", h: "bmo", eA: -0.66, eE: -0.53, pr: "n" } as any], { FCEL: FIGS.FCEL } as any, "2026-12-14");
    expect(row).toMatchObject({ eA: -0.53, eE: -0.5253, rA: 35589000 });
    expect(row.pr).toBeUndefined();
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
// Nasdaq's report history for FCEL as production served it on Dec 14 (api.nasdaq.com earnings-surprise).
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
const NQ = [nqh("Jul 2026", "9/2/2026", -0.67, "-0.35", "-91.43"), nqh("Apr 2026", "6/8/2026", -0.66, "-0.53", "-24.53"), nqh("Jan 2026", "3/9/2026", -0.52, "-0.68", "23.53"), nqh("Oct 2025", "12/18/2025", -0.83, "-0.97", "14.43")];
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number | null) => ({ period, quarter, year, actual, estimate, surprisePercent: null, symbol: "FCEL" });
// The feed's quarters as production paired them on Dec 14: Jun 8 is the vendor's -0.66 against the feed's -0.5253.
const FH: any[] = [fh("2026-07-31", 3, 2026, -0.64, null), fh("2026-04-30", 2, 2026, -0.66, -0.5253), fh("2026-01-31", 1, 2026, -0.52, null), fh("2025-10-31", 4, 2025, -0.83, null)];
let saved: any[] | undefined;

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T16:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  saved = FIGS.FCEL;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "FCEL", date: "2026-12-17", hour: "bmo", quarter: 4, year: 2026, epsEstimate: -0.3999, epsActual: null, revenueEstimate: 45000000, revenueActual: null },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Fuelcell Energy Inc", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); FIGS.FCEL = saved!; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const json = async (path: string) => (await get(path)).json() as Promise<any>;
const row = (r: any, date: string) => (r.history as any[]).find((x) => x.date === date);

describe("0176 through the worker: FuelCell's Jun 8 row quotes the -$0.53 its release prints", () => {
  it("without the Jun 8 entry, Nasdaq's unprinted -$0.66 is graded a ~25% miss (the bug)", async () => {
    FIGS.FCEL = saved!.filter((f) => f.date !== "2026-06-08");
    const r = await json("/api/ticker/FCEL");
    // Production paired -0.66 with the feed's -0.5253 (-25.6%). In this fixture the worker grades it against Nasdaq's own
    // -0.53 consensus (-24.5%), the same unprinted figure as a quarter-sized miss.
    expect(row(r, "2026-06-08")).toMatchObject({ epsA: -0.66 });
    expect(row(r, "2026-06-08").surprisePct).toBeLessThan(-20);
  });

  it("with Jun 8 settled, it reads -$0.53 against -0.5253 (under 1%), and -$0.66 is on no surface", async () => {
    const r = await json("/api/ticker/FCEL");
    const j = row(r, "2026-06-08");
    expect(j).toMatchObject({ epsA: -0.53, epsE: -0.5253 });
    if (j.surprisePct != null) expect(Math.abs(j.surprisePct)).toBeLessThan(1);
    // Sep 2 (0175) is unchanged.
    const sep = row(r, "2026-09-02");
    expect(sep).toMatchObject({ epsA: -0.64, epsE: null });
    expect(sep.surprisePct ?? null).toBeNull();
    // The record counts the three rows with a surprise: Jun 8 is in line (same cents), Mar 9 and Dec 18 are beats.
    expect(r.beatRate).toMatchObject({ beats: 2, total: 3, inLine: 1 });
    expect(JSON.stringify(r)).not.toMatch(/-0\.66\b/);
    const read = (r.read as string[]).join(" ");
    expect(read).not.toMatch(/0\.66/);
    expect(read).not.toMatch(/two sources report different figures/);
    expect(read).toMatch(/beaten the estimate in 2 of its last 3 reports, and come in line with it in 1/);
    const desc = tickerShareDesc(r.profile?.name ?? "Fuelcell Energy Inc", r);
    expect(desc).not.toMatch(/0\.66/);
    // The share text counts Jun 8 as in line, the way the history row reads it.
    expect(desc).toContain("Beat 2 of its last 3, 1 in line");
    const svg = await (await get("/og/t/FCEL.svg")).text();
    expect(svg).toMatch(/<svg/);
    expect(svg).not.toMatch(/0\.66/);
    expect(svg).toContain("BEATS · 1 IN LINE");
    expect(svg).toContain("2 of 3");
  });
});
