import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { applySettledFigures, validateFigures } from "../../shared/settledFigures";
import { feedQuarterFor, wantsFeedActual, withFeedActual } from "../../shared/feedActual";
import { justResult } from "../../shared/reported";

// 0201 (critic 2026-12-18 19:00): Nike, General Mills, BlackBerry and FuelCell reported on Dec 17. Their company-dated rows
// take figures from Nasdaq (0129), which had nothing for them, so a day and more later the calendar row was bare (`fu`) and
// the sheets said "Figures not in yet" under reports every other app was quoting. 0190 settled Toro by hand; this builds
// the fallback it asked for (the feed's `/stock/earnings` actual for the quarter, a trading day on, marked `fa`) and
// settles the four from their 8-Ks.

const FIGS = figuresFile as unknown as Record<string, any[]>;

describe("data/settled-figures.json: the Dec 17 company-dated reporters (0201)", () => {
  const cases: [string, number, number | null, number, string, string][] = [
    ["NKE", 0.37, 0.3801, 11023000000, "reported", "0000320187-26-000222"],
    ["GIS", 1.06, 0.9483, 4659900000, "adjusted", "0001628280-26-079908"],
    ["BB", 0.09, null, 163700000, "adjusted", "0001070235-26-000164"],
    ["FCEL", -0.58, -0.3999, 52691000, "adjusted", "0001104659-26-138076"],
  ];
  for (const [s, eps, est, rev, basis, filing] of cases) {
    it(`${s} Dec 17 reads the release's ${eps} and its revenue`, () => {
      const f = FIGS[s].find((x) => x.date === "2026-12-17");
      expect(f).toMatchObject({ eps, est, rev, basis, filing, currency: "USD" });
      expect(validateFigures({ [s]: FIGS[s] }, "2026-12-19")).toEqual([]);
      const [row] = applySettledFigures([{ s, d: "2026-12-17", h: "amc", q: f.quarter, y: f.year, eE: 0.5, eA: null, rE: 1e9, rA: null, t: 1, o: "https://example.com/n", fu: 1 } as any], { [s]: FIGS[s] } as any, "2026-12-19");
      expect(row).toMatchObject({ eA: eps, eE: est, rA: rev });
      expect((row as any).fu).toBeUndefined();
    });
  }
});

