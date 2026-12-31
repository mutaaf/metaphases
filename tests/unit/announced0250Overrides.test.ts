import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToEvents, applyToRows, overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import type { EarningsEvent } from "../../shared/types";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0250: TSMC's IR page puts its Q4 2026 conference on Thu Jan 14, 2027, 14:00 Taiwan / 1:00 a.m. ET (before the US open),
// but the feed's timed row said Wed Jan 13 bmo and read as fact. TSM is a foreign filer (no 8-K habit), so only an override helps.
// Jan 11–22 sweep of foreign filers (report-dates-skipped.json `foreign`) with no company link, read 2026-12-31 ET:
//  TSM  TSMC IR page: Thu Jan 14 1:00 a.m. ET → override.  (No other foreign filer has a row in that window.)

const FILE = overridesFile as unknown as DateOverrides;
const today = "2026-12-31";
const feedRow = { symbol: "TSM", date: "2027-01-13", hour: "bmo", quarter: 4, year: 2026, epsEstimate: 33.6, epsActual: null, revenueEstimate: 1.73e12, revenueActual: null };

describe("0250 TSMC's own date, Thu Jan 14 before the open", () => {
  it("the entry passes the gate from its read through its 14-day life", () => {
    expect(FILE.TSM).toMatchObject({ date: "2027-01-14", hour: "bmo", quarter: 4, year: 2026, call: "1:00 a.m. ET" });
    expect(FILE.TSM.source).toMatch(/^https:\/\/investor\.tsmc\.com\//);
    expect(overrideSession(FILE.TSM)).toBe("bmo");
    for (const d of ["2026-12-31", "2027-01-13", "2027-01-28"]) expect(validateOverrides({ TSM: FILE.TSM }, d), d).toEqual([]);
  });

  it("the sheet's row moves a day later and the share title says Thu, Jan 14 firmly", () => {
    const out = applyToRows("TSM", [feedRow], FILE, today);
    expect(out).toEqual([expect.objectContaining({ date: "2027-01-14", epsEstimate: 33.6, source: FILE.TSM.source })]);
    const next = { date: out[0].date, session: overrideSession(FILE.TSM), quarter: 4, year: 2026, epsE: 33.6, revE: null, confirmed: out[0].source };
    const title = tickerShareTitle("TSM", "TSM", next, undefined);
    expect(title).toBe("TSM reports Thu, Jan 14 before the open · Metaphases");
  });

  it("a company date one day after a timed feed row moves the row with its session; nothing is left on the feed's day", () => {
    const ev: EarningsEvent = { s: "TSM", d: "2027-01-13", h: "bmo", q: 4, y: 2026, eE: 33.6, eA: null, rE: 1.73e12, rA: null, t: 1 };
    expect(applyToEvents([ev], FILE, "2027-01-11", "2027-01-15", today, () => false).filter((e) => e.s === "TSM"))
      .toEqual([expect.objectContaining({ d: "2027-01-14", h: "bmo", o: FILE.TSM.source })]);
    expect(applyToEvents([ev], FILE, "2027-01-13", "2027-01-13", today, () => false).filter((e) => e.s === "TSM")).toEqual([]);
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

describe("0250 through the worker", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T20:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings")) {
        const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999";
        const sym = url.searchParams.get("symbol");
        const rows = [feedRow].filter((r) => sym ? r.symbol === sym : r.date >= from && r.date <= to);
        return new Response(JSON.stringify({ earningsCalendar: rows }));
      }
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("/api/calendar Jan 14 has TSM before the open with TSMC's link; Jan 13 has no TSM row", async () => {
    const d14 = await get("/api/calendar?from=2027-01-14&to=2027-01-14");
    expect(d14.events.filter((e: any) => e.s === "TSM")).toEqual([expect.objectContaining({ d: "2027-01-14", h: "bmo", o: FILE.TSM.source })]);
    const d13 = await get("/api/calendar?from=2027-01-13&to=2027-01-13");
    expect(d13.events.filter((e: any) => e.s === "TSM")).toEqual([]);
    const wk = await get("/api/calendar?from=2027-01-11&to=2027-01-15");
    expect(wk.events.filter((e: any) => e.s === "TSM").map((e: any) => e.d)).toEqual(["2027-01-14"]);
  });

  it("/api/ticker/TSM: next is Jan 14 bmo, confirmed, not projected", async () => {
    const r = await get("/api/ticker/TSM");
    expect(r.next).toMatchObject({ date: "2027-01-14", session: "bmo", confirmed: FILE.TSM.source, call: "1:00 a.m. ET" });
    expect(r.next.projected).toBeUndefined();
  });

  it("/t/TSM unfurls as Thu, Jan 14 before the open, never 'not yet confirmed' or Jan 13", async () => {
    vi.stubGlobal("HTMLRewriter", class {
      hs: [string, any][] = [];
      on(sel: string, h: any) { this.hs.push([sel, h]); return this; }
      transform(res: Response) {
        const out: Record<string, string> = {};
        for (const [sel, h] of this.hs) h.element?.({ setInnerContent: (v: string) => { out[sel] = v; }, setAttribute: (_a: string, v: string) => { out[sel] = v; }, getAttribute: (a: string) => (sel.includes("og:title") && a === "property" ? "og:title" : null), append: (v: string) => { out[sel] = v; } });
        return new Response(JSON.stringify(out), { status: res.status, headers: res.headers });
      }
    });
    const r = await worker.fetch(new Request("https://mutaafaziz.com/metaphases/t/TSM", { headers: { "user-agent": "Twitterbot/1.0" } }), env, ctx);
    await Promise.all(pending); pending = [];
    const out = (await r.json()) as Record<string, string>;
    expect(out['meta[property="og:title"], meta[name="twitter:title"]']).toMatch(/^TSM reports Thu, Jan 14 before the open/);
    expect(JSON.stringify(out)).not.toMatch(/not yet confirmed|unconfirmed|Jan 13/i);
  });
});
