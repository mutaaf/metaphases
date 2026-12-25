import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import settledDaysFile from "../../data/settled-days.json" with { type: "json" };
import { settledDayPair, type SettledDaysFile } from "../../shared/settledDays";

// 0227: Lennar's Dec 16 8-K prints $0.79 adjusted ($0.06 GAAP). The calendar serves the committed settled day
// (eE 1.5028 snapshot, eA 0.79), but the sheet read Nasdaq's $0.75, and 1.5028 / 0.75 = 2.004 crossed the 2× off-basis
// cutoff, so the biggest miss of the month read "basis differs" and dropped out of the beat record ("0/3 beats").
// The sheet now takes the committed settled day's actual, the one the calendar shows, and judges it normally.

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const DAYS = settledDaysFile as unknown as SettledDaysFile; // the setup's empty copy, filled here

const LEN_DAY = { s: "LEN", d: "2026-12-16", h: "amc", q: 4, y: 2026, eE: 1.5028, eA: 0.79, rE: 8927871305, rA: 7646150000, t: 1, pr: "s" };
let nqSurprise: any[] = [];
let surprises: any[] = [];
let calRows: any[] = [];
const row = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-25T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: calRows.filter((r) => !sym || r.symbol === sym) }));
    }
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Lennar Corp", country: "US", currency: "USD", estimateCurrency: "USD", ticker: "LEN" }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(surprises));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete DAYS.days["2026-12-16"]; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

const next = { symbol: "LEN", date: "2027-03-18", hour: "amc", quarter: 1, year: 2027, epsEstimate: 0.6, epsActual: null, revenueEstimate: 6.5e9, revenueActual: null };
const older = [
  row("Aug 2026", "9/16/2026", 1.19, "1.3108", "-9.2157"),
  row("May 2026", "6/11/2026", 1.24, "1.254", "-1.1164"),
  row("Feb 2026", "3/12/2026", 0.93, "0.9682", "-3.9455"),
];

describe("settledDayPair (0227)", () => {
  it("returns a committed snapshot pair, and leaves Nasdaq fills, off-basis rows and young days alone", () => {
    const file = { days: { "2026-12-16": [LEN_DAY, { ...LEN_DAY, s: "X", ob: 1 }, { ...LEN_DAY, s: "Y", ns: 1 }, { ...LEN_DAY, s: "Z", pr: "n" }] } } as unknown as SettledDaysFile;
    expect(settledDayPair(file, "LEN", "2026-12-16", "2026-12-25")).toEqual({ eE: 1.5028, eA: 0.79 });
    expect(settledDayPair(file, "LEN", "N/A", "2026-12-25")).toBeNull();
    for (const s of ["X", "Y", "Z", "NOPE"]) expect(settledDayPair(file, s, "2026-12-16", "2026-12-25")).toBeNull();
    expect(settledDayPair(file, "LEN", "2026-12-16", "2026-12-18")).toBeNull(); // not settled yet: the feed still has it
    expect(settledDayPair(file, "LEN", "2026-12-17", "2026-12-25")).toEqual({ eE: 1.5028, eA: 0.79 }); // Nasdaq a day off
  });
  it("review: never a home-currency actual beside a dollar bar (VinFast's dong figure, which the file keeps untagged)", () => {
    const file = { days: { "2026-12-02": [{ s: "VFS", d: "2026-12-02", h: "bmo", q: 3, y: 2026, eE: -0.3569, eA: -12064.65, rE: 1225163663, rA: 32855451525000, t: 0, pr: "s" }] } } as unknown as SettledDaysFile;
    expect(settledDayPair(file, "VFS", "2026-12-02", "2026-12-25")).toBeNull();
  });
});

describe("worker /api/ticker/LEN (0227)", () => {
  it("the history reads the settled $0.79 against $1.50, a miss, never Nasdaq's $0.75 as 'basis differs'", async () => {
    DAYS.days["2026-12-16"] = [LEN_DAY] as any;
    calRows = [next];
    surprises = [{ period: "2026-11-30", quarter: 4, year: 2026, estimate: 1.5028, actual: 0.75 }];
    nqSurprise = [row("Nov 2026", "12/16/2026", 0.75, "1.08", "-30.56"), ...older];
    const r = await get("/api/ticker/LEN");
    const top = r.history.find((h: any) => h.date === "2026-12-16");
    expect(top).toMatchObject({ epsE: 1.5028, epsA: 0.79 });
    expect(top.basis).toBeUndefined();
    expect(top.surprisePct).toBeCloseTo(-47.43, 1);
    expect(r.history.some((h: any) => h.epsA === 0.75)).toBe(false);
  });

  it("a feed actual within a cent of the settled one keeps the existing pair", async () => {
    DAYS.days["2026-12-16"] = [LEN_DAY] as any;
    calRows = [next];
    surprises = [];
    nqSurprise = [row("Nov 2026", "12/16/2026", 0.79, "1.52", "-48.03"), ...older];
    const r = await get("/api/ticker/LEN");
    expect(r.history.find((h: any) => h.date === "2026-12-16")).toMatchObject({ epsA: 0.79 });
  });
});

