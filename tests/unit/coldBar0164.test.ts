import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import estSnapshotsFile from "../../data/est-snapshots.json" with { type: "json" };
import { epsVerdict } from "../../shared/compare";
import { committedBar, type EstSnapshotsFile } from "../../shared/estSnapshots";
import type { EarningsEvent } from "../../shared/types";
import settledFile from "../../data/settled-figures.json" with { type: "json" };

// 0168: LULU's Dec 8 report is now settled from its 8-K ($1.18 graded, $1.74 printed), which outranks every bar this file
// exercises. These cases stand for any report the release hasn't settled, so they run without that entry (0161's pattern).
const SETTLED = settledFile as unknown as Record<string, unknown[] | undefined>;
let settledLulu: unknown[] | undefined;
beforeEach(() => { settledLulu = SETTLED.LULU; delete SETTLED.LULU; });
afterEach(() => { if (settledLulu) SETTLED.LULU = settledLulu; });

// 0164 bounce 1 (critic 2026-12-12 07:00): the first, cold read of the Dec 7–13 chunk graded LULU against Nasdaq's $0.99
// (`pr: "n"`) and GME against $0.20, and so did every 31-day range, although the committed bars (1.1296, 0.298) are
// bundled in the worker. Both are company-dated Dec 8 rows the feed dates elsewhere (LULU Dec 9, GME Dec 7). `snap:est`
// reads production's API, which never shows `sd`, so it files a moved row's bar under the company's day (Dec 8), while
// `preReportMoved` looked only under the feed's day (`sd`). A warm colo hid it with its own snapshot of the feed's day.
// The committed bar is now found under either day, before any colo copy.

// Unit setup mocks the bundle empty: lay the real file's days over it, as the deployed worker bundles it.
const BUNDLE = estSnapshotsFile as unknown as EstSnapshotsFile;
const REAL = JSON.parse(readFileSync(new URL("../../data/est-snapshots.json", import.meta.url), "utf8")) as EstSnapshotsFile;
const DAY = "2026-12-08";

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
const HIST = [nqh("Jul 2026", "9/4/2026", 1.0, "0.95"), nqh("Apr 2026", "6/5/2026", 0.9, "0.85"), nqh("Jan 2026", "3/26/2026", 1.6, "1.5"), nqh("Oct 2025", "12/11/2025", 1.1, "1.0")];
// The feed as production serves it: LULU on Dec 9 after the close, GME on Mon Dec 7, both with no actual on that day.
const FEED = [
  { symbol: "LULU", date: "2026-12-09", hour: "amc", quarter: 3, year: 2027, epsEstimate: 1.1296, epsActual: null, revenueEstimate: 2361046836, revenueActual: null },
  { symbol: "GME", date: "2026-12-07", hour: "", quarter: 3, year: 2027, epsEstimate: 0.298, epsActual: null, revenueEstimate: 779332836, revenueActual: null },
];
// Nasdaq's Dec 8 day calendar: its own consensus and the judged actuals.
const NQ_DAY_ROWS = [
  { symbol: "LULU", epsForecast: "$0.99", eps: "$1.18", surprise: "19.19" },
  { symbol: "GME", epsForecast: "$0.20", eps: "$0.30", surprise: "50" },
];

