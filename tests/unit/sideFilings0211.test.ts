import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import reportDates from "../../data/report-dates.json" with { type: "json" };
import { dateQuarters, dropSideFilings, knownReportDays, reportDatesToKeep, type PastDate, type ReportDatesFile } from "../../shared/pastDates";
import worker from "../../worker/index";

// 0211 (critique 2026-12-21): with Nasdaq failing, Tesla's sheet dated none of its four quarters ("Report dates for Q3,
// Q2, Q1, Q4 unavailable") and AbbVie's one. Each quarter has a second item 2.02 8-K about three weeks before the results:
// Tesla's deliveries (about 9:00 a.m. ET) before its after-close results, AbbVie's evening IPR&D 8-K before its morning
// results. Two days closer than a quarter read as ambiguous, so the chain stopped at once.

const TODAY = "2026-12-21";
const FILE = reportDates as unknown as ReportDatesFile;
const dates = (xs: (PastDate | null)[]) => xs.map((x) => x?.date ?? null);
const src = (filed: ReportDatesFile["dates"], habit?: "bmo" | "amc") => ({ settled: {}, days: null, filed: { dates: filed }, habit });
const feed = (periods: string[], labels: [number, number][]) => periods.map((period, i) => ({ period, quarter: labels[i][0], year: labels[i][1], actual: 1 + i / 10 }));
const CAL: [number, number][] = [[3, 2026], [2, 2026], [1, 2026], [4, 2025]];
const ENDS = ["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"];

