import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { applySettledFigures, validateFigures } from "../../shared/settledFigures";
import { tickerShareDesc } from "../../shared/reported";
import { readEstimate, readEstimateOffBasis } from "../../shared/currency";

// 0194: Northern Trust reports Jan 21. Its sheet's history quoted the feed's $3.19 for Q3 2026 (Oct 21) against $2.9085,
// a 9.7% beat, and the Read said "versus $3.19 last quarter". The 8-K's ex. 99.1 prints "net income per diluted common
// share of $3.40" and no per-share figure excluding its notable items, so $3.19 is a vendor's own ex-notable figure.
// It's settled at the printed $3.40 (basis reported) with no bar: the $2.9085 bar is likely on the vendor's ex-notable
// basis, and against $3.40 it would overstate the beat (+16.9%). Both Nasdaq paths are tested (down: the feed's quarter
// label matches; up: the report day matches).

const FIGS = figuresFile as unknown as Record<string, any[]>;

describe("data/settled-figures.json: NTRS (0194)", () => {
  it("settles Oct 21 at the release's printed $3.40, its $2,302.1M revenue and no bar", () => {
    expect(FIGS.NTRS).toEqual([expect.objectContaining({ date: "2026-10-21", quarter: 3, year: 2026, eps: 3.4, est: null, rev: 2302100000, filing: "0000073124-26-000063", currency: "USD", basis: "reported" })]);
    expect(FIGS.NTRS[0].source).toMatch(/000007312426000063\/q32026earningsreleaseex991\.htm$/);
    expect(FIGS.NTRS[0].note).toMatch(/\$3\.19/);
    expect(validateFigures({ NTRS: FIGS.NTRS }, "2026-12-18")).toEqual([]);
  });

  it("the calendar row on Oct 21 shows $3.40 and the release's revenue, with no estimate, so no verdict", () => {
    const [row] = applySettledFigures([{ s: "NTRS", d: "2026-10-21", h: "bmo", q: 3, y: 2026, eE: 2.9085, eA: 3.19, rE: 2306683947, rA: 2302100000 } as any], { NTRS: FIGS.NTRS } as any, "2026-12-18");
    expect(row).toMatchObject({ eA: 3.4, eE: null, rA: 2302100000 });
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
// The feed's quarters as production served them on Dec 18 (/api/ticker/NTRS history: 3.19/2.9085, 2.97/2.7622, 2.71/2.37, 2.69/2.4134),
// with the feed's real surprisePercent (0193's live check: a fixture with null hides a kept surprise).
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number | null) => ({ period, quarter, year, actual, estimate, surprisePercent: estimate ? Math.round(((actual - estimate) / Math.abs(estimate)) * 1e6) / 1e4 : null, symbol: "NTRS" });
const FH: any[] = [fh("2026-09-30", 3, 2026, 3.19, 2.9085), fh("2026-06-30", 2, 2026, 2.97, 2.7622), fh("2026-03-31", 1, 2026, 2.71, 2.37), fh("2025-12-31", 4, 2025, 2.69, 2.4134)];
// Nasdaq's history shape, for the "Nasdaq up" path. It can't be read from the sandbox, so these mirror the feed's pairs
// on Northern Trust's report days (item 2.02 8-Ks); the test is that the settled figure wins whatever Nasdaq says.
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
const NQ = [nqh("Sep 2026", "10/21/2026", 3.19, "2.91", "9.62"), nqh("Jun 2026", "7/22/2026", 2.97, "2.76", "7.61"), nqh("Mar 2026", "4/21/2026", 2.71, "2.37", "14.35"), nqh("Dec 2025", "1/22/2026", 2.69, "2.41", "11.62")];
let nasdaqUp = false;
let saved: any[] | undefined;

beforeEach(() => {
  waits = [];
  nasdaqUp = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-18T16:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  saved = FIGS.NTRS;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return nasdaqUp ? new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } })) : new Response("busy", { status: 503 });
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "NTRS", date: "2027-01-21", hour: "bmo", quarter: 4, year: 2026, epsEstimate: 3.1339, epsActual: null, revenueEstimate: 2337188046, revenueActual: null },
      ] }));
      // The range call: the feed's Oct 21 row as the recorded October fixture has it ($3.19 against $2.9085).
      const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
      if (from <= "2026-10-21" && "2026-10-21" <= to) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "NTRS", date: "2026-10-21", hour: "bmo", quarter: 3, year: 2026, epsEstimate: 2.9085, epsActual: 3.19, revenueEstimate: 2306683947, revenueActual: 2302100000 },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Northern Trust Corporation", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (saved) FIGS.NTRS = saved; else delete FIGS.NTRS; });

