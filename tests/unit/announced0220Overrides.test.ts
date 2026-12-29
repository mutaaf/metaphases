import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToEvents, applyToRows, overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import type { EarningsEvent } from "../../shared/types";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0220: Commercial Metals' Dec 7 notice puts the call "in conjunction with" its fiscal Q1 release on Thu Jan 7, 11:00 a.m. ET
// (its 8-Ks land 08:01–08:31 ET), but the calendar drew it on Wed Jan 6, Time TBD, "not yet confirmed".
// Jan 4–15 re-sweep of rows without a company link (Finviz wire copies, read 2026-12-23 ET):
//  CMC  Commercial Metals, Dec 7: call Thu Jan 7 11:00 a.m. ET, no release time (market-hours call: no session). Feed: Jan 6.
//  CNXC Concentrix, Dec 22: Tue Jan 12 after market close, call 5:00 p.m. ET. Feed: Mon Jan 11 after the close.
//  DAL  Delta, Dec 22: call Tue Jan 12 10 a.m. ET, no release time (market-hours call: no session). Feed: Mon Jan 11 bmo.
//  BLK, BMNR, JBHT, TSM, BAC: no notice yet.

const FILE = overridesFile as unknown as DateOverrides;
const today = "2026-12-23";
type Case = { s: string; date: string; h: "" | "bmo" | "amc"; q: number; y: number; call: string; feedD: string; feedH: string; title: string };
const CASES: Case[] = [
  { s: "CMC", date: "2027-01-07", h: "", q: 1, y: 2027, call: "11:00 a.m. ET", feedD: "2027-01-06", feedH: "", title: "CMC reports Thu, Jan 7 · Metaphases" },
  { s: "CNXC", date: "2027-01-12", h: "amc", q: 4, y: 2026, call: "5:00 p.m. ET", feedD: "2027-01-11", feedH: "amc", title: "CNXC reports Tue, Jan 12 after the close · Metaphases" },
  { s: "DAL", date: "2027-01-12", h: "", q: 4, y: 2026, call: "10:00 a.m. ET", feedD: "2027-01-11", feedH: "bmo", title: "DAL reports Tue, Jan 12 · Metaphases" },
];
const feed = CASES.map((c, i) => ({ symbol: c.s, date: c.feedD, hour: c.feedH, quarter: c.q, year: c.y, epsEstimate: 1.5 + i / 10, epsActual: null, revenueEstimate: 2.5e9 + i, revenueActual: null }));