describe("0211: a side 2.02 every quarter doesn't hide the results day", () => {
  it("Tesla-shaped: after-close results each about three weeks after a morning deliveries 8-K date all four quarters", () => {
    const tsla = src({ TSLA: FILE.dates.TSLA }, "amc");
    const out = dateQuarters("TSLA", feed(ENDS, CAL), tsla, TODAY, { next: { date: "2027-01-27", quarter: 4, year: 2026 } });
    expect(dates(out)).toEqual(["2026-10-21", "2026-07-22", "2026-04-22", "2026-01-28"]);
    expect(out.map((x) => x?.session)).toEqual(["amc", "amc", "amc", "amc"]);
    expect(knownReportDays("TSLA", tsla, TODAY).map((d) => d.date)).not.toContain("2026-10-02");
  });

  it("AbbVie-shaped: morning results each about 25 days after an evening 8-K date all four quarters, before the open", () => {
    const abbv = src({ ABBV: FILE.dates.ABBV }, "bmo");
    const out = dateQuarters("ABBV", feed(ENDS, CAL), abbv, TODAY, { next: { date: "2027-02-02", quarter: 4, year: 2026 } });
    expect(dates(out)).toEqual(["2026-10-30", "2026-07-31", "2026-04-29", "2026-02-04"]);
    expect(out.map((x) => x?.session)).toEqual(["bmo", "bmo", "bmo", "bmo"]);
  });

  const row = (date: string, session?: "bmo" | "amc", from: "edgar" | "settled" = "edgar"): PastDate => ({ date, from, ...(session ? { session } : {}) });
  it("two equally plausible filings (same session) stay: the quarter is undated", () => {
    const same = [row("2026-10-21", "amc"), row("2026-10-02", "amc"), row("2026-07-22", "amc"), row("2026-07-02", "amc")];
    expect(dropSideFilings(same, "amc")).toEqual(same);
    const filed = { X: [["2026-10-21", "0000000001-26-000004", 990], ["2026-10-02", "0000000001-26-000003", 990], ["2026-07-22", "0000000001-26-000002", 990], ["2026-07-02", "0000000001-26-000001", 990]] as any };
    expect(dates(dateQuarters("X", feed(ENDS, CAL).slice(0, 2), src(filed, "amc"), TODAY, { next: { date: "2027-01-27", quarter: 4, year: 2026 } }))).toEqual([null, null]);
  });

  it("a pattern that doesn't repeat, a mixed pattern, a too-close lead, a three-day cluster or a session-less day changes nothing", () => {
    const nikeLike = [row("2026-12-17", "amc"), row("2026-09-30", "amc"), row("2026-06-30", "amc"), row("2026-06-10", "bmo"), row("2026-03-31", "amc")];
    expect(dropSideFilings(nikeLike, "amc")).toEqual(nikeLike); // one pair alone
    const mixed = [row("2026-10-21", "amc"), row("2026-10-02", "bmo"), row("2026-07-22", "bmo"), row("2026-07-02", "amc")];
    expect(dropSideFilings(mixed, "amc")).toEqual(mixed); // the later day isn't the same session in both
    const close = [row("2026-10-21", "amc"), row("2026-10-14", "bmo"), row("2026-07-22", "amc"), row("2026-07-02", "bmo")];
    expect(dropSideFilings(close, "amc")).toEqual(close); // a week's lead (Nike's preliminary 8-K) is no side-filing pattern
    const three = [row("2026-10-21", "amc"), row("2026-10-10", "bmo"), row("2026-10-02", "bmo"), row("2026-07-22", "amc"), row("2026-07-02", "bmo")];
    expect(dropSideFilings(three, "amc")).toEqual(three);
    const untimed = [row("2026-10-21", "amc"), row("2026-10-02"), row("2026-07-22", "amc"), row("2026-07-02", "bmo")];
    expect(dropSideFilings(untimed, "amc")).toEqual(untimed); // a market-hours filing settles nothing
    const oddLone = [row("2026-10-21", "amc"), row("2026-10-02", "bmo"), row("2026-07-22", "amc"), row("2026-07-02", "bmo"), row("2026-04-02", "bmo"), row("2026-01-28", "amc")];
    expect(dropSideFilings(oddLone, "amc")).toEqual(oddLone); // a lone side-session day inside the run: maybe that quarter's results
    const ownEarlier = [row("2026-10-21", "amc"), row("2026-10-02", "bmo", "settled"), row("2026-07-22", "amc"), row("2026-07-02", "bmo")];
    expect(dropSideFilings(ownEarlier, "amc")).toEqual(ownEarlier); // our own settled day is never dropped
  });

  it("review: without the company's habit, or against it, nothing is dropped (a side 2.02 AFTER bmo results keeps the results)", () => {
    const tsla = [row("2026-10-21", "amc"), row("2026-10-02", "bmo"), row("2026-07-22", "amc"), row("2026-07-02", "bmo")];
    expect(dropSideFilings(tsla)).toEqual(tsla);
    expect(dropSideFilings(tsla, "")).toEqual(tsla);
    expect(dropSideFilings(tsla, "dmh")).toEqual(tsla);
    const after = [row("2026-11-20", "amc"), row("2026-10-28", "bmo"), row("2026-08-20", "amc"), row("2026-07-29", "bmo")];
    expect(dropSideFilings(after, "bmo")).toEqual(after); // the later day isn't the habit's session: never read as results
    const filed = { Y: after.map((d, i) => [d.date, `0000000002-26-00000${i}`, d.session === "amc" ? 990 : 400]) as any };
    expect(dates(dateQuarters("Y", feed(ENDS, CAL).slice(0, 2), src(filed, "bmo"), TODAY, { next: { date: "2027-01-27", quarter: 4, year: 2026 } }))).toEqual([null, null]);
  });

  it("review: the next quarter's side filing already out (Tesla's Jan 2 deliveries 8-K before its Jan 27 results) still dates all four", () => {
    const filed = { TSLA: [["2027-01-02", "0001628280-27-000001", 545], ...FILE.dates.TSLA] as any };
    const out = dateQuarters("TSLA", feed(ENDS, CAL), src(filed, "amc"), "2027-01-10", { next: { date: "2027-01-27", quarter: 4, year: 2026 } });
    expect(dates(out)).toEqual(["2026-10-21", "2026-07-22", "2026-04-22", "2026-01-28"]);
    // and the oldest kept filing a side one (its results fell off the file): dropped, nothing shifts
    const oldest = { TSLA: [...FILE.dates.TSLA, ["2026-01-02", "0001628280-26-000001", 545]] as any };
    expect(dates(dateQuarters("TSLA", feed(ENDS, CAL), src(oldest, "amc"), TODAY, { next: { date: "2027-01-27", quarter: 4, year: 2026 } }))).toEqual(["2026-10-21", "2026-07-22", "2026-04-22", "2026-01-28"]);
  });

  it("live check: our own settled results day's session outranks a projected feed hour (ABBV's projected Feb 2 read amc)", () => {
    const days = { days: { "2026-10-30": [{ s: "ABBV", d: "2026-10-30", h: "bmo", q: 3, y: 2026, eE: 3.74, eA: 3.82 }] } } as any;
    const abbv = { settled: {}, days, filed: { dates: { ABBV: FILE.dates.ABBV } }, habit: "amc" as const };
    const out = dateQuarters("ABBV", feed(ENDS, CAL), abbv, TODAY, { next: { date: "2027-02-02", quarter: 4, year: 2026 } });
    expect(dates(out)).toEqual(["2026-10-30", "2026-07-31", "2026-04-29", "2026-02-04"]);
    expect(out.map((x) => x?.session)).toEqual(["bmo", "bmo", "bmo", "bmo"]);
    // without our settled day, the feed's wrong hour still blocks the drop (nothing guessed)
    expect(dates(dateQuarters("ABBV", feed(ENDS, CAL), { ...abbv, days: null }, TODAY, { next: { date: "2027-02-02", quarter: 4, year: 2026 } }))).toEqual([null, null, null, null]);
  });

  it("the dates file keeps six filings, or up to eight until they span four reports", () => {
    expect(reportDatesToKeep(["2026-10-21", "2026-10-02", "2026-07-22", "2026-07-02", "2026-04-22", "2026-04-02", "2026-01-28", "2026-01-02"])).toBe(8);
    // review: with the next deliveries 8-K already out, eight still reach the fourth results day
    expect(reportDatesToKeep(["2027-01-02", "2026-10-21", "2026-10-02", "2026-07-22", "2026-07-02", "2026-04-22", "2026-04-02", "2026-01-28", "2026-01-02"])).toBe(8);
    expect(reportDatesToKeep(["2026-10-21", "2026-10-02", "2026-07-22"])).toBe(3);
    expect(reportDatesToKeep(["2026-10-30", "2026-07-31", "2026-05-01", "2026-01-30", "2025-10-31", "2025-08-01", "2025-05-02"])).toBe(6);
    expect(reportDatesToKeep(["2026-10-30", "2026-07-31"])).toBe(2);
    expect(FILE.dates.TSLA.map((x) => x[0])).toContain("2026-01-28");
    expect(FILE.dates.ABBV.map((x) => x[0])).toContain("2026-02-04");
  });
});

