import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { blankRepeatedPairs, repeatedPairRows } from "../../shared/repeatedPairs";
import type { Reaction } from "../../shared/types";
import NVDA from "../fixtures/ticker-NVDA.json" with { type: "json" };
import NIO from "../fixtures/ticker-NIO.json" with { type: "json" };

// 0245: Delta's sheet with Nasdaq's table down (production since Dec 25). Finnhub's `stock/earnings` gives its Dec 2025
// quarter the Mar 2026 quarter's pair (0.5783 → 0.64), so the Jan 13 row read +10.7% when Delta printed $1.55. Two
// reports never share an estimate and an actual: neither row keeps the pair, the beat count drops both, the sheet says why.

const TODAY = "2026-12-30";
const BUMPS: Record<string, number> = {};
function closes() {
  const timestamp: number[] = [], close: number[] = [];
  let px = 100;
  for (let t = Date.parse("2025-11-03T21:00:00Z"); t <= Date.parse("2026-12-29T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    const iso = d.toISOString().slice(0, 10);
    if (BUMPS[iso]) px *= 1 + BUMPS[iso] / 100;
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
let FEED: any[] = [];
const BASE_FEED = [{ symbol: "DAL", date: "2027-01-11", hour: "bmo", quarter: 4, year: 2026, epsEstimate: 1.418, epsActual: null, revenueEstimate: 17729441555, revenueActual: null }];
// Finnhub's four quarters for DAL as production served them (newest first); `dup` repeats Q1's pair on Q4.
const dal = (dup: boolean) => [
  { period: "2026-09-30", quarter: 3, year: 2026, estimate: 1.7725, actual: 1.72, surprisePercent: -2.9619 },
  { period: "2026-06-30", quarter: 2, year: 2026, estimate: 1.4938, actual: 1.56, surprisePercent: 4.4317 },
  { period: "2026-03-31", quarter: 1, year: 2026, estimate: 0.5783, actual: 0.64, surprisePercent: 10.6692 },
  dup ? { period: "2025-12-31", quarter: 4, year: 2025, estimate: 0.5783, actual: 0.64, surprisePercent: 10.6692 }
    : { period: "2025-12-31", quarter: 4, year: 2025, estimate: 1.5294, actual: 1.55, surprisePercent: 1.3469 },
];
let EARNINGS: Record<string, any[]> = {};
let env: any, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
function stub() {
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 503 }); // the 0206 condition
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(EARNINGS[url.searchParams.get("symbol") ?? ""] ?? []));
    return new Response("{}", { status: 404 });
  }));
}
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: new MemKv() };
  (globalThis as any).caches = { default: new MemCache() };
  EARNINGS = { DAL: dal(true) };
  FEED = [...BASE_FEED];
  stub();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const row = (t: any, d: string) => t.history.find((h: any) => h.date === d);

describe("0245: a pair two reports share is nobody's", () => {
  it("DAL (Nasdaq down): Jan 13 and Apr 8 lose the repeated 0.5783 → 0.64, keep their dates and moves", async () => {
    const t = await get("/api/ticker/DAL");
    expect(t.history.map((h: any) => h.date)).toEqual(["2026-10-09", "2026-07-10", "2026-04-08", "2026-01-13"]);
    for (const d of ["2026-04-08", "2026-01-13"]) {
      expect(row(t, d)).toMatchObject({ epsE: null, epsA: null, surprisePct: null, session: "bmo" });
      expect(row(t, d).move).not.toBeNull();
    }
    expect(row(t, "2026-10-09")).toMatchObject({ epsE: 1.7725, epsA: 1.72 });
    expect(row(t, "2026-07-10")).toMatchObject({ epsE: 1.4938, epsA: 1.56 });
    // The record counts only the two rows still standing (Q2 beat, Q3 miss), never the copied +10.7% twice.
    expect(t.beatRate).toMatchObject({ beats: 1, total: 2 });
    expect(t.warnings).toContain("Our sources gave Q1 (Apr 8, 2026) and Q4 (Jan 13, 2026) the same EPS estimate and actual, which two reports never share. We can't tell which report they belong to, so they're not shown or counted.");
    expect(JSON.stringify(t.read ?? [])).not.toMatch(/10\.7|0\.64/);
  });

  it("a repeat on the newest row: The Read never quotes the blanked actual as \"last quarter\"", async () => {
    const q = dal(false);
    q[0] = { ...q[1], period: "2026-09-30", quarter: 3 }; // Q3 carries Q2's 1.4938 → 1.56
    EARNINGS = { DAL: q };
    const t = await get("/api/ticker/DAL");
    expect(row(t, "2026-10-09")).toMatchObject({ epsE: null, epsA: null });
    expect(row(t, "2026-07-10")).toMatchObject({ epsE: null, epsA: null });
    const read = JSON.stringify(t.read ?? []);
    expect(read).not.toMatch(/1\.56|1\.49|last quarter/);
    expect(t.justReported).toBeUndefined();
  });

  it("DAL with the feed's own Q4 pair: every row keeps its figures and no note", async () => {
    EARNINGS = { DAL: dal(false) };
    const t = await get("/api/ticker/DAL");
    expect(row(t, "2026-01-13")).toMatchObject({ epsE: 1.5294, epsA: 1.55 });
    expect(row(t, "2026-04-08")).toMatchObject({ epsE: 0.5783, epsA: 0.64 });
    expect(t.beatRate).toMatchObject({ beats: 3, total: 4 });
    expect(t.warnings.join(" ")).not.toMatch(/same EPS estimate and actual/);
  });
});

