import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import universe from "../../data/universe.json" with { type: "json" };
import { applyToEvents, applyToRows, flagClosed, overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import type { EarningsEvent } from "../../shared/types";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0200: Netflix announced Thu Jan 21 after the close on Dec 14, while the feed projected MLK Day. The Jan 18–29 sweep
// (finviz copies of each company's wire notice, read 2026-12-19 ET) found 24 more notices; 21 contradict the feed.
// Feed day/session below is production's row on 2026-12-19 (before this change). PNC, DHI and NFLX sat on MLK Day.
// ARE, NTRS, RF agree with the feed; their entries add the company's link. IP moves out of the window to Feb 2.
// KEY's newest notice is its 2028 schedule and SCHW's Jan 21 notice is a business update, not results: no entry.

const FILE = overridesFile as unknown as DateOverrides;
const U = universe as Record<string, unknown>;
const today = "2026-12-19";
type H = "bmo" | "amc" | "";
type Case = { s: string; date: string; h: H; q: number; y: number; feedD: string; feedH: string; title: string };
const CASES: Case[] = [
  { s: "NFLX", date: "2027-01-21", h: "amc", q: 4, y: 2026, feedD: "2027-01-18", feedH: "amc", title: "NFLX reports Thu, Jan 21 after the close · Metaphases" },
  { s: "PNC", date: "2027-01-15", h: "bmo", q: 4, y: 2026, feedD: "2027-01-18", feedH: "bmo", title: "PNC reports Fri, Jan 15 before the open · Metaphases" },
  { s: "DHI", date: "2027-01-19", h: "bmo", q: 1, y: 2027, feedD: "2027-01-18", feedH: "", title: "DHI reports Tue, Jan 19 before the open · Metaphases" },
  { s: "NTRS", date: "2027-01-21", h: "bmo", q: 4, y: 2026, feedD: "2027-01-21", feedH: "bmo", title: "NTRS reports Thu, Jan 21 before the open · Metaphases" },
  { s: "RF", date: "2027-01-22", h: "bmo", q: 4, y: 2026, feedD: "2027-01-22", feedH: "bmo", title: "RF reports Fri, Jan 22 before the open · Metaphases" },
  { s: "PG", date: "2027-01-22", h: "bmo", q: 2, y: 2027, feedD: "2027-01-20", feedH: "bmo", title: "PG reports Fri, Jan 22 before the open · Metaphases" },
  { s: "PLD", date: "2027-01-21", h: "", q: 4, y: 2026, feedD: "2027-01-19", feedH: "bmo", title: "" },
  { s: "ARE", date: "2027-01-25", h: "amc", q: 4, y: 2026, feedD: "2027-01-25", feedH: "amc", title: "ARE reports Mon, Jan 25 after the close · Metaphases" },
  { s: "COF", date: "2027-01-26", h: "amc", q: 4, y: 2026, feedD: "2027-01-20", feedH: "amc", title: "COF reports Tue, Jan 26 after the close · Metaphases" },
  { s: "HAL", date: "2027-01-26", h: "bmo", q: 4, y: 2026, feedD: "2027-01-19", feedH: "bmo", title: "HAL reports Tue, Jan 26 before the open · Metaphases" },
  { s: "JNJ", date: "2027-01-26", h: "bmo", q: 4, y: 2026, feedD: "2027-01-26", feedH: "amc", title: "JNJ reports Tue, Jan 26 before the open · Metaphases" },
  { s: "NOC", date: "2027-01-26", h: "bmo", q: 4, y: 2026, feedD: "2027-01-25", feedH: "amc", title: "NOC reports Tue, Jan 26 before the open · Metaphases" },
  { s: "PKG", date: "2027-01-26", h: "amc", q: 4, y: 2026, feedD: "2027-01-25", feedH: "amc", title: "PKG reports Tue, Jan 26 after the close · Metaphases" },
  { s: "PPG", date: "2027-01-26", h: "amc", q: 4, y: 2026, feedD: "2027-01-25", feedH: "amc", title: "PPG reports Tue, Jan 26 after the close · Metaphases" },
  { s: "T", date: "2027-01-27", h: "bmo", q: 4, y: 2026, feedD: "2027-01-27", feedH: "", title: "T reports Wed, Jan 27 before the open · Metaphases" },
  { s: "STLD", date: "2027-01-27", h: "amc", q: 4, y: 2026, feedD: "2027-01-25", feedH: "amc", title: "STLD reports Wed, Jan 27 after the close · Metaphases" },
  { s: "NUE", date: "2027-01-27", h: "amc", q: 4, y: 2026, feedD: "2027-01-25", feedH: "amc", title: "NUE reports Wed, Jan 27 after the close · Metaphases" },
  { s: "CMCSA", date: "2027-01-28", h: "bmo", q: 4, y: 2026, feedD: "2027-01-27", feedH: "amc", title: "CMCSA reports Thu, Jan 28 before the open · Metaphases" },
  { s: "DOV", date: "2027-01-28", h: "bmo", q: 4, y: 2026, feedD: "2027-01-28", feedH: "amc", title: "DOV reports Thu, Jan 28 before the open · Metaphases" },
  { s: "VLO", date: "2027-01-28", h: "", q: 4, y: 2026, feedD: "2027-01-27", feedH: "amc", title: "" },
  { s: "WY", date: "2027-01-28", h: "amc", q: 4, y: 2026, feedD: "2027-01-27", feedH: "amc", title: "WY reports Thu, Jan 28 after the close · Metaphases" },
  { s: "AXP", date: "2027-01-29", h: "bmo", q: 4, y: 2026, feedD: "2027-01-28", feedH: "amc", title: "AXP reports Fri, Jan 29 before the open · Metaphases" },
  { s: "CHTR", date: "2027-01-29", h: "bmo", q: 4, y: 2026, feedD: "2027-01-28", feedH: "amc", title: "CHTR reports Fri, Jan 29 before the open · Metaphases" },
  { s: "REGN", date: "2027-01-29", h: "bmo", q: 4, y: 2026, feedD: "2027-01-28", feedH: "amc", title: "REGN reports Fri, Jan 29 before the open · Metaphases" },
  { s: "IP", date: "2027-02-02", h: "bmo", q: 4, y: 2026, feedD: "2027-01-27", feedH: "amc", title: "IP reports Tue, Feb 2 before the open · Metaphases" },
];
const feed = CASES.map((c, i) => ({ symbol: c.s, date: c.feedD, hour: c.feedH, quarter: c.q, year: c.y, epsEstimate: 1 + i / 10, epsActual: null, revenueEstimate: 3e9 + i, revenueActual: null }));

describe("0200 company-announced dates, Jan 15 – Feb 2 2027", () => {
  for (const c of CASES) {
    it(`${c.s}: the entry passes the gate, ${c.date} ${c.h || "no session"}`, () => {
      expect(FILE[c.s]).toMatchObject({ date: c.date, quarter: c.q, year: c.y });
      expect(overrideSession(FILE[c.s])).toBe(c.h);
      expect(FILE[c.s].source).toMatch(/^https:\/\/finviz\.com\/news\/\d+\/[a-z0-9-]+$/);
      expect(validateOverrides({ [c.s]: FILE[c.s] }, FILE[c.s].checked > today ? FILE[c.s].checked : today)).toEqual([]);
    });

    it(`${c.s}: the sheet's row is the company's${c.title ? "; the share title is firm" : ""}`, () => {
      const row = feed.find((r) => r.symbol === c.s)!;
      const out = applyToRows(c.s, [row], FILE, today);
      expect(out).toEqual([expect.objectContaining({ date: c.date, hour: c.h, epsEstimate: row.epsEstimate, source: FILE[c.s].source })]);
      if (!c.title) return;
      const next = { date: out[0].date, session: c.h, quarter: c.q, year: c.y, epsE: row.epsEstimate, revE: null, confirmed: out[0].source };
      expect(tickerShareTitle(c.s, c.s, next, undefined)).toBe(c.title);
    });
  }

  // 0242: index membership is the weekly refresh's to change (ARE left the S&P 500 on Dec 27), so the gate above doesn't
  // pin it. The rule: a company-dated report never vanishes because its symbol left the universe. It keeps its row on
  // the company's day and session, with the company's link, marked untracked (t: 0), feed row or not.
  it("ARE outside the universe: the company's Jan 25 after-close row stays, untracked", () => {
    const outside = (s: string) => s !== "ARE";
    const ev: EarningsEvent = { s: "ARE", d: "2027-01-25", h: "amc", q: 4, y: 2026, eE: 0.4, eA: null, rE: 7.5e8, rA: null, t: 0 };
    // A feed row keeps its own mark (the worker sets t from the universe); the override moves nothing but day, session, link.
    const withFeed = applyToEvents([ev], FILE, "2027-01-25", "2027-01-25", today, outside).filter((e) => e.s === "ARE");
    expect(withFeed).toEqual([expect.objectContaining({ d: "2027-01-25", h: "amc", o: FILE.ARE.source, eE: 0.4, t: 0 })]);
    const bare = applyToEvents([], FILE, "2027-01-25", "2027-01-25", today, outside).filter((e) => e.s === "ARE");
    expect(bare).toEqual([expect.objectContaining({ d: "2027-01-25", h: "amc", q: 4, y: 2026, o: FILE.ARE.source, eE: null, t: 0 })]);
    // In the universe, the same entry builds a tracked row.
    expect(applyToEvents([], FILE, "2027-01-25", "2027-01-25", today, () => true).find((e) => e.s === "ARE")?.t).toBe(1);
  });

  it("NFLX: a feed row on MLK Day plus the company's later trading day is one row, on the company's day, with no holiday caveat", () => {
    const ev: EarningsEvent = { s: "NFLX", d: "2027-01-18", h: "amc", q: 4, y: 2026, eE: 0.55, eA: null, rE: 1.2e10, rA: null, t: 1 };
    const out = flagClosed(applyToEvents([ev], FILE, "2027-01-18", "2027-01-22", today, (s) => s in U)).filter((e) => e.s === "NFLX");
    expect(out).toEqual([expect.objectContaining({ d: "2027-01-21", h: "amc", o: FILE.NFLX.source, eE: 0.55, sd: "2027-01-18" })]);
    expect(out[0].c).toBeUndefined();
    expect(applyToEvents([ev], FILE, "2027-01-18", "2027-01-18", today, (s) => s in U).filter((e) => e.s === "NFLX")).toEqual([]);
  });

  it("every entry here holds the 30-day gate through Jan 18 (0196 re-reads them; IP needs its read on Jan 17 or 18)", () => {
    const sub = Object.fromEntries(CASES.map((c) => [c.s, FILE[c.s]]));
    // Days before a later re-read's `checked` would read "in the future"; 0196 moves the stamps forward.
    for (const d of ["2026-12-19", "2026-12-31", "2027-01-10", "2027-01-18"]) {
      const due = Object.fromEntries(Object.entries(sub).filter(([, v]) => v.checked <= d));
      expect(validateOverrides(due, d), d).toEqual([]);
    }
  });
});

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let pending: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {} } as any;
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(pending); pending = [];
  return r.json() as Promise<any>;
};