const json = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const newest = (r: any) => (r.history as any[])[0];

describe("0194 through the worker: Northern Trust's history never quotes $3.19", () => {
  it("without the entry, the feed's unprinted $3.19 is last quarter, graded a beat (the bug)", async () => {
    delete FIGS.NTRS;
    const r = await json("/api/ticker/NTRS");
    expect(newest(r)).toMatchObject({ epsA: 3.19, epsE: 2.9085 });
    expect((r.read as string[]).join(" ")).toMatch(/\$3\.19 last quarter/);
  });

  for (const up of [false, true]) {
    it(`with Oct 21 settled (Nasdaq ${up ? "up" : "down"}), it reads $3.40 with no bar, out of the beat record`, async () => {
      nasdaqUp = up;
      const r = await json("/api/ticker/NTRS");
      const q3 = newest(r);
      expect(q3).toMatchObject({ epsA: 3.4, epsE: null });
      expect(q3.surprisePct ?? null).toBeNull();
      if (up) expect(q3.date).toBe("2026-10-21");
      const read = (r.read as string[]).join(" ");
      expect(read).toMatch(/\$3\.13 a share for the next report/);
      // Review: $3.40 is GAAP with one-time gains in it; the feed's $3.13 bar leaves them out, so never "versus $3.40".
      expect(read).toMatch(/Last quarter's \$3\.40 is the figure Northern Trust Corporation's release prints/);
      expect(read).not.toMatch(/versus \$3\.40/);
      expect(JSON.stringify(r)).not.toMatch(/3\.19\b|2\.9085|9\.6785/);
      // The other three quarters keep their pairs (out of scope; listed in the entry's note); the record counts only them.
      expect(r.beatRate).toMatchObject({ total: 3 });
      expect(tickerShareDesc(r.profile?.name ?? "Northern Trust Corporation", r)).not.toMatch(/3\.19/);
    });
  }
});

describe("0194: the calendar route, not just applySettledFigures", () => {
  it("/api/calendar's Oct 21 row through the worker reads $3.40 with no bar, never $3.19", async () => {
    const r = await json("/api/calendar?from=2026-10-21&to=2026-10-21");
    const e = (r.events as any[]).find((x) => x.s === "NTRS" && x.d === "2026-10-21");
    expect(e).toMatchObject({ eA: 3.4, eE: null, rA: 2302100000 });
    expect(JSON.stringify(e)).not.toMatch(/3\.19\b|2\.9085/);
  });
});

describe("0194 review: readEstimateOffBasis", () => {
  it("states the next bar and last quarter's printed figure without comparing them", () => {
    expect(readEstimateOffBasis("Northern Trust", 3.1339, 3.4)).toBe("Wall Street expects $3.13 a share for the next report. Last quarter's $3.40 is the figure Northern Trust's release prints, which may not be on the same basis as that estimate (one-off items can be in one and not the other), so we don't compare the two.");
    expect(readEstimateOffBasis("Northern Trust", 3.1339, null)).toBe("Wall Street expects $3.13 a share for the next report.");
    expect(readEstimateOffBasis("Northern Trust", null, 3.4)).toBeNull();
  });
  it("an adjusted settled entry (FITB) still compares like for like", () => {
    expect(readEstimate("Fifth Third", 1.2412, "USD", 1.13)).toMatch(/versus \$1\.13 last quarter/);
  });
});