describe("worker /api/ticker/LEN with Nasdaq down (0227)", () => {
  it("the feed's dated quarter carries the settled $0.79 too", async () => {
    DAYS.days["2026-12-16"] = [LEN_DAY] as any;
    calRows = [next];
    surprises = [
      { period: "2026-11-30", quarter: 4, year: 2026, estimate: 1.5028, actual: 0.75 },
      { period: "2026-08-31", quarter: 3, year: 2026, estimate: 1.3108, actual: 1.19 },
    ];
    nqSurprise = [];
    const r = await get("/api/ticker/LEN");
    expect(r.history.some((h: any) => h.epsA === 0.75)).toBe(false);
    const top = r.history.find((h: any) => h.date === "2026-12-16");
    expect(top).toMatchObject({ epsE: 1.5028, epsA: 0.79 });
    expect(top.basis).toBeUndefined();
  });
});

describe("worker /api/ticker/VFS with its settled day filled (0227 review)", () => {
  afterEach(() => { delete DAYS.days["2026-12-02"]; });
  for (const down of [false, true]) it(`no dong figure reaches the dollar history (Nasdaq ${down ? "down" : "up"})`, async () => {
    DAYS.days["2026-12-02"] = [{ s: "VFS", d: "2026-12-02", h: "bmo", q: 3, y: 2026, eE: -0.3569, eA: -12064.65, rE: 1225163663, rA: 32855451525000, t: 0, pr: "s" }] as any;
    calRows = [{ symbol: "VFS", date: "2027-03-15", hour: "bmo", quarter: 4, year: 2026, epsEstimate: -0.4579, epsActual: null, revenueEstimate: 1.6e9, revenueActual: null }];
    surprises = [{ period: "2026-09-30", quarter: 3, year: 2026, estimate: -0.3569, actual: -0.46 }];
    nqSurprise = down ? [] : [row("Sep 2026", "12/2/2026", -0.46, "-0.36", "-27.78")];
    const r = await get("/api/ticker/VFS");
    expect(JSON.stringify(r.history)).not.toContain("12064");
    expect((r.read ?? []).join(" ")).not.toContain("12064");
  });
});

describe("worker /api/ticker/LEN: Nasdaq down and the calendar's report row carries the feed's $0.75 (0227 live)", () => {
  // Live after #441: Nasdaq failed, the fallback skipped the feed's Q4 (the calendar row has an actual) and the
  // calendar row's own $0.75 headed the history ("Q4", basis differs), while the calendar showed the settled $0.79.
  it("the report row takes the settled $0.79 against $1.50", async () => {
    DAYS.days["2026-12-16"] = [LEN_DAY] as any;
    calRows = [{ symbol: "LEN", date: "2026-12-16", hour: "amc", quarter: 4, year: 2026, epsEstimate: 1.5028, epsActual: 0.75, revenueEstimate: 8927871305, revenueActual: 7646150000 }, next];
    surprises = [
      { period: "2026-11-30", quarter: 4, year: 2026, estimate: 1.5028, actual: 0.75 },
      { period: "2026-08-31", quarter: 3, year: 2026, estimate: 1.3108, actual: 1.19 },
      { period: "2026-05-31", quarter: 2, year: 2026, estimate: 1.254, actual: 1.24 },
      { period: "2026-02-28", quarter: 1, year: 2026, estimate: 0.9682, actual: 0.93 },
    ];
    nqSurprise = [];
    const r = await get("/api/ticker/LEN");
    expect(r.history.some((h: any) => h.epsA === 0.75)).toBe(false);
    const top = r.history.find((h: any) => h.date === "2026-12-16");
    expect(top).toMatchObject({ epsE: 1.5028, epsA: 0.79 });
    expect(top.basis).toBeUndefined();
    expect(top.surprisePct).toBeCloseTo(-47.43, 1);
    expect((r.read as string[]).join(" ")).not.toContain("$0.75");
    expect(r.beatRate).toMatchObject({ beats: 0, total: 4 });
  });
});
