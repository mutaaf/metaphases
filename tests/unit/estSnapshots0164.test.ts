import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import estSnapshotsFile from "../../data/est-snapshots.json" with { type: "json" };
import { epsVerdict } from "../../shared/compare";
import { estSnapshotsAge, healthData } from "../../shared/dataFreshness";
import { EST_SNAPSHOT_STALE_TRADING_DAYS, snapshotsAsOf, validateEstSnapshots, type EstSnapshotsFile } from "../../shared/estSnapshots";
import { justResult } from "../../shared/reported";
import type { EarningsEvent } from "../../shared/types";
import settledFile from "../../data/settled-figures.json" with { type: "json" };

// 0168: LULU's Dec 8 report is now settled from its 8-K ($1.18 graded, $1.74 printed), which outranks every bar this file
// exercises. These cases stand for any report the release hasn't settled, so they run without that entry (0161's pattern).
const SETTLED = settledFile as unknown as Record<string, unknown[] | undefined>;
let settledLulu: unknown[] | undefined;
beforeEach(() => { settledLulu = SETTLED.LULU; delete SETTLED.LULU; });
afterEach(() => { if (settledLulu) SETTLED.LULU = settledLulu; });

// 0164: #318 made data/est-snapshots.json the one bar every colo grades against, but nobody ran `snap:est` after it,
// so last week's reports split by colo again: LULU Dec 8 read "a beat of 19%" against Nasdaq's $0.99 at DFW and "a
// beat of 4%" against the feed's pre-print $1.1296 at CMH; GME $0.298 (CMH) against $0.20 (DFW). The file is back-filled
// from CMH's snapshots, and /api/health now says when it stops growing.

const real = JSON.parse(readFileSync(new URL("../../data/est-snapshots.json", import.meta.url), "utf8")) as EstSnapshotsFile;

