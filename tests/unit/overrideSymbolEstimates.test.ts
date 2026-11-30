import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToEvents, applyToRows, bareOverrideRows, fillFromSheets, type DateOverrides } from "../../shared/dateOverrides";
import worker from "../../worker/index";

// 0128: UiPath reports Thu Dec 3 after the close (company notice). Finnhub's range calendar has no Dec 3 row for it
// (its Q3 FY27 row is the Nov 12 phantom, outside every range's reach once it's cached out), so the override built a
// bare row: "—" on the calendar while the sheet, reading `symbol=`, said the Street expects $0.20.

const FILE = overridesFile as unknown as DateOverrides;
const today = "2026-11-30";
// Finnhub `symbol=` rows as the sheet reads them, and the sheet's `next` built from them.
const q3 = { symbol: "PATH", date: "2026-11-12", hour: "amc", quarter: 3, year: 2027, epsEstimate: 0.1954, epsActual: null, revenueEstimate: 451950780, revenueActual: null };
const q4 = { symbol: "PATH", date: "2027-03-09", hour: "amc", quarter: 4, year: 2027, epsEstimate: 0.27, epsActual: null, revenueEstimate: 520000000, revenueActual: null };
const next = (r: typeof q3) => ({ quarter: r.quarter, year: r.year, epsE: r.epsEstimate, revE: r.revenueEstimate });

describe("0128 fillFromSheets: the calendar shows the sheet's estimate", () => {
  it("a bare PATH Dec 3 row takes the per-symbol Q3 FY27 estimate, the number the sheet's next reads", () => {
    const bare = applyToEvents([], FILE, "2026-11-30", "2026-12-11", today).find((e) => e.s === "PATH")!;
    expect(bare).toMatchObject({ d: "2026-12-03", h: "amc", q: 3, y: 2027, eE: null, rE: null });
    expect(bareOverrideRows([bare], today)).toHaveLength(1);
    const [filled] = fillFromSheets([bare], { PATH: [next(q4), next(q3)] });
    expect(filled).toMatchObject({ d: "2026-12-03", h: "amc", eE: 0.1954, rE: 451950780, eA: null, rA: null });
    // The sheet's next, from the same rows.
    const sheet = applyToRows("PATH", [q3, q4], FILE, today).find((r) => r.date === "2026-12-03");
    expect(sheet).toMatchObject({ epsEstimate: filled.eE, revenueEstimate: filled.rE });
  });

  it("a per-symbol estimate for a different quarter stays off the row (null, '—')", () => {
    const bare = applyToEvents([], FILE, "2026-12-03", "2026-12-03", today).find((e) => e.s === "PATH")!;
    expect(fillFromSheets([bare], { PATH: [next(q4)] })[0]).toMatchObject({ eE: null, rE: null });
    expect(fillFromSheets([bare], {})[0]).toMatchObject({ eE: null, rE: null });
  });

  it("never fills figures, never overwrites an estimate the row has, never touches a feed-only row", () => {
    const bare = applyToEvents([], FILE, "2026-12-03", "2026-12-03", today).find((e) => e.s === "PATH")!;
    expect(fillFromSheets([bare], { PATH: [{ ...next(q3), epsA: -0.07 } as any] })[0]).toMatchObject({ eE: 0.1954, eA: null, rA: null });
    const figured = { ...bare, eA: -0.07 };
    expect(fillFromSheets([figured], { PATH: [next(q3)] })[0].eE).toBeNull();
    const has = { ...bare, eE: 0.11, rE: null };
    expect(fillFromSheets([has], { PATH: [next(q3)] })[0].eE).toBe(0.11);
    const feedOnly = { s: "PATH", d: "2026-12-03", h: "amc", q: 3, y: 2027, eE: null, eA: null, rE: null, rA: null, t: 1 } as any;
    expect(fillFromSheets([feedOnly], { PATH: [next(q3)] })[0].eE).toBeNull();
    expect(bareOverrideRows([feedOnly, { ...bare, d: "2026-11-27" }], today)).toHaveLength(0);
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
  expect(r.status).toBe(200);
  return r.json() as Promise<any>;
};
const sheetKey = (k: string) => `https://cache.metaphases.internal/${encodeURIComponent(k)}`;
const sheetNext = { date: "2026-12-03", session: "amc", quarter: 3, year: 2027, epsE: 0.1954, revE: 451950780, currency: "USD", confirmed: "https://investingnews.com/uipath-announces-third-quarter-fiscal-2027-financial-results-conference-call/" };

describe("0128 /api/calendar: PATH's Dec 3 row shows its sheet's estimate on every range", () => {
  let symbolCalls: string[] = [];
  let cache: MemCache;
  beforeEach(() => {
    pending = []; symbolCalls = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T15:00:00Z")); // Mon Nov 30, 10 am ET
    cache = new MemCache();
    (globalThis as any).caches = { default: cache };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings")) {
        if (url.searchParams.get("symbol")) symbolCalls.push(url.searchParams.get("symbol")!);
        // The range feed has every other company-dated report of the fortnight on its day with an estimate (as
        // production's does), and no PATH Dec 3 row.
        const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
        const rows = Object.entries(FILE).filter(([s, o]) => s !== "PATH" && o.date >= from && o.date <= to)
          .map(([s, o]) => ({ symbol: s, date: o.date, hour: o.hour ?? "", quarter: o.quarter, year: o.year, epsEstimate: 1, epsActual: null, revenueEstimate: 1e9, revenueActual: null }));
        return new Response(JSON.stringify({ earningsCalendar: rows }));
      }
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("from the sheet's cached copy (fresh, else the last good one), with no upstream call", async () => {
    cache.store.set(sheetKey("tk:stale:v12:PATH"), JSON.stringify({ symbol: "PATH", next: sheetNext }));
    for (const [from, to] of [["2026-12-03", "2026-12-03"], ["2026-11-30", "2026-12-04"], ["2026-11-30", "2026-12-11"]]) {
      const r = await get(`/api/calendar?from=${from}&to=${to}`);
      const rows = r.events.filter((e: any) => e.s === "PATH");
      expect(rows, `${from}..${to}`).toHaveLength(1);
      expect(rows[0], `${from}..${to}`).toMatchObject({ d: "2026-12-03", h: "amc", q: 3, y: 2027, eE: 0.1954, rE: 451950780, eA: null, rA: null });
    }
    // Cache only: the calendar never asks Finnhub about PATH itself (the 0024 supplement's foreign names are its own).
    expect(symbolCalls).not.toContain("PATH");
  });

  it("a sheet for another quarter or day, or none, leaves '—'", async () => {
    cache.store.set(sheetKey("tk:v10:PATH"), JSON.stringify({ symbol: "PATH", next: { ...sheetNext, date: "2027-03-09", quarter: 4 } }));
    let r = await get("/api/calendar?from=2026-12-03&to=2026-12-03");
    expect(r.events.find((e: any) => e.s === "PATH")).toMatchObject({ d: "2026-12-03", eE: null, rE: null });
    cache.store.clear();
    r = await get("/api/calendar?from=2026-12-03&to=2026-12-03");
    expect(r.events.find((e: any) => e.s === "PATH")).toMatchObject({ d: "2026-12-03", eE: null, rE: null });
  });
});