describe("0200 through the worker", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-19T15:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings")) {
        const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999";
        const sym = url.searchParams.get("symbol");
        const rows = feed.filter((r) => sym ? r.symbol === sym : r.date >= from && r.date <= to);
        return new Response(JSON.stringify({ earningsCalendar: rows }));
      }
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  for (const range of [["2027-01-11", "2027-01-15"], ["2027-01-18", "2027-01-18"], ["2027-01-18", "2027-01-22"], ["2027-01-25", "2027-01-29"], ["2027-02-01", "2027-02-05"]]) {
    it(`/api/calendar ${range[0]}..${range[1]}: each company's date and link; no row on the feed's old day`, async () => {
      const r = await get(`/api/calendar?from=${range[0]}&to=${range[1]}`);
      for (const c of CASES) {
        if (c.feedD !== c.date && c.feedD >= range[0] && c.feedD <= range[1]) expect(r.events.filter((e: any) => e.s === c.s && e.d === c.feedD), c.s).toHaveLength(0);
        if (c.date < range[0] || c.date > range[1]) continue;
        const rows = r.events.filter((e: any) => e.s === c.s);
        expect(rows, c.s).toHaveLength(1);
        expect(rows[0], c.s).toMatchObject({ d: c.date, o: FILE[c.s].source });
        if (c.h) expect(rows[0].h, c.s).toBe(c.h);
      }
    });
  }

  it("/api/ticker/NFLX: next is Thu Jan 21 after the close, confirmed, with the interview time", async () => {
    const r = await get("/api/ticker/NFLX");
    expect(r.next).toMatchObject({ date: "2027-01-21", session: "amc", confirmed: FILE.NFLX.source, call: "1:45 p.m. PT" });
    expect(r.next.projected).toBeUndefined();
  });

  it("/api/ics?s=NFLX: an all-day event on Thu Jan 21, after the close, not MLK Day", async () => {
    const r = await worker.fetch(new Request("https://mutaafaziz.com/metaphases/api/ics?s=NFLX"), env, ctx);
    await Promise.all(pending); pending = [];
    const ics = await r.text();
    expect(ics).toMatch(/DTSTART[^:\r\n]*:20270121/);
    expect(ics).not.toMatch(/DTSTART[^:\r\n]*:20270118/);
    expect(ics).toMatch(/after the close/i);
    expect(ics).not.toMatch(/not confirmed/i);
  });
});
