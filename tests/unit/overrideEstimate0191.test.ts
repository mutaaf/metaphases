import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import universe from "../../data/universe.json" with { type: "json" };
import { fillFromSheets, nasdaqEstimateFor, type DateOverrides } from "../../shared/dateOverrides";
import worker from "../../worker/index";

// 0191 (critic 2026-12-17 19:00): KB Home announced its Q4 for Tue Dec 22 after the close (0187), and the grid lists it
// (0188), but with EPS EST "—" and REVENUE EST "—". Finnhub skips the November quarter altogether (its next KBH row is
// March's Q1), so the company-dated row is built bare and no feed estimate exists to carry over. Nasdaq's day calendar
// for Dec 22 lists KBH with a $1.19 consensus (7 estimates, critique 2026-12-17 07:00). The sheet now takes that
// consensus for a company-dated report with no estimate of its own, says it's Nasdaq's, and the calendar row shows the
// same number through 0128's sheet-estimate document. Revenue stays "—": Nasdaq's day calendar gives none.

const FILE = overridesFile as unknown as DateOverrides;
const U = universe as Record<string, unknown>;
const TODAY = "2026-12-19";

const feed = [
  { symbol: "PAYX", date: "2026-12-22", hour: "bmo", quarter: 2, year: 2027, epsEstimate: 1.2992, epsActual: null, revenueEstimate: 1659208204, revenueActual: null },
  { symbol: "KBH", date: "2027-03-22", hour: "", quarter: 1, year: 2027, epsEstimate: 0.4954, epsActual: null, revenueEstimate: 1097424014, revenueActual: null },
];
const nqDay = (rows: { symbol: string; epsForecast: string; time?: string }[]) => ({ data: { rows: rows.map((r) => ({ time: "time-after-hours", noOfEsts: "7", marketCap: "$2,500,000,000", fiscalQuarterEnding: "Nov/2026", ...r })) } });
const nasdaqHistory = [
  { fiscalQtrEnd: "Aug 2026", dateReported: "9/22/2026", eps: 1.05, consensusForecast: "0.88", percentageSurprise: "19.32" },
  { fiscalQtrEnd: "May 2026", dateReported: "6/23/2026", eps: 0.43, consensusForecast: "0.43", percentageSurprise: "0" },
  { fiscalQtrEnd: "Feb 2026", dateReported: "3/24/2026", eps: 0.52, consensusForecast: "0.52", percentageSurprise: "0" },
  { fiscalQtrEnd: "Nov 2025", dateReported: "12/18/2025", eps: 1.92, consensusForecast: "1.79", percentageSurprise: "7.26" },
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
let dayCalendar: (date: string) => Response;
const dayCalls: string[] = [];

beforeEach(() => {
  pending = [];
  dayCalls.length = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  (globalThis as any).caches = { default: new MemCache() };
  dayCalendar = (date) => new Response(JSON.stringify(date === "2026-12-22" ? nqDay([{ symbol: "KBH", epsForecast: "$1.19" }, { symbol: "PAYX", epsForecast: "$1.30", time: "time-pre-market" }]) : { data: { rows: [] } }));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.includes("earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nasdaqHistory } } }));
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") { const d = url.searchParams.get("date") ?? ""; dayCalls.push(d); return dayCalendar(d); }
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999";
      const sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: feed.filter((r) => (sym ? r.symbol === sym : true) && r.date >= from && r.date <= to) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("nasdaqEstimateFor (0191)", () => {
  const bare = { date: "2026-12-22", source: "https://example.com/kbh", epsEstimate: null, revenueEstimate: null, epsActual: null, revenueActual: null };
  const day = { KBH: 1.19, PAYX: 1.3 };
  it("a company-dated report with no estimate takes Nasdaq's consensus for that day", () => {
    expect(nasdaqEstimateFor("KBH", bare, day, TODAY)).toBe(1.19);
  });
  it("never replaces an estimate the row already has (EPS or revenue)", () => {
    expect(nasdaqEstimateFor("KBH", { ...bare, epsEstimate: 1.1 }, day, TODAY)).toBeNull();
    expect(nasdaqEstimateFor("KBH", { ...bare, revenueEstimate: 1.6e9 }, day, TODAY)).toBeNull();
  });
  it("only a company's own date, only ahead or today, only before figures, only a listed company", () => {
    expect(nasdaqEstimateFor("KBH", { ...bare, source: undefined }, day, TODAY)).toBeNull();
    expect(nasdaqEstimateFor("KBH", { ...bare, date: "2026-12-18" }, day, TODAY)).toBeNull();
    expect(nasdaqEstimateFor("KBH", { ...bare, epsActual: 1.2 }, day, TODAY)).toBeNull();
    expect(nasdaqEstimateFor("ZZZZ", bare, day, TODAY)).toBeNull();
    expect(nasdaqEstimateFor("KBH", bare, null, TODAY)).toBeNull();
    expect(nasdaqEstimateFor("KBH", bare, { KBH: NaN }, TODAY)).toBeNull();
  });
});

describe("KB Home's Dec 22 report through the worker (0191)", () => {
  it("KBH is outside the universe and its notice dates Dec 22 after the close", () => {
    expect("KBH" in U).toBe(false);
    expect(FILE.KBH).toMatchObject({ date: "2026-12-22", hour: "amc", quarter: 4, year: 2026 });
  });

  it("/api/ticker/KBH: next carries Nasdaq's $1.19, marked as Nasdaq's; revenue stays unknown", async () => {
    const r = await get("/api/ticker/KBH");
    expect(r.next).toMatchObject({ date: "2026-12-22", session: "amc", quarter: 4, year: 2026, epsE: 1.19, revE: null, estFrom: "nasdaq" });
    expect(r.read.join(" ")).toContain("Nasdaq's consensus is $1.19 a share, versus $1.05 last quarter");
    expect(r.read.join(" ")).not.toContain("$0.50");
  });

  it("/api/calendar for Dec 21–23 shows KBH's row with the same estimate as its sheet", async () => {
    const sheet = await get("/api/ticker/KBH");
    const cal = await get("/api/calendar?from=2026-12-21&to=2026-12-23");
    const row = cal.events.find((e: any) => e.s === "KBH");
    expect(row).toMatchObject({ d: "2026-12-22", h: "amc", eE: sheet.next.epsE, rE: sheet.next.revE });
    expect(row.eE).toBe(1.19);
    // A universe row with the feed's own estimate is left alone (Finnhub's $1.2992, not Nasdaq's $1.30).
    expect(cal.events.find((e: any) => e.s === "PAYX")).toMatchObject({ eE: 1.2992, rE: 1659208204 });
  });

  it("Nasdaq not listing KBH that day, or failing: the sheet still loads and the estimate stays unknown, never invented", async () => {
    dayCalendar = () => new Response(JSON.stringify(nqDay([{ symbol: "PAYX", epsForecast: "$1.30" }])));
    let r = await get("/api/ticker/KBH");
    expect(r.next).toMatchObject({ date: "2026-12-22", epsE: null, revE: null });
    expect(r.next.estFrom).toBeUndefined();
    (globalThis as any).caches = { default: new MemCache() };
    dayCalendar = () => new Response("oops", { status: 503 });
    r = await get("/api/ticker/KBH");
    expect(r.next).toMatchObject({ date: "2026-12-22", epsE: null });
    expect(r.next.estFrom).toBeUndefined();
  });

  it("review: a company whose estimates aren't in dollars never takes Nasdaq's dollar consensus", async () => {
    const base = (globalThis.fetch as any).getMockImplementation();
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "KB Home", estimateCurrency: "CAD", currency: "CAD", country: "CA" }));
      return base(u);
    }));
    const r = await get("/api/ticker/KBH");
    expect(r.next).toMatchObject({ date: "2026-12-22", epsE: null, currency: "CAD" });
    expect(r.next.estFrom).toBeUndefined();
    expect(dayCalls).not.toContain("2026-12-22");
  });

  it("a company-dated report that has the feed's estimate reads no Nasdaq day for it (PAYX)", async () => {
    const r = await get("/api/ticker/PAYX");
    expect(r.next).toMatchObject({ date: "2026-12-22", epsE: 1.2992 });
    expect(r.next.estFrom).toBeUndefined();
    expect(dayCalls).not.toContain("2026-12-22");
  });

  it("review: on the report evening (8:30 p.m. ET), no figures yet, results-pending keeps Nasdaq's $1.19 (and the calendar too)", async () => {
    vi.setSystemTime(new Date("2026-12-23T01:30:00Z"));
    const r = await get("/api/ticker/KBH");
    expect(r.next).toMatchObject({ date: "2026-12-22", status: "results-pending", epsE: 1.19, estFrom: "nasdaq" });
    const cal = await get("/api/calendar?from=2026-12-22&to=2026-12-22");
    expect(cal.events.find((e: any) => e.s === "KBH")).toMatchObject({ eE: 1.19 });
  });
});

describe("fillFromSheets with a Nasdaq-only entry (0191 review)", () => {
  it("an entry with no revenue never blanks the row's revenue estimate", () => {
    const row = { s: "KBH", d: "2026-12-22", h: "amc" as const, q: 4, y: 2026, eE: null, eA: null, rE: 1.6e9, rA: null, t: 0 as const, o: "https://example.com" };
    const out = fillFromSheets([row], { KBH: { date: "2026-12-22", quarter: 4, year: 2026, epsE: 1.19, revE: null } });
    expect(out[0]).toMatchObject({ eE: 1.19, rE: 1.6e9 });
  });
});
