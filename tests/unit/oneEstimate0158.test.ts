import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { epsVerdict, fillMovedFigures, moveEstimatesDisagree, pickConsensus } from "../../shared/compare";
import { applyToEvents, type DateOverrides } from "../../shared/dateOverrides";
import { justResult } from "../../shared/reported";
import { tickerShareTitle } from "../../shared/pending";
import type { EarningsEvent } from "../../shared/types";
import settledFile from "../../data/settled-figures.json" with { type: "json" };

// 0168: LULU's Dec 8 report is now settled from its 8-K ($1.18 graded, $1.74 printed), which outranks every bar this file
// exercises. These cases stand for any report the release hasn't settled, so they run without that entry (0161's pattern).
const SETTLED = settledFile as unknown as Record<string, unknown[] | undefined>;
let settledLulu: unknown[] | undefined;
beforeEach(() => { settledLulu = SETTLED.LULU; delete SETTLED.LULU; });
afterEach(() => { if (settledLulu) SETTLED.LULU = settledLulu; });

// 0158: the critic's 2026-12-09 19:00 check. The calendar filled lululemon's company-dated Dec 8 row with Nasdaq's pair
// whole ($0.99 → $1.18, "beat by 19%") while the sheet graded the same $1.18 against the feed's pre-report snapshot
// ($1.1296, "beat by 4%"); GameStop read +50% on the row ($0.20) and +1% on the sheet ($0.298). One report, one estimate,
// one verdict: the fill takes the snapshot the sheet takes (`EST` of the feed's day), and with no snapshot a feed estimate
// that isn't Nasdaq's figure leaves the report ungraded on both surfaces.

const SRC = "https://corporate.lululemon.com/newsroom/press-releases/2026/11-24-2026-113020277";
const row = (s: string, eE: number | null, extra: Partial<EarningsEvent> = {}): EarningsEvent =>
  ({ s, d: "2026-12-08", h: "", q: 3, y: 2027, eE, eA: null, rE: 2.4e9, rA: null, t: 1, o: SRC, ...extra });
const NQ = { e: { LULU: 0.99, GME: 0.2, THO: 0.17 }, a: { LULU: 1.18, GME: 0.3, THO: 0.03 } };
const nqRow = (s: "LULU" | "GME" | "THO") => ({ estimate: NQ.e[s], actual: NQ.a[s], surprisePct: null });

