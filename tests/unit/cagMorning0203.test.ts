import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import { applyFiledHabit, filedHabitBefore, validateSettled, type SettledSessions } from "../../shared/settledSessions";
import { tickerShareTitle } from "../../shared/pending";
import type { EarningsEvent } from "../../shared/types";
import worker from "../../worker/index";

// 0203 (critic 2026-12-19): Conagra's Jan 6 report read "Time TBD". Its Dec 4 notice says the press release "will be
// issued that morning prior to a live question-and-answer session ... at 9:30 a.m. ET": a release issued in the morning
// before a 9:30 a.m. ET session comes out before the open, so the company's own words name the session (as CCL's "that
// morning" did, 0159). And every one of its results 8-Ks is accepted at 7:32–7:33 a.m. ET, settled here, so a later
// notice that names only a market-hours call still gets the usual time from the filings (0189's path).

const SETTLED = settledFile as unknown as SettledSessions;
const FILE = overridesFile as unknown as DateOverrides;
const row = (s: string, d: string, h: EarningsEvent["h"], extra: Partial<EarningsEvent> = {}): EarningsEvent => ({ s, d, h, q: 2, y: 2027, eE: 1, eA: null, rE: 1e9, rA: null, t: 0, ...extra } as EarningsEvent);

describe("0203 Conagra's notice and filings", () => {
  it("the notice's 'issued that morning prior to' a 9:30 a.m. ET session is before the open, re-read on or after Dec 21", () => {
    expect(FILE.CAG).toMatchObject({ date: "2027-01-06", hour: "bmo", call: "9:30 a.m. ET", quarter: 2, year: 2027 });
    expect(FILE.CAG.note).toMatch(/issued that morning prior to/);
    expect(overrideSession(FILE.CAG)).toBe("bmo");
    expect(FILE.CAG.checked >= "2026-12-21").toBe(true);
    // 0196: the re-read holds the 30-day gate through the entry's 14-day tail (Jan 20).
    for (const d of ["2026-12-21", "2027-01-06", "2027-01-17", "2027-01-20"]) expect(validateOverrides({ CAG: FILE.CAG }, d), d).toEqual([]);
  });

  it("its last four results 8-Ks are settled before the open, and they make its habit for Jan 6", () => {
    expect(validateSettled(settledFile)).toEqual([]);
    expect(SETTLED.CAG.slice(0, 4).map((e) => [e.date, e.hour])).toEqual([
      ["2026-09-30", "bmo"], ["2026-07-15", "bmo"], ["2026-04-01", "bmo"], ["2025-12-19", "bmo"],
    ]);
    expect(filedHabitBefore(SETTLED, "CAG", "2027-01-06", "2026-12-21")).toBe("bmo");
  });
});

describe("0203 a company-dated row with only a market-hours call takes the filed habit", () => {
  const src = "https://example.com/notice";
  const call = () => "9:30 a.m. ET";
  it("four before-the-open 8-Ks: before the open, as the usual time", () => {
    expect(applyFiledHabit([row("CAG", "2027-01-06", "", { o: src })], SETTLED, "2026-12-21", call)[0]).toMatchObject({ h: "bmo", hs: "h", o: src });
  });
  it("mixed habits stay Time TBD", () => {
    const f = (date: string, accepted: string, hour: "bmo" | "amc", n: number) => ({ date, hour, filing: `0000000000-26-00000${n}`, accepted, source: `https://example.com/${n}`, ...(hour === "amc" ? { call: "4:30 p.m. ET" } : {}) });
    const mixed: SettledSessions = { ZZ: [
      f("2026-09-30", "2026-09-30T11:32:00Z", "bmo", 1), f("2026-07-15", "2026-07-15T20:05:00Z", "amc", 2),
      f("2026-04-01", "2026-04-01T11:32:00Z", "bmo", 3), f("2025-12-19", "2025-12-19T21:05:00Z", "amc", 4),
    ] };
    expect(validateSettled(mixed)).toEqual([]);
    expect(applyFiledHabit([row("ZZ", "2027-01-06", "", { o: src })], mixed, "2026-12-21", call)[0].h).toBe("");
  });
});

// Through the worker, with Nasdaq unreadable (Finnhub has CAG on Dec 17 with no session, as on Dec 8).
const feed = [{ symbol: "CAG", date: "2026-12-17", hour: "", quarter: 2, year: 2027, epsEstimate: 0.4, epsActual: null, revenueEstimate: 2.9e9, revenueActual: null }];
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

describe("0203 Conagra's Jan 6 report through the worker", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-21T15:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings")) {
        const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999";
        const sym = url.searchParams.get("symbol");
        return new Response(JSON.stringify({ earningsCalendar: feed.filter((r) => sym ? r.symbol === sym : r.date >= from && r.date <= to) }));
      }
      return new Response("{}", { status: 520 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("/api/ticker/CAG: Jan 6 before the open, the company's word; the share title says so", async () => {
    const r = await get("/api/ticker/CAG");
    expect(r.next).toMatchObject({ date: "2027-01-06", session: "bmo", confirmed: FILE.CAG.source, call: "9:30 a.m. ET" });
    expect(tickerShareTitle("CAG", "CAG", r.next, undefined)).toBe("CAG reports Wed, Jan 6 before the open · Metaphases");
  });

  it("/api/calendar: the Jan 6 row is before the open, on the company's date", async () => {
    const r = await get("/api/calendar?from=2027-01-04&to=2027-01-08");
    const rows = r.events.filter((e: any) => e.s === "CAG");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ d: "2027-01-06", h: "bmo", o: FILE.CAG.source });
    // Review: the company's word, not the filed habit (which alone would give `hs: "h"`, the usual time).
    expect(rows[0].hs).toBeUndefined();
  });
});
