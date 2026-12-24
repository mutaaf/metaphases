import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { FEED_LIST_TTL, FEED_LIST_TTL_REPORT, feedListTtl, wantsFeedActual } from "../../shared/feedActual";
import { applySettledFigures, validateFigures } from "../../shared/settledFigures";

// 0217 (critic 2026-12-22 19:00): Paychex filed its Q2 results at 08:35 ET on Dec 22 (company-dated, before the open), and
// five hours later the calendar, the sheet and the unfurl still said "none in our data yet". 0201's fallback (the feed's
// `/stock/earnings` actual for the quarter) only started a trading day after the report, and the feed's list was cached
// 6 h. Now a company-dated row takes the actual from the report day's session on, and that list is read fresh (15 min)
// from the report day to the trading day after.

const FIGS = figuresFile as unknown as Record<string, any[]>;

describe("0217 wantsFeedActual on the report day", () => {
  const row = { s: "ZZZ", d: "2026-12-22", h: "bmo", q: 2, y: 2027, eE: 1.3, eA: null, rE: 1.6e9, rA: null, t: 1 as const, o: "https://example.com/n" };
  const usd = () => true;
  const at = (h: number, m = 0) => h * 60 + m;
  it("a before-the-open row is wanted from 9:30 a.m. ET on its own day", () => {
    expect(wantsFeedActual(row, "2026-12-22", usd, at(9, 29))).toBe(false);
    expect(wantsFeedActual(row, "2026-12-22", usd, at(11))).toBe(true);
    expect(wantsFeedActual(row, "2026-12-22", usd)).toBe(false); // no clock given: the old rule (a day later)
  });
  it("an after-the-close row from the session's end (5 p.m. ET, the sheet's 'results expected' rule)", () => {
    const amc = { ...row, h: "amc" };
    expect(wantsFeedActual(amc, "2026-12-22", usd, at(15, 59))).toBe(false);
    expect(wantsFeedActual(amc, "2026-12-22", usd, at(17, 30))).toBe(true);
  });
  it("a report day with no session waits for the next day; a later day never needs the clock", () => {
    expect(wantsFeedActual({ ...row, h: "" }, "2026-12-22", usd, at(23))).toBe(false);
    expect(wantsFeedActual({ ...row, h: "" }, "2026-12-23", usd)).toBe(true);
    // A Friday report read on Saturday (0201's "a trading day later" left it bare all weekend).
    expect(wantsFeedActual({ ...row, d: "2026-12-18" }, "2026-12-19", usd)).toBe(true);
    expect(wantsFeedActual(row, "2026-12-21", usd, at(23))).toBe(false); // a day ahead
  });
  it("the feed's quarterly list is kept 15 minutes from the company's report day to the trading day after, else 6 hours", () => {
    expect(feedListTtl("2026-12-22", "2026-12-22", "2026-12-21")).toBe(FEED_LIST_TTL_REPORT);
    expect(feedListTtl("2026-12-22", "2026-12-23", "2026-12-22")).toBe(FEED_LIST_TTL_REPORT);
    expect(feedListTtl("2026-12-22", "2026-12-24", "2026-12-23")).toBe(FEED_LIST_TTL);
    expect(feedListTtl("2026-12-23", "2026-12-22", "2026-12-21")).toBe(FEED_LIST_TTL); // ahead: nothing to wait for
    expect(feedListTtl(undefined, "2026-12-22", "2026-12-21")).toBe(FEED_LIST_TTL);
    expect(FEED_LIST_TTL_REPORT).toBeLessThanOrEqual(900);
  });
});

describe("data/settled-figures.json: the Dec 22 company-dated reporters (0217 stopgap)", () => {
  const cases: [string, number, number | null, number, string, string, number, number][] = [
    ["PAYX", 1.3, 1.2992, 1626000000, "adjusted", "0000723531-26-000011", 2, 2027],
    ["KBH", 1.07, null, 1542512000, "reported", "0000795266-26-000085", 4, 2026],
  ];
  for (const [s, eps, est, rev, basis, filing, quarter, year] of cases) {
    it(`${s} Dec 22 reads the release's ${eps} and its revenue`, () => {
      const f = FIGS[s].find((x) => x.date === "2026-12-22");
      expect(f).toMatchObject({ eps, est, rev, basis, filing, quarter, year, currency: "USD" });
      expect(validateFigures({ [s]: FIGS[s] }, "2026-12-24")).toEqual([]);
      const [r] = applySettledFigures([{ s, d: "2026-12-22", h: "bmo", q: quarter, y: year, eE: est, eA: null, rE: null, rA: null, t: 1, o: "https://example.com/n", fu: 1 } as any], { [s]: FIGS[s] } as any, "2026-12-24");
      expect(r).toMatchObject({ eA: eps, eE: est, rA: rev });
      expect((r as any).fu).toBeUndefined();
    });
  }
});