describe("0164: the committed bars cover last week", () => {
  it("the file is valid and holds the bars CMH graded Dec 7–9 against", () => {
    expect(validateEstSnapshots(real)).toEqual([]);
    expect(real.days["2026-12-08"]?.LULU).toEqual({ eE: 1.1296, rE: 2361046836 });
    expect(real.days["2026-12-08"]?.GME).toEqual({ eE: 0.298, rE: 779332836 });
    expect(real.days["2026-12-09"]?.CHWY?.eE).toBe(0.1893);
    expect(real.days["2026-12-09"]?.ADBE?.eE).toBe(6.4551);
    expect(real.days["2026-12-09"]?.CPB?.eE).toBe(0.4184);
    expect(real.days["2026-12-07"]?.TOL?.eE).toBe(4.9526);
  });

  // Production's calendar read on 2026-12-11 (CMH): the universe reports graded on a colo snapshot (`pr: "s"`) from
  // Dec 4 to Dec 11. Dec 4 and Dec 11 had none. Each one needs a committed bar, or the next colo grades another.
  const SNAPSHOT_GRADED: Record<string, string[]> = {
    "2026-12-07": ["TOL"],
    "2026-12-08": ["GME", "LULU"],
    "2026-12-09": ["ADBE", "CHWY", "CPB"],
    "2026-12-10": ["CIEN"],
  };
  it.each(Object.entries(SNAPSHOT_GRADED))("%s: every snapshot-graded report has a committed bar", (day, syms) => {
    for (const s of syms) expect(real.days[day]?.[s], `${day} ${s}`).toBeDefined();
  });

  it("every settled day the file spans (to Dec 10): each reported, snapshot-graded row (pr s) has its committed bar", () => {
    // settled-days is mocked empty in unit setup; read the real one from disk.
    const disk = JSON.parse(readFileSync(new URL("../../data/settled-days.json", import.meta.url), "utf8")) as { days: Record<string, EarningsEvent[]> };
    const first = Object.keys(real.days).sort()[0];
    const missing: string[] = [];
    for (const [d, rows] of Object.entries(disk.days)) {
      if (d < first) continue;
      // NIO Dec 1 carries `pr: "s"` with no figures (the report never came): no grade, so no bar needed.
      // Review: the span reviewed for 0164 only. A later settle:days run may see a colo snap:est never reached; that is
      // a ticket, not a red CI on the Keeper's PR.
      if (d > "2026-12-10") continue;
      for (const e of rows) {
        if (e.pr !== "s" || (e.eA == null && e.rA == null)) continue;
        const bar = real.days[e.sd ?? e.d]?.[e.s];
        if (!bar) missing.push(`${d} ${e.s}`);
        // A settled grade on another bar than the committed one is the colo split itself.
        else if (bar.eE !== (e.eE ?? null)) missing.push(`${d} ${e.s}: settled ${e.eE}, committed ${bar.eE}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

describe("0164: /api/health reports the bars' age", () => {
  it("asOf is the later of the newest past entry and the last harvest; stale after 2 trading days", () => {
    expect(EST_SNAPSHOT_STALE_TRADING_DAYS).toBe(2);
    const f: EstSnapshotsFile = { days: { "2026-12-03": { A: { eE: 1, rE: null } }, "2026-12-16": { B: { eE: 1, rE: null } } } };
    expect(snapshotsAsOf(f, "2026-12-11")).toBe("2026-12-03");
    // The critic's day: newest past entry Dec 3 (Thu), 6 trading days by Dec 11. Stale.
    expect(estSnapshotsAge(f, "2026-12-11")).toEqual({ name: "est_snapshots", asOf: "2026-12-03", ageDays: 8, stale: true });
    expect(estSnapshotsAge(f, "2026-12-07").stale).toBe(false); // Fri, Mon: 2 trading days
    expect(estSnapshotsAge(f, "2026-12-08").stale).toBe(true); // 3
    // A run in a quiet week records its day.
    expect(estSnapshotsAge({ ...f, harvested: "2026-12-10" }, "2026-12-11")).toMatchObject({ asOf: "2026-12-10", stale: false });
    // A future harvest stamp never counts.
    expect(snapshotsAsOf({ ...f, harvested: "2026-12-20" }, "2026-12-11")).toBe("2026-12-03");
    // Review: bars harvested ahead don't keep an unrefreshed file fresh as their days arrive. Harvested Dec 4, the
    // Dec 16 entry has passed by Dec 17, yet nobody has run snap:est for 9 trading days.
    expect(estSnapshotsAge({ ...f, harvested: "2026-12-04" }, "2026-12-17")).toMatchObject({ asOf: "2026-12-04", stale: true });
    expect(estSnapshotsAge({ days: {}, harvested: "2026-12-20" }, "2026-12-23")).toMatchObject({ asOf: "2026-12-20", stale: true }); // Sun → Wed: 3 trading days (Dec 21-23); pinned, so a fresh harvest of the real file never moves it
    expect(estSnapshotsAge({ days: {} }, "2026-12-11")).toEqual({ name: "est_snapshots", asOf: null, ageDays: null, stale: true });
    expect(validateEstSnapshots({ days: {}, harvested: "Dec 11" })).toEqual(["harvested: not a YYYY-MM-DD day"]);
  });

  it("holidays don't count: Christmas week", () => {
    expect(estSnapshotsAge({ days: {}, harvested: "2026-12-23" }, "2026-12-28").stale).toBe(false); // Thu 24, Mon 28
  });

  it("the committed file is fresh on the day it was back-filled; healthData names it when stale", () => {
    expect(estSnapshotsAge(real, "2026-12-11").stale).toBe(false);
    const h = healthData({ asOf: "2026-12-06" }, { A: { mcAt: "2026-12-04" } }, "2026-12-11", { days: { "2026-12-03": { A: { eE: 1, rE: null } } } });
    expect(h.data.map((x) => x.name)).toEqual(["etf_holdings", "universe", "est_snapshots"]);
    expect(h.stale).toEqual(["est_snapshots"]);
  });
});

// Through the worker: LULU Dec 8 on a colo with no snapshot of its own (DFW). Nasdaq's day copy reads $0.99 / $1.18.
const DAY = "2026-12-08";
const BUNDLE = estSnapshotsFile as unknown as EstSnapshotsFile;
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
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
const HIST = [nqh("Jul 2026", "9/4/2026", 1.0, "0.95"), nqh("Apr 2026", "6/5/2026", 0.9, "0.85"), nqh("Jan 2026", "3/26/2026", 1.6, "1.5"), nqh("Oct 2025", "12/11/2025", 1.1, "1.0")];
const FEED = { symbol: "LULU", date: DAY, hour: "amc", quarter: 3, year: 2026, epsEstimate: 1.1296, epsActual: 1.18, revenueEstimate: 2361046836, revenueActual: 2400000000 };

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-09T20:00:00Z"));
  const cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  cache.store.set(CAL(`nq:cal:v3:${DAY}`), JSON.stringify({ e: { LULU: 0.99 }, a: { LULU: 1.18 } }));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: HIST } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "9";
      return new Response(JSON.stringify({ earningsCalendar: [FEED].filter((r) => (sym ? r.symbol === sym && r.date >= DAY : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "lululemon athletica inc.", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete BUNDLE.days[DAY]; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("0164 through the worker: LULU on a colo that never recorded a snapshot", () => {
  it("without the committed bar it grades Nasdaq's $0.99 (the DFW read the critic saw)", async () => {
    const row = ((await get("/api/calendar?from=2026-12-07&to=2026-12-13")).events as EarningsEvent[]).find((e) => e.s === "LULU")!;
    expect(row).toMatchObject({ eE: 0.99, pr: "n" });
  });

  it("with the committed bar: $1.1296 on the calendar and the sheet alike", async () => {
    BUNDLE.days[DAY] = { LULU: real.days[DAY].LULU };
    const row = ((await get("/api/calendar?from=2026-12-07&to=2026-12-13")).events as EarningsEvent[]).find((e) => e.s === "LULU")!;
    expect(row).toMatchObject({ eE: 1.1296, eA: 1.18, pr: "s" });
    expect(epsVerdict(row).v).toBe("beat");
    const sheet = (await get("/api/ticker/LULU")).justReported;
    expect(sheet).toMatchObject({ date: DAY, epsE: 1.1296, epsA: 1.18 });
    expect(justResult(sheet).text).toMatch(/4%/);
  });
});
