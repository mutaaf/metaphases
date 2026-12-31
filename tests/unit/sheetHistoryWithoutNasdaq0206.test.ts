import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dateQuarters, validateReportDates, type ReportDatesFile } from "../../shared/pastDates";
import reportDates from "../../data/report-dates.json" with { type: "json" };
import worker from "../../worker/index";

// 0206: with Nasdaq's earnings-surprise table down, 16 of 18 big sheets lost their reaction history ("Past report dates
// unavailable — reaction history skipped.", "TYPICAL MOVE —"). The dates now come from the company's filings: our
// settled sessions (JPM's four bmo 8-Ks) first, then EDGAR's results 8-K days (data/report-dates.json: NFLX).

const TODAY = "2026-12-20";
const JPM_DAYS = ["2026-10-13", "2026-07-14", "2026-04-14", "2026-01-13"]; // bmo: the move is on the report day
const NFLX_DAYS = ["2026-10-20", "2026-07-16", "2026-04-16", "2026-01-20"]; // amc: the move is the next day
function closes() {
  const timestamp: number[] = [], close: number[] = [];
  let px = 100, bump: number | null = null;
  for (let t = Date.parse("2025-11-03T21:00:00Z"); t <= Date.parse("2026-12-18T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    const iso = d.toISOString().slice(0, 10);
    if (bump != null) { px *= 1 + bump / 100; bump = null; }
    if (JPM_DAYS.includes(iso)) px *= 1.02; // +2% on JPM's report days
    if (NFLX_DAYS.includes(iso)) bump = -3; // −3% the day after NFLX's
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
const BASE_FEED = [
  { symbol: "JPM", date: "2027-01-13", hour: "bmo" },
  { symbol: "NFLX", date: "2027-01-21", hour: "amc" },
].map((r) => ({ ...r, quarter: 4, year: 2026, epsEstimate: 5.1, epsActual: null, revenueEstimate: 4.5e10, revenueActual: null }));
const quarters = (periods: string[]) => periods.map((period, i) => ({ period, quarter: [3, 2, 1, 4][i], year: i < 3 ? 2026 : 2025, estimate: 5, actual: 5.2, surprisePercent: 4 }));
let EARNINGS: Record<string, any[]> = {};
let env: any, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
function stub() {
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 503 }); // the 0206 condition
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(EARNINGS[url.searchParams.get("symbol") ?? ""] ?? []));
    return new Response("{}", { status: 404 });
  }));
}
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: new MemKv() };
  (globalThis as any).caches = { default: new MemCache() };
  const q = quarters(["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"]);
  EARNINGS = { JPM: q, NFLX: q };
  FEED = [...BASE_FEED];
  stub();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("0206: the reaction history survives a Nasdaq outage", () => {
  it("JPM: four rows dated from its 8-Ks, before the open, with the report-day move and no partial note", async () => {
    const t = await get(`/api/ticker/JPM`);
    expect(t.history.map((h: any) => h.date)).toEqual(JPM_DAYS);
    expect(t.history.map((h: any) => h.session)).toEqual(["bmo", "bmo", "bmo", "bmo"]);
    for (const h of t.history) expect(h.move).toBeCloseTo(2, 2);
    expect(t.expectedMove).toBeCloseTo(2, 1);
    expect(t.warnings.join(" ")).not.toMatch(/past report dates|report dates? for/i);
  });

  it("NFLX (no settled entries): EDGAR's results 8-K days date it, after the close, with the next day's move", async () => {
    const t = await get(`/api/ticker/NFLX`);
    expect(t.history.map((h: any) => h.date)).toEqual(NFLX_DAYS);
    expect(t.history.map((h: any) => h.session)).toEqual(["amc", "amc", "amc", "amc"]);
    for (const h of t.history) expect(h.move).toBeCloseTo(-3, 2);
    expect(t.warnings.join(" ")).not.toMatch(/past report dates|report dates? for/i);
  });

  it("a quarter no source dates keeps its label and no move, and the note names only that quarter", async () => {
    EARNINGS.JPM = quarters(["2026-09-30", "2026-06-30", "2026-03-31", "2025-09-30"]).map((q, i) => (i === 3 ? { ...q, quarter: 3 } : q));
    const t = await get(`/api/ticker/JPM`);
    expect(t.history.map((h: any) => h.date)).toEqual([...JPM_DAYS.slice(0, 3), "Q3"]);
    expect(t.history[3].move).toBeNull();
    expect(t.history.slice(0, 3).every((h: any) => h.move != null)).toBe(true);
    expect(t.warnings).toContain("Report date for Q3 unavailable — its move skipped.");
    expect(t.warnings.join(" ")).not.toMatch(/reaction history skipped/);
  });

  it("review: two undated quarters with the same number are named by their quarter-end month", async () => {
    EARNINGS.JPM = quarters(["2026-09-30", "2026-06-30", "2025-09-30", "2024-09-30"]).map((q, i) => (i >= 2 ? { ...q, quarter: 3 } : q));
    const t = await get(`/api/ticker/JPM`);
    expect(t.warnings).toContain("Report dates for the quarter to 2025-09, the quarter to 2024-09 unavailable — their moves skipped.");
  });
});