class MemCache {
  store = new Map<string, string>();
  ttl = new Map<string, string | null>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.ttl.set(req.url, res.headers.get("Cache-Control")); this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
// Paychex's own date (data/date-overrides.json: Dec 22 before the open) makes the row company-dated. Its settled entry is
// taken out, so the feed alone has to fill it, as for the next company-dated reporter (RPM, CAG, MSM in January).
const payxQ = (period: string, quarter: number, year: number, actual: number, estimate: number) => ({ period, quarter, year, actual, estimate, symbol: "PAYX" });
let stockEarnings: any[] = [];
let calActual: number | null = null;
let feedDay = "2026-12-22";
let saved: any[] | undefined;
let cache: MemCache;

describe("0217 through the worker: Paychex at 11:00 ET on its report day", () => {
  beforeEach(() => {
    waits = []; calActual = null; feedDay = "2026-12-22";
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T16:00:00Z")); // 11:00 ET
    cache = new MemCache();
    (globalThis as any).caches = { default: cache };
    saved = FIGS.PAYX; delete FIGS.PAYX;
    stockEarnings = [payxQ("2026-08-31", 1, 2027, 1.34, 1.3465)];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      // Nasdaq has nothing yet: its history and day calendar lag the print (what PAYX and KBH saw on Dec 22).
      if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [] } } }));
      if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: [] } }));
      if (url.pathname.endsWith("/calendar/earnings")) {
        const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
        const row = { symbol: "PAYX", date: feedDay, hour: "bmo", quarter: 2, year: 2027, epsEstimate: 1.2992, epsActual: calActual, revenueEstimate: 1659208204, revenueActual: null };
        if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [row, { ...row, date: "2027-03-23", quarter: 3, epsEstimate: 1.9, epsActual: null }] }));
        if (from <= feedDay && feedDay <= to) return new Response(JSON.stringify({ earningsCalendar: [row] }));
        return new Response(JSON.stringify({ earningsCalendar: [] }));
      }
      if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(stockEarnings));
      if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Paychex, Inc.", currency: "USD", estimateCurrency: "USD", country: "US" }));
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (saved) FIGS.PAYX = saved; });

  const json = async (path: string) => {
    const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
    await Promise.all(waits); waits = [];
    return r.json() as Promise<any>;
  };
  const payx = (r: any) => (r.events as any[]).find((x) => x.s === "PAYX" && x.d === "2026-12-22");

  it("the Finnhub calendar row carrying epsActual: the calendar shows it and the sheet isn't 'results-pending'", async () => {
    calActual = 1.3;
    const r = await json("/api/calendar?from=2026-12-22&to=2026-12-22");
    expect(payx(r)).toMatchObject({ o: expect.any(String), eA: 1.3 });
    const t = await json("/api/ticker/PAYX");
    expect(t.next?.status).not.toBe("results-pending");
    expect(t.justReported).toMatchObject({ date: "2026-12-22", epsA: 1.3 });
  });

  it("only the feed's quarterly list has it: the calendar and the sheet take it the same day, marked `fa`", async () => {
    stockEarnings = [payxQ("2026-11-30", 2, 2027, 1.3, 1.2986), ...stockEarnings];
    const r = await json("/api/calendar?from=2026-12-21&to=2026-12-27");
    expect(payx(r)).toMatchObject({ eA: 1.3, fa: 1 });
    expect(payx(r).fu).toBeUndefined();
    expect((r.warnings as string[]).join(" ")).not.toMatch(/2026-12-22 didn't load/);
    const t = await json("/api/ticker/PAYX");
    expect(t.next?.status).not.toBe("results-pending");
    expect(t.justReported).toMatchObject({ date: "2026-12-22", epsA: 1.3 });
  });

  it("as live: the feed dates Paychex Thu Dec 17, so the Dec 21–27 week never sees its row; the list still fills it", async () => {
    feedDay = "2026-12-17";
    stockEarnings = [payxQ("2026-11-30", 2, 2027, 1.3, 1.2986), ...stockEarnings];
    for (const q of ["from=2026-12-21&to=2026-12-27", "from=2026-12-22&to=2026-12-22"]) {
      const r = await json(`/api/calendar?${q}`);
      expect(payx(r), q).toMatchObject({ o: expect.any(String), eA: 1.3, fa: 1 });
    }
    const t = await json("/api/ticker/PAYX");
    expect(t.next?.status).not.toBe("results-pending");
  });

  it("the list is cached 15 minutes on the report day, so a figure posted later shows within the quarter hour", async () => {
    await json("/api/calendar?from=2026-12-22&to=2026-12-22");
    const key = [...cache.ttl.keys()].find((k) => decodeURIComponent(k).includes("fh:stock/earnings?symbol=PAYX"));
    expect(key).toBeDefined();
    expect(cache.ttl.get(key!)).toBe(`public, max-age=${FEED_LIST_TTL_REPORT}`);
  });

  it("before any source has it, the honest 'none in yet' stays", async () => {
    const r = await json("/api/calendar?from=2026-12-22&to=2026-12-22");
    expect(payx(r)).toMatchObject({ eA: null, rA: null });
    expect(payx(r).fa).toBeUndefined();
    const t = await json("/api/ticker/PAYX");
    expect(t.next?.status).toBe("results-pending");
  });

  it("before the session (8 a.m. ET) the feed's list isn't asked for the row", async () => {
    vi.setSystemTime(new Date("2026-12-22T13:00:00Z"));
    stockEarnings = [payxQ("2026-11-30", 2, 2027, 1.3, 1.2986), ...stockEarnings];
    const r = await json("/api/calendar?from=2026-12-22&to=2026-12-22");
    expect(payx(r)?.fa).toBeUndefined();
  });
});
