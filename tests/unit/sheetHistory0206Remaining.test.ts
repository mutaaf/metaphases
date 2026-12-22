import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import reportDates from "../../data/report-dates.json" with { type: "json" };
import settledDaysFile from "../../data/settled-days.json" with { type: "json" };
import { preliminaryOnly, resultsFilings, resultsFilingsAcross, sideFiling, type ResultsFiling } from "../../shared/edgarHabits";
import { dateQuarters, settledAnchor, validateReportDates, type ReportDatesFile } from "../../shared/pastDates";
import worker from "../../worker/index";

// 0206 (critique 2026-12-21 19:00): with Nasdaq failing, 15 of 18 big sheets read four dated moves, but META, NKE, HD and
// XOM didn't. Root causes, one per name:
//   META: its Oct 21 results 8-K carried item 1.01 (a charter agreement) and was filtered out as a deal filing.
//   NKE:  a Jun 23 CFO-transition 8-K furnished preliminary figures under item 2.02 a week before the Jun 30 results.
//   XOM:  results before July 2026 are under the predecessor's CIK (34088), not ExxonMobil Holdings' (2115436).
//   HD:   the calendar had neither its last report (Nov 17) nor its next (Feb), so nothing anchored the chain.

const TODAY = "2026-12-21";
const FILE = reportDates as unknown as ReportDatesFile;
const days = (sym: string) => (FILE.dates[sym] ?? []).map((x) => x[0]);

const sub = (rows: [form: string, items: string, accepted: string, acc: string][]) => ({
  filings: { recent: {
    form: rows.map((r) => r[0]), items: rows.map((r) => r[1]), acceptanceDateTime: rows.map((r) => r[2]),
    accessionNumber: rows.map((r) => r[3]), primaryDocument: rows.map(() => "x8k.htm"),
  } },
});

