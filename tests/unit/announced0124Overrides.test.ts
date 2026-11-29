import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToRows, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0124: Lululemon (Business Wire, Nov 24): Q3 fiscal 2026 results "will be released Tuesday, December 8, 2026",
// call "at 4:30 p.m. Eastern time". The release names no session, so `hour` stays out and the 4:30 p.m. call that
// day settles after the close (0108). Finnhub still projects Wed Dec 9 after the close (Q3 2027 by its labels);
// Nasdaq agrees with the company (Dec 8). Sweep of the other Dec 1–14 `x: "differs"` rows (read 2026-11-29):
// GME, ASO, THO: no company notice found.

const FILE = overridesFile as unknown as DateOverrides;
const today = "2026-11-29";
const feed = [
  { symbol: "LULU", date: "2026-12-09", hour: "amc", quarter: 3, year: 2027, epsEstimate: 1.126, epsActual: null, revenueEstimate: 2361410364, revenueActual: null },
];

describe("0124 LULU on the company's date", () => {
  it("the entry passes the gate: Tue Dec 8, call 4:30 p.m. ET, no copied session", () => {
    expect(FILE.LULU).toMatchObject({ date: "2026-12-08", quarter: 3, year: 2027, call: "4:30 p.m. ET" });
    expect(FILE.LULU.hour).toBeUndefined();
    expect(FILE.LULU.source).toMatch(/^https:\/\/corporate\.lululemon\.com\//);
    expect(validateOverrides({ LULU: FILE.LULU }, today)).toEqual([]);
  });

  it("Finnhub's Wed Dec 9 row becomes Tue Dec 8 after the close; the share title is firm", () => {
    const out = applyToRows("LULU", [feed[0]], FILE, today);
    expect(out).toEqual([expect.objectContaining({ date: "2026-12-08", hour: "amc", epsEstimate: 1.126 })]);
    const next = { date: out[0].date, session: out[0].hour, quarter: 3, year: 2027, epsE: 1.126, revE: null, confirmed: out[0].source };
    expect(tickerShareTitle("LULU", "LULU", next, undefined)).toBe("LULU reports Tue, Dec 8 after the close · Metaphases");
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

describe("0124 through the worker", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T15:00:00Z"));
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

  for (const range of [["2026-12-07", "2026-12-11"], ["2026-12-08", "2026-12-08"], ["2026-11-30", "2026-12-14"]]) {
    it(`/api/calendar ${range[0]}..${range[1]}: LULU on Dec 8 after the close with the company's link, never Dec 9`, async () => {
      const r = await get(`/api/calendar?from=${range[0]}&to=${range[1]}`);
      const rows = r.events.filter((e: any) => e.s === "LULU");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ d: "2026-12-08", h: "amc", o: FILE.LULU?.source });
      expect(rows[0].x).toBeUndefined();
    });
  }

  it("/api/calendar Dec 9 alone has no LULU", async () => {
    const r = await get("/api/calendar?from=2026-12-09&to=2026-12-09");
    expect(r.events.filter((e: any) => e.s === "LULU")).toEqual([]);
  });

  it("/api/ticker/LULU: next is Dec 8 after the close, confirmed, with its call", async () => {
    const r = await get("/api/ticker/LULU");
    expect(r.next).toMatchObject({ date: "2026-12-08", session: "amc", confirmed: FILE.LULU?.source, call: "4:30 p.m. ET" });
    expect(r.next.projected).toBeUndefined();
  });
});
