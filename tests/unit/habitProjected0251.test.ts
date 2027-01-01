import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tickerShareTitle } from "../../shared/pending";
import { eventProjected, evidenceSession, isProjected } from "../../shared/projected";
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { applyFiledHabit, type SettledSessions } from "../../shared/settledSessions";
import type { EarningsEvent } from "../../shared/types";
import worker from "../../worker/index";

// 0251: a timed feed date 21 days out or fewer counted as the company's own. In the January run-up that made the feed's
// placeholders read as fact: JBHT's calendar row (`h: "amc", hs: "h"`: the filings' time over the feed's) and its sheet
// (the `symbol=` read timed it "after close" while the range read the calendar drew timed it otherwise) both unfurled
// "JBHT reports Wed, Jan 13 after the close", though J.B. Hunt hadn't announced. Now the usual time standing in for the
// feed's, or a time the feed's own two reads disagree on, is no evidence of a date; only a company date or Nasdaq listing
// the report that day is. GE (settled: every results 8-K before the open) carries the shape here; DAL (company-dated,
// Jan 12) is the control.

const TODAY = "2026-12-31"; // Jan 13 is 13 days out: inside the confirm horizon
const ev = (extra: Partial<EarningsEvent>): EarningsEvent => ({ s: "GE", d: "2027-01-13", h: "bmo", eE: 1, eA: null, rE: 1e9, rA: null, ...extra } as EarningsEvent);

describe("0251: one rule for the calendar row and the sheet", () => {
  // The sheet's decision is `isProjected` on `evidenceSession(session, hs, Nasdaq lists that day)` (worker, `projected`).
  const sheet = (r: EarningsEvent) => isProjected({ date: r.d, session: evidenceSession(r.h, r.hs, r.x === "agree"), source: r.o }, TODAY);
  const combos: EarningsEvent[] = [];
  for (const hs of [undefined, "n", "h"] as const) for (const o of [undefined, "https://example.com/ir"]) for (const x of [undefined, "agree", "unknown"] as const) combos.push(ev({ ...(hs ? { hs } : {}), ...(o ? { o } : {}), ...(x ? { x } : {}) }));

  it("eventProjected and the sheet agree for every hs × company date × Nasdaq listing", () => {
    for (const r of combos) expect({ r, p: eventProjected(r, TODAY) }).toEqual({ r, p: sheet(r) });
  });

  it("the usual time (hs: h) without a company date or Nasdaq's same-day listing is projected; the others are dated", () => {
    const table = Object.fromEntries(combos.map((r) => [`${r.hs ?? "-"}/${r.o ? "o" : "-"}/${r.x ?? "-"}`, eventProjected(r, TODAY)]));
    expect(table).toEqual({
      "-/-/-": false, "-/-/agree": false, "-/-/unknown": false, "-/o/-": false, "-/o/agree": false, "-/o/unknown": false,
      "n/-/-": false, "n/-/agree": false, "n/-/unknown": false, "n/o/-": false, "n/o/agree": false, "n/o/unknown": false,
      "h/-/-": true, "h/-/agree": false, "h/-/unknown": true, "h/o/-": false, "h/o/agree": false, "h/o/unknown": false,
    });
    // On the report day itself a date has arrived: never called projected (the report-day states speak, 0039).
    expect(eventProjected(ev({ hs: "h", d: TODAY }), TODAY)).toBe(false);
  });
});

describe("0251 review: a held row (0114) whose filings match the feed's time", () => {
  // JBHT's Dec 31 shape: the day not yet read against Nasdaq, the feed's time held (`hu`, `fh`), the filings agreeing. It
  // reads projected until Nasdaq's day is read (fail closed), and dated once the check finds no contest.
  const SETTLED = settledFile as unknown as SettledSessions;
  it("reads projected while held, dated after a clean check", () => {
    const held = applyFiledHabit([ev({ h: "", fh: "bmo", hu: 1 })], SETTLED, TODAY)[0];
    expect(held).toMatchObject({ h: "bmo", hs: "h" });
    expect(eventProjected(held, TODAY)).toBe(true);
    const checked = applyFiledHabit([ev({ h: "bmo", x: "unknown" })], SETTLED, TODAY)[0];
    expect(checked.hs).toBeUndefined();
    expect(eventProjected(checked, TODAY)).toBe(false);
  });
});

// ── through the worker ──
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
const base = { quarter: 4, year: 2026, epsEstimate: 1.42, epsActual: null, revenueEstimate: 8.2e9, revenueActual: null };
// The range read (what the calendar draws) and the `symbol=` read (what the sheet reads) can time a row differently.
let RANGE: any[] = [], SYMBOL: Record<string, any[]> = {};
let NQ_DAY: Record<string, any[]> = {};
const GE_REPORTS = ["2026-10-20", "2026-07-16", "2026-04-21", "2026-01-22"];
const nqRows = GE_REPORTS.map((d, i) => { const [y, m, dd] = d.split("-"); return { fiscalQtrEnd: ["Sep 2026", "Jun 2026", "Mar 2026", "Dec 2025"][i], dateReported: `${+m}/${+dd}/${y}`, eps: 1.34, consensusForecast: "1.32", percentageSurprise: "1.5" }; });
let env: any, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: new MemKv() };
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: NQ_DAY[url.searchParams.get("date") ?? ""] ?? [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqRows } } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: sym ? SYMBOL[sym] ?? RANGE.filter((r) => r.symbol === sym) : RANGE.filter((r) => r.date >= from && r.date <= to) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); RANGE = []; SYMBOL = {}; NQ_DAY = {}; });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const calRow = async (s: string, d: string) => ((await get(`/api/calendar?from=${d}&to=${d}`)).events as EarningsEvent[]).find((e) => e.s === s);

