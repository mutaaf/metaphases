import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { shownSession } from "../../shared/contestedTime";
import { entrySession, settledHabit, settledHour, validateSettled, type SettledSessions } from "../../shared/settledSessions";
import worker from "../../worker/index";
// 0209: C now has a company date in data/date-overrides.json (its own notice), which takes the row off the
// feed-only path this file tests. Hide only that entry here; banks0209Overrides.test.ts covers the company-dated path.
vi.mock("../../data/date-overrides.json", async (importOriginal) => {
  const real = ((await importOriginal()) as { default: Record<string, unknown> }).default;
  return { default: Object.fromEntries(Object.entries(real).filter(([s]) => !["C"].includes(s))) };
});

// 0204: Citi's sheet measured every past report as after the close, so its reaction history quoted the day after (Oct 13
// read −1.8%, the report day was −5.6%). Citi's results go out on Business Wire at 8:00 a.m. ET, but its 8-Ks are
// accepted 9:39–10:21 a.m. ET, so the filing rule (0127) settled nothing and the feed's projected "after close" decided
// the habit. A settled entry may now carry the wire release time (`release`, with `releaseSource`), and the rule reads it.

const SETTLED = settledFile as unknown as SettledSessions;
const TODAY = "2026-12-20";
const DAY = "2027-01-14"; // Citi's Q4 report, the feed's "after close"
const REPORTS = ["2026-10-13", "2026-07-14", "2026-04-14", "2026-01-14"]; // newest first

describe("0204: the release-time route", () => {
  it("settles from the release when the 8-K came later the same day", () => {
    const base = { date: "2026-10-13", accepted: "2026-10-13T14:09:22Z" };
    expect(entrySession(base)).toBeUndefined(); // 10:09 a.m. ET: the filing alone settles nothing
    expect(entrySession({ ...base, release: "2026-10-13T12:00:00Z" })).toBe("bmo"); // 8:00 a.m. ET wire
    expect(entrySession({ ...base, release: "2026-10-13T14:00:00Z" })).toBeUndefined(); // a market-hours release
    expect(entrySession({ ...base, accepted: "2026-10-14T12:00:00Z", release: "2026-10-13T12:00:00Z" })).toBeUndefined(); // 8-K another day
    expect(entrySession({ date: "2026-10-13", accepted: "2026-10-13T21:30:00Z", release: "2026-10-13T20:05:00Z", call: "5:00 p.m. ET" })).toBe("amc");
    // Review: a "release" after the 8-K never moves the session (the 8-K made it public first).
    expect(entrySession({ date: "2026-10-13", accepted: "2026-10-13T11:00:00Z", release: "2026-10-13T20:30:00Z", call: "5:00 p.m. ET" })).toBeUndefined();
    expect(entrySession({ ...base, release: "2026-10-12T23:00:00Z" })).toBeUndefined(); // the evening before: another day
    expect(entrySession({ date: "2026-01-14", accepted: "2026-01-14T15:21:44Z", release: "2026-01-14T13:00:00Z" })).toBe("bmo"); // 8:00 a.m. EST
    expect(entrySession({ date: "2026-01-14", accepted: "2026-01-14T15:21:44Z", release: "2026-01-14T14:45:00Z" })).toBeUndefined(); // 9:45 a.m. EST
    expect(entrySession({ ...base, release: null as unknown as string })).toBeUndefined();
  });

  it("the validator checks release entries", () => {
    const e = { date: "2026-10-13", hour: "bmo", filing: "0001104659-26-115323", accepted: "2026-10-13T14:09:22Z", source: "https://www.sec.gov/x/" };
    expect(validateSettled({ C: [e] })).toEqual(["C 2026-10-13: the filing settles nothing, not bmo"]);
    expect(validateSettled({ C: [{ ...e, release: "2026-10-13T12:00:00Z", releaseSource: "https://www.financialcontent.com/x" }] })).toEqual([]);
    expect(validateSettled({ C: [{ ...e, release: "2026-10-13T12:00:00Z" }] }).join(" ")).toMatch(/releaseSource must be/);
    expect(validateSettled({ C: [{ ...e, releaseSource: "https://a.b/c" }] }).join(" ")).toMatch(/releaseSource needs release/);
    expect(validateSettled({ C: [{ ...e, release: "8 a.m.", releaseSource: "https://a.b/c" }] }).join(" ")).toMatch(/release must be/);
    expect(validateSettled({ C: [{ ...e, release: "2026-10-13T13:45:00Z", releaseSource: "https://a.b/c" }] })).toEqual(["C 2026-10-13: the release settles nothing, not bmo"]);
    expect(validateSettled({ C: [{ ...e, release: "2026-10-13T14:30:00Z", releaseSource: "https://a.b/c", accepted: "2026-10-13T14:00:00Z" }] })).toEqual(["C 2026-10-13: release must come before (or with) the 8-K's acceptance"]);
    expect(validateSettled({ C: [{ ...e, release: "2026-10-13T12:00:00Z", releaseSource: "https://a.b/c", accepted: "2026-10-14T12:30:00Z" }] })).toEqual(["C 2026-10-13: a release entry's 8-K must be accepted on the report day"]);
    expect(validateSettled({ C: [{ ...e, release: 5, releaseSource: "https://a.b/c" }] }).join(" ")).toMatch(/release must be/);
  });

  it("Citi's four reports are settled before the open, from their 8:00 a.m. ET releases", () => {
    expect(validateSettled(settledFile)).toEqual([]);
    for (const d of REPORTS) expect(settledHour(SETTLED, "C", d, TODAY), d).toBe("bmo");
    for (const v of SETTLED.C) expect(v.release && v.releaseSource, v.date).toBeTruthy();
    expect(settledHabit(SETTLED, "C", REPORTS, TODAY)).toBe("bmo");
  });
});

