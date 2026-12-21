import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { goneDaysOf, isGoneWarning } from "../../shared/feedHorizon";
import { nasdaqFillRows, nasdaqListsDay } from "../../shared/nasdaqFill";
import { needsRetry, retryDelay } from "../../src/lib/partial";
import worker from "../../worker/index";

// 0148 (critic 2026-12-05 19:00): once Finnhub dropped Oct 28–30 (about a month back), whether they existed depended on
// which cache machine answered: 15 of 16 reads had a kept copy (98 reports on Oct 28), one said "our data feed no
// longer has reports", and the season strip flipped between "317 since Oct 28" and "192 since Nov 2". A dropped day is
// now filled from Nasdaq's per-date calendar before it is called dropped. Made-up symbols (LESSONS 2026-11-06).

// Shaped like the recorded `api.nasdaq.com/api/calendar/earnings?date=2026-10-28` answer (trimmed, symbols made up).
const nqRow = (symbol: string, o: Record<string, string> = {}) => ({
  eps: "$1.47", surprise: "5", time: "time-not-supplied", symbol, name: `${symbol} Inc.`,
  marketCap: "$50,000,000,000", fiscalQuarterEnding: "Sep/2026", epsForecast: "$1.40", noOfEsts: "5", ...o,
});

describe("nasdaqFillRows", () => {
  const rules = { tracked: (s: string) => s.startsWith("QT"), admit: (_s: string, cap?: number) => (cap ?? 0) >= 10e9, nonUsd: (s: string) => s === "QTFX" };
  const body = { data: { rows: [
    nqRow("QTAA"),
    nqRow("QTPM", { time: "time-pre-market", eps: "$0.90", surprise: "N/A", epsForecast: "$0.90" }),
    nqRow("QTUJ", { eps: "$1.58", surprise: "-40" }), // an `eps` that doesn't fit its own surprise: last year's (0097)
    nqRow("QTFX"),
    nqRow("QUBG", { fiscalQuarterEnding: "Jun/2026" }),
    nqRow("QUSM", { marketCap: "$900,000,000" }),
    nqRow("QU/B"), // an untracked share class
    nqRow("QTAA"), // a repeated listing
  ] } };
  const rows = nasdaqFillRows(body, "2026-10-28", rules);

  it("keeps tracked names and untracked names big enough to show, marked Nasdaq-sourced", () => {
    expect(rows.map((r) => r.s)).toEqual(["QTAA", "QTPM", "QTUJ", "QTFX", "QUBG"]);
    expect(rows.every((r) => r.ns === 1 && r.pr === "n" && r.d === "2026-10-28" && r.rE == null && r.rA == null)).toBe(true);
    expect(rows.map((r) => r.t)).toEqual([1, 1, 1, 1, 0]);
  });
  it("takes Nasdaq's estimate and only an actual Nasdaq judged", () => {
    expect(rows[0]).toMatchObject({ eE: 1.4, eA: 1.47, h: "", q: 3, y: 2026 });
    expect(rows[1]).toMatchObject({ eE: 0.9, eA: 0.9, h: "bmo" });
    expect(rows[2]).toMatchObject({ eE: 1.4, eA: null });
    expect(rows[4]).toMatchObject({ q: 2, y: 2026 });
  });
  it("labels a non-dollar company's pair as Nasdaq's dollars", () => {
    expect(rows[3].ec).toBe("USD");
    expect(rows[0].ec).toBeUndefined();
  });
  it("an empty or missing list is a day Nasdaq can't give", () => {
    expect(nasdaqListsDay({ data: { rows: [] } })).toBe(false);
    expect(nasdaqListsDay({ data: { rows: null } })).toBe(false);
    expect(nasdaqListsDay(body)).toBe(true);
  });
});

class MemCache {
  store = new Map<string, { body: string; exp: number; headers: [string, string][] }>();
  async match(req: Request) {
    const v = this.store.get(req.url);
    return v === undefined || v.exp <= Date.now() ? undefined : new Response(v.body, { headers: v.headers });
  }
  async put(req: Request, res: Response) {
    const age = Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") ?? "")?.[1] ?? 86400);
    this.store.set(req.url, { body: await res.text(), exp: Date.now() + age * 1000, headers: [...res.headers.entries()] });
  }
}

// Finnhub keeps nothing before Nov 2 here; Nasdaq keeps Oct 26–29 but not Oct 30.
const NQ_DAYS: Record<string, ReturnType<typeof nqRow>[]> = {
  "2026-10-26": [nqRow("QQMA")],
  "2026-10-27": [nqRow("QQMB")],
  "2026-10-28": [nqRow("QQVI"), nqRow("QQTS", { eps: "$2.00", surprise: "42.86" }), nqRow("QQSM", { marketCap: "$1,000,000" })],
  "2026-10-29": [nqRow("QQMD")],
};
let nqCalls: string[] = [];
let nqDown = false;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const env: any = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: { get: async () => null, put: async () => {} } };
const call = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.allSettled(waits); waits = [];
  return r.json() as Promise<any>;
};
const later = (s: number) => vi.setSystemTime(new Date(Date.now() + s * 1000));
/** A different cache machine: nothing kept from earlier reads. */
const otherColo = () => { (globalThis as any).caches = { default: new MemCache() }; };

