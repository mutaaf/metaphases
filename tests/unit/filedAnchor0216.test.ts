import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dateQuarters, filedAnchor, knownReportDays, REPORT_STEP } from "../../shared/pastDates";
import reportDates from "../../data/report-dates.json" with { type: "json" };
import settledSessions from "../../data/settled-sessions.json" with { type: "json" };
import fiscalChanges from "../../data/fiscal-changes.json" with { type: "json" };
import worker from "../../worker/index";

// 0216 (critique 2026-12-22 19:00): RTX, Teledyne, Hut 8 and Domino's showed no reaction history ("Report dates for Q3,
// Q2, Q1, Q4 unavailable — their moves skipped") though data/report-dates.json holds all four of their report days. With
// no calendar report (RTX's next undated, Hut 8's none; Domino's Feb 22 is 132 days on, past the into-Q4 cap) and no
// settled-days row, nothing anchored the chain. The committed days now anchor themselves (filedAnchor), guarded by the
// feed's own quarter-end.

const TODAY = "2026-12-22";
const SRC = { settled: settledSessions as any, days: null, filed: reportDates as any };
const cal = (periods: string[], actual = [1.5, 1.4, 1.3, 1.2]) => periods.map((period, i) => ({ period, quarter: Math.ceil(+period.slice(5, 7) / 3), year: +period.slice(0, 4), estimate: 1, actual: actual[i], surprisePercent: 4 }));
const CAL4 = ["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"];
const dates = (sym: string, rows: any[], src: any = SRC, today = TODAY) => {
  const a = filedAnchor(sym, rows, src, today);
  return a ? dateQuarters(sym, rows, src, today, { last: a }).map((x) => x?.date ?? null) : null;
};

describe("0216: filedAnchor dates the feed's quarters from the committed report days", () => {
  it("RTX, TDY, HUT: all four quarters, in order", () => {
    expect(dates("RTX", cal(CAL4))).toEqual(["2026-10-20", "2026-07-23", "2026-04-21", "2026-01-27"]);
    expect(dates("TDY", cal(["2026-09-27", "2026-06-28", "2026-03-29", "2025-12-28"]))).toEqual(["2026-10-21", "2026-07-22", "2026-04-22", "2026-01-21"]);
    expect(dates("HUT", cal(CAL4))).toEqual(["2026-11-04", "2026-08-04", "2026-05-06", "2026-02-25"]);
  });
  it("DPZ: its next report 132 days on fails the next anchor, and the filed anchor dates all four", () => {
    // Domino's fiscal 2025 ended Dec 28, 2025 (16-week Q4); the feed labels its quarters as calendar ones.
    const rows = cal(["2026-09-06", "2026-06-14", "2026-03-22", "2025-12-28"]);
    expect(dateQuarters("DPZ", rows, SRC, TODAY, { next: { date: "2027-02-22", quarter: 4, year: 2026 } }).every((x) => x === null)).toBe(true);
    expect(dates("DPZ", rows)).toEqual(["2026-10-13", "2026-07-20", "2026-04-27", "2026-02-23"]);
  });
  it("a feed one report behind dates nothing (the newest day is 98+ days past its quarter-end)", () => {
    expect(dates("RTX", cal(CAL4.slice(1)))).toBeNull();
  });
  it("a file missing its newest 8-K dates nothing (the newest day falls before the feed's quarter-end)", () => {
    const filed = { dates: { RTX: (reportDates as any).dates.RTX.slice(1) } };
    expect(dates("RTX", cal(CAL4), { settled: {}, days: null, filed })).toBeNull();
  });
  it("an offset fiscal year's label never anchors (its period can't place the quarter: HD, NVDA)", () => {
    const hd = ["2026-10-31", "2026-07-31", "2026-04-30", "2026-01-31"].map((period, i) => ({ period, quarter: [3, 2, 1, 4][i], year: i < 3 ? 2026 : 2025, actual: 1 }));
    expect(filedAnchor("HD", hd, SRC, TODAY)).toBeNull();
    const nvda = ["2026-10-26", "2026-07-27", "2026-04-26", "2026-01-25"].map((period, i) => ({ period, quarter: [3, 2, 1, 4][i], year: i < 3 ? 2027 : 2026, actual: 1 }));
    expect(filedAnchor("NVDA", nvda, SRC, TODAY)).toBeNull();
  });
  it("review: a side 2.02 in the weeks before the results never anchors (HON's Dec 22, 2025)", () => {
    const hon = { settled: {}, days: null, filed: { dates: { HON: [["2025-12-22", "0000773840-25-000125", 365], ["2025-10-23", "0000773840-25-000100", 362], ["2025-07-24", "0000773840-25-000080", 362], ["2025-04-24", "0000773840-25-000050", 362]] } } };
    const rows = cal(["2025-09-30", "2025-06-30", "2025-03-31", "2024-12-31"]);
    expect(filedAnchor("HON", rows, hon as any, "2026-01-10")).toBeNull(); // 83 days past Sep 30; its reports come 23–24 days on
    // BIIB in the committed file: its Jul 1 2.02, before the Jul 29 results, on Jul 15 with the feed's newest still Q1.
    expect(filedAnchor("BIIB", cal(["2026-03-31", "2025-12-31", "2025-09-30", "2025-06-30"]), SRC, "2026-07-15")).toBeNull();
    // And a dated next report under a quarter after the newest day keeps the next anchor's refusal.
    expect(filedAnchor("RTX", cal(CAL4), SRC, TODAY, { date: "2026-12-01", quarter: 4, year: 2026 })).toBeNull();
    expect(filedAnchor("RTX", cal(CAL4), SRC, TODAY, { date: "2027-01-27", quarter: 4, year: 2026 })).not.toBeNull();
  });
  it("a newest day more than 135 days old never anchors (the file may be missing a report)", () => {
    expect(filedAnchor("RTX", cal(CAL4), SRC, "2027-03-10")).toBeNull();
  });
});