// ── through the worker ──
// Citi's real shape: the report day carries the move (−5.6%, −5.3%, +2.6%, −3.3%); the next day is smaller (−1.8%,
// +1.2%, +1.6%, +4.5%). Measured as "after the close", two of the four signs flip.
const DAY_MOVE: Record<string, [number, number]> = { "2026-10-13": [-5.6, -1.81], "2026-07-14": [-5.29, 1.22], "2026-04-14": [2.61, 1.63], "2026-01-14": [-3.34, 4.49] };
function closes() {
  const timestamp: number[] = [], close: number[] = [];
  let px = 100, bump: number | null = null;
  for (let t = Date.parse("2025-11-03T21:00:00Z"); t <= Date.parse("2026-12-18T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    const iso = d.toISOString().slice(0, 10);
    if (bump != null) { px *= 1 + bump / 100; bump = null; }
    if (DAY_MOVE[iso]) { px *= 1 + DAY_MOVE[iso][0] / 100; bump = DAY_MOVE[iso][1]; }
    timestamp.push(t / 1000); close.push(px);
  }
  return { timestamp, close };
}
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
class MemKv {
  store = new Map<string, string>();
  async get(k: string) { return this.store.get(k) ?? null; }
  async put(k: string, v: string) { this.store.set(k, v); }
}
const nqRows = REPORTS.map((d, i) => { const [y, m, dd] = d.split("-"); return { fiscalQtrEnd: ["Sep 2026", "Jun 2026", "Mar 2026", "Dec 2025"][i], dateReported: `${+m}/${+dd}/${y}`, eps: 2.85, consensusForecast: "2.66", percentageSurprise: "7.1" }; });
let NQ_DAY: Record<string, any[]> = {};
let historyDown = false;
let env: any, cache: MemCache, kv: MemKv, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const FEED = ["C", "ZZC"].map((symbol) => ({ symbol, date: DAY, hour: "amc", quarter: 4, year: 2026, epsEstimate: 2.3852, epsActual: null, revenueEstimate: 2.29e10, revenueActual: null }));
function stub() {
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: NQ_DAY[url.searchParams.get("date") ?? ""] ?? [] } }));
    if (url.hostname === "api.nasdaq.com") return historyDown ? new Response("upstream error", { status: 503 }) : new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqRows } } }));
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response("{}", { status: 404 });
  }));
}
beforeEach(() => {
  waits = []; NQ_DAY = {}; historyDown = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  cache = new MemCache(); kv = new MemKv();
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: kv };
  (globalThis as any).caches = { default: cache };
  stub();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const calRow = async (s: string) => ((await get(`/api/calendar?from=2027-01-11&to=2027-01-15`)).events as any[]).find((x) => x.s === s);

describe("0204 through the worker: Citi measures each move on the report day", () => {
  it("history rows are before the open and the moves are the report day's (−5.60, −5.29, +2.61, −3.34)", async () => {
    const t = await get(`/api/ticker/C`);
    expect(t.warnings.join(" ")).not.toMatch(/past report dates/i);
    expect(t.history.map((h: any) => h.session)).toEqual(["bmo", "bmo", "bmo", "bmo"]);
    const want = [-5.6, -5.29, 2.61, -3.34];
    t.history.forEach((h: any, i: number) => expect(Math.abs(h.move - want[i]), h.date).toBeLessThan(0.05));
    expect(t.next.session).toBe("bmo");
    expect(shownSession(t.next)).toBe("bmo");
    expect((await calRow("C")).h).toBe("bmo");
  });

  it("with Nasdaq listing Jan 14 before the open, both surfaces read before the open (no longer Time TBD)", async () => {
    NQ_DAY[DAY] = [{ symbol: "C", time: "time-pre-market", marketCap: "$150,000,000,000" }];
    const t = await get(`/api/ticker/C`);
    expect(t.history.map((h: any) => h.session)).toEqual(["bmo", "bmo", "bmo", "bmo"]);
    expect(shownSession(t.next)).toBe("bmo");
    expect((await calRow("C")).h).toBe("bmo");
  });

  it("with Nasdaq's past dates down, the next report still reads before the open", async () => {
    historyDown = true;
    const t = await get(`/api/ticker/C`);
    expect(t.next.session).toBe("bmo");
  });

  it("the control (same shape, no settled entries) keeps the feed's after-close projection", async () => {
    const t = await get(`/api/ticker/ZZC`);
    expect(t.next.session).not.toBe("bmo");
  });
});
