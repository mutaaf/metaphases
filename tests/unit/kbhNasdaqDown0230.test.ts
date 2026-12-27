import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import reportDates from "../../data/report-dates.json" with { type: "json" };
import { dateQuarters } from "../../shared/pastDates";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { settledDollarPair } from "../../shared/settledFigures";
import worker from "../../worker/index";

// 0230 (critique 2026-12-26 19:00): with Nasdaq's earnings-surprise failing from Cloudflare, KB Home's sheet came from the
// feed fallback: "Report dates for Q3, Q2, Q1, Q4 unavailable — their moves skipped", no typical move, and Q1 FY26 (out
// Mar 24) read the feed's $0.56 "in line" though KB Home's 8-K prints $0.52 diluted (a miss against $0.5584). All five
// of its results 8-Ks are committed in data/report-dates.json (0223). KB Home is outside the universe, its fiscal year
// ends Nov 30, and the feed skips the Nov quarter (0187): its newest quarter is Aug 2026 (out Sep 22), and the report
// that's out (Dec 22) is the company's own date override with its release settled in data/settled-figures.json.

// KB Home's `stock/earnings` as production served it on 2026-12-26 (the sheet's fallback rows). The feed labels each
// quarter a year before the company's fiscal year (Aug 2026 is "Q3 2025"); the notice calls Dec 22 "Q4 2026". Labelled
// the company's way, the 0218 anchor already dated them; labelled the feed's way, "Q4 2026" didn't follow "Q3 2025".
const FEED_ROWS = [
  { period: "2026-08-31", quarter: 3, year: 2025, estimate: 0.9022, actual: 1.05, surprisePercent: 16.3822, symbol: "KBH" },
  { period: "2026-05-31", quarter: 2, year: 2025, estimate: 0.4569, actual: 0.43, surprisePercent: -5.8875, symbol: "KBH" },
  { period: "2026-02-28", quarter: 1, year: 2025, estimate: 0.5584, actual: 0.56, surprisePercent: 0.2865, symbol: "KBH" },
  { period: "2025-11-30", quarter: 4, year: 2024, estimate: 1.814, actual: 1.92, surprisePercent: 5.8434, symbol: "KBH" },
];
// 0230 probe (production, 2026-12-27 04:20 UTC, /api/probe/sheet-dates/KBH): the feed really labels the quarters the
// company's way ("Q3 2026") and puts each `period` at the CALENDAR quarter-end after the fiscal one (Aug 31 → Sep 30), so
// the newest quarter's `period` falls 8 days after its Sep 22 report. That, not the year label, left every quarter undated.
const LIVE_ROWS = [
  { period: "2026-09-30", quarter: 3, year: 2026, estimate: 0.9022, actual: 1.05, surprisePercent: 16.3822, symbol: "KBH" },
  { period: "2026-06-30", quarter: 2, year: 2026, estimate: 0.4569, actual: 0.43, surprisePercent: -5.8875, symbol: "KBH" },
  { period: "2026-03-31", quarter: 1, year: 2026, estimate: 0.5584, actual: 0.56, surprisePercent: 0.2865, symbol: "KBH" },
  { period: "2025-12-31", quarter: 4, year: 2025, estimate: 1.814, actual: 1.92, surprisePercent: 5.8434, symbol: "KBH" },
];
let yearShift = 0, live = false;
const KBH_FEED = () => (live ? LIVE_ROWS : FEED_ROWS.map((r) => ({ ...r, year: r.year + yearShift })));
const KBH_DAYS = ["2026-09-22", "2026-06-23", "2026-03-24", "2025-12-18"];
const CAL = [
  { symbol: "KBH", date: "2027-03-22", hour: "", quarter: 1, year: 2027, epsEstimate: 0.4693, epsActual: null, revenueEstimate: 1086560737, revenueActual: null },
];

