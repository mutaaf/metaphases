import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import universeFile from "../../data/universe.json" with { type: "json" };
import reportDatesFile from "../../data/report-dates.json" with { type: "json" };
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { knownDollars, profileUsd, wantsFeedActual } from "../../shared/feedActual";
import { isUsd } from "../../shared/currency";

// 0222: 0217's same-day fallback (the feed's `/stock/earnings` actual) ran only for universe companies with dollar
// estimates, because an untracked company's currency wasn't known (GOTU's feed figures are RMB, 0139). The next
// company-dated reporters, RPM (Jan 5), CAG and MSM (Jan 6), are all outside the universe, as KBH was on Dec 22 (bare for
// 27 h until it was settled by hand). A company that files results 8-Ks with the SEC is a domestic filer, so its figures
// are dollars: its committed 8-K days (data/report-dates.json) are the evidence.

const U = universeFile as unknown as Record<string, { ec?: string }>;
const FILED = (reportDatesFile as any).dates as Record<string, unknown[] | undefined>;
const OVR = overridesFile as unknown as Record<string, any>;
const dollars = (s: string) => knownDollars(s, U, FILED, isUsd);

describe("0222 profileUsd", () => {
  it("only a profile whose estimate currency is USD counts", () => {
    expect(profileUsd({ estimateCurrency: "USD" })).toBe(true);
    expect(profileUsd({ estimateCurrency: " usd " })).toBe(true);
    for (const p of [{ estimateCurrency: "CAD" }, { estimateCurrency: "" }, {}, null, undefined, { estimateCurrency: 1 }]) expect(profileUsd(p as any), JSON.stringify(p)).toBe(false);
  });
});

describe("0222 knownDollars", () => {
  it("the January company-dated reporters outside the universe are known dollar filers", () => {
    for (const s of ["RPM", "CAG", "MSM", "KBH", "LW", "AYI", "SNX", "JEF", "PSMT", "CMC"]) {
      expect(s in U, s).toBe(false);
      expect(dollars(s), s).toBe(true);
    }
  });
  it("an untracked company with no results 8-Ks (a 6-K filer like GOTU) stays unknown: never a figure in an unknown currency", () => {
    expect("GOTU" in U).toBe(false);
    expect(dollars("GOTU")).toBe(false);
    expect(dollars("ZZZZ")).toBe(false);
    expect(knownDollars("ZZZ", {}, { ZZZ: [] }, isUsd)).toBe(false);
  });
  it("universe companies still go by their estimate currency, whatever their filings", () => {
    expect(dollars("AAPL")).toBe(true);
    for (const s of ["BABA", "TSM", "ASML", "RY"]) expect(dollars(s), s).toBe(false);
    expect(knownDollars("X", { X: { ec: "EUR" } }, { X: [["2026-10-01", "a", 400]] }, isUsd)).toBe(false);
  });
  it("no non-dollar universe company has a results 8-K day (the evidence holds on the companies we can check)", () => {
    const nonUsd = Object.entries(U).filter(([, v]) => v.ec && !isUsd(v.ec)).map(([s]) => s);
    expect(nonUsd.length).toBeGreaterThan(10);
    expect(nonUsd.filter((s) => (FILED[s] ?? []).length > 0)).toEqual([]);
  });
  it("an RPM-shaped row is wanted from its session on its report day", () => {
    const row = { s: "RPM", d: "2027-01-05", h: "bmo", q: 2, y: 2027, eE: 0.7, eA: null, rA: null, o: "https://example.com/n" };
    expect(wantsFeedActual(row, "2027-01-05", dollars, 11 * 60)).toBe(true);
    expect(wantsFeedActual({ ...row, s: "GOTU" }, "2027-01-05", dollars, 11 * 60)).toBe(false);
  });
});

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const rpmQ = (period: string, quarter: number, year: number, actual: number, estimate: number) => ({ period, quarter, year, actual, estimate, symbol: "RPM" });
let stockEarnings: any[] = [];
let profile: any = null;
let profileStatus = 200;
let savedFiled: unknown[] | undefined;