beforeEach(() => {
  waits = []; nqCalls = []; nqDown = false;
  otherColo();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T19:00:00Z"));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") {
      const d = url.searchParams.get("date")!;
      nqCalls.push(d);
      if (nqDown) return new Response("busy", { status: 503 });
      return new Response(JSON.stringify({ data: { rows: NQ_DAYS[d] ?? [] } }));
    }
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [] } } }));
    if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: [] }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response(JSON.stringify({}), { status: 200 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const DAY = "/api/calendar?from=2026-10-28&to=2026-10-28";
const syms = (r: any) => (r.events as any[]).filter((e) => e.d === "2026-10-28").map((e) => e.s).sort();

describe("0148: a day the feed dropped, on a machine with no kept copy", () => {
  it("is filled from Nasdaq's per-date calendar, with no 'no longer has' warning", async () => {
    const r = await call(DAY);
    expect(syms(r)).toEqual(["QQTS", "QQVI"]);
    expect(r.warnings).toEqual([]);
    const ts = (r.events as any[]).find((e) => e.s === "QQTS");
    expect(ts).toMatchObject({ eE: 1.4, eA: 2, ns: 1, pr: "n" });
  });

  it("every machine converges on the same rows, and a filled day costs no second Nasdaq call", async () => {
    const a = await call(DAY);
    otherColo();
    const b = await call(DAY);
    expect(syms(b)).toEqual(syms(a));
    const calls = nqCalls.filter((d) => d === "2026-10-28").length;
    later(7 * 3600); // past the day's 6 h cache: the kept copy answers
    const c = await call(DAY);
    expect(syms(c)).toEqual(syms(a));
    expect(nqCalls.filter((d) => d === "2026-10-28").length).toBe(calls);
  });

  it("a day Nasdaq can't give either still gets the 0118 'no longer has' copy", async () => {
    const r = await call("/api/calendar?from=2026-10-30&to=2026-10-30");
    expect(r.events).toEqual([]);
    expect(goneDaysOf(r.warnings)).toEqual(["2026-10-30"]);
  });

  it("a Nasdaq failure is retryable, never 'no longer has'", async () => {
    nqDown = true;
    const r = await call(DAY);
    expect(r.events).toEqual([]);
    expect(goneDaysOf(r.warnings)).toEqual([]);
    // 0198: still loading on the first read (re-read quietly); the client's last re-read says it didn't load.
    expect(retryDelay(r, 0)).not.toBeNull();
    const last = await call(`${DAY}&_r=2`);
    expect(goneDaysOf(last.warnings)).toEqual([]);
    expect(needsRetry(last)).toBe(true);
    nqDown = false;
    later(61);
    expect(syms(await call(DAY))).toEqual(["QQTS", "QQVI"]);
  });

  it("asks Nasdaq about at most 2 days a minute; the rest load on a later read", async () => {
    const path = "/api/calendar?from=2026-10-26&to=2026-10-30";
    const first = await call(path);
    expect(nqCalls).toHaveLength(2);
    expect(retryDelay(first, 0)).not.toBeNull();
    // 0198: the days not asked yet are still loading, never quiet.
    expect(first.warnings.some((w: string) => !isGoneWarning(w)) || first.loadingDays?.length > 0).toBe(true);
    let r = first;
    for (let n = 0; n < 3 && (r.warnings.some((w: string) => !isGoneWarning(w)) || r.loadingDays?.length); n++) { later(61); r = await call(path); }
    expect((r.events as any[]).map((e) => e.d).sort()).toEqual(["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-28", "2026-10-29"]);
    expect(goneDaysOf(r.warnings)).toEqual(["2026-10-30"]);
    expect(r.warnings).toHaveLength(1);
    expect(new Set(nqCalls).size).toBe(nqCalls.length); // each day asked once
  });

  it("an older build's 'dropped' verdict is re-checked with Nasdaq, with no Finnhub call", async () => {
    const key = new Request(`https://cache.metaphases.internal/${encodeURIComponent("cal:v3:2026-10-28")}`);
    await (globalThis as any).caches.default.put(key, new Response("[]", { headers: { "Cache-Control": "max-age=21600", "X-Feed-Gone": "1" } }));
    const fhBefore = (fetch as any).mock.calls.filter(([u]: [string]) => new URL(u).hostname !== "api.nasdaq.com").length;
    const r = await call(DAY);
    expect((fetch as any).mock.calls.filter(([u]: [string]) => new URL(u).hostname !== "api.nasdaq.com").length).toBe(fhBefore);
    expect(nqCalls).toContain("2026-10-28");
    expect(syms(r)).toEqual(["QQTS", "QQVI"]);
    expect(r.warnings).toEqual([]);
  });
});

describe("0148 review: a fill put off costs no Finnhub call on the retries", () => {
  it("reads after the first ask Nasdaq only, until every day has its answer", async () => {
    const path = "/api/calendar?from=2026-10-26&to=2026-10-30";
    const fhCalls = () => (fetch as any).mock.calls.filter(([u]: [string]) => new URL(u).pathname.endsWith("/calendar/earnings") && new URL(u).hostname !== "api.nasdaq.com").length;
    await call(path);
    const after = fhCalls();
    expect(after).toBeGreaterThan(0);
    for (let n = 0; n < 3; n++) { later(61); await call(path); }
    expect(fhCalls()).toBe(after);
    const r = await call(path);
    expect(goneDaysOf(r.warnings)).toEqual(["2026-10-30"]);
    expect(r.warnings).toHaveLength(1);
  });

  it("a Nasdaq list with only companies too small to show is a quiet day, not dropped", async () => {
    NQ_DAYS["2026-10-23"] = [nqRow("QQTN", { marketCap: "$2,000,000" })];
    const r = await call("/api/calendar?from=2026-10-23&to=2026-10-23");
    expect(r.events).toEqual([]);
    expect(r.warnings).toEqual([]);
    delete NQ_DAYS["2026-10-23"];
  });
});