describe("0158 fillMovedFigures and pickConsensus agree on one report", () => {
  it("with the pre-report snapshot, both grade against it (LULU $1.1296, a beat of 4%)", () => {
    const snap = { eE: 1.1296, rE: 2.47e9 };
    const [e] = fillMovedFigures([row("LULU", 1.15, { sd: "2026-12-09" })], "2026-12-08", NQ, () => true, undefined, (x) => (x.sd === "2026-12-09" ? snap : undefined));
    const sheet = pickConsensus(nqRow("LULU"), { estimate: 1.15, actual: null }, snap.eE);
    expect(e).toMatchObject({ eE: 1.1296, eA: 1.18, rE: 2.47e9, pr: "s" });
    expect(e.sd).toBeUndefined();
    expect(sheet.epsE).toBe(e.eE);
    expect(epsVerdict(e)).toMatchObject({ v: "beat" });
    expect(Math.round(epsVerdict(e).pct!)).toBe(4);
  });

  it("with no snapshot and estimates on one figure, both grade Nasdaq's pair (LULU $0.99)", () => {
    const [e] = fillMovedFigures([row("LULU", 1.1296)], "2026-12-08", NQ, () => true, undefined, () => undefined);
    const sheet = pickConsensus(nqRow("LULU"), { estimate: 1.1296, actual: null }, null);
    expect(e).toMatchObject({ eE: 0.99, eA: 1.18, pr: "n" });
    expect(e.ob).toBeUndefined();
    expect(sheet.epsE).toBe(0.99);
    expect(moveEstimatesDisagree(1.1296, 0.99)).toBe(false);
  });

  it("with no snapshot and a feed estimate that isn't Nasdaq's figure, the row is never graded (GME $0.298 vs $0.20)", () => {
    const [e] = fillMovedFigures([row("GME", 0.298, { rE: null })], "2026-12-08", NQ, () => true, undefined, () => undefined);
    expect(e).toMatchObject({ eE: 0.2, eA: 0.3, pr: "n", ob: 1 });
    expect(epsVerdict(e).v).toBe("not-comparable");
    expect(moveEstimatesDisagree(0.298, 0.2)).toBe(true);
    expect(moveEstimatesDisagree(-0.0017, -0.01)).toBe(false); // KSS (0120): a cent apart near zero is one figure
    expect(moveEstimatesDisagree(null, 0.2)).toBe(false); // no feed estimate: no evidence
  });

  it("bounce 1 (THO): a snapshot pair that can't be graded gives way to Nasdaq's own pair, as on the sheet ($0.17, not $0.158)", () => {
    const snap = { eE: 0.158, rE: 2.28e9 };
    const [e] = fillMovedFigures([row("THO", 0.158, { sd: "2026-12-09", rE: 2.28e9 })], "2026-12-08", NQ, () => true, undefined, () => snap);
    const sheet = pickConsensus(nqRow("THO"), { estimate: 0.158, actual: null }, snap.eE);
    // The sheet's 0120 rule: Finnhub's (snapshot) pair against Nasdaq's actual can't be judged, so Nasdaq's own pair stands.
    expect(epsVerdict({ eA: sheet.epsA, eE: sheet.epsE, nE: 0.17 }).v).toBe("not-comparable");
    const settled = pickConsensus(nqRow("THO"), undefined);
    expect(e).toMatchObject({ eE: settled.epsE, eA: 0.03, pr: "n" });
    expect(e.eE).toBe(0.17);
    expect(e.ob).toBeUndefined();
    expect(epsVerdict(e).v).toBe("miss");
  });

  it("bounce 1 review: the swap follows the sheet's test even when Nasdaq's own pair can't be graded either", () => {
    const nq = { e: { X: 0.4 }, a: { X: -0.2 } };
    const snap = { eE: 0.5, rE: 1e9 };
    const [e] = fillMovedFigures([row("X", 0.5, { rE: 1.1e9 })], "2026-12-08", nq, () => true, undefined, () => snap);
    expect(epsVerdict({ eA: -0.2, eE: 0.5, nE: 0.4 }).v).toBe("not-comparable"); // the sheet swaps to Nasdaq's pair here (0120)
    expect(e).toMatchObject({ eE: 0.4, eA: -0.2, rE: 1e9, pr: "n" }); // one estimate, and the pre-report revenue bar
    expect(epsVerdict(e).v).toBe("not-comparable");
  });

  it("a snapshot in another unit or missing a figure the row has isn't the bar (snapIsBar, as on the sheet)", () => {
    const [e] = fillMovedFigures([row("LULU", 1.1296)], "2026-12-08", NQ, () => true, undefined, () => ({ eE: 1.1296, rE: null }));
    expect(e).toMatchObject({ eE: 0.99, pr: "n" });
  });

  it("a non-dollar row still takes Nasdaq's pair whole, in dollars (0097)", () => {
    const [e] = fillMovedFigures([row("LULU", 8.1)], "2026-12-08", NQ, () => false, undefined, () => ({ eE: 8.1, rE: 2.4e9 }));
    expect(e).toMatchObject({ eE: 0.99, eA: 1.18, ec: "USD", rE: null });
  });

  it("applyToEvents keeps the feed's day of a moved row (`sd`), where its snapshot was recorded", () => {
    const ov: DateOverrides = { LULU: { date: "2026-12-08", quarter: 3, year: 2027, source: SRC, checked: "2026-11-29" } } as DateOverrides;
    const feed = { ...row("LULU", 1.1296), d: "2026-12-09", h: "amc", o: undefined };
    const [moved] = applyToEvents([feed], ov, "2026-12-07", "2026-12-11", "2026-12-09");
    expect(moved).toMatchObject({ d: "2026-12-08", sd: "2026-12-09" });
    const [same] = applyToEvents([{ ...feed, d: "2026-12-08" }], ov, "2026-12-07", "2026-12-11", "2026-12-09");
    expect(same.sd).toBeUndefined();
  });

  it("the sheet's just-reported card, Read and unfurl say 'Different basis' for a marked pair", () => {
    const j = { date: "2026-12-08", session: "" as const, quarter: 3, year: 2027, epsE: 0.2, epsA: 0.3, currency: "USD", same: "nasdaq" as const, ob: 1 as const };
    expect(justResult(j).text).toBe("Different basis");
    expect(tickerShareTitle("GME", "GameStop Corp.", null, j)).toBe("GME reported Q3: $0.30 a share vs $0.20 expected · Metaphases"); // the row's estimate, ungraded
  });
});

