import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dateForQuarter, validateReportDates, type ReportDatesFile } from "../../shared/pastDates";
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
const FEED = [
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

describe("0206: dateForQuarter", () => {
  const filed: ReportDatesFile = { dates: { XYZ: [["2026-10-22", "0000000001-26-000004", 380], ["2026-07-23", "0000000001-26-000003", 1000], ["2026-07-02", "0000000001-26-000002", 540]] } };
  const src = (settled: any = {}, days: any = { days: {} }) => ({ settled, days, filed });
  it("reads EDGAR when nothing of ours dates the quarter; an 8-K before 9:30 ET settles before the open", () => {
    expect(dateForQuarter("XYZ", "2026-09-30", src(), TODAY)).toEqual({ date: "2026-10-22", from: "edgar", bmo: true });
  });
  it("two EDGAR candidates (a deliveries 8-K, then results) leave the quarter undated", () => {
    expect(dateForQuarter("XYZ", "2026-06-30", src(), TODAY)).toBeNull();
  });
  it("an EDGAR date never overrides our settled day for the quarter, even when they disagree", () => {
    const days = { days: { "2026-10-28": [{ s: "XYZ", d: "2026-10-28", h: "amc", eE: 1, eA: 1.1 }] } };
    expect(dateForQuarter("XYZ", "2026-09-30", src({}, days), TODAY)).toEqual({ date: "2026-10-28", from: "settled" });
    const settled = { XYZ: [{ date: "2026-07-23", hour: "amc" }] };
    expect(dateForQuarter("XYZ", "2026-06-30", src(settled), TODAY)?.date).toBe("2026-07-23");
  });
  it("a committed day with no figures in is no report; a report one quarter off is outside the window", () => {
    const days = { days: { "2026-10-28": [{ s: "XYZ", d: "2026-10-28", h: "amc", eE: 1, eA: null, rA: null }] } };
    expect(dateForQuarter("XYZ", "2026-09-30", src({}, days), TODAY)?.from).toBe("edgar");
    expect(dateForQuarter("XYZ", "2026-03-31", src(), TODAY)).toBeNull();
    expect(dateForQuarter("XYZ", "Q3", src(), TODAY)).toBeNull();
  });
  it("review: our one day doesn't hide a second report EDGAR sees in the window (an offset quarter-end): undated", () => {
    const days = { days: { "2026-12-14": [{ s: "XYZ", d: "2026-12-14", h: "amc", eE: 1, eA: 1.1 }] } };
    const f: ReportDatesFile = { dates: { XYZ: [["2026-12-14", "0000000001-26-000009", 970], ["2026-09-10", "0000000001-26-000008", 970]] } };
    expect(dateForQuarter("XYZ", "2026-09-30", { settled: {}, days, filed: f }, TODAY)).toBeNull();
    // The same report a day apart in the two sources is one candidate, and ours wins.
    const g: ReportDatesFile = { dates: { XYZ: [["2026-12-13", "0000000001-26-000009", 970]] } };
    expect(dateForQuarter("XYZ", "2026-11-30", { settled: {}, days, filed: g }, TODAY)).toEqual({ date: "2026-12-14", from: "settled" });
  });
  it("review: a malformed file entry is skipped, never thrown on", () => {
    const f = { dates: { XYZ: ["2026-10-22", null, ["2026-10-22", "0000000001-26-000004", 380]] } } as any;
    expect(dateForQuarter("XYZ", "2026-09-30", { settled: {}, days: { days: {} }, filed: f }, TODAY)?.date).toBe("2026-10-22");
  });
  it("the committed EDGAR file passes its validator", () => {
    expect(validateReportDates(reportDates)).toEqual([]);
  });
});