function closes() {
  const timestamp: number[] = [], close: number[] = [];
  let px = 50, i = 0;
  for (let t = Date.parse("2025-11-03T21:00:00Z"); t <= Date.parse("2026-12-24T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    px *= i++ % 2 ? 1.01 : 0.995;
    timestamp.push(t / 1000); close.push(px);
  }
  return { timestamp, close };
}
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
class MemKv {
  store = new Map<string, string>();
  async get(k: string) { return this.store.get(k) ?? null; }
  async put(k: string, v: string) { this.store.set(k, v); }
}
let env: any, waits: Promise<unknown>[] = [], nasdaqUp = false;
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
// Nasdaq's table for KBH (newest first), as the 19:20 read served it: the release's own diluted figures.
const NQ = { data: { earningsSurpriseTable: { rows: [
  { fiscalQtrEnd: "Aug 2026", dateReported: "9/22/2026", eps: 1.05, consensusForecast: 0.9, percentageSurprise: 16.67 },
  { fiscalQtrEnd: "May 2026", dateReported: "6/23/2026", eps: 0.43, consensusForecast: 0.43, percentageSurprise: 0 },
  { fiscalQtrEnd: "Feb 2026", dateReported: "3/24/2026", eps: 0.52, consensusForecast: 0.52, percentageSurprise: 0 },
  { fiscalQtrEnd: "Nov 2025", dateReported: "12/18/2025", eps: 1.92, consensusForecast: 1.81, percentageSurprise: 6.08 },
] } } };
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-26T19:00:00Z"));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: new MemKv() };
  (globalThis as any).caches = { default: new MemCache() };
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com" && url.pathname.includes("earnings-surprise") && nasdaqUp) return new Response(JSON.stringify(NQ));
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 520 });
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: CAL.filter((r) => (sym ? r.symbol === sym && r.date >= "2026-12-26" : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(url.searchParams.get("symbol") === "KBH" ? KBH_FEED() : []));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); nasdaqUp = false; yearShift = 0; live = false; });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("0230: KB Home's sheet with Nasdaq down", () => {
  it("labelled either way (the feed's year, or the company's), the same five dated rows", async () => {
    for (const shift of [0, 1]) {
      yearShift = shift;
      (globalThis as any).caches = { default: new MemCache() };
      const t = await get("/api/ticker/KBH");
      expect(t.history.map((h: any) => h.date)).toEqual(["2026-12-22", ...KBH_DAYS]);
      expect(t.history.map((h: any) => h.epsA)).toEqual([1.07, 1.05, 0.43, 0.52, 1.92]);
    }
  });
  it("dates the feed's four quarters from its committed 8-K days, with moves, a typical move and no 'unavailable' note", async () => {
    const t = await get("/api/ticker/KBH");
    expect(t.history.map((h: any) => h.date)).toEqual(["2026-12-22", ...KBH_DAYS]);
    expect(t.history.every((h: any) => typeof h.move === "number")).toBe(true);
    expect(typeof t.expectedMove).toBe("number");
    expect(t.warnings.join(" ")).not.toMatch(/unavailable — (their|its) moves? skipped/i);
  });
  it("Mar 24 reads the 8-K's $0.52, not the feed's $0.56, on both paths, and the beat record agrees", async () => {
    const down = await get("/api/ticker/KBH");
    expect(down.history.find((h: any) => h.date === "2026-03-24")?.epsA).toBe(0.52);
    nasdaqUp = true;
    (globalThis as any).caches = { default: new MemCache() };
    const up = await get("/api/ticker/KBH");
    expect(up.history.find((h: any) => h.date === "2026-03-24")?.epsA).toBe(0.52);
    expect(down.beatRate).toEqual(up.beatRate);
  });
});

describe("0230: dateQuarters with labels a year off", () => {
  const SRC = { settled: {}, days: null, filed: reportDates as any } as any;
  const OUT = { date: "2026-12-22", quarter: 4, year: 2026 };
  const own = () => true; // the anchor is the company's own label (KB Home's notice and release say "Q4 2026")
  const dates = (rows: any[], next: any, ownLabel = own) => dateQuarters("KBH", rows, SRC, "2026-12-26", { next, ownLabel }).map((x) => x?.date ?? null);
  it("KB Home: the feed's quarter-ends place each quarter, so its four quarters take the four days before Dec 22", () => {
    expect(dates(FEED_ROWS, OUT)).toEqual(KBH_DAYS);
    expect(dateQuarters("KBH", FEED_ROWS, SRC, "2026-12-26", { last: { ...OUT, epsActual: 1.07 }, ownLabel: own }).map((x) => x?.date ?? null)).toEqual(KBH_DAYS);
  });
  it("a year-off label that isn't the company's own (the calendar's) dates nothing", () => {
    expect(dates(FEED_ROWS, OUT, () => false).every((x) => x === null)).toBe(true);
    expect(dateQuarters("KBH", FEED_ROWS, SRC, "2026-12-26", { next: OUT }).every((x) => x === null)).toBe(true);
  });
  it("fails closed: a quarter number that doesn't follow on, labels two years off, a period that isn't a date or sits late", () => {
    expect(dates(FEED_ROWS, { ...OUT, quarter: 1 }).every((x) => x === null)).toBe(true);
    expect(dates(FEED_ROWS, { ...OUT, year: 2028 }).every((x) => x === null)).toBe(true);
    expect(dates([{ ...FEED_ROWS[0], period: "Q3" }, ...FEED_ROWS.slice(1)], OUT).every((x) => x === null)).toBe(true);
    // A quarter-end after the day it would take (a late offset-year period), or one under 98 days before the report
    // that's out (the feed already lists that report under another label), dates nothing.
    expect(dates([{ ...FEED_ROWS[0], period: "2026-09-30" }, ...FEED_ROWS.slice(1)], OUT).every((x) => x === null)).toBe(true);
    expect(dates([{ ...FEED_ROWS[0], period: "2026-11-30" }, ...FEED_ROWS.slice(1)], OUT).every((x) => x === null)).toBe(true);
    // The feed's newest actual equals the report that's out: the same report under another label.
    expect(dateQuarters("KBH", FEED_ROWS, SRC, "2026-12-26", { next: { ...OUT, epsActual: 1.05 } as any, ownLabel: own }).every((x) => x === null)).toBe(true);
  });
});

