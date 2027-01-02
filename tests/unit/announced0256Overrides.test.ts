import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToEvents, applyToRows, overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import type { EarningsEvent } from "../../shared/types";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0256 (critic 2027-01-02): Bank of America published Fri Jan 15 (results about 6:45 a.m. ET) in March 2026, yet with no
// company source 0251 rightly read the feed's row as "projected · not yet confirmed". Sweep of the Jan 14–22 rows that
// carried a session but no `o` (production calendar, 2027-01-02 09:30 UTC), each company's own notice read 2027-01-02 ET:
//  agrees with the feed's day and session: BAC, MTB, FITB (Jan 19), KEY, TFC, PNFP (Jan 20), ALLY (Jan 22)
//  moves the row: IBKR, UAL Mon Jan 18 (MLK Day) → Tue Jan 19; TRV Jan 19 → Jan 21; GE Jan 20 → Jan 21; SLB Jan 21 → Jan 22;
//                 CSX, MKC Jan 20 → Jan 28; BAH Jan 21 → Jan 29
//  no company notice yet (stay projected): MMM, SCHW (a Jan 21 "business update" only), TEL, ABT, FCX, HBAN, ORI, KNX, ALK,
//                 INTC, ISRG, KMI, AA, FCNCA, CACI, KARO, FAST, and JBHT (Jan 13)

const FILE = overridesFile as unknown as DateOverrides;
const today = "2027-01-02";
type Case = { s: string; date: string; h: "bmo" | "amc"; feedD: string; feedH: string; q?: number; y?: number; title: string };
const CASES: Case[] = [
  { s: "BAC", date: "2027-01-15", h: "bmo", feedD: "2027-01-15", feedH: "bmo", title: "BAC reports Fri, Jan 15 before the open · Metaphases" },
  { s: "MTB", date: "2027-01-19", h: "bmo", feedD: "2027-01-19", feedH: "bmo", title: "MTB reports Tue, Jan 19 before the open · Metaphases" },
  { s: "FITB", date: "2027-01-19", h: "bmo", feedD: "2027-01-19", feedH: "bmo", title: "FITB reports Tue, Jan 19 before the open · Metaphases" },
  { s: "IBKR", date: "2027-01-19", h: "amc", feedD: "2027-01-18", feedH: "amc", title: "IBKR reports Tue, Jan 19 after the close · Metaphases" },
  { s: "UAL", date: "2027-01-19", h: "amc", feedD: "2027-01-18", feedH: "amc", title: "UAL reports Tue, Jan 19 after the close · Metaphases" },
  { s: "KEY", date: "2027-01-20", h: "bmo", feedD: "2027-01-20", feedH: "bmo", title: "KEY reports Wed, Jan 20 before the open · Metaphases" },
  { s: "TFC", date: "2027-01-20", h: "bmo", feedD: "2027-01-20", feedH: "bmo", title: "TFC reports Wed, Jan 20 before the open · Metaphases" },
  { s: "PNFP", date: "2027-01-20", h: "amc", feedD: "2027-01-20", feedH: "amc", title: "PNFP reports Wed, Jan 20 after the close · Metaphases" },
  { s: "TRV", date: "2027-01-21", h: "bmo", feedD: "2027-01-19", feedH: "bmo", title: "TRV reports Thu, Jan 21 before the open · Metaphases" },
  { s: "GE", date: "2027-01-21", h: "bmo", feedD: "2027-01-20", feedH: "bmo", title: "GE reports Thu, Jan 21 before the open · Metaphases" },
  { s: "SLB", date: "2027-01-22", h: "bmo", feedD: "2027-01-21", feedH: "bmo", title: "SLB reports Fri, Jan 22 before the open · Metaphases" },
  { s: "ALLY", date: "2027-01-22", h: "bmo", feedD: "2027-01-22", feedH: "bmo", title: "ALLY reports Fri, Jan 22 before the open · Metaphases" },
  { s: "CSX", date: "2027-01-28", h: "amc", feedD: "2027-01-20", feedH: "amc", title: "CSX reports Thu, Jan 28 after the close · Metaphases" },
  { s: "MKC", date: "2027-01-28", h: "bmo", feedD: "2027-01-20", feedH: "bmo", title: "MKC reports Thu, Jan 28 before the open · Metaphases" },
  { s: "BAH", date: "2027-01-29", h: "bmo", feedD: "2027-01-21", feedH: "bmo", q: 3, y: 2027, title: "BAH reports Fri, Jan 29 before the open · Metaphases" },
];
const feedRow = (c: Case, i: number) => ({ symbol: c.s, date: c.feedD, hour: c.feedH, quarter: c.q ?? 4, year: c.y ?? 2026, epsEstimate: 1 + i / 10, epsActual: null, revenueEstimate: 1e9 + i, revenueActual: null });
const feed = CASES.map(feedRow);
const UNANNOUNCED = ["MMM", "SCHW", "TEL", "ABT", "FCX", "HBAN", "ORI", "KNX", "ALK", "INTC", "ISRG", "KMI", "AA", "FCNCA", "CACI", "KARO", "FAST", "JBHT"];