describe("0206 remaining: which 8-Ks date a report", () => {
  it("META: a results 8-K that also carries item 1.01 is kept; a spin-off 8-K (2.01) still isn't", () => {
    const f = resultsFilings(sub([
      ["8-K", "1.01,2.02,8.01,9.01", "2026-10-21T20:03:35.000Z", "0001628280-26-066700"], // Meta Q3 2026 + Class C charter
      ["8-K", "2.02,9.01", "2026-07-29T20:03:23.000Z", "0001628280-26-050596"],
      ["8-K", "1.01,2.01,2.02,9.01", "2026-06-29T10:00:00.000Z", "0000773840-26-000050"], // a spin (Honeywell-shaped)
    ]), TODAY);
    expect(f.map((x) => x.day)).toEqual(["2026-10-21", "2026-07-29"]);
    expect(f[0].agreement).toBe(true);
    expect(f[1].agreement).toBeUndefined();
  });

  it("review: on one day a plain results 8-K beats an earlier deal 8-K (the session stays the release's)", () => {
    const f = resultsFilings(sub([
      ["8-K", "2.02,9.01", "2026-10-21T20:05:00.000Z", "0000000002-26-000002"],
      ["8-K", "1.01,2.02,9.01", "2026-10-21T11:00:00.000Z", "0000000002-26-000001"],
    ]), TODAY);
    expect(f.map((x) => [x.filing, x.agreement])).toEqual([["0000000002-26-000002", undefined]]);
  });

  it("sideFiling: a deal 8-K or a preliminary 2.02 within a quarter of the results is the side filing; else both stay", () => {
    const rf = (day: string, extra: Partial<ResultsFiling> = {}): ResultsFiling => ({ filing: `0000000001-26-${day.replace(/-/g, "").slice(2)}`, accepted: `${day}T20:00:00Z`, day, min: 960, primaryDocument: "x.htm", ...extra });
    const gme = [rf("2026-09-08"), rf("2026-08-31", { agreement: true })];
    expect(sideFiling(gme[0], gme[1], false, false)?.day).toBe("2026-08-31");
    const nke = [rf("2026-06-30"), rf("2026-06-23")];
    expect(sideFiling(nke[0], nke[1], false, true)?.day).toBe("2026-06-23");
    expect(sideFiling(nke[0], nke[1], true, true)).toBeUndefined(); // can't tell: both stay, the chain stops there
    expect(sideFiling(nke[0], nke[1], false, false)).toBeUndefined(); // Tesla's deliveries (0211): undecided here
    // Review: a 1.01 results release beside a preliminary 2.02 keeps the release (the preliminary one is the side filing).
    const pre = [rf("2027-01-27", { agreement: true }), rf("2027-01-12")];
    expect(sideFiling(pre[0], pre[1], false, true)?.day).toBe("2027-01-12");
    const meta = [rf("2026-10-21", { agreement: true }), rf("2026-07-29")];
    expect(sideFiling(meta[0], meta[1], false, false)).toBeUndefined(); // a quarter apart: both are reports
  });

  it("preliminaryOnly reads the item 2.02 paragraph's first sentence (Nike's Jun 23 8-K), not a results 8-K's", () => {
    const nike = "Item 2.02. Results of Operations and Financial Condition On June 23, 2026, NIKE, Inc. (the “Company”) issued a press release providing certain preliminary information regarding its expected financial results for the fiscal quarter ended May 31, 2026. The text of the release is furnished herewith as Exhibit 99.1. Item 5.02. Departure of Directors";
    const results = "Item 2.02 Results of Operations and Financial Condition. On June 30, 2026, NIKE, Inc. issued a press release announcing its financial results for its fourth quarter and fiscal year ended May 31, 2026. The release notes preliminary tariff estimates.";
    expect(preliminaryOnly(nike)).toBe(true);
    expect(preliminaryOnly(results)).toBe(false);
    expect(preliminaryOnly("Item 5.02 Departure of Directors. preliminary")).toBe(false);
    // Hasbro's Apr 23 pre-announcement (the final release came May 20, the day Nasdaq's table dates Q1), zero-width space and all.
    expect(preliminaryOnly("Item 2.02\u200b Results of Operations and Financial Condition On April 23, 2026 , Hasbro, Inc. announced certain preliminary financial information for the fiscal quarter ended March 29, 2026.")).toBe(true);
  });

  it("XOM: results across the holding company's CIK and its predecessor's, newest first, each with its own CIK", () => {
    const f = resultsFilingsAcross([
      { cik: 2115436, submissions: sub([["8-K", "2.02,7.01", "2026-10-30T10:32:50.000Z", "0002115436-26-000018"], ["8-K", "2.02,7.01", "2026-07-31T10:31:39.000Z", "0002115436-26-000006"]]) },
      { cik: 34088, submissions: sub([["8-K", "2.02,7.01", "2026-05-01T10:31:52.000Z", "0000034088-26-000065"], ["8-K", "2.02,7.01", "2026-01-30T11:31:24.000Z", "0000034088-26-000033"]]) },
    ], TODAY);
    expect(f.map((x) => [x.day, x.cik])).toEqual([["2026-10-30", 2115436], ["2026-07-31", 2115436], ["2026-05-01", 34088], ["2026-01-30", 34088]]);
  });

  it("the committed file: META's Oct 21, no NKE Jun 23, XOM's four 2026 days, HD's five, and it validates", () => {
    expect(days("META").slice(0, 4)).toEqual(["2026-10-21", "2026-07-29", "2026-04-29", "2026-01-28"]);
    expect(days("NKE").slice(0, 4)).toEqual(["2026-12-17", "2026-10-01", "2026-06-30", "2026-03-31"]);
    expect(days("XOM").slice(0, 4)).toEqual(["2026-10-30", "2026-07-31", "2026-05-01", "2026-01-30"]);
    expect(days("HD").slice(0, 4)).toEqual(["2026-11-17", "2026-08-18", "2026-05-19", "2026-02-24"]);
    expect(validateReportDates(FILE)).toEqual([]);
  });
});

describe("0206 remaining: HD, anchored on our own settled day", () => {
  const settledDays = { days: { "2026-11-17": [{ s: "HD", d: "2026-11-17", h: "bmo", q: 3, y: 2027, eE: 3.9542, eA: 3.86 }] } } as any;
  const hdRows = (year: (i: number) => number, a0 = 3.86) => ["2026-10-31", "2026-07-31", "2026-04-30", "2026-01-31"].map((period, i) => ({ period, quarter: [3, 2, 1, 4][i], year: year(i), actual: [a0, 4.68, 3.56, 2.72][i] }));
  const src = { settled: {}, days: settledDays, filed: FILE };

  it("settledAnchor is the newest committed row with an actual, before today", () => {
    expect(settledAnchor("HD", settledDays, TODAY)).toEqual({ date: "2026-11-17", quarter: 3, year: 2027, epsActual: 3.86 });
    expect(settledAnchor("HD", settledDays, "2026-11-17")).toBeNull();
    expect(settledAnchor("LOW", settledDays, TODAY)).toBeNull();
    expect(settledAnchor("HD", settledDays, "2027-03-20")).toBeNull(); // review: older than a quarter never anchors
  });
  it("the calendar's 'Q3 2027' and the feed's 'Q3 2026' are one report when the actual matches; otherwise nothing is dated", () => {
    const a = settledAnchor("HD", settledDays, TODAY);
    const d = (rows: any[]) => dateQuarters("HD", rows, src, TODAY, { last: a }).map((x) => x?.date ?? null);
    expect(d(hdRows((i) => (i < 3 ? 2026 : 2025)))).toEqual(["2026-11-17", "2026-08-18", "2026-05-19", "2026-02-24"]);
    expect(d(hdRows((i) => (i < 3 ? 2027 : 2026)))).toEqual(["2026-11-17", "2026-08-18", "2026-05-19", "2026-02-24"]);
    expect(d(hdRows((i) => (i < 3 ? 2026 : 2025), 3.62))).toEqual([null, null, null, null]); // a year apart, other actual
    // Review: a feed one report behind (no Oct quarter yet: its newest is Q2) dates nothing from the Nov 17 anchor.
    expect(d(hdRows((i) => (i < 3 ? 2026 : 2025)).slice(1))).toEqual([null, null, null]);
  });
});

