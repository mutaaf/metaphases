import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mergeSupplement, refreshEntry, suppReach, suppRows, SUPP_KEEP_PAST_DAYS, type SuppDoc } from "../../shared/calendarSupplement";
import { settlePastRow } from "../../shared/pastRows";
import worker from "../../worker/index";

// 0134 (critic 2026-12-01 18:50): JD.com reported on Nov 17, and the Nov 17–23 week had it at ATL but not at VIE or
// CMH, with `warnings: []`. The critic's own reads hold the cause: at CMH, Nov 9–27 included JD and Nov 17–23 didn't.
// JD is a foreign filer the range feed leaves out (0024): its only source is the per-symbol supplement, which keeps a
// report's row for SUPP_KEEP_PAST_DAYS after it happened, but was merged only into ranges reaching today − 7. An older
// week got JD only where the colo's ADS memo (0103) happened to hold it. Every range inside the kept past now reads the
// supplement (no upstream call), so the week has JD on every colo.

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

const TODAY = "2026-12-01";
// The supplement's JD entry: `symbol=JD` listed the Nov 17 report while it was upcoming (and on the day, with results).
const JD_ROW = { symbol: "JD", date: "2026-11-17", hour: "dmh", quarter: 3, year: 2026, epsEstimate: 6.035, epsActual: 5.88, revenueEstimate: 317704964242, revenueActual: 309593000000 };
const suppDoc = (): SuppDoc => {
  const fetched = Date.parse("2026-11-17T23:00:00Z");
  const was = refreshEntry(undefined, suppRows("JD", [JD_ROW]), "2026-11-17", fetched, 0);
  // A later refresh no longer lists Nov 17 (`symbol=` answers upcoming dates only): the past row is kept.
  return { JD: refreshEntry(was, [], "2026-11-30", Date.parse("2026-11-30T12:00:00Z"), 0) };
};
// The range feed: a made-up US company on each weekday of the week (so no day reads as empty), and no JD.
const DAYS = ["2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-23"];
const FEED = DAYS.map((d, i) => ({ symbol: `QQJ${i}`, date: d, hour: "amc", quarter: 3, year: 2026, epsEstimate: 1, epsActual: 1.1, revenueEstimate: 5e10, revenueActual: 5e10 }));

let kv: MemKv;
let env: any;
let waits: Promise<unknown>[] = [];
let symbolCalls = 0;
let historyFails = false;
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const cold = () => { (globalThis as any).caches = { default: new MemCache() }; };

beforeEach(() => {
  waits = []; symbolCalls = 0; historyFails = false;
  cold();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T18:50:00Z`));
  kv = new MemKv();
  kv.store.set("supp:v1", JSON.stringify(suppDoc()));
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: kv };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") {
      if (historyFails) return new Response("busy", { status: 503 });
      return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [] } } }));
    }
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) { symbolCalls++; return new Response(JSON.stringify({ earningsCalendar: [] })); }
      const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => r.date >= from && r.date <= to) }));
    }
    return new Response("{}", { status: 200 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.allSettled(waits); waits = [];
  return r.json() as Promise<any>;
};
const jd = (r: any) => (r.events as any[]).filter((e) => e.s === "JD");

describe("0134: a feed-dropped foreign filer's past report is on its day in every range, on every colo", () => {
  it("the Nov 17–23 week on a cold colo lists JD on Nov 17 with its figures (the client's week chunk)", async () => {
    const r = await get("/api/calendar?from=2026-11-17&to=2026-11-23");
    expect(jd(r)).toHaveLength(1);
    expect(jd(r)[0]).toMatchObject({ d: "2026-11-17", eA: 5.88 });
  });

  it("the one-day Nov 17 read agrees", async () => {
    const r = await get("/api/calendar?from=2026-11-17&to=2026-11-17");
    expect(jd(r).map((e) => e.d)).toEqual(["2026-11-17"]);
  });

  it("ten reads, each on a fresh colo, all agree with the wide read", async () => {
    const wide = jd(await get("/api/calendar?from=2026-11-09&to=2026-11-27"));
    expect(wide.map((e) => e.d)).toEqual(["2026-11-17"]);
    for (let i = 0; i < 10; i++) {
      cold();
      const r = await get(i % 2 ? "/api/calendar?from=2026-11-17&to=2026-11-17" : "/api/calendar?from=2026-11-17&to=2026-11-23");
      expect(jd(r).map((e) => [e.d, e.eA])).toEqual([["2026-11-17", 5.88]]);
    }
  });

  it("a report history that can't be read leaves the row in place", async () => {
    historyFails = true;
    const r = await get("/api/calendar?from=2026-11-17&to=2026-11-23");
    expect(jd(r).map((e) => e.d)).toEqual(["2026-11-17"]);
  });

  it("an older range reads the kept rows only: no `symbol=` call is spent on it", async () => {
    await get("/api/calendar?from=2026-11-17&to=2026-11-23");
    expect(symbolCalls).toBe(0);
  });
});

describe("0134: which ranges read the supplement", () => {
  it("refreshes for ranges reaching the dates `symbol=` answers, reads only for the kept past, else neither", () => {
    expect(suppReach("2026-11-24", "2026-11-30", TODAY)).toBe("refresh");
    expect(suppReach("2026-12-07", "2026-12-11", TODAY)).toBe("refresh");
    expect(suppReach("2026-11-17", "2026-11-23", TODAY)).toBe("read");
    expect(suppReach("2026-10-26", "2026-10-30", TODAY)).toBe("read");
    // Older than anything the document keeps.
    const cut = new Date(Date.parse(`${TODAY}T12:00:00Z`) - (SUPP_KEEP_PAST_DAYS + 1) * 86400000).toISOString().slice(0, 10);
    expect(suppReach("2026-09-01", cut, TODAY)).toBeNull();
    // Beyond SUPP_AHEAD.
    expect(suppReach("2027-06-01", "2027-06-05", TODAY)).toBeNull();
  });

  it("boundaries: today − 7 refreshes, today − 8 and today − 40 read, a range straddling today − 40 reads", () => {
    expect(suppReach("2026-11-20", "2026-11-24", TODAY)).toBe("refresh");
    expect(suppReach("2026-11-19", "2026-11-23", TODAY)).toBe("read");
    expect(suppReach("2026-10-20", "2026-10-22", TODAY)).toBe("read");
    expect(suppReach("2026-10-20", "2026-10-21", TODAY)).toBeNull();
    expect(suppReach("2026-10-15", "2026-10-23", TODAY)).toBe("read");
  });

  it("a kept row older than the keep (brought back by another colo's copy) is merged by no range", () => {
    const old = { s: "JD", d: "2026-10-19", h: "amc" as const, q: 2, y: 2026, eE: 1, eA: null, rE: null, rA: null } as any;
    const doc: SuppDoc = { JD: { at: 0, f: 0, u: 1, rows: [old] } };
    expect(mergeSupplement([], doc, "2026-10-12", "2026-10-23", () => true, TODAY)).toEqual([]);
    expect(mergeSupplement([], doc, "2026-10-19", "2026-10-19", () => true, TODAY)).toEqual([]);
  });

  it("the history check never drops a row it couldn't read for (null or empty history)", () => {
    const row = { s: "JD", d: "2026-11-17", h: "dmh" as const, q: 3, y: 2026, eE: 6.035, eA: null, rE: null, rA: null };
    expect(settlePastRow(row as any, null, false, TODAY)).toBe(row);
    expect(settlePastRow(row as any, [], false, TODAY)).toBe(row);
  });
});