// Through the worker: /api/calendar and /api/ticker/S on Dec 9, Nasdaq's Dec 8 per-date copy cached (nq:cal:v3).
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const CAL = (k: string) => `https://cache.metaphases.internal/${encodeURIComponent(k)}`;
let cache: MemCache;
let nqSurprise: Record<string, any[]> = {};
let feedRows: any[] = [];
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
const fh = (symbol: string, period: string, quarter: number, year: number, actual: number, estimate: number) => ({ period, quarter, year, actual, estimate, surprisePercent: ((actual - estimate) / Math.abs(estimate)) * 100, symbol });
const OLDER: Record<string, any[]> = {
  LULU: [nqh("Jul 2026", "9/3/2026", 2.06, "1.79"), nqh("Apr 2026", "6/4/2026", 1.69, "1.67"), nqh("Jan 2026", "3/26/2026", 5.0, "4.8"), nqh("Oct 2025", "12/4/2025", 2.5, "2.2")],
  GME: [nqh("Jul 2026", "9/9/2026", 0.25, "0.2"), nqh("Apr 2026", "6/10/2026", 0.17, "0.1"), nqh("Jan 2026", "3/24/2026", 0.6, "0.5"), nqh("Oct 2025", "12/9/2025", 0.24, "0.2")],
};
const FH: Record<string, any[]> = {
  LULU: [fh("LULU", "2026-07-31", 2, 2027, 2.06, 1.79), fh("LULU", "2026-04-30", 1, 2027, 1.69, 1.67), fh("LULU", "2026-01-31", 4, 2026, 5.0, 4.8), fh("LULU", "2025-10-31", 3, 2026, 2.5, 2.2)],
  GME: [fh("GME", "2026-07-31", 2, 2027, 0.25, 0.2), fh("GME", "2026-04-30", 1, 2027, 0.17, 0.1), fh("GME", "2026-01-31", 4, 2026, 0.6, 0.5), fh("GME", "2025-10-31", 3, 2026, 0.24, 0.2)],
};

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-09T15:00:00Z"));
  cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  nqSurprise = { ...OLDER };
  // The feed's own days: LULU Dec 9 after the close (the company said Dec 8), GME Dec 9 too (today: no snapshot is
  // recorded from report day on, and `symbol=` still lists it).
  feedRows = [
    { symbol: "LULU", date: "2026-12-09", hour: "amc", quarter: 3, year: 2027, epsEstimate: 1.15, epsActual: null, revenueEstimate: 2.47e9, revenueActual: null },
    { symbol: "GME", date: "2026-12-09", hour: "", quarter: 3, year: 2027, epsEstimate: 0.298, epsActual: null, revenueEstimate: 9.9e8, revenueActual: null },
    { symbol: "THO", date: "2026-12-09", hour: "bmo", quarter: 1, year: 2027, epsEstimate: 0.158, epsActual: null, revenueEstimate: 2.28e9, revenueActual: null },
  ];
  cache.store.set(CAL("nq:cal:v3:2026-12-08"), JSON.stringify(NQ));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) {
      const sym = url.pathname.split("/")[3]?.toUpperCase() ?? "";
      return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise[sym] ?? [] } } }));
    }
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "9";
      return new Response(JSON.stringify({ earningsCalendar: feedRows.filter((r) => (sym ? r.symbol === sym && r.date >= "2026-12-09" : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH[url.searchParams.get("symbol") ?? ""] ?? []));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: url.searchParams.get("symbol"), currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const calRow = async (s: string) => ((await get("/api/calendar?from=2026-12-07&to=2026-12-11")).events as EarningsEvent[]).find((e) => e.s === s && e.d === "2026-12-08");
/** The sheet's grade for the report: the just-reported card when there is one, else the history row. */
const sheetPair = (r: any) => {
  const h = (r.history as any[]).find((x) => x.date === "2026-12-08");
  return { epsE: r.justReported?.epsE ?? h?.epsE, verdict: r.justReported ? justResult(r.justReported).text : h?.basis ? "Different basis" : h?.surprisePct > 0 ? "beat" : "miss" };
};
const setSnap = (day: string, s: Record<string, { eE: number | null; rE: number | null }>) => cache.store.set(CAL(`est:v1:${day}`), JSON.stringify(s));

describe("0158 through the worker: one estimate per report on the calendar and the sheet", () => {
  it("LULU with the feed day's pre-report snapshot, before Nasdaq's history lists the report", async () => {
    setSnap("2026-12-09", { LULU: { eE: 1.1296, rE: 2.47e9 } });
    const e = await calRow("LULU");
    expect(e).toMatchObject({ eE: 1.1296, eA: 1.18, pr: "s" });
    const r = await get("/api/ticker/LULU");
    expect(r.justReported).toMatchObject({ date: "2026-12-08", epsE: 1.1296, epsA: 1.18 });
    expect(justResult(r.justReported).text).toBe("Beat by 4%");
    expect(epsVerdict(e!).v).toBe("beat");
  });

  it.each([["2026-12-08", "2026-12-08"], ["2026-12-01", "2026-12-08"]])("LULU with the snapshot on a range that leaves out the feed's day (%s – %s)", async (from, to) => {
    setSnap("2026-12-09", { LULU: { eE: 1.1296, rE: 2.47e9 } });
    const e = ((await get(`/api/calendar?from=${from}&to=${to}`)).events as EarningsEvent[]).find((x) => x.s === "LULU" && x.d === "2026-12-08");
    expect(e).toMatchObject({ eE: 1.1296, eA: 1.18, pr: "s" });
    const r = await get("/api/ticker/LULU");
    expect(r.justReported.epsE).toBe(e!.eE);
  });

  it.each([["2026-12-08", "2026-12-08"], ["2026-12-01", "2026-12-08"]])("GME with no snapshot on a range that leaves out the feed's day (%s – %s): the feed's cached day still marks the basis", async (from, to) => {
    await get("/api/calendar?from=2026-12-09&to=2026-12-09"); // the feed's own day, cached as any read of it leaves it
    const e = ((await get(`/api/calendar?from=${from}&to=${to}`)).events as EarningsEvent[]).find((x) => x.s === "GME" && x.d === "2026-12-08");
    expect(e).toMatchObject({ eE: 0.2, eA: 0.3, ob: 1 });
    expect(epsVerdict(e!).v).toBe("not-comparable");
    expect((e as any).sd).toBeUndefined();
    const r = await get("/api/ticker/GME");
    expect(justResult(r.justReported).text).toBe("Different basis");
  });

  it("LULU with no snapshot anywhere: both surfaces grade Nasdaq's $0.99 (the feed's $1.15 is on the same figure)", async () => {
    const e = await calRow("LULU");
    expect(e).toMatchObject({ eE: 0.99, eA: 1.18, pr: "n" });
    expect(e!.ob).toBeUndefined();
    const r = await get("/api/ticker/LULU");
    expect(r.justReported).toMatchObject({ epsE: 0.99, epsA: 1.18 });
    expect(justResult(r.justReported).text).toBe("Beat by 19%");
  });

  it("LULU with the snapshot, once Nasdaq's history lists the report at $0.99", async () => {
    setSnap("2026-12-09", { LULU: { eE: 1.1296, rE: 2.47e9 } });
    nqSurprise.LULU = [nqh("Oct 2026", "12/8/2026", 1.18, "0.99"), ...OLDER.LULU];
    const e = await calRow("LULU");
    const r = await get("/api/ticker/LULU");
    expect(sheetPair(r).epsE).toBe(e!.eE);
    expect(e!.eE).toBe(1.1296);
  });

  it("bounce 1 (THO): snapshot $0.158 against Nasdaq's $0.17 → $0.03: both surfaces read $0.17, one verdict", async () => {
    setSnap("2026-12-09", { THO: { eE: 0.158, rE: 2.28e9 } });
    const e = await calRow("THO");
    const r = await get("/api/ticker/THO");
    expect(sheetPair(r).epsE).toBe(0.17);
    expect(e).toMatchObject({ eE: 0.17, eA: 0.03, pr: "n" });
    expect(epsVerdict(e!).v).toBe("miss");
    expect(epsVerdict({ eA: r.justReported.epsA, eE: r.justReported.epsE, same: r.justReported.same, ob: r.justReported.ob }).v).toBe("miss");
    expect(justResult(r.justReported).text).toBe("Below the estimate");
    expect(r.read[0]).toMatch(/\$0\.17 expected/);
    // Once Nasdaq's history lists the report, the sheet's 0120 swap gives the same $0.17.
    nqSurprise.THO = [nqh("Oct 2026", "12/8/2026", 0.03, "0.17")];
    const after = await get("/api/ticker/THO");
    expect(sheetPair(after).epsE).toBe(e!.eE);
  });

  it("GME with no snapshot and a feed estimate that isn't Nasdaq's: neither surface grades it", async () => {
    const e = await calRow("GME");
    expect(e).toMatchObject({ eE: 0.2, eA: 0.3, ob: 1 });
    expect(epsVerdict(e!).v).toBe("not-comparable");
    const before = await get("/api/ticker/GME");
    expect(before.justReported).toMatchObject({ epsE: 0.2, epsA: 0.3, ob: 1 });
    expect(justResult(before.justReported).text).toBe("Different basis");
    expect(before.read[0]).not.toMatch(/beat of/);
    nqSurprise.GME = [nqh("Oct 2026", "12/8/2026", 0.3, "0.2"), ...OLDER.GME];
    cache.store.clear(); cache.store.set(CAL("nq:cal:v3:2026-12-08"), JSON.stringify(NQ));
    const after = await get("/api/ticker/GME");
    const p = sheetPair(after);
    expect(p).toEqual({ epsE: 0.2, verdict: "Different basis" });
  });
});