describe("0222 through the worker: RPM (untracked, company-dated Jan 5 before the open) at 11:00 ET", () => {
  beforeEach(() => {
    waits = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T16:00:00Z")); // 11:00 ET
    (globalThis as any).caches = { default: new MemCache() };
    savedFiled = FILED.RPM;
    profile = { name: "RPM International Inc.", currency: "USD", estimateCurrency: "USD", country: "US" };
    profileStatus = 200;
    stockEarnings = [rpmQ("2026-08-31", 1, 2027, 1.98, 1.95)];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      // Nasdaq has nothing yet (it lags the print, and was answering 520 in late December).
      if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [] } } }));
      if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: [] } }));
      if (url.pathname.endsWith("/calendar/earnings")) {
        const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
        // Finnhub dates RPM Wed Jan 6 with no session (the override's note); the company's Jan 5 wins.
        const row = { symbol: "RPM", date: "2027-01-06", hour: "", quarter: 2, year: 2027, epsEstimate: 1.42, epsActual: null, revenueEstimate: 1.95e9, revenueActual: null };
        if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [row] }));
        if (from <= row.date && row.date <= to) return new Response(JSON.stringify({ earningsCalendar: [row] }));
        return new Response(JSON.stringify({ earningsCalendar: [] }));
      }
      if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(stockEarnings));
      if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify(profile), { status: profileStatus });
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (savedFiled) FILED.RPM = savedFiled; });

  const json = async (path: string) => {
    const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
    await Promise.all(waits); waits = [];
    return r.json() as Promise<any>;
  };
  const rpm = (r: any) => (r.events as any[]).find((x) => x.s === "RPM" && x.d === "2027-01-05");

  it("the override is the company's Jan 5 before the open (the premise)", () => {
    expect(OVR.RPM).toMatchObject({ date: "2027-01-05", hour: "bmo", quarter: 2, year: 2027 });
  });

  it("the feed's quarterly list has the quarter: the calendar row shows it the same day, marked `fa`", async () => {
    stockEarnings = [rpmQ("2026-11-30", 2, 2027, 1.45, 1.42), ...stockEarnings];
    const r = await json("/api/calendar?from=2027-01-04&to=2027-01-10");
    expect(rpm(r)).toMatchObject({ o: expect.any(String), eA: 1.45, fa: 1 });
  });

  it("without the company's 8-K days its currency is unknown, so the row stays bare (0139)", async () => {
    stockEarnings = [rpmQ("2026-11-30", 2, 2027, 1.45, 1.42), ...stockEarnings];
    delete FILED.RPM;
    const r = await json("/api/calendar?from=2027-01-04&to=2027-01-10");
    expect(rpm(r)).toMatchObject({ eA: null });
    expect(rpm(r).fa).toBeUndefined();
  });

  it("8-K days aren't proof of dollars (CP and ENB file 8-Ks and report in CAD): a profile naming CAD keeps the row bare", async () => {
    stockEarnings = [rpmQ("2026-11-30", 2, 2027, 1.45, 1.42), ...stockEarnings];
    profile = { ...profile, currency: "CAD", estimateCurrency: "CAD", country: "CA" };
    const r = await json("/api/calendar?from=2027-01-04&to=2027-01-10");
    expect(rpm(r)).toMatchObject({ eA: null });
    expect(rpm(r).fa).toBeUndefined();
  });

  it("a failed profile read is no evidence: the row stays bare", async () => {
    stockEarnings = [rpmQ("2026-11-30", 2, 2027, 1.45, 1.42), ...stockEarnings];
    profileStatus = 500;
    const r = await json("/api/calendar?from=2027-01-04&to=2027-01-10");
    expect(rpm(r)).toMatchObject({ eA: null });
    expect(rpm(r).fa).toBeUndefined();
  });

  it("before the feed posts the quarter, the honest 'none in yet' stays (last quarter never stands in)", async () => {
    const r = await json("/api/calendar?from=2027-01-04&to=2027-01-10");
    expect(rpm(r)).toMatchObject({ eA: null });
    expect(rpm(r).fa).toBeUndefined();
  });
});
