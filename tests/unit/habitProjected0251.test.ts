import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tickerShareTitle } from "../../shared/pending";
import { eventProjected, isUnconfirmed } from "../../shared/projected";
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { applyFiledHabit, type SettledSessions } from "../../shared/settledSessions";
import type { EarningsEvent } from "../../shared/types";
import worker from "../../worker/index";
// 0256: GE now has a company date in data/date-overrides.json (its own notice), which takes the row off the path without a company date that this file tests. Hide only that entry; announced0256Overrides.test.ts covers the company-dated path.
vi.mock("../../data/date-overrides.json", async (importOriginal) => {
  const real = ((await importOriginal()) as { default: Record<string, unknown> }).default;
  return { default: Object.fromEntries(Object.entries(real).filter(([s]) => !["GE"].includes(s))) };
});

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
  // The sheet's decision is `isUnconfirmed` on (date, session, company date, Nasdaq lists that day) (worker, `projected`).
  const sheet = (r: EarningsEvent) => isUnconfirmed({ date: r.d, session: r.h, source: r.o }, TODAY, r.x === "agree" || (r.hs === "n" && !r.x));
  const combos: EarningsEvent[] = [];
  for (const hs of [undefined, "n", "h"] as const) for (const o of [undefined, "https://example.com/ir"]) for (const x of [undefined, "agree", "unknown"] as const) combos.push(ev({ ...(hs ? { hs } : {}), ...(o ? { o } : {}), ...(x ? { x } : {}) }));

  it("eventProjected and the sheet agree for every hs × company date × Nasdaq listing", () => {
    for (const r of combos) expect({ r, p: eventProjected(r, TODAY) }).toEqual({ r, p: sheet(r) });
  });

  // Bounce 1: any session (the feed's, Nasdaq's or the usual time) without a company date or Nasdaq's same-day listing
  // is projected. A session Nasdaq's own day gave (`hs: "n"`) is that listing, unless a check says Nasdaq doesn't list it.
  it("without a company date or Nasdaq's same-day listing a date is projected, whatever its session; the others are dated", () => {
    const table = Object.fromEntries(combos.map((r) => [`${r.hs ?? "-"}/${r.o ? "o" : "-"}/${r.x ?? "-"}`, eventProjected(r, TODAY)]));
    expect(table).toEqual({
      "-/-/-": true, "-/-/agree": false, "-/-/unknown": true, "-/o/-": false, "-/o/agree": false, "-/o/unknown": false,
      "n/-/-": false, "n/-/agree": false, "n/-/unknown": true, "n/o/-": false, "n/o/agree": false, "n/o/unknown": false,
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
  it("reads projected while held, dated after a check that finds Nasdaq listing it that day", () => {
    const held = applyFiledHabit([ev({ h: "", fh: "bmo", hu: 1 })], SETTLED, TODAY)[0];
    expect(held).toMatchObject({ h: "bmo", hs: "h" });
    expect(eventProjected(held, TODAY)).toBe(true);
    const checked = applyFiledHabit([ev({ h: "bmo", x: "agree" })], SETTLED, TODAY)[0];
    expect(checked.hs).toBeUndefined();
    expect(eventProjected(checked, TODAY)).toBe(false);
    // Bounce 1: a clean check that finds no Nasdaq listing leaves the date projected (JBHT on Jan 1).
    const unlisted = applyFiledHabit([ev({ h: "bmo", x: "unknown" })], SETTLED, TODAY)[0];
    expect(unlisted.hs).toBeUndefined();
    expect(eventProjected(unlisted, TODAY)).toBe(true);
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
let NQ_DOWN = false;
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
    if (url.hostname === "api.nasdaq.com" && NQ_DOWN) return new Response("busy", { status: 520 });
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
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); RANGE = []; SYMBOL = {}; NQ_DAY = {}; NQ_DOWN = false; });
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
    // Bounce 1: the feed agreeing with the filings is still no announcement (JBHT, INTC): projected without Nasdaq.
    ["19 days out, feed agrees with the filings", "bmo", null, "2027-01-19", true],
    ["13 days out, feed agrees with the filings", "bmo", null, "2027-01-13", true],
    ["13 days out, feed agrees with the filings, Nasdaq lists the same time", "bmo", "time-pre-market", "2027-01-13", false],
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

  // Bounce 1 (critic 2027-01-01 19:00): a plain timed feed row, no `hs`, no company date, no Nasdaq listing. J.B. Hunt's
  // Jan 13 and Intel's Jan 20 unfurled "reports … after the close" though neither had announced. ZZJB has no filings on
  // record, so nothing but the feed's own time speaks for the date.
  const unlisted = async (d: string) => {
    RANGE = [{ symbol: "ZZJB", date: d, hour: "amc", ...base }];
    await calRow("ZZJB", d); // the first read fills Nasdaq's window after the response
    const row = await calRow("ZZJB", d);
    const t = await get(`/api/ticker/ZZJB`);
    return { row: row!, t, title: tickerShareTitle("ZZJB", "Zeta Haulage", t.next, t.justReported) };
  };
  it("bounce 1: a plain timed feed row 13 days out that Nasdaq doesn't list is projected on the calendar, the sheet, the unfurl and the ICS", async () => {
    const { row, t, title } = await unlisted("2027-01-13");
    expect(row).toMatchObject({ h: "amc" });
    expect(row.hs).toBeUndefined();
    expect(row.o).toBeUndefined();
    expect(eventProjected(row, TODAY)).toBe(true);
    expect(t.next).toMatchObject({ date: "2027-01-13", projected: true });
    expect(title).toContain("not yet confirmed");
    expect(title).not.toMatch(/reports .*after the close/);
    const ics = (await (await worker.fetch(new Request(`https://mutaafaziz.com/metaphases/api/ics?s=ZZJB`), env, ctx)).text()).replace(/\r\n /g, "");
    expect(ics).toContain("UID:ZZJB-");
    expect(ics).toContain("STATUS:TENTATIVE");
  });
  it("bounce 1: the same row 19 days out (past Nasdaq's window, inside the 21-day horizon) is projected too", async () => {
    const { row, t, title } = await unlisted("2027-01-19");
    expect(eventProjected(row, TODAY)).toBe(true);
    expect(t.next.projected).toBe(true);
    expect(title).toContain("not yet confirmed");
  });
  it("bounce 1: once Nasdaq lists it that day and time, the row reads dated everywhere, the ICS included", async () => {
    NQ_DAY["2027-01-13"] = [{ symbol: "ZZJB", time: "time-after-hours", marketCap: "$20,000,000,000" }];
    const { row, t, title } = await unlisted("2027-01-13");
    expect(row).toMatchObject({ h: "amc", x: "agree" });
    expect(eventProjected(row, TODAY)).toBe(false);
    expect(t.next).toMatchObject({ date: "2027-01-13", session: "amc" });
    expect(t.next.projected).toBeUndefined();
    expect(title).toBe("ZZJB reports Wed, Jan 13 after the close · Metaphases");
    const ics = (await (await worker.fetch(new Request(`https://mutaafaziz.com/metaphases/api/ics?s=ZZJB`), env, ctx)).text()).replace(/\r\n /g, "");
    expect(ics).toContain("UID:ZZJB-");
    expect(ics).not.toContain("TENTATIVE");
  });
  it("bounce 1: Nasdaq down fails closed: the row reads projected, not dated", async () => {
    NQ_DOWN = true;
    const { row, t, title } = await unlisted("2027-01-13");
    expect(eventProjected(row, TODAY)).toBe(true);
    expect(t.next.projected).toBe(true);
    expect(title).not.toMatch(/ZZJB reports/);
  });

  // Review of bounce 1: the calendar and the sheet agree where only one of them reads Nasdaq that day.
  for (const order of ["cal", "sheet"] as const) it(`review: 19 days out, feed and Nasdaq both say the filings' time, no memo to carry it: projected on both (${order} first)`, async () => {
    RANGE = [{ symbol: "GE", date: "2027-01-19", hour: "bmo", ...base }];
    NQ_DAY["2027-01-19"] = [{ symbol: "GE", time: "time-pre-market", marketCap: "$300,000,000,000" }];
    const r = await both("GE", "2027-01-19", order);
    expect({ cal: r.cal, sheet: r.sheet }).toEqual({ cal: true, sheet: true });
  });
  it("review: Nasdaq down with a remembered session lead: the calendar, the sheet and the ICS all read it dated", async () => {
    NQ_DOWN = true;
    env.SUPPORT.store.set("sl:v1", JSON.stringify({ ZZJB: { d: "2027-01-13", h: "bmo", f: "amc", at: TODAY } }));
    const { row, t } = await unlisted("2027-01-13");
    expect(row).toMatchObject({ h: "bmo", hs: "n", x: "differs", xd: "2027-01-13" });
    expect(eventProjected(row, TODAY)).toBe(false);
    expect(t.next.projected).toBeUndefined();
    const ics = (await (await worker.fetch(new Request(`https://mutaafaziz.com/metaphases/api/ics?s=ZZJB`), env, ctx)).text()).replace(/\r\n /g, "");
    expect(ics).toContain("UID:ZZJB-");
    expect(ics).not.toContain("TENTATIVE");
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