describe("0230 review: a feed labelled a year off never takes last year's settled pair", () => {
  const FIG = figuresFile as any;
  it("KB Home's Feb 2027 quarter, labelled \"Q1 2026\" like the Mar 24, 2026 entry, isn't that report", () => {
    expect(settledDollarPair(FIG, "KBH", "2027-03-30", { quarter: 1, year: 2026, period: "2027-02-28" })).toBeUndefined();
    expect(settledDollarPair(FIG, "KBH", "2027-03-30", { quarter: 1, year: 2026, period: "2026-02-28" })?.eps).toBe(0.52);
    expect(settledDollarPair(FIG, "KBH", "2027-03-30", { quarter: 1, year: 2026 })?.eps).toBe(0.52); // no period: as before
  });
});

// 0230 bounce: the feed production serves (LIVE_ROWS) dates the same five rows, with moves and a typical move.
describe("0230 bounce: KB Home's live feed rows (calendar quarter-end periods)", () => {
  it("dates the four quarters from the committed 8-K days, with moves and no 'unavailable' note", async () => {
    live = true;
    const t = await get("/api/ticker/KBH");
    expect(t.history.map((h: any) => h.date)).toEqual(["2026-12-22", ...KBH_DAYS]);
    expect(t.history.map((h: any) => h.epsA)).toEqual([1.07, 1.05, 0.43, 0.52, 1.92]);
    expect(t.history.every((h: any) => typeof h.move === "number")).toBe(true);
    expect(typeof t.expectedMove).toBe("number");
    expect(t.warnings.join(" ")).not.toMatch(/unavailable — (their|its) moves? skipped/i);
  });
  it("the beat record agrees with Nasdaq's path", async () => {
    live = true;
    const down = await get("/api/ticker/KBH");
    nasdaqUp = true;
    (globalThis as any).caches = { default: new MemCache() };
    const up = await get("/api/ticker/KBH");
    expect(down.beatRate).toEqual(up.beatRate);
    expect(down.expectedMove).toBeCloseTo(up.expectedMove, 6);
  });
  const SRC = { settled: {}, days: null, filed: reportDates as any } as any;
  const OUT = { date: "2026-12-22", quarter: 4, year: 2026, epsActual: 1.07 };
  it("dateQuarters: a calendarized period just past each report day still dates (either anchor)", () => {
    expect(dateQuarters("KBH", LIVE_ROWS, SRC, "2026-12-26", { next: OUT }).map((x) => x?.date ?? null)).toEqual(KBH_DAYS);
    expect(dateQuarters("KBH", LIVE_ROWS, SRC, "2026-12-26", { last: OUT }).map((x) => x?.date ?? null)).toEqual(KBH_DAYS);
  });
  it("the next period may sit before its day (a report later than the round-up), but never more than a month after it", () => {
    // Review: KB Home's Q4 out mid-January in other years puts its Dec 31 period before the report: still calendarized.
    expect(dateQuarters("KBH", [LIVE_ROWS[0], { ...LIVE_ROWS[1], period: "2026-06-10" }, ...LIVE_ROWS.slice(2)], SRC, "2026-12-26", { next: OUT })[0]?.date).toBe("2026-09-22");
    // The bound is pinned: 31 days past its Jun 23 day still reads as calendar rounding, 32 doesn't.
    expect(dateQuarters("KBH", [LIVE_ROWS[0], { ...LIVE_ROWS[1], period: "2026-07-24" }, ...LIVE_ROWS.slice(2)], SRC, "2026-12-26", { next: OUT })[0]?.date).toBe("2026-09-22");
    expect(dateQuarters("KBH", [LIVE_ROWS[0], { ...LIVE_ROWS[1], period: "2026-07-25" }, ...LIVE_ROWS.slice(2)], SRC, "2026-12-26", { next: OUT })[0]).toBeNull();
    // And the newest period more than a month past its day (2026-09-30 against an Aug 24 day) is no calendar rounding.
    const late = { ...SRC, filed: { dates: { KBH: (reportDates as any).dates.KBH.map((x: any) => (x[0] === "2026-09-22" ? ["2026-08-24", x[1], x[2]] : x)) } } };
    expect(dateQuarters("KBH", LIVE_ROWS, late, "2026-12-26", { next: OUT })[0]).toBeNull();
  });
});
