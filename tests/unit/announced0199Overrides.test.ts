import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToEvents, applyToRows, overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import type { EarningsEvent } from "../../shared/types";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0199: early-January notices nobody had read (critic 2026-12-18 07:00), plus the Jan 4–15 sweep (read 2026-12-18 ET).
//  STZ  Constellation, Dec 10: Wed Jan 6 after the close, call Thu 8:00 a.m. ET. Finnhub: Tue Jan 5 before the open.
//  LW   Lamb Weston, Dec 10: Thu Jan 7, release ~8:00 a.m. ET, call 9:00 a.m. ET. Finnhub: Mon Jan 4.
//  RPM  RPM, Dec 4: Tue Jan 5, release ~6:45 a.m. ET, call 10:00 a.m. ET (market hours: hour from the release time).
//  AYI  Acuity, Nov 30: Thu Jan 7, release 6:00 a.m. ET, call 8:00 a.m. ET. Finnhub: Wed Jan 6.
//  MSM  MSC Industrial, Dec 11: call Wed Jan 6 8:30 a.m. ET, no session named; the call settles bmo (0108). Finnhub: Jan 5.
//  JEF  Jefferies, Dec 16: Wed Jan 6 after regular market close. Finnhub: Tue Jan 5.
//  SNX  TD SYNNEX, Dec 17: Thu Jan 7 before the open, call 9:00 a.m. ET. Finnhub: Wed Jan 6.
//  PSMT PriceSmart, Dec 1: Wed Jan 6 after the close (Finnhub had the day, no session).
//  CFG, STT: Jan 15 notices; the feed's day and session are right, the entries add the company's link.
// USB's Nov 24 notice (Jan 15 before the open) matches what the sheet already shows from its filings (0183); no entry,
// so 0183's real-world contested-session test keeps its subject.
// CMC's Dec 7 notice names only the call (Thu Jan 7 11:00 a.m. ET); 0220 later read it as the release day ("in conjunction with" the release, 8-Ks each morning) and added an entry.

const FILE = overridesFile as unknown as DateOverrides;
// 0242: the universe members this file relies on, pinned here: the weekly refresh changes data/universe.json
// (index changes), and an override keeps its row in or out of it (announced0200Overrides.test.ts, "outside the universe").
const U: Record<string, unknown> = Object.fromEntries(["CFG", "STT", "STZ"].map((s) => [s, 1]));
const today = "2026-12-18";
type Case = { s: string; date: string; h: "bmo" | "amc"; q: number; y: number; call?: string; feedD: string; feedH: string; title: string; inU: boolean };
const CASES: Case[] = [
  { s: "STZ", date: "2027-01-06", h: "amc", q: 3, y: 2027, feedD: "2027-01-05", feedH: "bmo", title: "STZ reports Wed, Jan 6 after the close · Metaphases", inU: true },
  { s: "LW", date: "2027-01-07", h: "bmo", q: 2, y: 2027, call: "9:00 a.m. ET", feedD: "2027-01-04", feedH: "", title: "LW reports Thu, Jan 7 before the open · Metaphases", inU: false },
  { s: "RPM", date: "2027-01-05", h: "bmo", q: 2, y: 2027, call: "10:00 a.m. ET", feedD: "2027-01-06", feedH: "", title: "RPM reports Tue, Jan 5 before the open · Metaphases", inU: false },
  { s: "AYI", date: "2027-01-07", h: "bmo", q: 1, y: 2027, call: "8:00 a.m. ET", feedD: "2027-01-06", feedH: "", title: "AYI reports Thu, Jan 7 before the open · Metaphases", inU: false },
  { s: "MSM", date: "2027-01-06", h: "bmo", q: 1, y: 2027, call: "8:30 a.m. ET", feedD: "2027-01-05", feedH: "", title: "MSM reports Wed, Jan 6 before the open · Metaphases", inU: false },
  { s: "JEF", date: "2027-01-06", h: "amc", q: 4, y: 2026, feedD: "2027-01-05", feedH: "amc", title: "JEF reports Wed, Jan 6 after the close · Metaphases", inU: false },
  { s: "SNX", date: "2027-01-07", h: "bmo", q: 4, y: 2026, call: "9:00 a.m. ET", feedD: "2027-01-06", feedH: "bmo", title: "SNX reports Thu, Jan 7 before the open · Metaphases", inU: false },
  { s: "PSMT", date: "2027-01-06", h: "amc", q: 1, y: 2027, feedD: "2027-01-06", feedH: "", title: "PSMT reports Wed, Jan 6 after the close · Metaphases", inU: false },
  { s: "CFG", date: "2027-01-15", h: "bmo", q: 4, y: 2026, call: "9:00 a.m. ET", feedD: "2027-01-15", feedH: "bmo", title: "CFG reports Fri, Jan 15 before the open · Metaphases", inU: true },
  { s: "STT", date: "2027-01-15", h: "bmo", q: 4, y: 2026, call: "10:00 a.m. ET", feedD: "2027-01-15", feedH: "bmo", title: "STT reports Fri, Jan 15 before the open · Metaphases", inU: true },
];
const feed = CASES.map((c, i) => ({ symbol: c.s, date: c.feedD, hour: c.feedH, quarter: c.q, year: c.y, epsEstimate: 1 + i / 10, epsActual: null, revenueEstimate: 3e9 + i, revenueActual: null }));