describe("0251 through the worker", () => {
  it("the filings' time over the feed's placeholder, 13 days out, no Nasdaq listing: projected on the calendar, the sheet and the unfurl", async () => {
    RANGE = [{ symbol: "GE", date: "2027-01-13", hour: "amc", ...base }];
    const row = await calRow("GE", "2027-01-13");
    expect(row).toMatchObject({ h: "bmo", hs: "h" });
    expect(eventProjected(row!, TODAY)).toBe(true);
    const t = await get(`/api/ticker/GE`);
    expect(t.next).toMatchObject({ date: "2027-01-13", session: "bmo", hs: "h", projected: true });
    const title = tickerShareTitle("GE", "GE Aerospace", t.next, t.justReported);
    expect(title).toContain("(not yet confirmed)");
    expect(title).not.toMatch(/reports .*before the open/);
  });

  // Review: agreement through both routes, not a restated rule, including the 15-21-day band beyond Nasdaq's 14-day
  // cross-check window (the sheet's on-demand Nasdaq read reaches 45 days, the calendar's `x` only 14) and either order.
  const both = async (s: string, d: string, order: "cal" | "sheet") => {
    // Settled state after both routes have been read (the first calendar read fills Nasdaq's window after the response,
    // and a sheet read remembers a Nasdaq session lead the calendar then applies, 0104).
    if (order === "sheet") await get(`/api/ticker/${s}`);
    await calRow(s, d);
    await get(`/api/ticker/${s}?_r=1`);
    const row = await calRow(s, d);
    const t = await get(`/api/ticker/${s}?_r=2`);
    return { cal: eventProjected(row!, TODAY), sheet: !!t.next?.projected, t };
  };
  for (const [name, hour, nq, d, want] of [
    ["13 days out, feed contradicts the filings, no Nasdaq listing", "amc", null, "2027-01-13", true],
    ["13 days out, feed contradicts the filings, Nasdaq lists the filings' time", "amc", "time-pre-market", "2027-01-13", false],
    ["13 days out, feed contradicts the filings, Nasdaq lists the feed's time", "amc", "time-after-hours", "2027-01-13", false],
    ["19 days out (beyond the window), feed contradicts the filings, Nasdaq lists the feed's time", "amc", "time-after-hours", "2027-01-19", true],
    ["19 days out, feed contradicts the filings, Nasdaq lists the filings' time", "amc", "time-pre-market", "2027-01-19", false],
    ["19 days out, feed agrees with the filings", "bmo", null, "2027-01-19", false],
    ["13 days out, feed agrees with the filings", "bmo", null, "2027-01-13", false],
  ] as const) for (const order of ["cal", "sheet"] as const) {
    it(`agreement: ${name} (${order} first)`, async () => {
      RANGE = [{ symbol: "GE", date: d, hour, ...base }];
      if (nq) NQ_DAY[d] = [{ symbol: "GE", time: nq, marketCap: "$300,000,000,000" }];
      const r = await both("GE", d, order);
      expect({ cal: r.cal, sheet: r.sheet }).toEqual({ cal: want, sheet: want });
      const title = tickerShareTitle("GE", "GE Aerospace", r.t.next, r.t.justReported);
      if (want) expect(title).toContain("(not yet confirmed)"); else expect(title).not.toContain("not yet confirmed");
    });
  }

  it("control: Nasdaq lists the report that day at the filings' time: dated on the calendar and the sheet", async () => {
    RANGE = [{ symbol: "GE", date: "2027-01-13", hour: "amc", ...base }];
    NQ_DAY["2027-01-13"] = [{ symbol: "GE", time: "time-pre-market", marketCap: "$300,000,000,000" }];
    await calRow("GE", "2027-01-13"); // the first read fills Nasdaq's window after the response
    const row = await calRow("GE", "2027-01-13");
    expect(row).toMatchObject({ h: "bmo", hs: "h", x: "agree" });
    expect(eventProjected(row!, TODAY)).toBe(false);
    const t = await get(`/api/ticker/GE`);
    expect(t.next).toMatchObject({ date: "2027-01-13", session: "bmo" });
    expect(t.next.projected).toBeUndefined();
  });

  it("control: a company-dated report (DAL, Jan 12 from its notice) reads dated with no hedge", async () => {
    RANGE = [{ symbol: "DAL", date: "2027-01-12", hour: "amc", ...base }];
    const t = await get(`/api/ticker/DAL`);
    expect(t.next).toMatchObject({ date: "2027-01-12" });
    expect(t.next.confirmed).toBeTruthy();
    expect(t.next.projected).toBeUndefined();
    expect(tickerShareTitle("DAL", "Delta Air Lines", t.next, t.justReported)).not.toContain("not yet confirmed");
  });
});
