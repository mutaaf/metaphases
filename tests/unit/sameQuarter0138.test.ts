import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import { alreadyReported, standsFor } from "../../shared/pending";
import { settledHour, type SettledSessions } from "../../shared/settledSessions";
import worker from "../../worker/index";
import FIGS from "../../data/settled-figures.json" with { type: "json" };

// 0138: Credo (CRDO) reported its quarter ended Oct 31 (fiscal Q2 2027) on Tue Dec 1 after the close (8-K ex. 99.1).
// Nasdaq's earnings-surprise dates the Oct 2026 quarter 12/1/2026; Finnhub still projected Q2 2027 on Dec 2 after the
// close. 0123's rule only drops a projection 4–29 days after the newest report, so the sheet, the Read and the unfurl
// said "reports Wed, Dec 2 after the close" beside the Dec 1 report in its own history.

const FILE = overridesFile as unknown as DateOverrides;
const SETTLED = settledFile as unknown as SettledSessions;

describe("0138 alreadyReported: a projection a day after the newest report, for the same quarter, is that report", () => {
  const reported = ["2026-12-01", "2026-09-02"];
  const next = { date: "2026-12-02", epsActual: null, revenueActual: null };
  it("1 day after, Nasdaq's newest is the quarter the row stands for (Oct 31) → the same report", () => {
    expect(alreadyReported(next, reported, "2026-12-02", "2026-10-31")).toBe(true);
    expect(alreadyReported({ ...next, date: "2026-12-04" }, reported, "2026-12-02", "2026-10-31")).toBe(true); // 3 days
  });
  it("1 day after, Nasdaq's newest is another quarter (a late filer catching up) → a real next report", () => {
    expect(alreadyReported(next, reported, "2026-12-02", "2026-03-31")).toBe(false);
    expect(alreadyReported(next, reported, "2026-12-02", "2026-12-31")).toBe(false); // a quarter that hasn't ended
  });
  it("no quarter known: a late feed's report-day row is kept, as before (0039)", () => {
    expect(alreadyReported(next, reported, "2026-12-02")).toBe(false);
    expect(alreadyReported(next, reported, "2026-12-02", null)).toBe(false);
  });
  it("the same day as Nasdaq's report, a company-dated row or a row with figures is never dropped", () => {
    expect(alreadyReported({ ...next, date: "2026-12-01" }, reported, "2026-12-01", "2026-10-31")).toBe(false);
    expect(alreadyReported({ ...next, source: "https://example.com" }, reported, "2026-12-02", "2026-10-31")).toBe(false);
    expect(alreadyReported({ ...next, epsActual: 1.36 }, reported, "2026-12-02", "2026-10-31")).toBe(false);
  });
  it("two reports under 60 days apart (a late filer) are left alone whatever the quarter", () => {
    expect(alreadyReported(next, ["2026-12-01", "2026-11-10"], "2026-12-02", "2026-10-31")).toBe(false);
  });
  it("the existing 4–29-day cases are unchanged, quarter or not", () => {
    expect(alreadyReported({ ...next, date: "2026-12-10" }, reported, "2026-12-02")).toBe(true);
    expect(alreadyReported({ ...next, date: "2026-12-10" }, reported, "2026-12-02", "2026-03-31")).toBe(true);
    expect(alreadyReported({ ...next, date: "2027-03-02" }, reported, "2026-12-02", "2026-10-31")).toBe(false);
  });
  it("an unreadable quarter end keeps the row; a Friday report with a Monday feed row (3 days) is the same report", () => {
    expect(alreadyReported(next, reported, "2026-12-02", "FY 2026")).toBe(false);
    expect(alreadyReported(next, reported, "2026-12-02", "")).toBe(false);
    expect(alreadyReported({ ...next, date: "2026-12-07" }, ["2026-12-04", "2026-09-04"], "2026-12-07", "2026-10-31")).toBe(true);
  });
  it("standsFor: a quarter that ended up to 95 days before the day", () => {
    expect(standsFor("2026-10-31", "2026-12-02")).toBe(true);
    expect(standsFor("2026-07-31", "2026-12-02")).toBe(false);
    expect(standsFor("2026-12-31", "2026-12-02")).toBe(false);
    expect(standsFor(undefined, "2026-12-02")).toBe(false);
  });
});

