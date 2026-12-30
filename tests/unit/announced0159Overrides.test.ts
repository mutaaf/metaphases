import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToEvents, applyToRows, overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import type { EarningsEvent } from "../../shared/types";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0159: two feeds "agreeing" on a habit guess is not a company date. Company notices (read 2026-12-09 evening ET):
//  CCL  Carnival, Dec 9 (PR Newswire): results "expected to be released that morning", Fri Dec 18; call 10 a.m. ET.
//       Finnhub and Nasdaq both said after the close.
//  NDSN Nordson, Nov 6 (Business Wire): Dec 15 "after the close of the market"; webcast Wed Dec 16 8:30 AM ET (the next
//       day, so it stays out of `call`). The feed was already right; the entry adds the company's link.
//  WS   Worthington Steel, Dec 7 (Business Wire): results "after the market closes on Wednesday, January 6, 2027", call
//       Thu Jan 7 8:30 a.m. ET. Finnhub: Wed Dec 23, no session (a phantom).
// FDX: no notice yet (checked 2026-12-09 ET); no December row on the feed. Due again next run.

const FILE = overridesFile as unknown as DateOverrides;
// 0242: the universe members this file relies on, pinned here: the weekly refresh changes data/universe.json
// (index changes), and an override keeps its row in or out of it (announced0200Overrides.test.ts, "outside the universe").
const U: Record<string, unknown> = Object.fromEntries(["CCL", "NDSN"].map((s) => [s, 1]));
const today = "2026-12-10";
const CASES = [
  { s: "CCL", date: "2026-12-18", h: "bmo", q: 4, y: 2026, call: "10 a.m. ET" as string | undefined, feedD: "2026-12-18", feedH: "amc", title: "CCL reports Fri, Dec 18 before the open · Metaphases" },
  { s: "NDSN", date: "2026-12-15", h: "amc", q: 4, y: 2026, call: undefined, feedD: "2026-12-15", feedH: "amc", title: "NDSN reports Tue, Dec 15 after the close · Metaphases" },
  { s: "WS", date: "2027-01-06", h: "amc", q: 2, y: 2027, call: undefined, feedD: "2026-12-23", feedH: "", title: "WS reports Wed, Jan 6 after the close · Metaphases" },
] as const;
const feed = CASES.map((c, i) => ({ symbol: c.s, date: c.feedD, hour: c.feedH, quarter: c.q, year: c.y, epsEstimate: 1 + i / 10, epsActual: null, revenueEstimate: 3e9 + i, revenueActual: null }));

describe("0159 company-announced dates: Carnival, Nordson, Worthington Steel", () => {
  it("CCL and NDSN are in the universe; WS is not", () => {
    for (const s of ["CCL", "NDSN"]) expect(s in U, s).toBe(true);
    expect("WS" in U).toBe(false);
  });

  for (const c of CASES) {
    it(`${c.s}: the entry passes the gate, ${c.date} ${c.h}`, () => {
      expect(FILE[c.s]).toMatchObject({ date: c.date, quarter: c.q, year: c.y, hour: c.h });
      expect(FILE[c.s].call).toBe(c.call);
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

  it("WS leaves Dec 23 (no phantom in the Dec 21–25 week) and lands on Jan 6", () => {
    const ev = (d: string): EarningsEvent => ({ s: "WS", d, h: "" as EarningsEvent["h"], q: 2, y: 2027, eE: 1, eA: null, rE: 2e9, rA: null, t: 0 });
    expect(applyToEvents([ev("2026-12-23")], FILE, "2026-12-21", "2026-12-25", today, (s) => s in U).filter((e) => e.s === "WS")).toEqual([]);
    const span = applyToEvents([ev("2026-12-23")], FILE, "2026-12-21", "2027-01-08", today, (s) => s in U);
    expect(span.filter((e) => e.s === "WS")).toEqual([expect.objectContaining({ d: "2027-01-06", h: "amc", o: FILE.WS.source })]);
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

describe("0159 through the worker", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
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

  for (const range of [["2026-12-14", "2026-12-18"], ["2026-12-18", "2026-12-18"], ["2026-12-21", "2026-12-25"], ["2027-01-04", "2027-01-08"]]) {
    it(`/api/calendar ${range[0]}..${range[1]}: each company's date, session and link; no row on the feed's old day`, async () => {
      const r = await get(`/api/calendar?from=${range[0]}&to=${range[1]}`);
      for (const c of CASES) {
        if (c.feedD !== c.date && c.feedD >= range[0] && c.feedD <= range[1]) expect(r.events.filter((e: any) => e.s === c.s && e.d === c.feedD), c.s).toHaveLength(0);
        if (c.date < range[0] || c.date > range[1]) continue;
        const rows = r.events.filter((e: any) => e.s === c.s);
        expect(rows, c.s).toHaveLength(1);
        expect(rows[0], c.s).toMatchObject({ d: c.date, h: c.h, o: FILE[c.s]?.source });
      }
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
