import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { feedNewestOn } from "../../shared/pastDates";
import settledDays from "../../data/settled-days.json" with { type: "json" };
import settledSessions from "../../data/settled-sessions.json" with { type: "json" };
import reportDates from "../../data/report-dates.json" with { type: "json" };

// 0215: 0214's no-row path stayed quiet for Home Depot and Lowe's ("next report date isn't known yet"). It placed the feed's
// newest quarter with Finnhub's `stock/earnings` `period`, which for an offset fiscal year isn't the quarter's real end: one
// that lands after the report day (HD's Q3, reported Nov 17, as Nov 30) failed both `standsFor` and `fileBehind`. Our own
// committed report day (data/settled-days.json) now anchors the feed's newest quarter by order (`dateQuarters`), as the
// sheet's history already does, so the next quarter never depends on `period`.

const TODAY = "2026-12-25";
// HD and LOW as Finnhub labels them: `stock/earnings` in fiscal-year terms with month-end periods after the report day,
// the calendar (our settled rows) a year on ("Q3 2027"), as LESSONS 2026-12-22 records for HD.
const FEEDQ: Record<string, [string, number, number, number][]> = {
  HD: [["2026-11-30", 3, 2026, 3.86], ["2026-08-31", 2, 2026, 4.92], ["2026-05-31", 1, 2026, 3.43], ["2026-02-28", 4, 2025, 2.72]],
  LOW: [["2026-11-30", 3, 2026, 3.1], ["2026-08-31", 2, 2026, 4.29], ["2026-05-31", 1, 2026, 3.03], ["2026-02-28", 4, 2025, 1.98]],
};
const SETTLED_ROWS: Record<string, any> = {
  "2026-11-17": [{ s: "HD", d: "2026-11-17", h: "bmo", q: 3, y: 2027, eE: 3.9542, eA: 3.86, rE: 44075069385, rA: 43398000000, t: 1, pr: "s" }],
  "2026-11-18": [{ s: "LOW", d: "2026-11-18", h: "bmo", q: 3, y: 2027, eE: 2.9103, eA: 3.1, rE: 22631671212, rA: 22756000000, t: 1, pr: "s" }],
};
const NASDAQ: Record<string, [string, string, number][]> = {
  HD: [["Oct 2026", "11/17/2026", 3.86], ["Jul 2026", "8/18/2026", 4.92], ["Apr 2026", "5/19/2026", 3.43], ["Jan 2026", "2/24/2026", 2.72]],
  LOW: [["Oct 2026", "11/18/2026", 3.1], ["Jul 2026", "8/19/2026", 4.29], ["Apr 2026", "5/20/2026", 3.03], ["Jan 2026", "2/25/2026", 1.98]],
};
const feedRows = (s: string) => FEEDQ[s].map(([period, quarter, year, actual]) => ({ period, quarter, year, actual, estimate: actual - 0.05, surprisePercent: 1 }));

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
let nasdaqUp = false;
let surprisesOf = (s: string): any[] => feedRows(s);

