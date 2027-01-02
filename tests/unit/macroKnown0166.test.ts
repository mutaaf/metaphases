import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { macroKnownThrough, macroUnpublishedOn, macroUnpublishedRange } from "../../shared/macroGap";
import type { MacroResponse } from "../../shared/types";

vi.mock("../../worker/og", () => ({ loadFonts: async () => [], renderPng: async () => new Uint8Array([137, 80, 78, 71]) }));

// 0166: FRED's release-date feed stops at Dec 23 (it publishes 2027's schedule late), then nothing until the Jan 27
// FOMC. The strip must say the dates aren't published yet, never look like a quiet stretch.
const ev = (key: string, date: string) => ({ key, date });
const DEC = [ev("jobs", "2026-12-04"), ev("fomc", "2026-12-09"), ev("cpi", "2026-12-10"), ev("ppi", "2026-12-15"), ev("retail", "2026-12-16"), ev("pce", "2026-12-23"), ev("gdp", "2026-12-23"), ev("fomc", "2027-01-27"), ev("fomc", "2027-03-17")];

describe("knownThrough", () => {
  it("is the last FRED release date, ignoring FOMC (ours)", () => {
    expect(macroKnownThrough(DEC)).toBe("2026-12-23");
  });
  it("reaches into January when FRED has published January", () => {
    expect(macroKnownThrough([...DEC, ev("jobs", "2027-01-08"), ev("cpi", "2027-01-13"), ev("retail", "2027-01-15")])).toBe("2027-01-15");
  });
  it("one agency's early schedule can't hide another's gap: GDP into late January, jobs not", () => {
    const evs = [...DEC, ev("gdp", "2027-01-28")];
    const kt = macroKnownThrough(evs);
    expect(kt).toBe("2026-12-25"); // Dec 4 jobs + 21 days
    expect(macroUnpublishedOn("2027-01-05", kt, evs)).toBe(true);
    expect(macroUnpublishedOn("2027-01-28", kt, evs)).toBe(false); // GDP is real
  });
  it("is null when jobs, CPI or retail came back empty", () => {
    expect(macroKnownThrough(DEC.filter((e) => e.key !== "jobs"))).toBeNull();
    expect(macroKnownThrough(DEC.filter((e) => e.key !== "retail"))).toBeNull();
  });
  it("is null when FRED reaches the edge of the window we asked for (our limit, not FRED's)", () => {
    const evs = [ev("jobs", "2027-06-04"), ev("cpi", "2027-06-10"), ev("retail", "2027-06-16"), ev("gdp", "2027-06-25")];
    expect(macroKnownThrough(evs, "2027-07-01")).toBeNull();
    expect(macroKnownThrough(evs, "2027-09-01")).toBe("2027-06-25");
  });
  it("is null with no FRED dates at all (FOMC alone doesn't count)", () => {
    expect(macroKnownThrough([ev("fomc", "2027-01-27")])).toBeNull();
    expect(macroKnownThrough([])).toBeNull();
  });
});

describe("the unpublished stretch", () => {
  const kt = macroKnownThrough(DEC);
  it("runs from the day after knownThrough to the day before the next FOMC", () => {
    expect(macroUnpublishedRange(kt, DEC)).toEqual({ from: "2026-12-24", until: "2027-01-27" });
  });
  it("covers Jan 4–8, not days with a real release, the FOMC itself or days before knownThrough", () => {
    for (const d of ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2026-12-24"]) expect(macroUnpublishedOn(d, kt, DEC), d).toBe(true);
    expect(macroUnpublishedOn("2026-12-23", kt, DEC)).toBe(false); // PCE and GDP are real
    expect(macroUnpublishedOn("2027-01-27", kt, DEC)).toBe(false);
    expect(macroUnpublishedOn("2027-02-03", kt, DEC)).toBe(false);
    expect(macroUnpublishedOn("2026-12-14", kt, DEC)).toBe(false);
    expect(macroUnpublishedOn("2026-12-18", kt, DEC)).toBe(false); // FRED covers through Dec 23
  });
  it("starts on the next trading day and skips weekends and holidays", () => {
    expect(macroUnpublishedRange("2027-01-08", DEC)).toEqual({ from: "2027-01-11", until: "2027-01-27" }); // Fri → Mon
    expect(macroUnpublishedOn("2026-12-25", kt, DEC)).toBe(false); // Christmas
    expect(macroUnpublishedOn("2027-01-01", kt, DEC)).toBe(false); // New Year's Day
    expect(macroUnpublishedOn("2027-01-09", kt, DEC)).toBe(false); // Saturday
  });
  it("is open-ended when no FOMC follows, and empty when the FOMC comes first", () => {
    const fomcLess = DEC.filter((e) => e.key !== "fomc");
    expect(macroUnpublishedRange(kt, fomcLess)).toEqual({ from: "2026-12-24", until: null });
    expect(macroUnpublishedOn("2027-04-06", kt, fomcLess)).toBe(true);
    expect(macroUnpublishedRange("2027-01-26", DEC)).toBeNull();
  });
  it("never shows when FRED failed (knownThrough null)", () => {
    expect(macroUnpublishedOn("2027-01-05", null, DEC)).toBe(false);
    expect(macroUnpublishedRange(undefined, DEC)).toBeNull();
  });
});

// The worker: FRED mocked to end Dec 23; and FRED failing outright.
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
const ctx = { waitUntil() {}, passThroughOnException() {} } as any;
const FRED: Record<string, string[]> = { "50": ["2026-12-04"], "10": ["2026-12-10"], "46": ["2026-12-15"], "54": ["2026-12-23"], "9": ["2026-12-16"], "53": ["2026-12-23"], "192": ["2026-12-01"] };
let fredDown = false;
let fredFails = new Set<string>();

beforeEach(() => {
  fredDown = false; fredFails = new Set();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.stlouisfed.org") {
      if (fredDown || fredFails.has(url.searchParams.get("release_id") ?? "")) return new Response("Internal Server Error", { status: 500 });
      const dates = FRED[url.searchParams.get("release_id") ?? ""] ?? [];
      return new Response(JSON.stringify({ release_dates: dates.map((date) => ({ date })) }));
    }
    return new Response("Not Found", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async () => (await (await worker.fetch(new Request("https://mutaafaziz.com/metaphases/api/macro"), env, ctx)).json()) as MacroResponse;

describe("/api/macro knownThrough", () => {
  it("carries the last date FRED returned", async () => {
    const m = await get();
    expect(m.knownThrough).toBe("2026-12-23");
    expect(m.events.some((e) => e.key === "fomc" && e.date === "2027-01-27")).toBe(true);
    expect(macroUnpublishedOn("2027-01-05", m.knownThrough, m.events)).toBe(true);
  });
  it("is null when even one FRED release fails (JOLTS)", async () => {
    fredFails = new Set(["192"]);
    const m = await get();
    expect(m.knownThrough).toBeNull();
    expect(m.warnings).toContain("Some economic release dates couldn't be loaded.");
  });
  it("is null when FRED fails, and the existing warning stands alone", async () => {
    fredDown = true;
    const m = await get();
    expect(m.knownThrough).toBeNull();
    expect(m.warnings).toContain("Some economic release dates couldn't be loaded.");
    expect(macroUnpublishedOn("2027-01-05", m.knownThrough, m.events)).toBe(false);
  });
});
