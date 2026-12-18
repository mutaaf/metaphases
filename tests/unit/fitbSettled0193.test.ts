import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { applySettledFigures, validateFigures } from "../../shared/settledFigures";
import { tickerShareDesc } from "../../shared/reported";

// 0193: Fifth Third reports Jan 19. Its sheet's history quoted the feed's $0.95 for Q3 2026 (Oct 19) against $0.9637, a
// 1.4% miss, and the Read said "versus $0.95 last quarter". The 8-K's ex. 99.1 prints "Reported EPS of $0.90; adjusted EPS
// of $1.13". $0.95 is neither. It's settled at adjusted $1.13 with no bar (no feed-basis snapshot that old; against $1.13
// the $0.9637 bar would flip the miss into a 17% beat), so the row shows $1.13 with no surprise and leaves the beat record.
// On Dec 18 Nasdaq's earnings-surprise answered 503, so production served the feed's quarters only ("Q3"); both paths are
// tested: Nasdaq down (the feed's quarter label matches) and Nasdaq up (the report day matches).

const FIGS = figuresFile as unknown as Record<string, any[]>;

describe("data/settled-figures.json: FITB (0193)", () => {
  it("settles Oct 19 at the release's adjusted $1.13, its $3,284M revenue and no bar", () => {
    expect(FIGS.FITB).toEqual([expect.objectContaining({ date: "2026-10-19", quarter: 3, year: 2026, eps: 1.13, est: null, rev: 3284000000, filing: "0000035527-26-000229", currency: "USD", basis: "adjusted" })]);
    expect(FIGS.FITB[0].source).toMatch(/000003552726000229\/q32026earningsrelease\.htm$/);
    expect(FIGS.FITB[0].note).toMatch(/\$0\.90/);
    expect(validateFigures({ FITB: FIGS.FITB }, "2026-12-18")).toEqual([]);
  });

  it("the calendar row on Oct 19 shows $1.13 and the release's revenue, with no estimate, so no verdict", () => {
    const [row] = applySettledFigures([{ s: "FITB", d: "2026-10-19", h: "bmo", q: 3, y: 2026, eE: 0.9637, eA: 0.95, rE: 3405784763, rA: 3284000000 } as any], { FITB: FIGS.FITB } as any, "2026-12-18");
    expect(row).toMatchObject({ eA: 1.13, eE: null, rA: 3284000000 });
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
// The feed's quarters as production served them on Dec 18 (/api/ticker/FITB history: 0.95/0.9637, 0.85/0.966, 0.84/0.6218, 1.10/1.0143).
// surprisePercent as the feed serves it (production's Q3 row kept -1.4216 beside the settled $1.13 until the fix/ follow-up).
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number | null) => ({ period, quarter, year, actual, estimate, surprisePercent: estimate ? Math.round(((actual - estimate) / Math.abs(estimate)) * 1e6) / 1e4 : null, symbol: "FITB" });
const FH: any[] = [fh("2026-09-30", 3, 2026, 0.95, 0.9637), fh("2026-06-30", 2, 2026, 0.85, 0.966), fh("2026-03-31", 1, 2026, 0.84, 0.6218), fh("2025-12-31", 4, 2025, 1.1, 1.0143)];
// Nasdaq's history shape, for the "Nasdaq up" path. It couldn't be read on Dec 18 (503), so these mirror the feed's pairs
// on Fifth Third's report days (settled-sessions.json); the test is that the settled figure wins whatever Nasdaq says.
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
const NQ = [nqh("Sep 2026", "10/19/2026", 0.95, "0.96", "-1.04"), nqh("Jun 2026", "7/17/2026", 0.85, "0.97", "-12.37"), nqh("Mar 2026", "4/17/2026", 0.84, "0.62", "35.48"), nqh("Dec 2025", "1/20/2026", 1.1, "1.01", "8.91")];
let nasdaqUp = false;
let saved: any[] | undefined;

beforeEach(() => {
  waits = [];
  nasdaqUp = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-18T16:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  saved = FIGS.FITB;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return nasdaqUp ? new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } })) : new Response("busy", { status: 503 });
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "FITB", date: "2027-01-19", hour: "bmo", quarter: 4, year: 2026, epsEstimate: 1.2412, epsActual: null, revenueEstimate: 3490843155, revenueActual: null },
      ] }));
      // The range call: the feed's Oct 19 row as tests/fixtures/calendar-2026-10.json recorded it ($0.95 against $0.9637).
      const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
      if (from <= "2026-10-19" && "2026-10-19" <= to) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "FITB", date: "2026-10-19", hour: "bmo", quarter: 3, year: 2026, epsEstimate: 0.9637, epsActual: 0.95, revenueEstimate: 3405784763, revenueActual: 3284000000 },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Fifth Third Bancorp", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (saved) FIGS.FITB = saved; else delete FIGS.FITB; });

const json = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const newest = (r: any) => (r.history as any[])[0];

describe("0193 through the worker: Fifth Third's history never quotes $0.95", () => {
  it("without the entry, the feed's unprinted $0.95 is last quarter, graded a miss (the bug)", async () => {
    delete FIGS.FITB;
    const r = await json("/api/ticker/FITB");
    expect(newest(r)).toMatchObject({ epsA: 0.95, epsE: 0.9637 });
    expect((r.read as string[]).join(" ")).toMatch(/\$0\.95 last quarter/);
  });

  for (const up of [false, true]) {
    it(`with Oct 19 settled (Nasdaq ${up ? "up" : "down"}), it reads $1.13 with no bar, out of the beat record`, async () => {
      nasdaqUp = up;
      const r = await json("/api/ticker/FITB");
      const q3 = newest(r);
      expect(q3).toMatchObject({ epsA: 1.13, epsE: null });
      expect(q3.surprisePct ?? null).toBeNull();
      if (up) expect(q3.date).toBe("2026-10-19");
      const read = (r.read as string[]).join(" ");
      expect(read).toMatch(/\$1\.24 a share/);
      expect(read).toMatch(/\$1\.13 last quarter/);
      expect(JSON.stringify(r)).not.toMatch(/0\.95\b|0\.9637/);
      // The other three quarters keep their pairs (out of scope; listed in the entry's note); the record counts only them.
      expect(r.beatRate).toMatchObject({ total: 3 });
      expect(tickerShareDesc(r.profile?.name ?? "Fifth Third Bancorp", r)).not.toMatch(/0\.95/);
    });
  }
});

describe("0193 review: the calendar route, not just applySettledFigures", () => {
  it("/api/calendar's Oct 19 row through the worker reads $1.13 with no bar, never $0.95", async () => {
    const r = await json("/api/calendar?from=2026-10-19&to=2026-10-19");
    const e = (r.events as any[]).find((x) => x.s === "FITB" && x.d === "2026-10-19");
    expect(e).toMatchObject({ eA: 1.13, eE: null, rA: 3284000000 });
    expect(JSON.stringify(e)).not.toMatch(/0\.95\b|0\.9637/);
  });
});