describe("0201 feedActual helpers", () => {
  const row = { s: "ZZZ", d: "2026-12-17", h: "bmo", q: 2, y: 2027, eE: 0.94, eA: null, rE: 4.7e9, rA: null, t: 1 as const, o: "https://example.com/n" };
  const usd = () => true;
  it("wants a bare company-dated dollar row from one trading day after the report", () => {
    expect(wantsFeedActual(row, "2026-12-17", usd)).toBe(false); // the report day itself
    expect(wantsFeedActual(row, "2026-12-18", usd)).toBe(true);
    for (const r of [{ ...row, o: undefined }, { ...row, eA: 1 }, { ...row, rA: 1 }, { ...row, c: "Christmas" }, { ...row, np: 1 as const }, { ...row, ec: "USD" }, { ...row, q: 0 }])
      expect(wantsFeedActual(r as any, "2026-12-19", usd), JSON.stringify(r)).toBe(false);
    expect(wantsFeedActual(row, "2026-12-19", () => false)).toBe(false); // non-dollar figures are never shown unvouched (0139)
    expect(wantsFeedActual({ ...row, pr: "n" as const }, "2026-12-19", usd)).toBe(false); // Nasdaq's pair is never mixed with the feed's actual (0191)
  });
  it("matches the feed's quarter by label and a period that ended within 120 days before the report", () => {
    const q = (period: string, quarter = 2, year = 2027, actual: unknown = 1.06) => ({ period, quarter, year, actual, estimate: 0.95 });
    expect(feedQuarterFor(row, [q("2026-11-30")])?.actual).toBe(1.06);
    expect(feedQuarterFor(row, [q("2025-11-30")])).toBeUndefined(); // a year-old quarter with the same label
    expect(feedQuarterFor(row, [q("2026-11-30", 1)])).toBeUndefined();
    expect(feedQuarterFor(row, [q("2026-11-30", 2, 2027, null)])).toBeUndefined();
    expect(feedQuarterFor(row, [q("2026-12-31")])).toBeUndefined(); // ends after the report day
    expect(feedQuarterFor(row, null)).toBeUndefined();
    // The feed hasn't posted this quarter yet: last quarter's actual never stands in, even under this quarter's label.
    expect(feedQuarterFor(row, [q("2026-08-31")])).toBeUndefined();
    expect(feedQuarterFor(row, [q("2026-11-30", 1), q("2026-08-31")])).toBeUndefined();
    expect(feedQuarterFor(row, [q("2026-08-31", 1, 2027, 0.49), q("2026-11-30")])?.actual).toBe(1.06); // order doesn't matter
  });
  it("fills the actual, marks the source and drops the didn't-load mark; the bar is the snapshot, else the feed's own pair", () => {
    const fq = { period: "2026-11-30", quarter: 2, year: 2027, actual: 1.06, estimate: 0.95 };
    const out = withFeedActual({ ...row, fu: 1 } as any, fq);
    expect(out).toMatchObject({ eA: 1.06, eE: 0.95, fa: 1 });
    expect((out as any).fu).toBeUndefined();
    expect(withFeedActual({ ...row, pr: "s" as const }, fq).eE).toBe(0.94); // the pre-report snapshot stays the bar
    expect(withFeedActual(row, { ...fq, estimate: null }).eE).toBe(0.94);
    expect(withFeedActual(row, fq, (v) => v / 1500).eA).toBeCloseTo(1.06 / 1500, 8); // a share class (BRK.B)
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
// Nike's own date (data/date-overrides.json: Dec 17 after the close) makes the row company-dated. Its settled entry is
// taken out, so the fallback alone has to fill it, as for the next company Nasdaq has nothing for.
const nkeQ = (period: string, quarter: number, year: number, actual: number, estimate: number) => ({ period, quarter, year, actual, estimate, symbol: "NKE" });
let feed: any[] = [];
let saved: any[] | undefined;
let earningsCalls = 0;
let urls: any[] = [];
let failFeed = false;

describe("0201 through the worker: Nasdaq has nothing for a company-dated report a trading day on", () => {
beforeEach(() => {
  waits = []; earningsCalls = 0; urls = []; failFeed = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-18T19:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  saved = FIGS.NKE; delete FIGS.NKE;
  feed = [nkeQ("2026-11-30", 2, 2027, 0.37, 0.38), nkeQ("2026-08-31", 1, 2027, 0.49, 0.27)];
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    // Nasdaq answers with nothing for Nike: an empty history, and a day calendar that doesn't list it.
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [] } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
      const row = { symbol: "NKE", date: "2026-12-17", hour: "amc", quarter: 2, year: 2027, epsEstimate: 0.3852, epsActual: null, revenueEstimate: 11210844601, revenueActual: null };
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [{ ...row, date: "2027-03-18", quarter: 3, year: 2027, epsEstimate: 0.3 }] }));
      if (from <= "2026-12-17" && "2026-12-17" <= to) return new Response(JSON.stringify({ earningsCalendar: [row] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) { earningsCalls++; urls.push(url.searchParams.get("symbol")); if (failFeed) return new Response("{}", { status: 429 }); return new Response(JSON.stringify(feed)); }
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "NIKE, Inc.", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (saved) FIGS.NKE = saved; });

const json = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const nke = (r: any) => (r.events as any[]).find((x) => x.s === "NKE" && x.d === "2026-12-17");

  it("the day and the week take the feed's actual for the quarter, marked `fa`, with no 'didn't load' warning", async () => {
    for (const q of ["from=2026-12-17&to=2026-12-17", "from=2026-12-13&to=2026-12-19"]) {
      for (let i = 0; i < 2; i++) {
        const r = await json(`/api/calendar?${q}`);
        expect(nke(r), q).toMatchObject({ o: expect.any(String), eA: 0.37, fa: 1 });
        expect(nke(r).fu).toBeUndefined();
        // Other company-dated Dec 17 rows in the fixture have no feed quarter here (they still warn); Nike is not among them.
        expect((r.events as any[]).filter((x) => x.fu).map((x) => x.s)).not.toContain("NKE");
        if (!(r.events as any[]).some((x) => x.fu && x.d === "2026-12-17")) expect((r.warnings as string[]).join(" ")).not.toMatch(/2026-12-17 didn't load/);
      }
    }
    // Cached: one feed call per bare company-dated symbol, however many reads (MU, ACN, CTAS, NKE, FDS, KMX here).
    expect(new Set(urls).size).toBe(earningsCalls);
    expect(urls).toContain("NKE");
  });

  it("with no matching quarter in the feed the row stays bare (never a guessed figure)", async () => {
    feed = [nkeQ("2026-08-31", 1, 2027, 0.49, 0.27)];
    const r = await json("/api/calendar?from=2026-12-17&to=2026-12-17");
    expect(nke(r)).toMatchObject({ eA: null, rA: null });
    expect(nke(r).fa).toBeUndefined();
  });

  it("a refused feed read (429) leaves the row as it was: still marked, its day still warned, nothing cached", async () => {
    failFeed = true;
    let r = await json("/api/calendar?from=2026-12-17&to=2026-12-17");
    expect(nke(r)).toMatchObject({ eA: null, fu: 1 });
    expect(nke(r).fa).toBeUndefined();
    expect(r.warnings).toContain("Figures for 2026-12-17 didn't load — showing the rest.");
    expect(urls.filter((s) => s === "NKE")).toHaveLength(1); // one try, no 429 retries
    failFeed = false;
    r = await json("/api/calendar?from=2026-12-17&to=2026-12-17");
    expect(nke(r)).toMatchObject({ eA: 0.37, fa: 1 }); // the failure wasn't cached
  });

  it("on the report day the feed isn't read before the session has passed (0217 moved the start to the session's end)", async () => {
    vi.setSystemTime(new Date("2026-12-17T20:00:00Z")); // 3 p.m. ET, before Nike's after-the-close release
    const r = await json("/api/calendar?from=2026-12-17&to=2026-12-17");
    expect(nke(r)?.fa).toBeUndefined();
    expect(urls).not.toContain("NKE"); // the day's before-the-open company-dated rows may be read; Nike's isn't yet
  });

  it("a settled entry wins over the fallback", async () => {
    FIGS.NKE = saved!;
    const r = await json("/api/calendar?from=2026-12-17&to=2026-12-17");
    expect(nke(r)).toMatchObject({ eA: 0.37, eE: 0.3801, rA: 11023000000 });
    expect(nke(r).fa).toBeUndefined();
  });

  it("the sheet's just-reported card agrees with the calendar row, never 'Figures not in yet'", async () => {
    const r = await json("/api/ticker/NKE");
    expect(r.justReported).toMatchObject({ date: "2026-12-17", epsA: 0.37 });
    expect(justResult(r.justReported).text).not.toMatch(/not in yet/);
  });
});