describe("0216: every universe company with four unambiguous committed days gets at least 3 of 4 feed quarters dated", () => {
  const QE = ["03-31", "06-30", "09-30", "12-31"];
  // The feed as Finnhub lists a calendar-year company: consecutive calendar quarter-ends, the newest ending before its report.
  const feedFor = (newest: string, n: number) => {
    let y = +newest.slice(0, 4), q = 3;
    while (q >= 0 && Date.parse(`${y}-${QE[q]}`) > Date.parse(newest) - 5 * 864e5) q--;
    if (q < 0) { y--; q = 3; }
    return Array.from({ length: n }, (_, i) => { const qi = q - i, yy = y + Math.floor(qi / 4); return `${yy}-${QE[((qi % 4) + 4) % 4]}`; });
  };
  // Fiscal years that don't end in December (10-K): a calendar-shaped feed doesn't fit them, and the real feed's labels fail
  // calendarPeriod, so they never anchor here (null is right). CLSK moved its year end (Sep → Dec) in 2026.
  const OFFSET_FY = new Set(["CLSK", "CTAS", "J", "NDSN", "STZ", "TSN"]);
  const checkedDays = (fn: (sym: string, days: { date: string }[]) => void) => {
    const fc = fiscalChanges as any;
    for (const [sym, list] of Object.entries((reportDates as any).dates as Record<string, [string][]>)) {
      if (fc.companies?.[sym] || fc[sym] || OFFSET_FY.has(sym)) continue;
      if (list.filter((x) => (Date.parse(TODAY) - Date.parse(x[0])) / 864e5 <= 400).length < 4) continue;
      const days = knownReportDays(sym, SRC, TODAY).slice(0, 4);
      if (days.length < 4) continue;
      if (days.some((d, i) => i > 0 && (Date.parse(days[i - 1].date) - Date.parse(d.date)) / 864e5 < REPORT_STEP.min)) continue;
      fn(sym, days);
    }
  };
  it("review: a feed one report behind never anchors, for any of them", () => {
    const wrong: string[] = [];
    checkedDays((sym, days) => {
      const rows = cal(feedFor(days[1].date, 3)); // the feed's newest is the quarter reported on days[1]
      if (filedAnchor(sym, rows, SRC, TODAY)) wrong.push(sym);
    });
    expect(wrong).toEqual([]);
  });
  it("no RTX-shaped company is left undated", () => {
    const failed: string[] = [];
    let checked = 0;
    // Two days closer than a quarter are ambiguous by design (0206/0211: which was the results?): not this ticket's case.
    checkedDays((sym, days) => {
      checked++;
      const got = dates(sym, cal(feedFor(days[0].date, 4)));
      if (!got || got.filter(Boolean).length < 3) failed.push(`${sym}: ${JSON.stringify(got)} from ${days.map((d) => d.date).join(", ")}`);
    });
    expect(checked).toBeGreaterThan(400);
    expect(failed).toEqual([]);
  });
});

// The worker, with Nasdaq's earnings-surprise answering 503 and no calendar report for RTX or HUT (DPZ's next 132 days on).
function closes() {
  const timestamp: number[] = [], close: number[] = [];
  let px = 100;
  for (let t = Date.parse("2025-11-03T21:00:00Z"); t <= Date.parse("2026-12-21T21:00:00Z"); t += 86400000) {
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
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: new MemKv() };
  (globalThis as any).caches = { default: new MemCache() };
  FEED = [{ symbol: "DPZ", date: "2027-02-22", hour: "bmo", quarter: 4, year: 2026, epsEstimate: 5, epsActual: null, revenueEstimate: 1.5e9, revenueActual: null }];
  EARNINGS = { RTX: cal(CAL4), TDY: cal(["2026-09-27", "2026-06-28", "2026-03-29", "2025-12-28"]), HUT: cal(CAL4, [-0.1, 0.2, -0.3, 0.4]), DPZ: cal(["2026-09-06", "2026-06-14", "2026-03-22", "2025-12-28"]) };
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
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("0216: the sheets date all four moves with Nasdaq down and no calendar anchor", () => {
  const cases: [string, string[]][] = [
    ["RTX", ["2026-10-20", "2026-07-23", "2026-04-21", "2026-01-27"]],
    ["TDY", ["2026-10-21", "2026-07-22", "2026-04-22", "2026-01-21"]],
    ["HUT", ["2026-11-04", "2026-08-04", "2026-05-06", "2026-02-25"]],
    ["DPZ", ["2026-10-13", "2026-07-20", "2026-04-27", "2026-02-23"]],
  ];
  for (const [sym, want] of cases) {
    it(`${sym}: ${want.join(", ")}, every move measured, no "unavailable" note`, async () => {
      const t = await get(`/api/ticker/${sym}`);
      expect(t.history.map((h: any) => h.date)).toEqual(want);
      expect(t.history.every((h: any) => typeof h.move === "number")).toBe(true);
      expect(t.history.map((h: any) => h.epsA)).toEqual(EARNINGS[sym].map((r) => r.actual));
      expect(t.warnings.join(" ")).not.toMatch(/unavailable — (their|its) moves? skipped/i);
    });
  }
});
