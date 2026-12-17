import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import universe from "../../data/universe.json" with { type: "json" };
import { overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import { admitUntracked } from "../../shared/untrackedGate";
import worker from "../../worker/index";

// 0188 (critic 2026-12-17 07:00): BlackBerry (BB, Nasdaq $6.6B, 2 estimates) reports tonight, Dec 17, after the close,
// and KB Home (KBH, $2.5B, 7 estimates) on Dec 22 after the close. Neither is in the universe; BB's $155M quarterly
// revenue keeps it under the untracked gate (0110: $10B, or $1B with $1B+ revenue), and the feed has no Dec 22 row
// for KBH at all. The sheet dated BB, the grid didn't.
//
// The ticket's rule-based branch (admit any feed row Nasdaq dates the same day at $2B+ with 2+ estimates) was measured
// against Nasdaq's day calendars before building it: outside the universe and under $10B, Oct 28 lists 63 such
// companies, Oct 29 lists 67 and Nov 5 lists 113. That breaks the ticket's own "no more than 3 rows a day" bar and the
// two-second month grid, so this takes the ticket's other path: each company's own notice in date-overrides.json
// (KBH's came with 0187), and the rule stays deferred.

const FILE = overridesFile as unknown as DateOverrides;
const U = universe as Record<string, unknown>;
// Finnhub's rows as production served them on 2026-12-17 (/api/ticker/BB: Dec 17 amc, Q3 FY27, $155M revenue; KBH's
// next feed row is the March quarter, Mar 22).
const feed = [
  { symbol: "BB", date: "2026-12-17", hour: "amc", quarter: 3, year: 2027, epsEstimate: 0.0515, epsActual: null, revenueEstimate: 155244175, revenueActual: null },
  { symbol: "NKE", date: "2026-12-17", hour: "amc", quarter: 2, year: 2027, epsEstimate: 0.4, epsActual: null, revenueEstimate: 12.2e9, revenueActual: null },
  { symbol: "PAYX", date: "2026-12-22", hour: "bmo", quarter: 2, year: 2027, epsEstimate: 1.3, epsActual: null, revenueEstimate: 1.6e9, revenueActual: null },
  { symbol: "KBH", date: "2027-03-22", hour: "", quarter: 1, year: 2027, epsEstimate: 0.4954, epsActual: null, revenueEstimate: 1097424014, revenueActual: null },
];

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

describe("0188 BB's company date", () => {
  it("BB is outside the universe and the untracked gate keeps it out without a company date", () => {
    expect("BB" in U).toBe(false);
    expect(admitUntracked(155244175, 6.6e9, false)).toBe(false);
    expect(admitUntracked(155244175, 6.6e9, true)).toBe(true);
  });

  it("the entry is BlackBerry's own: Dec 17 at 5:30 p.m. ET (after the close), Q3 FY27, and passes the gate", () => {
    expect(FILE.BB).toMatchObject({ date: "2026-12-17", hour: "amc", quarter: 3, year: 2027 });
    expect(overrideSession(FILE.BB)).toBe("amc");
    expect(FILE.BB.source).toMatch(/^https:\/\//);
    expect(validateOverrides({ BB: FILE.BB }, "2026-12-17")).toEqual([]);
  });

  it("KBH keeps 0187's notice: Dec 22 after the close", () => {
    expect("KBH" in U).toBe(false);
    expect(FILE.KBH).toMatchObject({ date: "2026-12-22", hour: "amc" });
  });
});

describe("0188 through the worker, with Nasdaq unread", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-17T12:00:00Z"));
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

  for (const range of [["2026-12-17", "2026-12-17"], ["2026-12-14", "2026-12-18"], ["2026-12-01", "2026-12-31"]]) {
    it(`/api/calendar ${range[0]}..${range[1]} lists BB on Dec 17 after the close, with the company's link`, async () => {
      const r = await get(`/api/calendar?from=${range[0]}&to=${range[1]}`);
      const rows = r.events.filter((e: any) => e.s === "BB");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ d: "2026-12-17", h: "amc", t: 0, o: FILE.BB?.source });
      expect(r.events.filter((e: any) => e.d === "2026-12-17").map((e: any) => e.s)).toEqual(expect.arrayContaining(["NKE", "BB"]));
    });
  }

  it("/api/calendar for the week of Dec 21 lists KBH on Dec 22 after the close, beside PAYX", async () => {
    const r = await get("/api/calendar?from=2026-12-21&to=2026-12-27");
    expect(r.events.filter((e: any) => e.s === "KBH")).toEqual([expect.objectContaining({ d: "2026-12-22", h: "amc", t: 0 })]);
    expect(r.events.map((e: any) => e.s)).toEqual(expect.arrayContaining(["PAYX", "KBH"]));
  });
});