it("bounce 1: NVDA (the feed's quarter-ends a quarter after its fiscal ones) pairs each quarter with its own report", async () => {
  // Finnhub labels NVDA's Oct-ending quarter with a later quarter-end; #399's window match gave Q2 the Nov 17 report.
  const NVDA_DAYS = ["2026-11-17", "2026-08-26", "2026-05-20", "2026-02-25"]; // data/report-dates.json, after the close
  FEED.push({ symbol: "NVDA", date: "2027-02-24", hour: "amc", quarter: 4, year: 2027, epsEstimate: 2.9, epsActual: null, revenueEstimate: 1.2e11, revenueActual: null });
  EARNINGS.NVDA = quarters(["2026-12-31", "2026-09-30", "2026-06-30", "2026-03-31"]).map((q, i) => ({ ...q, year: i < 3 ? 2027 : 2026, actual: [2.68, 2.22, 1.9, 1.7][i] }));
  const t = await get(`/api/ticker/NVDA`);
  const rows = t.history.filter((h: any) => h.epsA != null);
  expect(rows.map((h: any) => [h.date, h.epsA])).toEqual([["2026-11-17", 2.68], ["2026-08-26", 2.22], ["2026-05-20", 1.9], ["2026-02-25", 1.7]]);
  expect(rows.map((h: any) => h.date)).toEqual(NVDA_DAYS);
});

it("review: anchored on the calendar's last report (JPM's Oct 13 row with its actual): same four days, the last row appended once", async () => {
  FEED.push({ symbol: "JPM", date: "2026-10-13", hour: "bmo", quarter: 3, year: 2026, epsEstimate: 5, epsActual: 5.2, revenueEstimate: 4.5e10, revenueActual: 4.6e10 });
  const t = await get(`/api/ticker/JPM`);
  expect(t.history.map((h: any) => h.date)).toEqual(JPM_DAYS);
  for (const h of t.history) expect(h.move).toBeCloseTo(2, 2);
  expect(t.warnings.join(" ")).not.toMatch(/past report dates|report dates? for/i);
});