describe("0138 the committed CRDO data", () => {
  it("the date override passes the gate: Dec 1, the call settles after the close, basis differs", () => {
    expect(validateOverrides({ CRDO: FILE.CRDO }, "2026-12-02")).toEqual([]);
    expect(FILE.CRDO).toMatchObject({ date: "2026-12-01", quarter: 2, year: 2027, basis: "differs", call: "2:00 p.m. PT" });
    expect(FILE.CRDO.source).toMatch(/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/1807794\/000162828026076473\//);
  });
  it("the 8-K settles Dec 1 after the close, after the override lapses too", () => {
    expect(settledHour(SETTLED, "CRDO", "2026-12-01", "2026-12-02")).toBe("amc");
    expect(settledHour(SETTLED, "CRDO", "2026-12-01", "2027-01-15")).toBe("amc");
  });
});

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("<html><head><title>x</title></head><body></body></html>", { headers: { "content-type": "text/html" } }) } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
let calRows: any[] = [];
const nqRow = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
// Nasdaq's table as production read it on Dec 2 (newest first).
const NQ = [nqRow("Oct 2026", "12/1/2026", 0.86, "1.03"), nqRow("Jul 2026", "9/2/2026", 0.67, "0.6"), nqRow("Apr 2026", "6/2/2026", 0.55, "0.5"), nqRow("Jan 2026", "3/3/2026", 0.4, "0.38")];
// Finnhub's projected row (and, for the generic rule, the same row on a symbol with no company date).
const feedRow = (symbol: string) => ({ symbol, date: "2026-12-02", hour: "amc", quarter: 2, year: 2027, epsEstimate: 1.3129, epsActual: null, revenueEstimate: 542.5e6, revenueActual: null });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const json = async (path: string) => (await get(path)).json() as Promise<any>;

