import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { FOMC } from "../../shared/market";
import { macroKnownThrough, macroUnpublishedOn, macroUnpublishedRange } from "../../shared/macroGap";
import type { MacroResponse } from "../../shared/types";
import macroFixture from "../fixtures/macro.json" with { type: "json" };

vi.mock("../../worker/og", () => ({ loadFonts: async () => [], renderPng: async () => new Uint8Array([137, 80, 78, 71]) }));

// 0240: the Fed's revised tentative 2027 schedule (press release 2026-11-12) and its SEP markers
// (federalreserve.gov/monetarypolicy/fomccalendars.htm, updated 2026-12-09). Decision day = second day of each
// meeting. Oct 26-27 is a strategy meeting with no policy decision, so it is not a row. If a date here moves,
// re-read both Fed pages and change this list together with shared/market.ts.
const FED_2027 = [
  { date: "2027-01-27", sep: false },
  { date: "2027-03-17", sep: true },
  { date: "2027-04-28", sep: false },
  { date: "2027-06-09", sep: true },
  { date: "2027-07-28", sep: false },
  { date: "2027-09-15", sep: true },
  { date: "2027-11-17", sep: true },
  { date: "2028-01-26", sep: false },
];
const FED_2026 = ["2026-01-28", "2026-03-18", "2026-04-29", "2026-06-17", "2026-07-29", "2026-09-16", "2026-10-28", "2026-12-09"];

describe("FOMC table (shared/market.ts)", () => {
  it("carries exactly the Fed's 2027 decision days (and Jan 2028), each tentative, with SEP on Mar/Jun/Sep/Nov", () => {
    const later = FOMC.filter((f) => f.date >= "2027-01-01");
    expect(later.map((f) => ({ date: f.date, sep: !!f.sep }))).toEqual(FED_2027);
    for (const f of later) expect(f.tentative, f.date).toBe(true);
  });
  it("never lists the old Jun 16 or the Oct 26-27 strategy meeting as a decision", () => {
    const dates = FOMC.map((f) => f.date);
    for (const d of ["2027-06-16", "2027-10-26", "2027-10-27", "2027-12-08"]) expect(dates, d).not.toContain(d);
  });
  it("leaves the 2026 rows untouched and stays sorted", () => {
    expect(FOMC.filter((f) => f.date < "2027-01-01").map((f) => f.date)).toEqual(FED_2026);
    for (const f of FOMC.filter((f) => f.date < "2027-01-01")) expect(f.tentative, f.date).toBeFalsy();
    const dates = FOMC.map((f) => f.date);
    expect([...dates].sort()).toEqual(dates);
  });
  it("the recorded /api/macro fixture carries every FOMC row, in the worker's wording", () => {
    const rows = (macroFixture as MacroResponse).events.filter((e) => e.key === "fomc");
    expect(rows.map((e) => e.date)).toEqual(FOMC.map((f) => f.date));
    for (const f of FOMC) {
      const e = rows.find((x) => x.date === f.date)!;
      expect(e.blurb.includes("dot plot"), f.date).toBe(!!f.sep);
      expect(e.blurb.includes("Date is tentative."), f.date).toBe(!!f.tentative);
    }
  });
  it("every decision day is a Wednesday", () => {
    for (const f of FOMC) expect(new Date(`${f.date}T12:00:00Z`).getUTCDay(), f.date).toBe(3);
  });
});

// The worker serves those rows on /api/macro.
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
const ctx = { waitUntil() {}, passThroughOnException() {} } as any;
const FRED: Record<string, string[]> = { "50": ["2026-12-04"], "10": ["2026-12-10"], "46": ["2026-12-15"], "54": ["2026-12-23"], "9": ["2026-12-16"], "53": ["2026-12-23"], "192": ["2026-12-01"] };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-29T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.stlouisfed.org") {
      const dates = FRED[url.searchParams.get("release_id") ?? ""] ?? [];
      return new Response(JSON.stringify({ release_dates: dates.map((date) => ({ date })) }));
    }
    return new Response("Not Found", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async () => (await (await worker.fetch(new Request("https://mutaafaziz.com/metaphases/api/macro"), env, ctx)).json()) as MacroResponse;

describe("/api/macro FOMC (0240)", () => {
  it("lists FOMC on Jun 9, Jul 28, Sep 15 and Nov 17 2027, not Jun 16, each saying the date is tentative", async () => {
    const m = await get();
    const fomc = m.events.filter((e) => e.key === "fomc");
    for (const d of ["2027-06-09", "2027-07-28", "2027-09-15", "2027-11-17"]) {
      const e = fomc.find((x) => x.date === d);
      expect(e, d).toBeTruthy();
      expect(e!.blurb, d).toContain("Date is tentative.");
    }
    expect(fomc.some((e) => e.date === "2027-06-16")).toBe(false);
    expect(m.events.some((e) => e.date === "2027-10-27" || e.date === "2027-10-26")).toBe(false);
    expect(fomc.find((e) => e.date === "2027-06-09")!.blurb).toContain("dot plot");
    expect(fomc.find((e) => e.date === "2027-07-28")!.blurb).not.toContain("dot plot");
  });
  it("keeps the January gap ending the day before the Jan 27 FOMC", async () => {
    const m = await get();
    expect(m.knownThrough).toBe("2026-12-23");
    expect(macroUnpublishedRange(m.knownThrough, m.events)).toEqual({ from: "2026-12-24", until: "2027-01-27" });
    for (const d of ["2027-01-04", "2027-01-08", "2027-01-20", "2027-01-26"]) expect(macroUnpublishedOn(d, m.knownThrough, m.events), d).toBe(true);
    expect(macroUnpublishedOn("2027-01-27", m.knownThrough, m.events)).toBe(false);
    expect(macroKnownThrough(m.events)).toBe("2026-12-23");
  });
});
