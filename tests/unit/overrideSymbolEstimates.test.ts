import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToEvents, applyToRows, fillFromSheets, hasBareOverrideRow, sheetEstimateOf, withSheetEstimate, type DateOverrides } from "../../shared/dateOverrides";
import universe from "../../data/universe.json" with { type: "json" };
import worker from "../../worker/index";

const curOf = (s: string): string => (universe as Record<string, { ec?: string }>)[s]?.ec ?? "USD";

// 0128: UiPath reports Thu Dec 3 after the close (company notice). Finnhub's range calendar has no Dec 3 row for it
// (its Q3 FY27 row is the Nov 12 phantom, outside every range's reach once it's cached out), so the override built a
// bare row: "—" on the calendar while the sheet, reading `symbol=`, said the Street expects $0.20.

const FILE = overridesFile as unknown as DateOverrides;
const today = "2026-11-30";
// Finnhub `symbol=` rows as the sheet reads them, and the sheet's `next` built from them.
const q3 = { symbol: "PATH", date: "2026-11-12", hour: "amc", quarter: 3, year: 2027, epsEstimate: 0.1954, epsActual: null, revenueEstimate: 451950780, revenueActual: null };
const q4 = { symbol: "PATH", date: "2027-03-09", hour: "amc", quarter: 4, year: 2027, epsEstimate: 0.27, epsActual: null, revenueEstimate: 520000000, revenueActual: null };

const est = (r: typeof q3, date = "2026-12-03") => ({ date, quarter: r.quarter, year: r.year, epsE: r.epsEstimate, revE: r.revenueEstimate });
const sheetNext = { date: "2026-12-03", session: "amc", quarter: 3, year: 2027, epsE: 0.1954, revE: 451950780, currency: "USD", confirmed: "https://investingnews.com/uipath-announces-third-quarter-fiscal-2027-financial-results-conference-call/" };

describe("0128 fillFromSheets: the calendar shows the sheet's estimate", () => {
  it("a bare PATH Dec 3 row takes the Q3 FY27 estimate its sheet shows, the number applyToRows' sheet row carries", () => {
    const bare = applyToEvents([], FILE, "2026-11-30", "2026-12-11", today).find((e) => e.s === "PATH")!;
    expect(bare).toMatchObject({ d: "2026-12-03", h: "amc", q: 3, y: 2027, eE: null, rE: null });
    expect(hasBareOverrideRow([bare])).toBe(true);
    const [filled] = fillFromSheets([bare], { PATH: sheetEstimateOf(sheetNext)! });
    expect(filled).toMatchObject({ d: "2026-12-03", h: "amc", eE: 0.1954, rE: 451950780, eA: null, rA: null });
    const sheet = applyToRows("PATH", [q3, q4], FILE, today).find((r) => r.date === "2026-12-03");
    expect(sheet).toMatchObject({ epsEstimate: filled.eE, revenueEstimate: filled.rE });
  });

  it("another quarter or day, or no entry, stays '—'", () => {
    const bare = applyToEvents([], FILE, "2026-12-03", "2026-12-03", today).find((e) => e.s === "PATH")!;
    expect(fillFromSheets([bare], { PATH: est(q4) })[0]).toMatchObject({ eE: null, rE: null });
    expect(fillFromSheets([bare], { PATH: est(q3, "2026-12-04") })[0]).toMatchObject({ eE: null, rE: null });
    expect(fillFromSheets([bare], {})[0]).toMatchObject({ eE: null, rE: null });
    expect(fillFromSheets([bare], null)[0]).toMatchObject({ eE: null, rE: null });
  });

  it("never fills figures, never touches a feed-only row; an estimate the row has gives way to the sheet's (0135)", () => {
    const bare = applyToEvents([], FILE, "2026-12-03", "2026-12-03", today).find((e) => e.s === "PATH")!;
    const figured = { ...bare, eA: -0.07 };
    expect(fillFromSheets([figured], { PATH: est(q3) })[0].eE).toBeNull();
    const has = { ...bare, eE: 0.11, rE: null };
    expect(fillFromSheets([has], { PATH: est(q3) })[0].eE).toBe(0.1954);
    const feedOnly = { s: "PATH", d: "2026-12-03", h: "amc", q: 3, y: 2027, eE: null, eA: null, rE: null, rA: null, t: 1 } as any;
    expect(fillFromSheets([feedOnly], { PATH: est(q3) })[0].eE).toBeNull();
    expect(hasBareOverrideRow([feedOnly, figured, has])).toBe(false);
  });
});

