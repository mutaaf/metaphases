import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToRows, overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0150: Nike announced Thu Dec 17 after the close (Nov 20), but Finnhub said Wed Dec 16 and the sheet, calendar and
// "+ Calendar" all led with the wrong day. Five more Dec 7–16 notices were unrecorded, and the builder's re-sweep of the
// $5B+ Dec 7–23 rows without a link (finviz newswire titles, read 2026-12-06) found five more, GameStop's a wrong day too:
//  NKE  Nike, Nov 20: Thu Dec 17 ~1:15 p.m. PT, after the close; call 2:00 p.m. PT. Finnhub: Dec 16.
//  TOL  Toll Brothers, Nov 10: after the close Mon Dec 7; call Tue Dec 8 (another day: hour, not call)
//  CASY Casey's, Nov 17: after the market closes Dec 8; call Wed Dec 9 (hour, not call)
//  LEN  Lennar, Dec 2: after the market closes Dec 16; call Dec 17 (hour, not call)
//  JBL  Jabil, Dec 2: Wed Dec 16 before the market opens; call 8:30 a.m. ET
//  GME  GameStop, Dec 4: Tue Dec 8, no session or call named. Finnhub: Dec 7 projected.
//  GIS  General Mills, Nov 19: Dec 17, release that morning, Q&A 8 a.m. CT (settles bmo)
//  ACN  Accenture, Dec 1: call 8:00 a.m. ET Thu Dec 17, release before the call (settles bmo)
//  CTAS Cintas, Dec 3: Thu Dec 17, webcast 10:00 a.m. ET (market hours: settles nothing)
//  FDS  FactSet, Nov 23: Thu Dec 17, call 9:00 a.m. ET (settles bmo)
// COST is left out: Costco's IR events page answers 403 to the sandbox and its Dec 2 sales release names no date.

const FILE = overridesFile as unknown as DateOverrides;
const today = "2026-12-06";
const CASES = [
  { s: "NKE", date: "2026-12-17", h: "amc", hour: "amc", q: 2, y: 2027, call: "2:00 p.m. PT", feedD: "2026-12-16", feedH: "amc", title: "NKE reports Thu, Dec 17 after the close · Metaphases" },
  { s: "TOL", date: "2026-12-07", h: "amc", hour: "amc", q: 4, y: 2026, call: undefined, feedD: "2026-12-07", feedH: "amc", title: "TOL reports Mon, Dec 7 after the close · Metaphases" },
  { s: "CASY", date: "2026-12-08", h: "amc", hour: "amc", q: 2, y: 2027, call: undefined, feedD: "2026-12-08", feedH: "amc", title: "CASY reports Tue, Dec 8 after the close · Metaphases" },
  { s: "LEN", date: "2026-12-16", h: "amc", hour: "amc", q: 4, y: 2026, call: undefined, feedD: "2026-12-16", feedH: "amc", title: "LEN reports Wed, Dec 16 after the close · Metaphases" },
  { s: "JBL", date: "2026-12-16", h: "bmo", hour: "bmo", q: 1, y: 2027, call: "8:30 a.m. ET", feedD: "2026-12-16", feedH: "bmo", title: "JBL reports Wed, Dec 16 before the open · Metaphases" },
  { s: "GME", date: "2026-12-08", h: "", hour: undefined, q: 3, y: 2027, call: undefined, feedD: "2026-12-07", feedH: "", title: "GME reports Tue, Dec 8 · Metaphases" },
  { s: "GIS", date: "2026-12-17", h: "bmo", hour: undefined, q: 2, y: 2027, call: "8 a.m. CT", feedD: "2026-12-17", feedH: "bmo", title: "GIS reports Thu, Dec 17 before the open · Metaphases" },
  { s: "ACN", date: "2026-12-17", h: "bmo", hour: undefined, q: 1, y: 2027, call: "8:00 a.m. ET", feedD: "2026-12-17", feedH: "bmo", title: "ACN reports Thu, Dec 17 before the open · Metaphases" },
  { s: "CTAS", date: "2026-12-17", h: "", calH: "bmo", hour: undefined, q: 2, y: 2027, call: "10:00 a.m. ET", feedD: "2026-12-17", feedH: "", title: "CTAS reports Thu, Dec 17 · Metaphases" },
  { s: "FDS", date: "2026-12-17", h: "bmo", hour: undefined, q: 1, y: 2027, call: "9:00 a.m. ET", feedD: "2026-12-17", feedH: "bmo", title: "FDS reports Thu, Dec 17 before the open · Metaphases" },
] as const;
// Finnhub's rows as production served them on 2026-12-06 (NKE on Dec 16, GME on Dec 7).
const feed = CASES.map((c, i) => ({ symbol: c.s, date: c.feedD, hour: c.feedH, quarter: c.q, year: c.y, epsEstimate: 1 + i / 10, epsActual: null, revenueEstimate: 1e9 + i, revenueActual: null }));