describe("0245: blankRepeatedPairs", () => {
  const r = (date: string, period: string, epsE: number | null, epsA: number | null, extra: Partial<Reaction> = {}): Reaction =>
    ({ date, session: "bmo", period, epsE, epsA, surprisePct: epsE && epsA != null ? ((epsA - epsE) / Math.abs(epsE)) * 100 : null, move: 1, ...extra });
  it("blanks both rows of a repeated pair, leaves the rest and their moves", () => {
    const h = [r("2026-10-09", "Q3", 1.7725, 1.72), r("2026-04-08", "Q1", 0.5783, 0.64), r("2026-01-13", "Q4", 0.5783, 0.64, { basis: "differs" })];
    const { rows, notes } = blankRepeatedPairs(h);
    expect(rows).toEqual([h[1], h[2]]);
    expect(h.map((x) => [x.epsE, x.epsA, x.surprisePct])).toEqual([[1.7725, 1.72, h[0].surprisePct], [null, null, null], [null, null, null]]);
    expect(h[2].basis).toBeUndefined();
    expect(h.every((x) => x.move === 1)).toBe(true);
    expect(notes).toEqual(["Our sources gave Q1 (Apr 8, 2026) and Q4 (Jan 13, 2026) the same EPS estimate and actual, which two reports never share. We can't tell which report they belong to, so they're not shown or counted."]);
  });
  it("a row our own sources verified keeps its pair; only the copy is blanked", () => {
    const h = [r("2026-10-09", "Q3", 1.7725, 1.72), r("2026-04-08", "Q1", 0.5783, 0.64), r("2026-01-13", "Q4", 0.5783, 0.64)];
    const { rows, notes } = blankRepeatedPairs(h, new Set([h[1]]));
    expect(rows).toEqual([h[2]]);
    expect([h[1].epsE, h[1].epsA]).toEqual([0.5783, 0.64]);
    expect([h[2].epsE, h[2].epsA]).toEqual([null, null]);
    expect(notes).toEqual(["Our sources gave Q4 (Jan 13, 2026) the EPS estimate and actual of Q1 (Apr 8, 2026), so that figure isn't shown or counted."]);
    // Two verified rows: our own sources stand, nothing blanked.
    const k = [r("2026-04-08", "Q1", 0.5, 0.6), r("2026-01-13", "Q4", 0.5, 0.6)];
    expect(blankRepeatedPairs(k, new Set(k))).toEqual({ rows: [], notes: [] });
  });
  it("two separate repeats get one note each", () => {
    const h = [r("2026-10-01", "Q3", 1, 1.1), r("2026-07-01", "Q2", 2, 2.2), r("2026-04-01", "Q1", 1, 1.1), r("2026-01-01", "Q4", 2, 2.2)];
    const { rows, notes } = blankRepeatedPairs(h);
    expect(rows.length).toBe(4);
    expect(notes.length).toBe(2);
    expect(notes[0]).toMatch(/^Our sources gave Q3 \(Oct 1, 2026\) and Q1 \(Apr 1, 2026\) the same/);
    expect(notes[1]).toMatch(/^Our sources gave Q2 \(Jul 1, 2026\) and Q4 \(Jan 1, 2026\) the same/);
  });
  it("a shared actual or a shared estimate alone is no repeat; nulls and own-currency rows never match", () => {
    const h = [r("2026-10-01", "Q3", 1, 1.1), r("2026-07-01", "Q2", 1, 1.2), r("2026-04-01", "Q1", 0.9, 1.1), r("2026-01-01", "Q4", null, 1.1), r("2025-10-01", "Q3", 1, 1.1, { cur: "EUR" })];
    expect(repeatedPairRows(h)).toEqual([]);
    expect(blankRepeatedPairs(h)).toEqual({ rows: [], notes: [] });
  });
  it("the recorded fixture sheets hold no repeated pair", () => {
    for (const t of [NVDA, NIO] as any[]) expect(repeatedPairRows(t.history ?? [])).toEqual([]);
  });
});