describe("0206 bounce 1: dateQuarters aligns by order, never by the feed's period", () => {
  const F = (sym: string, list: [string, number][]): ReportDatesFile => ({ dates: { [sym]: list.map(([d, m], i) => [d, `0000000001-26-00000${i}`, m]) } });
  const src = (filed: ReportDatesFile, settled: any = {}, days: any = { days: {} }, extra: string[] = []) => ({ settled, days, filed, extra });
  const NV = F("NVDA", [["2026-11-17", 980], ["2026-08-26", 981], ["2026-05-20", 981], ["2026-02-25", 991], ["2025-11-19", 980]]);
  const nvRows = ["2026-12-31", "2026-09-30", "2026-06-30", "2026-03-31"].map((period, i) => ({ period, quarter: [3, 2, 1, 4][i], year: i < 3 ? 2027 : 2026, actual: [2.68, 2.22, 1.9, 1.7][i] }));
  const nvNext = { date: "2027-02-24", quarter: 4, year: 2027 };
  const dates = (xs: any[]) => xs.map((x) => x?.date ?? null);
  // Calendar-quarter company XYZ: reports ~5 weeks after its quarters.
  const xyRows = (n: number, from = 0) => [["2026-09-30", 3, 2026], ["2026-06-30", 2, 2026], ["2026-03-31", 1, 2026], ["2025-12-31", 4, 2025]].slice(from, from + n).map(([period, quarter, year]) => ({ period, quarter, year, actual: 1 }));

  it("NVDA-shaped periods, anchored on the next report: the newest day takes the newest quarter (fails on #399's window match)", () => {
    expect(dates(dateQuarters("NVDA", nvRows, src(NV), TODAY, { next: nvNext }))).toEqual(["2026-11-17", "2026-08-26", "2026-05-20", "2026-02-25"]);
  });
  it("with neither the last nor the next report on the calendar, nothing is dated", () => {
    expect(dates(dateQuarters("NVDA", nvRows, src(NV), TODAY))).toEqual([null, null, null, null]);
  });
  it("anchored on the calendar's last report when it is the feed's newest quarter (by quarter, or by actual when a quarter is unknown)", () => {
    const a = { date: "2026-11-17", quarter: 3, year: 2027, epsActual: 2.68 };
    expect(dates(dateQuarters("NVDA", nvRows, src(NV, {}, { days: {} }, ["2026-11-17"]), TODAY, { last: a }))[1]).toBe("2026-08-26");
    expect(dates(dateQuarters("NVDA", nvRows, src(NV), TODAY, { last: { date: "2026-11-17", epsActual: 2.68 } }))[0]).toBe("2026-11-17");
  });
  it("review C: a feed one report behind with a flat EPS (same actual, other quarter) dates nothing", () => {
    const f = F("KO", [["2026-10-27", 380], ["2026-07-28", 380], ["2026-04-28", 380], ["2026-02-10", 380]]);
    const rows = xyRows(3, 1).map((r) => ({ ...r, actual: 0.7 }));
    // 0218 review: the anchor's actual equals the feed's newest, so it may be the same report under another label: closed.
    expect(dates(dateQuarters("KO", rows, src(f), TODAY, { last: { date: "2026-10-27", quarter: 3, year: 2026, epsActual: 0.7 } }))).toEqual([null, null, null]);
    // 0218: with a different actual, the last report (Q3) is the quarter after the feed's newest (Q2): each takes its own day.
    expect(dates(dateQuarters("KO", rows, src(f), TODAY, { last: { date: "2026-10-27", quarter: 3, year: 2026, epsActual: 0.8 } }))).toEqual(["2026-07-28", "2026-04-28", "2026-02-10"]);
  });
  it("review A: NVDA's feed one report behind (no Oct quarter yet) never takes the Nov 17 day", () => {
    expect(dates(dateQuarters("NVDA", nvRows.slice(1), src(NV), "2026-11-26", { next: nvNext }))).toEqual([null, null, null]);
    // 0218: the Nov 17 report (Q3 FY2027) is the quarter after the feed's newest (Q2): Q2 takes Aug 26, its own report.
    const got = dates(dateQuarters("NVDA", nvRows.slice(1), src(NV), "2026-11-26", { last: { date: "2026-11-17", quarter: 3, year: 2027, epsActual: 2.68 } }));
    expect(got).toEqual(["2026-08-26", "2026-05-20", "2026-02-25"]);
    expect(got).not.toContain("2026-11-17");
  });
  it("review B: our newest report missing (Nov 5 not known yet) dates nothing, never the report before", () => {
    const f = F("XYZ", [["2026-08-06", 380], ["2026-05-07", 380], ["2026-02-05", 380], ["2025-11-06", 380]]);
    expect(dates(dateQuarters("XYZ", xyRows(4), src(f), "2026-11-12", { next: { date: "2027-02-04", quarter: 4, year: 2026 } }))).toEqual([null, null, null, null]);
    // META today: its Oct 2026 8-K isn't in data/report-dates.json.
    const meta = F("META", [["2026-07-29", 963], ["2026-04-29", 965], ["2026-01-28", 964]]);
    expect(dates(dateQuarters("META", xyRows(3), src(meta), TODAY, { next: { date: "2027-01-27", quarter: 4, year: 2026 } }))).toEqual([null, null, null]);
    // The same file before the Oct report: all three in order.
    expect(dates(dateQuarters("META", xyRows(3, 1), src(meta), "2026-09-27", { next: { date: "2026-10-28", quarter: 3, year: 2026 } }))).toEqual(["2026-07-29", "2026-04-29", "2026-01-28"]);
  });
  it("a next report that isn't the quarter after the feed's newest dates nothing", () => {
    const f = F("XYZ", [["2026-11-05", 380], ["2026-08-06", 380]]);
    expect(dates(dateQuarters("XYZ", xyRows(2), src(f), TODAY, { next: { date: "2027-02-04", quarter: 1, year: 2027 } }))).toEqual([null, null]);
    expect(dates(dateQuarters("XYZ", xyRows(2), src(f), TODAY, { next: { date: "2027-02-04", quarter: 4, year: 2026 } }))).toEqual(["2026-11-05", "2026-08-06"]);
  });
  it("two days closer than a quarter (two same-session 2.02s, Nike's second 2.02) stop the chain before them", () => {
    const same = F("TSLA", [["2026-10-21", 1001], ["2026-10-02", 990], ["2026-07-22", 995], ["2026-07-02", 985]]);
    expect(dates(dateQuarters("TSLA", xyRows(2), src(same), TODAY, { next: { date: "2027-01-27", quarter: 4, year: 2026 } }))).toEqual([null, null]);
    // 0211: Tesla's real pattern (morning deliveries 8-K three weeks before every after-close results 8-K) dates the results.
    const ts = F("TSLA", [["2026-10-21", 1001], ["2026-10-02", 544], ["2026-07-22", 995], ["2026-07-02", 541]]);
    expect(dates(dateQuarters("TSLA", xyRows(2), { ...src(ts), habit: "amc" as const }, TODAY, { next: { date: "2027-01-27", quarter: 4, year: 2026 } }))).toEqual(["2026-10-21", "2026-07-22"]);
    const nk = F("NKE", [["2026-12-17", 975], ["2026-10-01", 975], ["2026-06-30", 975], ["2026-06-23", 984], ["2026-03-31", 975]]);
    const nRows = ["2026-11-30", "2026-08-31", "2026-05-31", "2026-02-28"].map((period, i) => ({ period, quarter: [2, 1, 4, 3][i], year: i < 2 ? 2027 : 2026, actual: 0.5 }));
    // 0248: Nike's Jun 23 / Jun 30 pair (a fourth quarter, both a fair step from Oct 1 and Mar 31, 9 minutes apart) stays
    // undated, but no longer stops the chain: Mar 31, a quarter before both, dates the quarter after it.
    expect(dates(dateQuarters("NKE", nRows, src(nk), TODAY, { last: { date: "2026-12-17", quarter: 2, year: 2027 } }))).toEqual(["2026-12-17", "2026-10-01", null, "2026-03-31"]);
  });
  it("a feed that skips a quarter stops the chain there; an 8-K before 9:30 ET is before the open, at or after 4 p.m. after the close", () => {
    const f = F("XYZ", [["2026-10-22", 380], ["2026-07-23", 1000], ["2026-04-22", 700]]);
    const rows = [{ period: "2026-09-30", quarter: 3, year: 2026 }, { period: "2026-06-30" }, { period: "2025-12-31" }];
    const r = dateQuarters("XYZ", rows, src(f), TODAY, { next: { date: "2027-01-21", quarter: 4, year: 2026 } });
    expect(r).toEqual([{ date: "2026-10-22", from: "edgar", session: "bmo" }, { date: "2026-07-23", from: "edgar", session: "amc" }, null]);
    const mid = dateQuarters("XYZ", [rows[0], rows[1], { period: "2026-03-31" }], src(f), TODAY, { next: { date: "2027-01-21", quarter: 4, year: 2026 } });
    expect(mid[2]).toEqual({ date: "2026-04-22", from: "edgar" }); // 11:40 a.m.: no session from the filing
  });
  it("an EDGAR date never overrides our settled day for the same report, even when they disagree", () => {
    const f = F("XYZ", [["2026-10-22", 380], ["2026-07-23", 1000]]);
    const next = { next: { date: "2027-01-28", quarter: 4, year: 2026 } };
    const days = { days: { "2026-10-28": [{ s: "XYZ", d: "2026-10-28", h: "amc", eE: 1, eA: 1.1 }] } };
    expect(dateQuarters("XYZ", xyRows(2), src(f, {}, days), TODAY, next)).toEqual([{ date: "2026-10-28", from: "settled" }, { date: "2026-07-23", from: "edgar", session: "amc" }]);
    // A committed day with no figures in is no report.
    const none = { days: { "2026-10-28": [{ s: "XYZ", d: "2026-10-28", h: "amc", eE: 1, eA: null, rA: null }] } };
    expect(dateQuarters("XYZ", xyRows(1), src(f, {}, none), TODAY, next)[0]?.from).toBe("edgar");
  });
  it("a malformed file entry is skipped, never thrown on", () => {
    const f = { dates: { XYZ: ["2026-10-22", null, ["2026-10-22", "0000000001-26-000004", 380]] } } as any;
    expect(dateQuarters("XYZ", xyRows(1), { settled: {}, days: { days: {} }, filed: f }, TODAY, { next: { date: "2027-01-21", quarter: 4, year: 2026 } })[0]?.date).toBe("2026-10-22");
  });
  it("the committed EDGAR file passes its validator", () => {
    expect(validateReportDates(reportDates)).toEqual([]);
  });
});
