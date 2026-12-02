import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToRows, overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0137: seven companies reporting Dec 3–10 had published their dates and call times, and Finnhub and Nasdaq agreed,
// but none carried `o`: no "Confirmed by the company", no call time, no protection against a feed re-date (0114/0117).
//  KR   Kroger, Nov 5: call 8:00 a.m. ET Thu Dec 3 (no session named; the call settles bmo)
//  AVGO Broadcom, Nov 9: Wed Dec 9 after the close, call 2:00 p.m. PT
//  ADBE Adobe IR: Q4 & FY2026 call Wed Dec 9, 2:00 p.m. PT (no session named; the call settles amc)
//  CHWY Chewy, Nov 18: before the market opens Wed Dec 9, call 8:00 a.m. ET
//  CIEN Ciena, Nov 12: Thu Dec 10 before the open, broadcast 8:30 a.m. ET
//  SNPS Synopsys, Nov 5: Tue Dec 8 after market close, call 2:00 p.m. PT
//  AZO  AutoZone, Nov 11: before market open Tue Dec 8, call 10:00 a.m. ET
// Re-sweep of the $5B+ Dec 7–18 rows without a link (read 2026-12-02) found two more:
//  BIRK Birkenstock, Nov 3 (6-K): Thu Dec 10 before the US market open, call 8:00 a.m. ET
//  DRI  Darden, Nov 18: before the market opens Fri Dec 18, call 8:30 a.m. ET (the feed's hour is blank)

const FILE = overridesFile as unknown as DateOverrides;
const today = "2026-12-02";
const CASES = [
  { s: "KR", date: "2026-12-03", h: "bmo", hour: undefined, q: 3, y: 2027, call: "8:00 a.m. ET", feedH: "bmo", title: "KR reports Thu, Dec 3 before the open · Metaphases" },
  { s: "AVGO", date: "2026-12-09", h: "amc", hour: "amc", q: 4, y: 2026, call: "2:00 p.m. PT", feedH: "amc", title: "AVGO reports Wed, Dec 9 after the close · Metaphases" },
  { s: "ADBE", date: "2026-12-09", h: "amc", hour: undefined, q: 4, y: 2026, call: "2:00 p.m. PT", feedH: "amc", title: "ADBE reports Wed, Dec 9 after the close · Metaphases" },
  { s: "CHWY", date: "2026-12-09", h: "bmo", hour: "bmo", q: 3, y: 2027, call: "8:00 a.m. ET", feedH: "bmo", title: "CHWY reports Wed, Dec 9 before the open · Metaphases" },
  { s: "CIEN", date: "2026-12-10", h: "bmo", hour: "bmo", q: 4, y: 2026, call: "8:30 a.m. ET", feedH: "bmo", title: "CIEN reports Thu, Dec 10 before the open · Metaphases" },
  { s: "SNPS", date: "2026-12-08", h: "amc", hour: "amc", q: 4, y: 2026, call: "2:00 p.m. PT", feedH: "amc", title: "SNPS reports Tue, Dec 8 after the close · Metaphases" },
  { s: "AZO", date: "2026-12-08", h: "bmo", hour: "bmo", q: 1, y: 2027, call: "10:00 a.m. ET", feedH: "bmo", title: "AZO reports Tue, Dec 8 before the open · Metaphases" },
  { s: "BIRK", date: "2026-12-10", h: "bmo", hour: "bmo", q: 4, y: 2026, call: "8:00 a.m. ET", feedH: "bmo", title: "BIRK reports Thu, Dec 10 before the open · Metaphases" },
  { s: "DRI", date: "2026-12-18", h: "bmo", hour: "bmo", q: 2, y: 2027, call: "8:30 a.m. ET", feedH: "", title: "DRI reports Fri, Dec 18 before the open · Metaphases" },
] as const;
// Finnhub's rows as production served them on 2026-12-02 (DRI's hour blank).
const feed = CASES.map((c, i) => ({ symbol: c.s, date: c.date, hour: c.feedH, quarter: c.q, year: c.y, epsEstimate: 1 + i / 10, epsActual: null, revenueEstimate: 1e9 + i, revenueActual: null }));

describe("0137 company-announced December dates", () => {
  for (const c of CASES) {
    it(`${c.s}: the entry passes the gate, ${c.date} ${c.h}, call ${c.call}`, () => {
      expect(FILE[c.s]).toMatchObject({ date: c.date, quarter: c.q, year: c.y, call: c.call });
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

describe("0137 a feed re-date never moves a company's date", () => {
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

describe("0137 through the worker, with Nasdaq unread", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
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

  for (const range of [["2026-12-03", "2026-12-11"], ["2026-12-07", "2026-12-18"], ["2026-11-30", "2026-12-20"]]) {
    it(`/api/calendar ${range[0]}..${range[1]}: each company's date, session and link`, async () => {
      const r = await get(`/api/calendar?from=${range[0]}&to=${range[1]}`);
      for (const c of CASES) {
        if (c.date < range[0] || c.date > range[1]) continue;
        const rows = r.events.filter((e: any) => e.s === c.s);
        expect(rows, c.s).toHaveLength(1);
        expect(rows[0], c.s).toMatchObject({ d: c.date, h: c.h, o: FILE[c.s]?.source });
        expect(rows[0].hu, c.s).toBeUndefined();
      }
    });
  }

  for (const c of CASES) {
    it(`/api/ticker/${c.s}: next is the company's date and session, confirmed, with its call`, async () => {
      const r = await get(`/api/ticker/${c.s}`);
      expect(r.next).toMatchObject({ date: c.date, session: c.h, confirmed: FILE[c.s]?.source, call: c.call });
      expect(r.next.projected).toBeUndefined();
      expect(r.next.unchecked).toBeUndefined();
    });
  }
});
