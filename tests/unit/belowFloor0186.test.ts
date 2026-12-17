import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import universe from "../../data/universe.json" with { type: "json" };
import { overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import { admitUntracked } from "../../shared/untrackedGate";
import worker from "../../worker/index";

// 0186: Winnebago (WGO, ~$871M) is below the universe floor and the untracked gate (0110: $10B, or $1B with $1B+
// revenue), so its Dec 18 report was on /api/ticker but missing from /api/calendar. Option 1 of the ticket: a
// company-announced date admits an untracked row at any size (admitUntracked's `override`), so WGO gets one from its
// own notice (Dec 4, wire copy read 2026-12-17): "December 18, 2026, before the New York Stock Exchange opens",
// call 9:00 a.m. CT that day.

const FILE = overridesFile as unknown as DateOverrides;
const U = universe as Record<string, unknown>;
// Finnhub's row as production served it on 2026-12-17 (/api/ticker/WGO: Dec 18 bmo, Q1 FY27, $652M revenue estimate).
const feed = [
  { symbol: "WGO", date: "2026-12-18", hour: "bmo", quarter: 1, year: 2027, epsEstimate: 0.3373, epsActual: null, revenueEstimate: 651886532, revenueActual: null },
  { symbol: "DRI", date: "2026-12-18", hour: "bmo", quarter: 2, year: 2027, epsEstimate: 2.283, epsActual: null, revenueEstimate: 3304962672, revenueActual: null },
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

describe("0186 WGO's company date", () => {
  it("WGO is outside the universe and too small for the untracked gate on its own", () => {
    expect("WGO" in U).toBe(false);
    // $652M revenue estimate; Nasdaq's $871M cap, or no cap at all: the gate keeps it out without a company date.
    expect(admitUntracked(651886532, 871e6, false)).toBe(false);
    expect(admitUntracked(651886532, undefined, false)).toBe(false);
    // The company date is what admits it (the control case: same row, override present).
    expect(admitUntracked(651886532, 871e6, true)).toBe(true);
  });

  it("the entry is the company's: Dec 18 before the open, Q1 FY27, call 9:00 a.m. CT, and passes the gate", () => {
    expect(FILE.WGO).toMatchObject({ date: "2026-12-18", hour: "bmo", quarter: 1, year: 2027, call: "9:00 a.m. CT" });
    expect(overrideSession(FILE.WGO)).toBe("bmo");
    expect(FILE.WGO.source).toMatch(/^https:\/\//);
    expect(validateOverrides({ WGO: FILE.WGO }, "2026-12-17")).toEqual([]);
  });
});

describe("0186 through the worker, with Nasdaq unread", () => {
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

  for (const range of [["2026-12-18", "2026-12-18"], ["2026-12-14", "2026-12-18"], ["2026-12-01", "2026-12-31"]]) {
    it(`/api/calendar ${range[0]}..${range[1]} lists WGO on Dec 18 before the open, with the company's link`, async () => {
      const r = await get(`/api/calendar?from=${range[0]}&to=${range[1]}`);
      const rows = r.events.filter((e: any) => e.s === "WGO");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ d: "2026-12-18", h: "bmo", t: 0, o: FILE.WGO?.source });
      expect(r.events.filter((e: any) => e.d === "2026-12-18").map((e: any) => e.s)).toEqual(expect.arrayContaining(["DRI", "WGO"]));
    });
  }

  it("/api/ticker/WGO agrees with the grid: Dec 18 before the open, confirmed", async () => {
    const r = await get("/api/ticker/WGO");
    expect(r.next).toMatchObject({ date: "2026-12-18", session: "bmo", confirmed: FILE.WGO?.source });
  });
});