describe("0150 company-announced December dates", () => {
  for (const c of CASES) {
    it(`${c.s}: the entry passes the gate, ${c.date} ${c.h}, call ${c.call}`, () => {
      expect(FILE[c.s]).toMatchObject({ date: c.date, quarter: c.q, year: c.y });
      expect(FILE[c.s].call).toBe(c.call);
      expect(FILE[c.s].hour).toBe(c.hour);
      expect(overrideSession(FILE[c.s])).toBe(c.h);
      expect(FILE[c.s].source).toMatch(/^https:\/\//);
      expect(validateOverrides({ [c.s]: FILE[c.s] }, today)).toEqual([]);
    });

    it(`${c.s}: the feed's row is confirmed by the company; the share title is firm`, () => {
      const row = feed.find((r) => r.symbol === c.s)!;
      const out = applyToRows(c.s, [row], FILE, today);
      expect(out).toEqual([expect.objectContaining({ date: c.date, hour: c.h, epsEstimate: row.epsEstimate, source: FILE[c.s]?.source })]);
      const next = { date: out[0].date, session: out[0].hour, quarter: c.q, year: c.y, epsE: row.epsEstimate, revE: null, confirmed: out[0].source };
      expect(tickerShareTitle(c.s, c.s, next, undefined)).toBe(c.title);
    });
  }
});

describe("0150 a feed re-date never moves a company's date", () => {
  for (const c of CASES) {
    for (const shift of [-2, -1, 1, 2]) {
      it(`${c.s}: the feed moves it ${shift > 0 ? "+" : ""}${shift} day(s) with no hour; the company's day and session win`, () => {
        const d = new Date(c.date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + shift);
        const row = { ...feed.find((r) => r.symbol === c.s)!, date: d.toISOString().slice(0, 10), hour: "" };
        const out = applyToRows(c.s, [row], FILE, today);
        expect(out).toEqual([expect.objectContaining({ date: c.date, hour: c.h, source: FILE[c.s]?.source })]);
      });
    }
  }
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

describe("0150 through the worker, with Nasdaq unread", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));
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

  for (const range of [["2026-12-07", "2026-12-11"], ["2026-12-14", "2026-12-18"], ["2026-12-16", "2026-12-16"], ["2026-12-17", "2026-12-17"], ["2026-12-07", "2026-12-08"], ["2026-12-07", "2026-12-07"], ["2026-12-01", "2026-12-23"]]) {
    it(`/api/calendar ${range[0]}..${range[1]}: each company's date, session and link`, async () => {
      const r = await get(`/api/calendar?from=${range[0]}&to=${range[1]}`);
      for (const c of CASES) {
        // NKE and GME: the feed's old day never keeps a row, whether or not the company's day is in the read.
        if (c.feedD !== c.date && c.feedD >= range[0] && c.feedD <= range[1]) expect(r.events.filter((e: any) => e.s === c.s && e.d === c.feedD), c.s).toHaveLength(0);
        if (c.date < range[0] || c.date > range[1]) continue;
        const rows = r.events.filter((e: any) => e.s === c.s);
        expect(rows, c.s).toHaveLength(1);
        // 0189: a company date with no stated session takes the company's filed habit on the calendar, as its usual time
        // (CTAS: every results 8-K at 8:31 a.m. ET). The notice itself still settles none (`overrideSession` above).
        const calH = (c as { calH?: string }).calH;
        expect(rows[0], c.s).toMatchObject({ d: c.date, h: calH ?? c.h, o: FILE[c.s]?.source, ...(calH ? { hs: "h" } : {}) });
        // NKE and GME: the feed's day is gone, not a duplicate.
        if (c.feedD !== c.date) expect(r.events.filter((e: any) => e.s === c.s && e.d === c.feedD), c.s).toHaveLength(0);
        expect(rows[0].hu, c.s).toBeUndefined();
      }
    });
  }

  for (const c of CASES) {
    it(`/api/ticker/${c.s}: next is the company's date and session, confirmed, with its call`, async () => {
      const r = await get(`/api/ticker/${c.s}`);
      expect(r.next).toMatchObject({ date: c.date, session: c.h, confirmed: FILE[c.s]?.source });
      expect(r.next.call).toBe(c.call);
      expect(r.next.projected).toBeUndefined();
      expect(r.next.unchecked).toBeUndefined();
    });
  }
});
