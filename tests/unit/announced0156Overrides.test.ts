import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import universe from "../../data/universe.json" with { type: "json" };
import { applyToEvents, applyToRows, overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import type { EarningsEvent } from "../../shared/types";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { filingSession, settledHour, type SettledSessions } from "../../shared/settledSessions";

// 0156: a sweep's "no notice yet" goes stale the day it is written. 0153 found none for Paychex on the morning of Dec 8;
// Paychex published one at 9:15 a.m. ET that day. Company notices (wire copies, read 2026-12-08 evening ET):
//  PAYX Paychex, Dec 8: Tue Dec 22 "before the financial markets open", call 9:30 a.m. ET. Finnhub: Thu Dec 17; Nasdaq Dec 18.
//       The move crosses a week boundary (Dec 14–18 → Dec 21–25), so the worker test reads both weeks and the span.
//  ABM  ABM, Dec 2: Wed Dec 16 "before market open", call 8:30 AM ET. The feed's session was unconfirmed.
//  MLKN MillerKnoll, Nov 18: Wed Dec 16 "after market close", call 5:00 p.m. ET. The feed named no session.
// COST, NDSN, CCL (tracked, no company link): no date notice yet (checked 2026-12-08); due again next run.

const FILE = overridesFile as unknown as DateOverrides;
const U = universe as Record<string, unknown>;
const today = "2026-12-08";
const CASES = [
  { s: "PAYX", date: "2026-12-22", h: "bmo", hour: "bmo", q: 2, y: 2027, call: "9:30 a.m. ET", feedD: "2026-12-17", feedH: "", title: "PAYX reports Tue, Dec 22 before the open · Metaphases" },
  { s: "ABM", date: "2026-12-16", h: "bmo", hour: "bmo", q: 4, y: 2026, call: "8:30 a.m. ET", feedD: "2026-12-16", feedH: "bmo", title: "ABM reports Wed, Dec 16 before the open · Metaphases" },
  { s: "MLKN", date: "2026-12-16", h: "amc", hour: "amc", q: 2, y: 2027, call: "5:00 p.m. ET", feedD: "2026-12-16", feedH: "", title: "MLKN reports Wed, Dec 16 after the close · Metaphases" },
] as const;
// Finnhub's rows as production served them on 2026-12-08 (PAYX on Dec 17 with no session, ABM's bmo unconfirmed, MLKN with none of its own).
const feed = CASES.map((c, i) => ({ symbol: c.s, date: c.feedD, hour: c.feedH, quarter: c.q, year: c.y, epsEstimate: 1 + i / 10, epsActual: null, revenueEstimate: 3e9 + i, revenueActual: null }));

describe("0156 company-announced dates: Paychex, ABM, MillerKnoll", () => {
  it("PAYX is in the universe; ABM and MLKN are not", () => {
    expect("PAYX" in U).toBe(true);
    for (const s of ["ABM", "MLKN"]) expect(s in U, s).toBe(false);
  });

  for (const c of CASES) {
    it(`${c.s}: the entry passes the gate, ${c.date} ${c.h}, call ${c.call}`, () => {
      expect(FILE[c.s]).toMatchObject({ date: c.date, quarter: c.q, year: c.y });
      expect(FILE[c.s].call).toBe(c.call);
      expect(FILE[c.s].hour).toBe(c.hour);
      expect(overrideSession(FILE[c.s])).toBe(c.h);
      expect(FILE[c.s].source).toMatch(/^https:\/\//);
      expect(validateOverrides({ [c.s]: FILE[c.s] }, today)).toEqual([]);
    });

    it(`${c.s}: the sheet's row is the company's; the share title is firm`, () => {
      const row = feed.find((r) => r.symbol === c.s)!;
      const out = applyToRows(c.s, [row], FILE, today);
      expect(out).toEqual([expect.objectContaining({ date: c.date, hour: c.h, epsEstimate: row.epsEstimate, source: FILE[c.s]?.source })]);
      const next = { date: out[0].date, session: out[0].hour, quarter: c.q, year: c.y, epsE: row.epsEstimate, revE: null, confirmed: out[0].source };
      expect(tickerShareTitle(c.s, c.s, next, undefined)).toBe(c.title);
    });
  }

  it("GME (reported Dec 8, no session named, evening 8-K and no call) says why its session stays blank", () => {
    expect(FILE.GME.date).toBe("2026-12-08");
    expect(overrideSession(FILE.GME)).toBe("");
    expect(FILE.GME.note).toMatch(/session stays blank/);
    // The facts behind the note: EDGAR accepted the item 2.02 8-K at 21:52:57Z (4:52 p.m. ET) and no call was held.
    expect(filingSession("2026-12-08", "2026-12-08T21:52:57Z")).toBeUndefined();
    expect(settledHour(settledFile as unknown as SettledSessions, "GME", "2026-12-08", "2026-12-09")).toBeUndefined();
  });

  it("PAYX leaves Dec 17 for Dec 22 even when the range ends before the company's day (no phantom in the Dec 14–18 week)", () => {
    const ev = (s: string, d: string, h: string, q: number, y: number, t: 0 | 1): EarningsEvent => ({ s, d, h: h as EarningsEvent["h"], q, y, eE: 1, eA: null, rE: 2e9, rA: null, t });
    const week = applyToEvents([ev("PAYX", "2026-12-17", "", 2, 2027, 1)], FILE, "2026-12-14", "2026-12-18", today, (s) => s in U);
    expect(week.filter((e) => e.s === "PAYX")).toEqual([]);
    const span = applyToEvents([ev("PAYX", "2026-12-17", "", 2, 2027, 1)], FILE, "2026-12-13", "2026-12-26", today, (s) => s in U);
    expect(span.filter((e) => e.s === "PAYX")).toEqual([expect.objectContaining({ d: "2026-12-22", h: "bmo", o: FILE.PAYX.source, t: 1 })]);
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

describe("0156 through the worker, with Nasdaq unread", () => {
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

  for (const range of [["2026-12-13", "2026-12-26"], ["2026-12-14", "2026-12-18"], ["2026-12-21", "2026-12-25"], ["2026-12-16", "2026-12-16"], ["2026-12-17", "2026-12-17"], ["2026-12-22", "2026-12-22"]]) {
    it(`/api/calendar ${range[0]}..${range[1]}: each company's date, session and link; no row on the feed's old day`, async () => {
      const r = await get(`/api/calendar?from=${range[0]}&to=${range[1]}`);
      for (const c of CASES) {
        if (c.feedD !== c.date && c.feedD >= range[0] && c.feedD <= range[1]) expect(r.events.filter((e: any) => e.s === c.s && e.d === c.feedD), c.s).toHaveLength(0);
        if (c.date < range[0] || c.date > range[1]) continue;
        const rows = r.events.filter((e: any) => e.s === c.s);
        expect(rows, c.s).toHaveLength(1);
        expect(rows[0], c.s).toMatchObject({ d: c.date, h: c.h, o: FILE[c.s]?.source });
      }
      if (range[1] < "2026-12-22") expect(r.events.filter((e: any) => e.s === "PAYX")).toHaveLength(0);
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