describe("0128 sheetEstimateOf / withSheetEstimate: what the sheet remembers", () => {
  it("only a company-dated or due report (0135: any currency, named), never a REIT basis, a Nasdaq lead, checking or overdue", () => {
    expect(sheetEstimateOf(sheetNext)).toEqual(est(q3));
    expect(sheetEstimateOf({ ...sheetNext, confirmed: undefined, status: "results-pending" })).toEqual(est(q3));
    for (const bad of [{ confirmed: undefined }, { epsBasis: "ffo" }, { feedDay: "2026-12-04" }, { status: "checking" }, { overdue: true as const }, { currency: "" }, { epsE: null, revE: null }]) {
      expect(sheetEstimateOf({ ...sheetNext, ...bad } as any), JSON.stringify(bad)).toBeNull();
    }
    expect(sheetEstimateOf({ ...sheetNext, currency: "CAD" })).toEqual({ ...est(q3), cur: "CAD" });
    expect(sheetEstimateOf(null)).toBeNull();
  });

  it("a fresh sheet with no estimate for the same day removes it; one moved on to the next report keeps the bar going in", () => {
    const doc = { PATH: est(q3) };
    expect(withSheetEstimate(doc, "PATH", est(q3), today)).toBe(doc); // unchanged: no write
    expect(withSheetEstimate(doc, "PATH", null, today, "2026-12-03")).toEqual({});
    expect(withSheetEstimate(doc, "PATH", null, "2026-12-04", "2027-03-09")).toEqual(doc);
    expect(withSheetEstimate(doc, "PATH", { ...est(q3), epsE: 0.21 }, today).PATH.epsE).toBe(0.21);
    // Aged out 14 days after its date, with other symbols' entries.
    expect(withSheetEstimate({ ...doc, X: { ...est(q3), date: "2026-11-01" } }, "Y", null, today)).toEqual(doc);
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

describe("0128 /api/calendar: PATH's Dec 3 row shows its sheet's estimate on every range", () => {
  let symbolCalls: string[] = [];
  let cache: MemCache;
  let cold = false;
  beforeEach(() => {
    pending = []; symbolCalls = []; cold = false;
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
        const rows = cold ? [] : Object.entries(FILE).filter(([s, o]) => s !== "PATH" && o.date >= from && o.date <= to)
          .map(([s, o]) => ({ symbol: s, date: o.date, hour: o.hour ?? "", quarter: o.quarter, year: o.year, epsEstimate: 1, epsActual: null, revenueEstimate: 1e9, revenueActual: null }));
        return new Response(JSON.stringify({ earningsCalendar: rows }));
      }
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("from the estimate its sheet remembered, on every range, with no upstream call and no cap", async () => {
    // Every company-dated report of the fortnight bare (a cold feed), each with a remembered sheet: all fill, PATH too.
    cold = true;
    const doc: Record<string, unknown> = {};
    // In each company's own currency, as its sheet remembers it (0135: TD's and BNS's in CAD).
    for (const [s, o] of Object.entries(FILE)) if (o.date >= "2026-11-30" && o.date <= "2026-12-11") doc[s] = { date: o.date, quarter: o.quarter, year: o.year, epsE: 1, revE: 1e9, ...(curOf(s) !== "USD" ? { cur: curOf(s) } : {}) };
    doc.PATH = sheetEstimateOf(sheetNext);
    cache.store.set(docKey, JSON.stringify(doc));
    for (const [from, to] of [["2026-12-03", "2026-12-03"], ["2026-11-30", "2026-12-04"], ["2026-11-30", "2026-12-11"]]) {
      const r = await get(`/api/calendar?from=${from}&to=${to}`);
      const rows = r.events.filter((e: any) => e.s === "PATH");
      expect(rows, `${from}..${to}`).toHaveLength(1);
      expect(rows[0], `${from}..${to}`).toMatchObject({ d: "2026-12-03", h: "amc", q: 3, y: 2027, eE: 0.1954, rE: 451950780, eA: null, rA: null });
      expect(r.events.filter((e: any) => e.o && e.eE == null).map((e: any) => e.s), `${from}..${to}`).toEqual([]);
    }
    // Cache only: the calendar never asks Finnhub about PATH itself (the 0024 supplement's foreign names are its own).
    expect(symbolCalls).not.toContain("PATH");
  });

  it("a remembered estimate for another quarter or day, or none, leaves '—'", async () => {
    cache.store.set(docKey, JSON.stringify({ PATH: { ...sheetEstimateOf(sheetNext), date: "2027-03-09", quarter: 4 } }));
    let r = await get("/api/calendar?from=2026-12-03&to=2026-12-03");
    expect(r.events.find((e: any) => e.s === "PATH")).toMatchObject({ d: "2026-12-03", eE: null, rE: null });
    cache.store.clear();
    r = await get("/api/calendar?from=2026-12-03&to=2026-12-03");
    expect(r.events.find((e: any) => e.s === "PATH")).toMatchObject({ d: "2026-12-03", eE: null, rE: null });
  });
});

describe("0128 end to end: PATH's sheet, then the calendar, one number", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings")) {
        // symbol=PATH: its Q3 FY27 row (the Nov 12 phantom, figures stripped by the override) and the Mar 9 Q4
        // projection. The range feed: no PATH row anywhere near Dec 3.
        const rows = url.searchParams.get("symbol") === "PATH" ? [q3, q4] : [];
        return new Response(JSON.stringify({ earningsCalendar: rows }));
      }
      if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("the calendar's Dec 3 row carries the estimate the sheet's next shows, on every range", async () => {
    const before = await get("/api/calendar?from=2026-12-03&to=2026-12-03");
    expect(before.events.find((e: any) => e.s === "PATH")).toMatchObject({ eE: null, rE: null }); // no sheet yet: "—"
    const sheet = await get("/api/ticker/PATH");
    expect(sheet.next).toMatchObject({ date: "2026-12-03", quarter: 3, year: 2027 });
    expect(sheet.next.epsE).not.toBeNull();
    for (const [from, to] of [["2026-12-03", "2026-12-03"], ["2026-11-30", "2026-12-04"], ["2026-11-30", "2026-12-11"]]) {
      const r = await get(`/api/calendar?from=${from}&to=${to}`);
      expect(r.events.find((e: any) => e.s === "PATH"), `${from}..${to}`).toMatchObject({ d: "2026-12-03", eE: sheet.next.epsE, rE: sheet.next.revE, eA: null, rA: null });
    }
  });
});

