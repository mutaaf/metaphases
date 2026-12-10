import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import estSnapshotsFile from "../../data/est-snapshots.json" with { type: "json" };
import { epsVerdict } from "../../shared/compare";
import { harvestSnapshots, pruneSnapshots, validateEstSnapshots, withBundledSnap, type EstSnapshotsFile } from "../../shared/estSnapshots";
import { justResult } from "../../shared/reported";
import type { EarningsEvent } from "../../shared/types";

// 0158 bounce 2: the critic's 2026-12-10 19:00 check. Ciena reported Dec 10 before the open ($1.89, company-dated). Of 10
// cache-busted calendar reads, 8 (EWR) graded it against the feed's pre-report snapshot, $2.1299 (`pr: "s"`, a miss of
// 11%, as the sheet said), and 2 (DFW) against Nasdaq's $1.76 (`pr: "n"`, `nA: null`, pending). The snapshot is a
// per-colo cache entry, and DFW never recorded one. The committed bars (`data/est-snapshots.json`) are read first by
// every colo, so one report has one bar whichever colo answers.

const DAY = "2026-12-10";
const BAR = { eE: 2.1299, rE: 1794467956 };
const BUNDLE = estSnapshotsFile as unknown as EstSnapshotsFile;

describe("0158 bounce 2: the committed pre-report bars", () => {
  it("the real file is valid", () => {
    const real = JSON.parse(readFileSync(new URL("../../data/est-snapshots.json", import.meta.url), "utf8")) as EstSnapshotsFile;
    expect(validateEstSnapshots(real)).toEqual([]);
    expect(real.days[DAY]?.CIEN).toEqual(BAR); // seeded from EWR's snapshot (critic 2026-12-10 19:00)
  });

  it("the committed bar wins over a colo's own; a colo's own fills the rest", () => {
    const file: EstSnapshotsFile = { days: { [DAY]: { CIEN: BAR } } };
    expect(withBundledSnap({ CIEN: { eE: 2.2, rE: 1.8e9 }, BIRK: { eE: 0.4, rE: 5e8 } }, file, DAY)).toEqual({ CIEN: BAR, BIRK: { eE: 0.4, rE: 5e8 } });
    expect(withBundledSnap({ BIRK: { eE: 0.4, rE: 5e8 } }, file, "2026-12-11")).toEqual({ BIRK: { eE: 0.4, rE: 5e8 } });
    // A committed entry missing a figure the colo's own has doesn't replace it (snapIsBar would refuse it).
    const thin: EstSnapshotsFile = { days: { [DAY]: { CIEN: { eE: 2.1299, rE: null } } } };
    expect(withBundledSnap({ CIEN: { eE: 2.2, rE: 1.8e9 } }, thin, DAY).CIEN).toEqual({ eE: 2.2, rE: 1.8e9 });
    expect(withBundledSnap({}, thin, DAY).CIEN).toEqual({ eE: 2.1299, rE: null });
  });

  it("harvest: before the print the newest estimate; after it only a colo's snapshot", () => {
    const file: EstSnapshotsFile = { days: { "2026-12-11": { AAA: { eE: 1, rE: null } }, [DAY]: { BBB: { eE: 3, rE: null } } } };
    const ev = (s: string, d: string, x: Partial<EarningsEvent> = {}) => ({ s, d, h: "", q: 4, y: 2026, eE: 1.1, eA: null, rE: null, rA: null, t: 1, ...x }) as EarningsEvent;
    const wrote = harvestSnapshots(file, [
      ev("AAA", "2026-12-11"), // a newer pre-report estimate replaces the older one
      ev("BBB", DAY, { eE: 3.3 }), // report day: never replaced
      ev("CCC", DAY), // report day, no actual in the feed yet: never (a morning release may be out, the feed revised)
      ev("DDD", "2026-12-09", { eA: 1.2, pr: "s" }), // a colo's snapshot: added
      ev("EEE", "2026-12-09", { eA: 1.2, pr: "n" }), // Nasdaq's estimate: never
      ev("FFF", "2026-12-09", { eA: 1.2 }), // the feed's current estimate after the print: never
      ev("GGG", "2026-12-16", { sd: "2026-12-15" }), // a moved row: under its feed day
      ev("HHH", "2026-12-11", { ns: 1 } as Partial<EarningsEvent>), // a Nasdaq fill: never
      ev("III", "2026-11-20", { eA: 1.2, pr: "s" }), // older than the harvest window
      ev("JJJ", DAY, { sd: "2026-12-11" }), // reports today from tomorrow's feed day: may be out already, never
    ], DAY);
    expect(wrote.sort()).toEqual(["2026-12-09 DDD", "2026-12-11 AAA", "2026-12-15 GGG"]);
    expect(file.days[DAY].BBB.eE).toBe(3);
    expect(file.days["2026-12-11"].AAA.eE).toBe(1.1);
    expect(validateEstSnapshots(file)).toEqual([]);
    // A read missing a figure keeps the stored one.
    file.days["2026-12-11"].AAA = { eE: 1.1, rE: 5e8 };
    harvestSnapshots(file, [ev("AAA", "2026-12-11", { eE: 1.2, rE: null })], DAY);
    expect(file.days["2026-12-11"].AAA).toEqual({ eE: 1.2, rE: 5e8 });
    pruneSnapshots(file, "2027-04-20");
    expect(Object.keys(file.days)).toEqual([]);
    expect(validateEstSnapshots({ days: { "12/10": { cien: { eE: "x", rE: null } } } } as any).length).toBe(3);
  });
});

