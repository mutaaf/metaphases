import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToEvents, applyToRows, overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import type { EarningsEvent } from "../../shared/types";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0153: the 0137/0150 sweeps walked data/universe.json, but the calendar also shows companies outside it, and members
// whose feed row looked plausible were skipped. The Dec 8–21 rows whose two calendars disagree (x: "differs"), plus the
// tracked rows without a company link, checked against the companies' own notices (wire copies, read 2026-12-08):
//  TTC  Toro, Nov 23: Wed Dec 16 ~7:30 a.m. CT (before the open), call 10 a.m. CT. Finnhub: Tue Dec 15 after the close.
//  CAG  Conagra, Dec 4: Wed Jan 6, 2027, release "that morning" before a 9:30 a.m. ET Q&A: before the open (0203; the call alone settles none). Finnhub: Dec 17; Nasdaq Dec 18.
//  HEI  HEICO, Dec 1: Dec 15 after the NYSE close, call Wed Dec 16 (another day: hour, not call). Nasdaq: Dec 17.
//  FCEL FuelCell, Nov 30: Thu Dec 17 prior to the open, call 10:00 a.m. ET. Finnhub: Wed Dec 16 after the close.
//  ORCL Oracle, Dec 7: Mon Dec 14 after the close, call 4:00 p.m. CT.
//  MU   Micron, Nov 19: call Thu Dec 17 2:30 p.m. MT (after the close: the call settles amc).
//  KMX  CarMax, Nov 24: before the market opens Dec 17, call 8:00 a.m. ET.
//  THO  THOR, Nov 23: Tue Dec 8 before the market opens. Nasdaq: Dec 9.
// PAYX (Dec 17 vs Nasdaq Dec 18): no Paychex notice yet.

const FILE = overridesFile as unknown as DateOverrides;
// 0242: the universe members this file relies on, pinned here: the weekly refresh changes data/universe.json
// (index changes), and an override keeps its row in or out of it (announced0200Overrides.test.ts, "outside the universe").
const U: Record<string, unknown> = Object.fromEntries(["FCEL", "MU", "ORCL"].map((s) => [s, 1]));
const today = "2026-12-08";
const CASES = [
  { s: "TTC", date: "2026-12-16", h: "bmo", hour: "bmo", q: 4, y: 2026, call: "10 a.m. CT", feedD: "2026-12-15", feedH: "amc", title: "TTC reports Wed, Dec 16 before the open · Metaphases" },
  { s: "CAG", date: "2027-01-06", h: "bmo", hour: "bmo", q: 2, y: 2027, call: "9:30 a.m. ET", feedD: "2026-12-17", feedH: "", title: "CAG reports Wed, Jan 6 before the open · Metaphases" },
  { s: "HEI", date: "2026-12-15", h: "amc", hour: "amc", q: 4, y: 2026, call: undefined, feedD: "2026-12-15", feedH: "amc", title: "HEI reports Tue, Dec 15 after the close · Metaphases" },
  { s: "FCEL", date: "2026-12-17", h: "bmo", hour: "bmo", q: 4, y: 2026, call: "10:00 a.m. ET", feedD: "2026-12-16", feedH: "amc", title: "FCEL reports Thu, Dec 17 before the open · Metaphases" },
  { s: "ORCL", date: "2026-12-14", h: "amc", hour: "amc", q: 2, y: 2027, call: "4:00 p.m. CT", feedD: "2026-12-14", feedH: "amc", title: "ORCL reports Mon, Dec 14 after the close · Metaphases" },
  { s: "MU", date: "2026-12-17", h: "amc", hour: undefined, q: 1, y: 2027, call: "2:30 p.m. MT", feedD: "2026-12-17", feedH: "amc", title: "MU reports Thu, Dec 17 after the close · Metaphases" },
  { s: "KMX", date: "2026-12-17", h: "bmo", hour: "bmo", q: 3, y: 2027, call: "8:00 a.m. ET", feedD: "2026-12-17", feedH: "bmo", title: "KMX reports Thu, Dec 17 before the open · Metaphases" },
  { s: "THO", date: "2026-12-08", h: "bmo", hour: "bmo", q: 1, y: 2027, call: undefined, feedD: "2026-12-08", feedH: "bmo", title: "THO reports Tue, Dec 8 before the open · Metaphases" },
] as const;
// Finnhub's rows as production served them on 2026-12-08 (TTC on Dec 15, FCEL on Dec 16, CAG on Dec 17).
const feed = CASES.map((c, i) => ({ symbol: c.s, date: c.feedD, hour: c.feedH, quarter: c.q, year: c.y, epsEstimate: 1 + i / 10, epsActual: null, revenueEstimate: 3e9 + i, revenueActual: null }));