describe("0199 company-announced dates, Jan 5–15 2027", () => {
  for (const c of CASES) {
    it(`${c.s}: the entry passes the gate, ${c.date} ${c.h}`, () => {
      expect(c.s in U, c.s).toBe(c.inU);
      expect(FILE[c.s]).toMatchObject({ date: c.date, quarter: c.q, year: c.y });
      expect(FILE[c.s].call).toBe(c.call);
      expect(overrideSession(FILE[c.s])).toBe(c.h);
      expect(FILE[c.s].source).toMatch(/^https:\/\//);
      expect(validateOverrides({ [c.s]: FILE[c.s] }, FILE[c.s].checked > today ? FILE[c.s].checked : today)).toEqual([]);
    });

    it(`${c.s}: the sheet's row is the company's; the share title is firm`, () => {
      const row = feed.find((r) => r.symbol === c.s)!;
      const out = applyToRows(c.s, [row], FILE, today);
      expect(out).toEqual([expect.objectContaining({ date: c.date, epsEstimate: row.epsEstimate, source: FILE[c.s]?.source })]);
      const next = { date: out[0].date, session: overrideSession(FILE[c.s]), quarter: c.q, year: c.y, epsE: row.epsEstimate, revE: null, confirmed: out[0].source };
      expect(tickerShareTitle(c.s, c.s, next, undefined)).toBe(c.title);
      expect(c.title).not.toMatch(/not yet confirmed/);
    });
  }

  it("STZ: the company's Wed Jan 6 after the close beats the feed's Tue Jan 5 before the open", () => {
    const ev = (d: string, h: EarningsEvent["h"]): EarningsEvent => ({ s: "STZ", d, h, q: 3, y: 2027, eE: 3, eA: null, rE: 2e9, rA: null, t: 1 });
    const out = applyToEvents([ev("2027-01-05", "bmo")], FILE, "2027-01-04", "2027-01-08", today, (s) => s in U).filter((e) => e.s === "STZ");
    expect(out).toEqual([expect.objectContaining({ d: "2027-01-06", h: "amc", o: FILE.STZ.source })]);
    expect(applyToEvents([ev("2027-01-05", "bmo")], FILE, "2027-01-05", "2027-01-05", today, (s) => s in U).filter((e) => e.s === "STZ")).toEqual([]);
  });

  it("every entry here holds the 30-day gate through Jan 16 (0196 re-reads them between Dec 30 and Jan 16)", () => {
    const sub = Object.fromEntries(CASES.map((c) => [c.s, FILE[c.s]]));
    // Each entry from its own read on (a re-read stamps a later `checked`, and a date before it reads "in the future").
    for (const c of CASES) {
      const checked = FILE[c.s].checked as string;
      for (const d of [checked, "2026-12-31", "2027-01-10", "2027-01-16"].filter((d) => d >= checked)) expect(validateOverrides({ [c.s]: FILE[c.s] }, d), `${c.s} ${d}`).toEqual([]);
    }
    expect(validateOverrides(sub, "2027-01-16")).toEqual([]);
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

describe("0199 through the worker", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-18T15:00:00Z"));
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

  for (const range of [["2027-01-04", "2027-01-08"], ["2027-01-05", "2027-01-05"], ["2027-01-06", "2027-01-06"], ["2027-01-07", "2027-01-07"], ["2027-01-11", "2027-01-15"]]) {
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

  it("/api/ics?s=STZ: an all-day event on Wed Jan 6, after the close", async () => {
    const r = await worker.fetch(new Request("https://mutaafaziz.com/metaphases/api/ics?s=STZ"), env, ctx);
    await Promise.all(pending); pending = [];
    const ics = await r.text();
    expect(ics).toMatch(/DTSTART[^:\r\n]*:20270106/);
    expect(ics).not.toMatch(/DTSTART[^:\r\n]*:20270105/);
    expect(ics).toMatch(/after the close/i);
  });
});