describe("0256 company-published dates for the Jan 15–29 rows that had no company source", () => {
  for (const c of CASES) {
    it(`${c.s}: a company entry for ${c.date} ${c.h} that passes the gate from its read up to Feb 1 (0196 re-reads it before its tail runs out)`, () => {
      expect(FILE[c.s], c.s).toMatchObject({ date: c.date, quarter: c.q ?? 4, year: c.y ?? 2026 });
      expect(overrideSession(FILE[c.s])).toBe(c.h);
      expect(FILE[c.s].source).toMatch(/^https:\/\//);
      const checked = FILE[c.s].checked as string;
      for (const d of [today, checked, c.date, "2027-02-01"].filter((d) => d >= checked)) expect(validateOverrides({ [c.s]: FILE[c.s] }, d), d).toEqual([]);
    });

    it(`${c.s}: the sheet's next report is the company's, with the feed's estimate, and the share title is firm`, () => {
      const out = applyToRows(c.s, feed.filter((r) => r.symbol === c.s), FILE, today);
      expect(out).toEqual([expect.objectContaining({ date: c.date, hour: c.h, source: FILE[c.s].source })]);
      const next = { date: c.date, session: c.h, quarter: c.q ?? 4, year: c.y ?? 2026, epsE: out[0].epsEstimate, revE: null, confirmed: out[0].source };
      expect(tickerShareTitle(c.s, c.s, next, undefined)).toBe(c.title);
    });
  }

  it("a moved row leaves nothing on the feed's day (UAL and IBKR no longer sit on MLK Day)", () => {
    const evs: EarningsEvent[] = CASES.map((c, i) => ({ s: c.s, d: c.feedD, h: c.feedH as "bmo" | "amc", q: c.q ?? 4, y: c.y ?? 2026, eE: 1 + i / 10, eA: null, rE: null, rA: null, t: 1 }));
    const jan18 = applyToEvents(evs, FILE, "2027-01-18", "2027-01-18", today, () => false);
    expect(jan18.map((e) => e.s)).toEqual([]);
    const all = applyToEvents(evs, FILE, "2027-01-11", "2027-01-31", today, () => false);
    for (const c of CASES) expect(all.filter((e) => e.s === c.s), c.s).toEqual([expect.objectContaining({ d: c.date, h: c.h, o: FILE[c.s].source })]);
  });

  it("companies that haven't published a date get no entry (no date is confirmed from an aggregator)", () => {
    for (const s of UNANNOUNCED) expect(FILE[s], s).toBeUndefined();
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

describe("0256 through the worker", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-02T15:00:00Z"));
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

  it("/api/calendar Jan 15 has BAC before the open with Bank of America's link", async () => {
    const d = await get("/api/calendar?from=2027-01-15&to=2027-01-15");
    expect(d.events.filter((e: any) => e.s === "BAC")).toEqual([expect.objectContaining({ d: "2027-01-15", h: "bmo", o: FILE.BAC.source })]);
  });

  it("/api/ticker/BAC: next is Jan 15 bmo, confirmed, not projected", async () => {
    const r = await get("/api/ticker/BAC");
    expect(r.next).toMatchObject({ date: "2027-01-15", session: "bmo", confirmed: FILE.BAC.source, call: "8:30 a.m. ET" });
    expect(r.next.projected).toBeUndefined();
  });

  // Moved rows and entries whose session comes from the call time alone, end to end.
  for (const [s, date, session, day] of [["GE", "2027-01-21", "bmo", "Thu, Jan 21 before the open"], ["CSX", "2027-01-28", "amc", "Thu, Jan 28 after the close"], ["BAH", "2027-01-29", "bmo", "Fri, Jan 29 before the open"]] as const) {
    it(`/api/ticker/${s}: next is the company's ${date} ${session}, confirmed; the calendar has it there and not on the feed's day`, async () => {
      const r = await get(`/api/ticker/${s}`);
      expect(r.next).toMatchObject({ date, session, confirmed: FILE[s].source });
      expect(r.next.projected).toBeUndefined();
      expect(tickerShareTitle(s, s, r.next, r.justReported)).toBe(`${s} reports ${day} · Metaphases`);
      const c = CASES.find((x) => x.s === s)!;
      expect((await get(`/api/calendar?from=${date}&to=${date}`)).events.filter((e: any) => e.s === s)).toEqual([expect.objectContaining({ d: date, h: session, o: FILE[s].source })]);
      expect((await get(`/api/calendar?from=${c.feedD}&to=${c.feedD}`)).events.filter((e: any) => e.s === s)).toEqual([]);
    });
  }

  it("/t/BAC unfurls as Fri, Jan 15 before the open, never 'not yet confirmed'", async () => {
    vi.stubGlobal("HTMLRewriter", class {
      hs: [string, any][] = [];
      on(sel: string, h: any) { this.hs.push([sel, h]); return this; }
      transform(res: Response) {
        const out: Record<string, string> = {};
        for (const [sel, h] of this.hs) h.element?.({ setInnerContent: (v: string) => { out[sel] = v; }, setAttribute: (_a: string, v: string) => { out[sel] = v; }, getAttribute: (a: string) => (sel.includes("og:title") && a === "property" ? "og:title" : null), append: (v: string) => { out[sel] = v; } });
        return new Response(JSON.stringify(out), { status: res.status, headers: res.headers });
      }
    });
    const r = await worker.fetch(new Request("https://mutaafaziz.com/metaphases/t/BAC", { headers: { "user-agent": "Twitterbot/1.0" } }), env, ctx);
    await Promise.all(pending); pending = [];
    const out = (await r.json()) as Record<string, string>;
    expect(out['meta[property="og:title"], meta[name="twitter:title"]']).toMatch(/^BAC reports Fri, Jan 15 before the open/);
    expect(JSON.stringify(out)).not.toMatch(/not yet confirmed|unconfirmed|Around/i);
  });
});