describe("0153 company-announced dates, members or not", () => {
  it("TTC, CAG, HEI, KMX and THO are outside the universe (the gap the earlier sweeps left)", () => {
    for (const s of ["TTC", "CAG", "HEI", "KMX", "THO"]) expect(s in U, s).toBe(false);
  });

  for (const c of CASES) {
    it(`${c.s}: the entry passes the gate, ${c.date} ${c.h}, call ${c.call}`, () => {
      expect(FILE[c.s]).toMatchObject({ date: c.date, quarter: c.q, year: c.y });
      expect(FILE[c.s].call).toBe(c.call);
      expect(FILE[c.s].hour).toBe(c.hour);
      expect(overrideSession(FILE[c.s])).toBe(c.h);
      expect(FILE[c.s].source).toMatch(/^https:\/\//);
      // A re-read stamps `checked` later than this file's day; gate on whichever is later (as announcedDecemberOverrides does).
      expect(validateOverrides({ [c.s]: FILE[c.s] }, FILE[c.s].checked > today ? FILE[c.s].checked : today)).toEqual([]);
    });

    it(`${c.s}: the sheet's row is the company's; the share title is firm`, () => {
      const row = feed.find((r) => r.symbol === c.s)!;
      const out = applyToRows(c.s, [row], FILE, today);
      expect(out).toEqual([expect.objectContaining({ date: c.date, hour: c.h, epsEstimate: row.epsEstimate, source: FILE[c.s]?.source })]);
      const next = { date: out[0].date, session: out[0].hour, quarter: c.q, year: c.y, epsE: row.epsEstimate, revE: null, confirmed: out[0].source };
      expect(tickerShareTitle(c.s, c.s, next, undefined)).toBe(c.title);
    });
  }

  it("an untracked row (TTC-shaped) moves to the company's day and session; one dated beyond the range (CAG-shaped) leaves no phantom", () => {
    const ev = (s: string, d: string, h: string, q: number, y: number): EarningsEvent => ({ s, d, h: h as EarningsEvent["h"], q, y, eE: 1, eA: null, rE: 2e9, rA: null, t: 0 });
    const out = applyToEvents([ev("TTC", "2026-12-15", "amc", 4, 2026), ev("CAG", "2026-12-17", "", 2, 2027)], FILE, "2026-12-14", "2026-12-18", today, (s) => s in U);
    expect(out.filter((e) => e.s === "TTC")).toEqual([expect.objectContaining({ d: "2026-12-16", h: "bmo", o: FILE.TTC.source, t: 0, eE: 1 })]);
    expect(out.filter((e) => e.s === "CAG")).toEqual([]);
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

describe("0153 through the worker, with Nasdaq unread", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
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

  for (const range of [["2026-12-14", "2026-12-18"], ["2026-12-15", "2026-12-15"], ["2026-12-16", "2026-12-16"], ["2026-12-17", "2026-12-17"], ["2026-12-08", "2026-12-23"]]) {
    it(`/api/calendar ${range[0]}..${range[1]}: each company's date, session and link; no row on the feed's old day`, async () => {
      const r = await get(`/api/calendar?from=${range[0]}&to=${range[1]}`);
      for (const c of CASES) {
        if (c.feedD !== c.date && c.feedD >= range[0] && c.feedD <= range[1]) expect(r.events.filter((e: any) => e.s === c.s && e.d === c.feedD), c.s).toHaveLength(0);
        if (c.date < range[0] || c.date > range[1]) continue;
        const rows = r.events.filter((e: any) => e.s === c.s);
        expect(rows, c.s).toHaveLength(1);
        expect(rows[0], c.s).toMatchObject({ d: c.date, h: c.h, o: FILE[c.s]?.source });
      }
      expect(r.events.filter((e: any) => e.s === "CAG")).toHaveLength(0);
    });
  }

  for (const c of CASES) {
    it(`/api/ticker/${c.s}: next is the company's date and session, confirmed`, async () => {
      const r = await get(`/api/ticker/${c.s}`);
      expect(r.next).toMatchObject({ date: c.date, session: c.h, confirmed: FILE[c.s]?.source });
      expect(r.next.call).toBe(c.call);
      expect(r.next.projected).toBeUndefined();
    });
  }
});