// The worker, with Nasdaq's earnings-surprise answering 503 (the 0206 condition) and the real committed data files.
function closes() {
  const timestamp: number[] = [], close: number[] = [];
  let px = 100;
  for (let t = Date.parse("2025-11-03T21:00:00Z"); t <= Date.parse("2026-12-19T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    px *= 1.001;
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
let FEED: any[] = [];
let EARNINGS: Record<string, any[]> = {};
let env: any, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const q4 = (periods: string[], labels: [number, number][], actual = [1.5, 1.4, 1.3, 1.2]) => periods.map((period, i) => ({ period, quarter: labels[i][0], year: labels[i][1], estimate: 1, actual: actual[i], surprisePercent: 4 }));
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: new MemKv() };
  (globalThis as any).caches = { default: new MemCache() };
  // tests/unit/setup.ts starts every test with an empty settled-days copy; HD's committed Nov 17 row, as in the file.
  (settledDaysFile as any).days["2026-11-17"] = [{ s: "HD", d: "2026-11-17", h: "bmo", q: 3, y: 2027, eE: 3.9542, eA: 3.86, rE: 44075069385, rA: 43398000000, t: 1, pr: "s" }];
  // As production served them on Dec 21: META's and XOM's next reports listed, NKE's March one, HD's none.
  FEED = [
    { symbol: "META", date: "2027-01-26", hour: "amc", quarter: 4, year: 2026 },
    { symbol: "XOM", date: "2027-01-29", hour: "bmo", quarter: 4, year: 2026 },
    { symbol: "NKE", date: "2027-03-19", hour: "amc", quarter: 3, year: 2027 },
  ].map((r) => ({ ...r, epsEstimate: 2, epsActual: null, revenueEstimate: 1e10, revenueActual: null }));
  const cal: [number, number][] = [[3, 2026], [2, 2026], [1, 2026], [4, 2025]];
  EARNINGS = {
    META: q4(["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"], cal),
    XOM: q4(["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"], cal, [4.23, 1.88, 1.76, 1.71]),
    NKE: q4(["2026-11-30", "2026-08-31", "2026-05-31", "2026-02-28"], [[2, 2027], [1, 2027], [4, 2026], [3, 2026]], [0.37, 0.49, 0.14, 0.35]), // Dec 17: its settled $0.37
    HD: q4(["2026-10-31", "2026-07-31", "2026-04-30", "2026-01-31"], cal, [3.86, 4.68, 3.56, 2.72]),
  };
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 503 });
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(EARNINGS[url.searchParams.get("symbol") ?? ""] ?? []));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); (settledDaysFile as any).days = {}; });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("0206 remaining: four dated moves on each sheet with Nasdaq down", () => {
  const cases: [string, string[], string][] = [
    ["META", ["2026-10-21", "2026-07-29", "2026-04-29", "2026-01-28"], "amc"],
    ["NKE", ["2026-12-17", "2026-10-01", "2026-06-30", "2026-03-31"], "amc"],
    ["XOM", ["2026-10-30", "2026-07-31", "2026-05-01", "2026-01-30"], "bmo"],
    ["HD", ["2026-11-17", "2026-08-18", "2026-05-19", "2026-02-24"], "bmo"],
  ];
  for (const [sym, want, session] of cases) {
    it(`${sym}: ${want.join(", ")}, ${session}, every move measured, no partial note`, async () => {
      const t = await get(`/api/ticker/${sym}`);
      expect(t.history.map((h: any) => h.date)).toEqual(want);
      expect(t.history.map((h: any) => h.session)).toEqual(want.map(() => session));
      expect(t.history.every((h: any) => typeof h.move === "number")).toBe(true);
      expect(t.history.map((h: any) => h.epsA)).toEqual(EARNINGS[sym].map((r) => r.actual)); // each quarter's own figure
      expect(t.warnings.join(" ")).not.toMatch(/past report dates|report dates? for|report times? for/i);
    });
  }
});