describe("0220 company-announced dates, Jan 7–12 2027", () => {
  for (const c of CASES) {
    it(`${c.s}: the entry passes the gate, ${c.date} ${c.h || "no session"}, call ${c.call}`, () => {
      expect(FILE[c.s]).toMatchObject({ date: c.date, quarter: c.q, year: c.y, call: c.call });
      expect(overrideSession(FILE[c.s])).toBe(c.h);
      expect(FILE[c.s].source).toMatch(/^https:\/\//);
      const checked = FILE[c.s].checked as string;
      expect(validateOverrides({ [c.s]: FILE[c.s] }, checked > today ? checked : today)).toEqual([]);
    });

    it(`${c.s}: the sheet's row is the company's day; the share title is firm`, () => {
      const row = feed.find((r) => r.symbol === c.s)!;
      const out = applyToRows(c.s, [row], FILE, today);
      expect(out).toEqual([expect.objectContaining({ date: c.date, epsEstimate: row.epsEstimate, source: FILE[c.s]?.source })]);
      const next = { date: out[0].date, session: overrideSession(FILE[c.s]), quarter: c.q, year: c.y, epsE: row.epsEstimate, revE: null, confirmed: out[0].source };
      const title = tickerShareTitle(c.s, c.s, next, undefined);
      expect(title).toBe(c.title);
      expect(title).not.toMatch(/not yet confirmed|around/);
    });
  }

  it("CMC: a company date beats a blank-hour feed row one day earlier; nothing is left on Jan 6", () => {
    const ev: EarningsEvent = { s: "CMC", d: "2027-01-06", h: "", q: 1, y: 2027, eE: 1.71, eA: null, rE: 2.6e9, rA: null, t: 0 };
    const all = applyToEvents([ev], FILE, "2027-01-04", "2027-01-08", today, () => false).filter((e) => e.s === "CMC");
    expect(all).toEqual([expect.objectContaining({ d: "2027-01-07", o: FILE.CMC.source })]);
    expect(applyToEvents([ev], FILE, "2027-01-06", "2027-01-06", today, () => false).filter((e) => e.s === "CMC")).toEqual([]);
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

describe("0220 through the worker", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-23T15:00:00Z"));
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

  for (const range of [["2027-01-04", "2027-01-08"], ["2027-01-06", "2027-01-06"], ["2027-01-07", "2027-01-07"], ["2027-01-11", "2027-01-15"], ["2027-01-11", "2027-01-11"]]) {
    it(`/api/calendar ${range[0]}..${range[1]}: each company's date and link; no row on the feed's old day`, async () => {
      const r = await get(`/api/calendar?from=${range[0]}&to=${range[1]}`);
      for (const c of CASES) {
        if (c.feedD >= range[0] && c.feedD <= range[1]) expect(r.events.filter((e: any) => e.s === c.s && e.d === c.feedD), c.s).toHaveLength(0);
        if (c.date < range[0] || c.date > range[1]) continue;
        const rows = r.events.filter((e: any) => e.s === c.s);
        expect(rows, c.s).toHaveLength(1);
        expect(rows[0], c.s).toMatchObject({ d: c.date, o: FILE[c.s]?.source });
        if (c.h) expect(rows[0].h, c.s).toBe(c.h);
      }
    });
  }

  for (const c of CASES) {
    it(`/api/ticker/${c.s}: next is the company's date, confirmed, not projected`, async () => {
      const r = await get(`/api/ticker/${c.s}`);
      expect(r.next).toMatchObject({ date: c.date, confirmed: FILE[c.s]?.source, call: c.call });
      if (c.h) expect(r.next.session).toBe(c.h);
      expect(r.next.projected).toBeUndefined();
    });
  }

  it("/t/CMC unfurls as Thu, Jan 7, never 'not yet confirmed' or Jan 6", async () => {
    vi.stubGlobal("HTMLRewriter", class {
      hs: [string, any][] = [];
      on(sel: string, h: any) { this.hs.push([sel, h]); return this; }
      transform(res: Response) {
        const out: Record<string, string> = {};
        for (const [sel, h] of this.hs) h.element?.({ setInnerContent: (v: string) => { out[sel] = v; }, setAttribute: (_a: string, v: string) => { out[sel] = v; }, getAttribute: (a: string) => (sel.includes("og:title") && a === "property" ? "og:title" : null), append: (v: string) => { out[sel] = v; } });
        return new Response(JSON.stringify(out), { status: res.status, headers: res.headers });
      }
    });
    const r = await worker.fetch(new Request("https://mutaafaziz.com/metaphases/t/CMC", { headers: { "user-agent": "Twitterbot/1.0" } }), env, ctx);
    await Promise.all(pending); pending = [];
    const out = (await r.json()) as Record<string, string>;
    expect(out['meta[property="og:title"], meta[name="twitter:title"]']).toMatch(/^CMC reports Thu, Jan 7/);
    expect(JSON.stringify(out)).not.toMatch(/not yet confirmed|unconfirmed|Jan 6/i);
  });

  it("DAL: no session from the company, so the calendar draws its filed habit (before the open, usual time) and the sheet says usually", async () => {
    const cal = await get(`/api/calendar?from=2027-01-12&to=2027-01-12`);
    expect(cal.events.find((e: any) => e.s === "DAL")).toMatchObject({ h: "bmo", hs: "h" });
    expect((await get(`/api/ticker/DAL`)).next).toMatchObject({ session: "", usual: "bmo" });
  });
});