// The sheet's `symbol=` copy: future dates only by default.
let symFeed = FEED, symFrom = "2026-12-12";
beforeEach(() => {
  waits = [];
  symFeed = FEED; symFrom = "2026-12-12";
  Object.assign(BUNDLE.days, structuredClone(REAL.days));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T09:00:00Z"));
  // A cold colo: no `nq:cal:v3`, no `EST(day)`, no day caches.
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: HIST } } }));
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/calendar/earnings")) {
      return new Response(JSON.stringify({ data: { rows: url.searchParams.get("date") === DAY ? NQ_DAY_ROWS : null } }));
    }
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "9";
      return new Response(JSON.stringify({ earningsCalendar: (sym ? symFeed : FEED).filter((r) => (sym ? r.symbol === sym && r.date >= symFrom : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "x", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); for (const d of Object.keys(REAL.days)) delete BUNDLE.days[d]; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const rows = async (from: string, to: string) => ((await get(`/api/calendar?from=${from}&to=${to}`)).events as EarningsEvent[]);

describe("0164 bounce 1: a moved row's committed bar is found under the company's day too", () => {
  it("committedBar: the feed's day first, then the company's", () => {
    const f: EstSnapshotsFile = { days: { [DAY]: { LULU: { eE: 1.1296, rE: 2 } }, "2026-12-09": { ADBE: { eE: 6, rE: null } } } };
    expect(committedBar(f, "LULU", DAY, "2026-12-09")).toEqual({ eE: 1.1296, rE: 2 });
    expect(committedBar(f, "LULU", DAY)).toEqual({ eE: 1.1296, rE: 2 });
    expect(committedBar(f, "ADBE", DAY, "2026-12-09")).toEqual({ eE: 6, rE: null });
    expect(committedBar(f, "GME", DAY, "2026-12-07")).toBeUndefined();
    // Both days filed: the feed's day wins (where the calendar's own snapshot step records it).
    const both: EstSnapshotsFile = { days: { [DAY]: { X: { eE: 1, rE: null } }, "2026-12-09": { X: { eE: 2, rE: null } } } };
    expect(committedBar(both, "X", DAY, "2026-12-09")?.eE).toBe(2);
    // Review: a thin entry the caller refuses under the feed's day doesn't hide a usable one under the company's.
    const thin: EstSnapshotsFile = { days: { [DAY]: { X: { eE: 1, rE: 5 } }, "2026-12-09": { X: { eE: 2, rE: null } } } };
    expect(committedBar(thin, "X", DAY, "2026-12-09", (b) => b.rE != null)).toEqual({ eE: 1, rE: 5 });
    expect(committedBar(thin, "X", DAY, "2026-12-09", () => false)).toBeUndefined();
  });

  it("the real file files LULU and GME under Dec 8, their company day (snap:est never sees `sd`)", () => {
    expect(BUNDLE.days[DAY]?.LULU?.eE).toBe(1.1296);
    expect(BUNDLE.days[DAY]?.GME?.eE).toBe(0.298);
    expect(BUNDLE.days["2026-12-09"]?.LULU).toBeUndefined();
    expect(BUNDLE.days["2026-12-07"]?.GME).toBeUndefined();
  });

  it.each([
    ["the client's 7-day chunk", "2026-12-07", "2026-12-13"],
    ["a 31-day range", "2026-12-01", "2026-12-31"],
    ["a chunk without LULU's feed day", "2026-12-07", "2026-12-08"],
  ])("first cold read of %s: LULU 1.1296 and GME 0.298, pr s", async (_n, from, to) => {
    const ev = await rows(from, to);
    const lulu = ev.find((e) => e.s === "LULU")!, gme = ev.find((e) => e.s === "GME")!;
    expect(lulu).toMatchObject({ d: DAY, eE: 1.1296, eA: 1.18, pr: "s" });
    expect(gme).toMatchObject({ d: DAY, eE: 0.298, eA: 0.3, pr: "s" });
    expect(gme.ob).toBeUndefined();
    expect(epsVerdict(lulu).v).toBe("beat");
  });

  // 0168 review: with LULU's 8-K entry in place (the deployed state), every cold read carries the release's pair, the
  // printed $1.74 and the release's revenue, whichever chunk the client asks for.
  it.each([
    ["the client's 7-day chunk", "2026-12-07", "2026-12-13"],
    ["a 31-day range", "2026-12-01", "2026-12-31"],
    ["a chunk without LULU's feed day", "2026-12-07", "2026-12-08"],
  ])("0168: first cold read of %s with LULU settled: $1.18 vs $1.1296, pA 1.74, rA from the release", async (_n, from, to) => {
    SETTLED.LULU = settledLulu;
    const lulu = (await rows(from, to)).find((e) => e.s === "LULU")!;
    expect(lulu).toMatchObject({ d: DAY, eE: 1.1296, eA: 1.18, pA: 1.74, rA: 2343394000 });
    expect(epsVerdict(lulu).v).toBe("beat");
  });

  it("a warm colo whose own snapshot of the feed's day differs still grades the committed bar", async () => {
    const c = (globalThis as any).caches.default as MemCache;
    const EST = (d: string) => `https://cache.metaphases.internal/${encodeURIComponent(`est:v1:${d}`)}`;
    c.store.set(EST("2026-12-09"), JSON.stringify({ LULU: { eE: 1.2, rE: 2361046836 } }));
    c.store.set(EST("2026-12-07"), JSON.stringify({ GME: { eE: 0.25, rE: 779332836 } }));
    const ev = await rows("2026-12-07", "2026-12-13");
    expect(ev.find((e) => e.s === "LULU")).toMatchObject({ eE: 1.1296, pr: "s" });
    expect(ev.find((e) => e.s === "GME")).toMatchObject({ eE: 0.298, pr: "s" });
  });

  it("the sheet grades the same bar on a colo with no snapshot of its own (after the grid's one calendar read)", async () => {
    // The sheet reads Nasdaq's day copy from the cache only (0157), so it follows the grid's read on that colo.
    await rows("2026-12-07", "2026-12-13");
    const lulu = (await get("/api/ticker/LULU")).justReported;
    expect(lulu).toMatchObject({ date: DAY, epsE: 1.1296, epsA: 1.18 });
    const gme = (await get("/api/ticker/GME")).justReported;
    expect(gme).toMatchObject({ date: DAY, epsE: 0.298 });
  });
});

describe("0164 bounce 1: once Nasdaq's history lists the report", () => {
  it("the sheet's history grades the committed bar, not the feed's revised estimate or Nasdaq's consensus", async () => {
    HIST.unshift(nqh("Oct 2026", "12/8/2026", 1.18, "0.99"));
    // The sheet's `symbol=` copy still holds the feed's Dec 9 row, its estimate revised after the print ($1.15).
    symFeed = [{ ...FEED[0], epsEstimate: 1.15 }, FEED[1]]; symFrom = "2026-12-01";
    try {
      const t = await get("/api/ticker/LULU");
      expect(t.justReported).toMatchObject({ date: DAY, epsE: 1.1296, epsA: 1.18 });
      expect(t.history.find((x: any) => x.date === DAY)).toMatchObject({ epsE: 1.1296, epsA: 1.18 });
    } finally { HIST.shift(); }
  });
});