// The worker, with Nasdaq's earnings-surprise failing (as in 0206's sweep) and the committed data files.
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
let env: any, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
// 0245: each quarter its own estimate (two quarters never share a consensus and an actual; TSLA printed $0.50 twice).
const q4 = (actual: number[]) => ENDS.map((period, i) => ({ period, quarter: CAL[i][0], year: CAL[i][1], estimate: 1 + i / 100, actual: actual[i], surprisePercent: 4 }));
const EARNINGS: Record<string, any[]> = { TSLA: q4([0.5, 0.4, 0.27, 0.5]), ABBV: q4([3.82, 2.97, 2.46, 2.71]) };
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: new MemKv() };
  (globalThis as any).caches = { default: new MemCache() };
  const FEED = [
    { symbol: "TSLA", date: "2027-01-27", hour: "amc", quarter: 4, year: 2026 },
    { symbol: "ABBV", date: "2027-02-02", hour: "bmo", quarter: 4, year: 2026 },
  ].map((r) => ({ ...r, epsEstimate: 1, epsActual: null, revenueEstimate: 1e10, revenueActual: null }));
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

describe("0211: the sheets with Nasdaq down", () => {
  const cases: [string, string[], string][] = [
    ["TSLA", ["2026-10-21", "2026-07-22", "2026-04-22", "2026-01-28"], "amc"],
    ["ABBV", ["2026-10-30", "2026-07-31", "2026-04-29", "2026-02-04"], "bmo"],
  ];
  for (const [sym, want, session] of cases) {
    it(`${sym}: ${want.join(", ")}, ${session}, every move measured, no "unavailable" note`, async () => {
      const t = await get(`/api/ticker/${sym}`);
      expect(t.history.map((h: any) => h.date)).toEqual(want);
      expect(t.history.map((h: any) => h.session)).toEqual(want.map(() => session));
      expect(t.history.every((h: any) => typeof h.move === "number")).toBe(true);
      expect(t.history.map((h: any) => h.epsA)).toEqual(EARNINGS[sym].map((r) => r.actual));
      expect(t.warnings.join(" ")).not.toMatch(/past report dates|report dates? for|report times? for|moves skipped/i);
    });
  }
});