// Through the worker, as two colos: one that recorded the snapshot before the print, one that didn't.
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
let nqHist: any[] = [];
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
const OLDER = [nqh("Jul 2026", "9/3/2026", 1.35, "1.1"), nqh("Apr 2026", "6/4/2026", 1.2, "1.0"), nqh("Jan 2026", "3/5/2026", 1.1, "0.9"), nqh("Oct 2025", "12/11/2025", 0.9, "0.8")];
// The feed after the print: Ciena's $1.89 against the feed's $2.1299 (as DFW's one unswapped read showed it).
const FEED = { symbol: "CIEN", date: DAY, hour: "bmo", quarter: 4, year: 2026, epsEstimate: 2.1299, epsActual: 1.89, revenueEstimate: 1794467956, revenueActual: 1797580000 };
// Nasdaq's Dec 10 copy: the forecast, no judged actual yet.
const NQ_DAY = { e: { CIEN: 1.76 }, a: null };

function colo(snapshot: boolean) {
  cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  cache.store.set(CAL(`nq:cal:v3:${DAY}`), JSON.stringify(NQ_DAY));
  if (snapshot) cache.store.set(CAL(`est:v1:${DAY}`), JSON.stringify({ CIEN: BAR }));
}

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T20:00:00Z"));
  nqHist = [...OLDER];
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqHist } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "9";
      const rows = [FEED].filter((r) => (sym ? r.symbol === sym && r.date >= DAY : r.date >= from && r.date <= to));
      return new Response(JSON.stringify({ earningsCalendar: rows }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Ciena Corporation", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete BUNDLE.days[DAY]; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const calRow = async () => ((await get("/api/calendar?from=2026-12-07&to=2026-12-13")).events as EarningsEvent[]).find((e) => e.s === "CIEN" && e.d === DAY)!;
const read = async () => ({ row: await calRow(), sheet: (await get("/api/ticker/CIEN")).justReported });

describe("0158 bounce 2 through the worker: CIEN reads one bar on every colo", () => {
  it("review: before the print the record step writes the colo's own copy once, never the committed bars", async () => {
    // Dec 9, CIEN still ahead: the committed bar is $2.10 (an earlier Keeper run), the feed now says $2.1299.
    vi.setSystemTime(new Date("2026-12-09T20:00:00Z"));
    BUNDLE.days[DAY] = { CIEN: { eE: 2.1, rE: 1.79e9 }, ZZZ: { eE: 1, rE: null } };
    const feed = { ...FEED, epsActual: null, revenueActual: null };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: [feed] }));
      return new Response(JSON.stringify({ data: { rows: null } }));
    }));
    colo(false);
    let puts = 0;
    const put = cache.put.bind(cache);
    cache.put = async (req: Request, res: Response) => { if (req.url === CAL(`est:v1:${DAY}`)) puts++; return put(req, res); };
    await get(`/api/calendar?from=${DAY}&to=${DAY}`);
    expect(JSON.parse(cache.store.get(CAL(`est:v1:${DAY}`))!)).toEqual({ CIEN: { eE: 2.1299, rE: 1794467956 } });
    expect(puts).toBe(1);
  });

  it("without a committed bar, the colos disagree (the failure the critic saw)", async () => {
    colo(true);
    const ewr = await read();
    colo(false);
    const dfw = await read();
    expect(ewr.row).toMatchObject({ eE: 2.1299, pr: "s" });
    expect(dfw.row).toMatchObject({ eE: 1.76, pr: "n", nA: null });
  });

  it.each([[true], [false]])("with the committed bar (colo snapshot: %s): $2.1299 → $1.89, a miss, on the calendar and the sheet", async (snapshot) => {
    BUNDLE.days[DAY] = { CIEN: BAR };
    colo(snapshot);
    const { row, sheet } = await read();
    expect(row).toMatchObject({ eE: 2.1299, eA: 1.89, pr: "s" });
    expect(row.nA).toBeUndefined();
    expect(epsVerdict(row).v).toBe("miss");
    expect(sheet).toMatchObject({ date: DAY, epsE: 2.1299, epsA: 1.89 });
    expect(justResult(sheet).text).toMatch(/^(Missed|Below)/);
  });

  it("a colo whose own snapshot drifted still reads the committed bar", async () => {
    BUNDLE.days[DAY] = { CIEN: BAR };
    colo(false);
    cache.store.set(CAL(`est:v1:${DAY}`), JSON.stringify({ CIEN: { eE: 2.15, rE: 1.8e9 } }));
    const { row, sheet } = await read();
    expect(row.eE).toBe(2.1299);
    expect(sheet.epsE).toBe(2.1299);
  });
});