describe("0138 through the worker", () => {
  beforeEach(() => {
    waits = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T19:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
      if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
      if (url.pathname.endsWith("/calendar/earnings")) {
        const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999";
        const sym = url.searchParams.get("symbol");
        return new Response(JSON.stringify({ earningsCalendar: calRows.filter((r) => (sym ? r.symbol === sym : r.date >= from && r.date <= to)) }));
      }
      if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("the rule alone (a symbol with no company date): no next on Dec 2 beside the Dec 1 report, and no 'reports … Dec 2' unfurl", async () => {
    calRows = [feedRow("DDOG")];
    const r = await json("/api/ticker/DDOG");
    expect(r.next == null || r.next.date > "2027-01-15").toBe(true);
    expect(r.history[0]).toMatchObject({ date: "2026-12-01" });
    const html = await (await get("/t/DDOG")).text();
    expect(html).not.toMatch(/reports Wed, Dec 2/);
  });

  it("Nasdaq unread, or its newest row undated: the feed's row stays the next report, as before", async () => {
    calRows = [feedRow("DDOG")];
    const saved = NQ.slice();
    NQ.splice(0, NQ.length, { ...saved[0], dateReported: "N/A" }, ...saved.slice(1));
    try { expect((await json("/api/ticker/DDOG")).next?.date).toBe("2026-12-02"); } finally { NQ.splice(0, NQ.length, ...saved); }
  });

  it("the following quarter's projection is still the next report", async () => {
    calRows = [feedRow("DDOG"), { ...feedRow("DDOG"), date: "2027-03-02", quarter: 3 }];
    const r = await json("/api/ticker/DDOG");
    expect(r.next?.date).toBe("2027-03-02");
  });

  it("CRDO's sheet: no next on Dec 2, the Dec 1 report is the latest, and the unfurl never promises Dec 2", async () => {
    calRows = [feedRow("CRDO")];
    const r = await json("/api/ticker/CRDO");
    expect(r.next == null || r.next.date > "2027-01-15").toBe(true);
    expect(r.history[0]).toMatchObject({ date: "2026-12-01" });
    // Live after #257: the override made Dec 1 the sheet's last report and Nasdaq's $1.03 → $0.86 read as a −16.5% miss.
    // The release headlines non-GAAP $1.36 (the override's `basis: "differs"`), so Nasdaq's pair is never graded.
    // 0229: the report is settled from the 8-K, so the sheet reads $1.36 against the feed's $1.3129, never $0.86.
    expect(r.history[0]).toMatchObject({ epsA: 1.36, epsE: 1.3129 });
    expect(r.history[0].basis).toBeUndefined();
    expect(r.history[0].surprisePct).toBeCloseTo(3.587, 2);
    expect(JSON.stringify(r.history)).not.toMatch(/0\.86\b/);
    expect(JSON.stringify(r.read ?? "")).not.toMatch(/Dec(ember)? 2/);
    const html = await (await get("/t/CRDO")).text();
    expect(html).not.toMatch(/reports Wed, Dec 2/);
    expect(html).not.toMatch(/Street expects \$1\.31/);
  });

  it("0229 review: without a settled entry, an override's basis differs still keeps Nasdaq's pair ungraded (sheet and calendar)", async () => {
    const figs = FIGS as Record<string, unknown>;
    const saved = figs.CRDO;
    delete figs.CRDO;
    try {
      calRows = [feedRow("CRDO")];
      const r = await json("/api/ticker/CRDO");
      expect(r.history[0]).toMatchObject({ date: "2026-12-01", basis: "differs", surprisePct: null });
      const c = await json("/api/calendar?from=2026-12-01&to=2026-12-01");
      expect(c.events.find((e: any) => e.s === "CRDO")).toMatchObject({ d: "2026-12-01", ob: 1 });
    } finally { figs.CRDO = saved; }
  });

  for (const [from, to] of [["2026-12-01", "2026-12-01"], ["2026-12-02", "2026-12-02"], ["2026-11-30", "2026-12-04"], ["2026-11-30", "2026-12-11"], ["2026-12-01", "2026-12-02"]]) {
    it(`CRDO's calendar ${from}..${to}: one row, on Dec 1, never on Dec 2`, async () => {
      calRows = [feedRow("CRDO")];
      const r = await json(`/api/calendar?from=${from}&to=${to}`);
      const rows = r.events.filter((e: any) => e.s === "CRDO");
      expect(rows.some((e: any) => e.d === "2026-12-02")).toBe(false);
      if (from <= "2026-12-01") {
        expect(rows).toHaveLength(1);
        // 0229: settled from the 8-K: $1.36 against $1.3129 with the release's revenue, not Nasdaq's off-basis $0.86 (`ob`).
        expect(rows[0]).toMatchObject({ d: "2026-12-01", h: "amc", o: FILE.CRDO.source, eA: 1.36, eE: 1.3129, rA: 540189000 });
        expect(rows[0].ob).toBeUndefined();
      }
    });
  }

  it("the rule alone on the calendar, once the past check reaches it (Dec 4): the row sits on Nasdaq's Dec 1", async () => {
    vi.setSystemTime(new Date("2026-12-04T15:00:00Z"));
    calRows = [feedRow("DDOG")];
    for (const [from, to] of [["2026-11-30", "2026-12-04"], ["2026-12-02", "2026-12-02"], ["2026-12-01", "2026-12-01"]]) {
      const r = await json(`/api/calendar?from=${from}&to=${to}`);
      const rows = r.events.filter((e: any) => e.s === "DDOG");
      expect(rows.some((e: any) => e.d === "2026-12-02"), `${from}..${to}`).toBe(false);
      if (from <= "2026-12-01") expect(rows.map((e: any) => e.d), `${from}..${to}`).toEqual(["2026-12-01"]);
    }
  });
});