beforeEach(() => {
  waits = [];
  nasdaqUp = false;
  surprisesOf = feedRows;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  (globalThis as any).caches = { default: new MemCache() };
  Object.assign((settledDays as any).days, SETTLED_ROWS);
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    const sym = url.searchParams.get("symbol") ?? url.pathname.match(/company\/(\w+)\//)?.[1] ?? "";
    if (url.hostname === "api.nasdaq.com" && url.pathname.includes("earnings-surprise") && nasdaqUp && NASDAQ[sym]) {
      const rows = NASDAQ[sym].map(([fiscalQtrEnd, dateReported, eps]) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast: String(eps - 0.05), percentageSurprise: "1" }));
      return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows } } }));
    }
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 503 });
    if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: [] })); // no feed row at all
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(surprisesOf(sym)));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const k of Object.keys(SETTLED_ROWS)) delete (settledDays as any).days[k];
});
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("0215: offset fiscal years with no feed row (HD, LOW)", () => {
  for (const up of [false, true]) {
    for (const s of ["HD", "LOW"]) {
      it(`${s}, Nasdaq ${up ? "answering" : "down"}: the quarter after Nov's report, undated, usually late February`, async () => {
        nasdaqUp = up;
        const r = await get(`/api/ticker/${s}`);
        // In the feed's own labels (stock/earnings' "Q3 2026"), as the period path names them.
        expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "", undated: true, around: "late February", feedless: 1 });
        expect(r.read.join(" ")).not.toContain("next report date isn't known yet");
      });
    }
  }
  it("a feed a report ahead of our settled day (its newest quarter isn't that report) stays quiet", async () => {
    // HD's next quarter in the feed (Q4, actual in) while our newest settled day is still Nov 17: something we don't date.
    surprisesOf = (s) => [{ period: "2027-02-28", quarter: 4, year: 2026, actual: 2.8, estimate: 2.7, surprisePercent: 3 }, ...feedRows(s)];
    const r = await get("/api/ticker/HD");
    expect(r.next?.undated).toBeUndefined();
  });
  it("a settled day whose EPS doesn't match the feed's newest quarter a year apart anchors nothing, whatever the period", async () => {
    // With a period before the report day (Oct 31) too, so the old period path can't name a quarter behind our settled day.
    surprisesOf = (s) => feedRows(s).map((f, i) => (i === 0 ? { ...f, period: "2026-10-31", actual: 3.5 } : f));
    const r = await get("/api/ticker/HD");
    expect(r.next?.undated).toBeUndefined();
  });
  it("review: a feed one report behind our settled day never names the quarter that's already out", async () => {
    // stock/earnings still ends at Q2 (period Aug 31: 78 days before Nov 17, so `standsFor` alone would pass).
    surprisesOf = (s) => feedRows(s).slice(1);
    const r = await get("/api/ticker/HD");
    expect(r.next?.undated).toBeUndefined();
    expect(r.read.join(" ")).not.toContain("Q3 report date");
  });
  it("review: month-end periods that match Nasdaq's months keep the quarter-end month (Nasdaq answering)", async () => {
    nasdaqUp = true;
    surprisesOf = (s) => feedRows(s).map((f) => ({ ...f, period: f.period.replace(/-(\d{2})-\d{2}$/, (_m, mo) => ({ "11": "-10-31", "08": "-07-31", "05": "-04-30", "02": "-01-31" } as any)[mo]) }));
    const r = await get("/api/ticker/HD");
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, undated: true, around: "late February", periodEnd: "2027-01" });
  });
  it("review: a stale dates file (newest filing in August) with our settled Nov 17 row is still behind the feed", async () => {
    const { default: rd } = await import("../../data/report-dates.json", { with: { type: "json" } }) as any;
    const saved = rd.dates.HD;
    rd.dates.HD = saved.slice(1);
    try {
      const r = await get("/api/ticker/HD");
      expect(r.next?.undated).toBeUndefined();
    } finally { rd.dates.HD = saved; }
  });
});

describe("feedNewestOn", () => {
  const src = { settled: settledSessions as any, days: { _readme: "", days: SETTLED_ROWS } as any, filed: reportDates as any };
  it("the feed's newest quarter is the settled report on that day, whatever its period", () => {
    expect(feedNewestOn("HD", feedRows("HD"), src, TODAY, "2026-11-17")).toMatchObject({ date: "2026-11-17", quarter: 3, year: 2027 });
  });
  it("null for another day, no settled row, or a feed with a newer quarter", () => {
    expect(feedNewestOn("HD", feedRows("HD"), src, TODAY, "2026-08-18")).toBeNull();
    expect(feedNewestOn("HD", feedRows("HD"), { ...src, days: { _readme: "", days: {} } as any }, TODAY, "2026-11-17")).toBeNull();
    expect(feedNewestOn("HD", [{ period: "2027-02-28", quarter: 4, year: 2026, actual: 2.8 }, ...feedRows("HD")], src, TODAY, "2026-11-17")).toBeNull();
  });
});
