import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToEvents, fillFromSheets, hasOpenOverrideRow, sheetEstimateOf, type DateOverrides } from "../../shared/dateOverrides";
import worker from "../../worker/index";

// 0135 (critic 2026-12-01 18:50, re-checked 2026-12-02 07:00): TD's Dec 3 calendar row said the Street expects CA$2.60
// (Finnhub's range call, eE 2.5979) while its sheet and share card said CA$2.56 (the `symbol=` call, 2.5634). BNS the
// same, CA$2.20 vs CA$2.18, on its report day. 0128's remembered sheet estimate filled only a bare row, and only in
// dollars, so a CAD bank was never remembered at all. The sheet is now the one source for a company-dated row that is
// still waiting for its figures, in the row's own currency.

const FILE = overridesFile as unknown as DateOverrides;
const today = "2026-12-01";
const tdNext = { date: "2026-12-03", session: "bmo", quarter: 4, year: 2026, epsE: 2.5634, revE: 15.1e9, currency: "CAD", confirmed: FILE.TD.source };
const tdRow = () => applyToEvents([{ s: "TD", d: "2026-12-03", h: "amc", q: 4, y: 2026, eE: 2.5979, eA: null, rE: 15.3e9, rA: null } as any], FILE, "2026-11-30", "2026-12-04", today).find((e) => e.s === "TD")!;
const cad = (s: string) => (["TD", "BNS"].includes(s) ? "CAD" : "USD");

describe("0135 fillFromSheets: a company-dated row's feed estimate gives way to its sheet's", () => {
  it("TD's override row with the range feed's CA$2.5979 shows the sheet's CA$2.5634", () => {
    const row = tdRow();
    expect(row).toMatchObject({ d: "2026-12-03", h: "bmo", eE: 2.5979, eA: null });
    expect(row.o).toBeTruthy();
    expect(hasOpenOverrideRow([row])).toBe(true);
    const entry = sheetEstimateOf(tdNext)!;
    expect(entry).toMatchObject({ epsE: 2.5634, cur: "CAD" });
    expect(fillFromSheets([row], { TD: entry }, cad)[0]).toMatchObject({ d: "2026-12-03", h: "bmo", eE: 2.5634, rE: 15.1e9, eA: null, rA: null });
  });

  it("only in the row's own currency: a dollar entry never replaces a CAD row's estimate, nor a CAD entry a USD row's", () => {
    const row = tdRow();
    const entry = sheetEstimateOf(tdNext)!;
    expect(fillFromSheets([row], { TD: { ...entry, cur: undefined } }, cad)[0].eE).toBe(2.5979);
    expect(fillFromSheets([row], { TD: entry }, () => "USD")[0].eE).toBe(2.5979);
    expect(fillFromSheets([{ ...row, ec: "USD" as const }], { TD: entry }, cad)[0].eE).toBe(2.5979);
  });

  it("never once figures are in, never from another quarter or day, never from a 'no estimate' marker", () => {
    const row = tdRow();
    const entry = sheetEstimateOf(tdNext)!;
    expect(fillFromSheets([{ ...row, eA: 2.71 }], { TD: entry }, cad)[0].eE).toBe(2.5979);
    expect(fillFromSheets([row], { TD: { ...entry, quarter: 1, year: 2027 } }, cad)[0].eE).toBe(2.5979);
    expect(fillFromSheets([row], { TD: { ...entry, date: "2026-12-04" } }, cad)[0].eE).toBe(2.5979);
    expect(fillFromSheets([row], { TD: { ...entry, epsE: null, revE: null, at: 1 } }, cad)[0].eE).toBe(2.5979);
    // A reading with revenue but no EPS never blanks the row's EPS.
    expect(fillFromSheets([row], { TD: { ...entry, epsE: null } }, cad)[0]).toMatchObject({ eE: 2.5979, rE: 15.3e9 });
    // A REIT's off-basis pair stays as built.
    expect(fillFromSheets([{ ...row, nE: 2.4 }], { TD: entry }, cad)[0].eE).toBe(2.5979);
  });

  it("the same numbers return the same row (no needless copy)", () => {
    const row = { ...tdRow(), eE: 2.5634, rE: 15.1e9 };
    expect(fillFromSheets([row], { TD: sheetEstimateOf(tdNext)! }, cad)[0]).toBe(row);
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
const docKey = `https://cache.metaphases.internal/${encodeURIComponent("sheet:est:v1")}`;

describe("0135 /api/calendar: TD's Dec 3 row shows its sheet's figure on every range", () => {
  let cache: MemCache;
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T15:00:00Z"));
    cache = new MemCache();
    (globalThis as any).caches = { default: cache };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings") && !url.searchParams.get("symbol")) {
        const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
        // Finnhub's range call: TD on Dec 3 after the close with its own (older) estimate.
        const rows = "2026-12-03" >= from && "2026-12-03" <= to ? [{ symbol: "TD", date: "2026-12-03", hour: "amc", quarter: 4, year: 2026, epsEstimate: 2.5979, epsActual: null, revenueEstimate: 15.3e9, revenueActual: null }] : [];
        return new Response(JSON.stringify({ earningsCalendar: rows }));
      }
      if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: [] }));
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("with the sheet's CAD reading remembered, every range shows CA$2.5634; without it, the feed's figure stands", async () => {
    const RANGES = [["2026-12-03", "2026-12-03"], ["2026-11-30", "2026-12-04"], ["2026-12-01", "2026-12-11"]];
    for (const [from, to] of RANGES) {
      const td = (await get(`/api/calendar?from=${from}&to=${to}`)).events.find((e: any) => e.s === "TD");
      expect(td, `${from}..${to}`).toMatchObject({ d: "2026-12-03", h: "bmo", eE: 2.5979 });
    }
    cache.store.set(docKey, JSON.stringify({ TD: sheetEstimateOf(tdNext) }));
    for (const [from, to] of RANGES) {
      const td = (await get(`/api/calendar?from=${from}&to=${to}`)).events.find((e: any) => e.s === "TD");
      expect(td, `${from}..${to}`).toMatchObject({ d: "2026-12-03", h: "bmo", eE: 2.5634, rE: 15.1e9, eA: null });
    }
  });
});
