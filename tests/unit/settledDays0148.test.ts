import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import settledDaysFile from "../../data/settled-days.json" with { type: "json" };
import { dayCacheRow, settledDayRows, validateSettledDays, SETTLED_MIN_AGE_DAYS, type SettledDaysFile } from "../../shared/settledDays";
import type { EarningsEvent } from "../../shared/types";
import worker from "../../worker/index";

// 0148 bounce 1 (critic 2026-12-06 19:00): once the feed dropped Oct 26–30, a past day was whatever the answering colo
// kept. ORD served Oct 28 from its kept Finnhub copy (98 rows, sessions, MPWR $8.19), CMH from its Nasdaq fill (87 rows,
// no session on any, MPWR $6.03), and Oct 26 "Couldn't load" there. A committed copy is the same on every colo, so a
// settled day is served from it before any cache or upstream call. Made-up symbols (LESSONS 2026-11-06).

const row = (s: string, d: string, o: Partial<EarningsEvent> = {}): EarningsEvent => ({ s, d, h: "amc", q: 3, y: 2026, eE: 1, eA: 1.1, rE: 1e9, rA: 1.1e9, t: 1, ...o });

describe("the committed file", () => {
  it("is valid: weekdays, rows on their own day, day-cache fields only, one row per company", () => {
    const real = JSON.parse(readFileSync(new URL("../../data/settled-days.json", import.meta.url), "utf8")) as SettledDaysFile;
    expect(validateSettledDays(real)).toEqual([]);
  });
  it("catches a row on another day, a repeat and a per-read field", () => {
    const bad: SettledDaysFile = { days: { "2026-10-28": [row("QQAA", "2026-10-29"), row("QQBB", "2026-10-28"), row("QQBB", "2026-10-28"), { ...row("QQCC", "2026-10-28"), x: "agree" }], "2026-10-31": [] } };
    const errs = validateSettledDays(bad).join("\n");
    expect(errs).toMatch(/QQAA: dated 2026-10-29/);
    expect(errs).toMatch(/QQBB: listed twice/);
    expect(errs).toMatch(/QQCC: field x/);
    expect(errs).toMatch(/2026-10-31: a weekend/);
  });
});

describe("settledDayRows", () => {
  const file: SettledDaysFile = { days: { "2026-10-28": [row("QQAA", "2026-10-28")], "2026-11-30": [row("QQBB", "2026-11-30")] } };
  it("serves a day only once it's settled", () => {
    expect(settledDayRows(file, "2026-10-28", "2026-12-07")).toHaveLength(1);
    // Younger than SETTLED_MIN_AGE_DAYS: the feed still has it and actuals still land (the e2e clock, Oct 31).
    expect(settledDayRows(file, "2026-11-30", "2026-11-30")).toBeNull();
    expect(settledDayRows(file, "2026-10-28", "2026-10-30")).toBeNull();
    // 0154: 3 days (was 14): a fortnight of per-colo copies flipped the month headline between loads.
    expect(SETTLED_MIN_AGE_DAYS).toBe(3);
  });
  it("review → 0154: a live company date near it no longer keeps it off the file (the rows it needs are pulled)", () => {
    // tests/unit/settledRecent0154.test.ts covers the pull: the company's day still gets its feed row.
    expect(settledDayRows(file, "2026-10-28", "2026-12-07")).toHaveLength(1);
  });
  it("review: an empty list only on a market holiday", () => {
    expect(validateSettledDays({ days: { "2026-11-26": [] } })).toEqual([]);
    expect(validateSettledDays({ days: { "2026-11-25": [] } }).join()).toMatch(/no rows on a trading day/);
  });
  it("a day the file doesn't hold is null (the caches and the fill answer as before)", () => {
    expect(settledDayRows(file, "2026-10-27", "2026-12-07")).toBeNull();
    expect(settledDayRows(null, "2026-10-28", "2026-12-07")).toBeNull();
  });
});

describe("dayCacheRow", () => {
  it("cuts a served row back to the day cache's fields", () => {
    const served = { ...row("QQAA", "2026-11-04"), x: "agree", nd: 1, fu: 1, pr: "n", nA: 1.05 } as any;
    expect(dayCacheRow(served)).toEqual({ ...row("QQAA", "2026-11-04"), pr: "n", nA: 1.05 });
  });
  it("keeps a company-dated row's day and figures without `o` (the override marks it again)", () => {
    expect(dayCacheRow({ ...row("QQAA", "2026-11-24"), o: "https://example.com" } as any)).toEqual(row("QQAA", "2026-11-24"));
  });
  it("drops what isn't a report: a withheld day (`od`) and a holiday projection (`c`)", () => {
    expect(dayCacheRow({ ...row("QQAA", "2026-11-04"), od: true } as any)).toBeNull();
    expect(dayCacheRow({ ...row("QQAA", "2026-11-26"), c: "Thanksgiving" } as any)).toBeNull();
  });
  it("gives a held session back (`hu` with the feed's `fh`)", () => {
    expect(dayCacheRow({ ...row("QQAA", "2026-11-04", { h: "" }), hu: 1, fh: "bmo" } as any)?.h).toBe("bmo");
  });
});

// ── The worker, end to end ────────────────────────────────────────────────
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
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const env: any = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: { get: async () => null, put: async () => {} } };
const call = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.allSettled(waits); waits = [];
  return r.json() as Promise<any>;
};
const otherColo = () => { (globalThis as any).caches = { default: new MemCache() }; };

const DAYS = settledDaysFile as unknown as SettledDaysFile; // the setup's empty copy, filled here
const SETTLED: Record<string, EarningsEvent[]> = {
  "2026-10-26": [row("QQMA", "2026-10-26", { h: "", ns: 1, pr: "n", rE: null, rA: null })],
  "2026-10-27": [row("QQMB", "2026-10-27", { h: "bmo" })],
  "2026-10-28": [row("QQMP", "2026-10-28", { eE: 6.8, eA: 8.19 }), row("QQVF", "2026-10-28", { h: "bmo", t: 0 })],
  "2026-10-29": [row("QQMD", "2026-10-29")],
  "2026-10-30": [row("QQME", "2026-10-30", { h: "bmo" })],
};
// What a cold colo's feed and Nasdaq say now: the feed has nothing that far back; Nasdaq lists other figures (CMH's).
const nqRow = (symbol: string, eps: string) => ({ eps, surprise: "-11", time: "time-not-supplied", symbol, name: `${symbol} Inc.`, marketCap: "$50,000,000,000", fiscalQuarterEnding: "Sep/2026", epsForecast: "$6.80", noOfEsts: "5" });
let upstream: string[] = [];

beforeEach(() => {
  waits = []; upstream = [];
  for (const [d, rows] of Object.entries(SETTLED)) DAYS.days[d] = rows;
  otherColo();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T12:00:00Z"));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.pathname.endsWith("/calendar/earnings")) upstream.push(`${url.hostname}${url.search.replace(/token=[^&]*/, "")}`);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [nqRow("QQMP", "$6.03"), nqRow("QQGG", "$2.12")] } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [] } } }));
    if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: [] }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response(JSON.stringify({}), { status: 200 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); for (const d of Object.keys(SETTLED)) delete DAYS.days[d]; });

const shape = (r: any) => (r.events as any[]).map((e) => `${e.d} ${e.s} ${e.h} ${e.eA}`).sort();

describe("0148 bounce 1: a settled past day is the same on every colo", () => {
  it("serves the committed rows, sessions and actuals, with no warning and no calendar call upstream", async () => {
    const r = await call("/api/calendar?from=2026-10-26&to=2026-10-30");
    expect(shape(r)).toEqual(["2026-10-26 QQMA  1.1", "2026-10-27 QQMB bmo 1.1", "2026-10-28 QQMP amc 8.19", "2026-10-28 QQVF bmo 1.1", "2026-10-29 QQMD amc 1.1", "2026-10-30 QQME bmo 1.1"]);
    expect(r.warnings).toEqual([]);
    expect(upstream).toEqual([]);
  });

  it("20 cold colos, a week read and a day read, give one answer", async () => {
    const week = new Set<string>(), day = new Set<string>();
    for (let i = 0; i < 20; i++) {
      otherColo();
      week.add(JSON.stringify(shape(await call("/api/calendar?from=2026-10-26&to=2026-10-30"))));
      otherColo();
      day.add(JSON.stringify(shape(await call("/api/calendar?from=2026-10-28&to=2026-10-28"))));
    }
    expect(week.size).toBe(1);
    expect(day.size).toBe(1);
    expect(JSON.parse([...day][0])).toEqual(["2026-10-28 QQMP amc 8.19", "2026-10-28 QQVF bmo 1.1"]);
  });

  it("a colo's own kept copy no longer decides a settled day", async () => {
    const key = new Request(`https://cache.metaphases.internal/${encodeURIComponent("cal:v3:2026-10-28")}`);
    await (globalThis as any).caches.default.put(key, new Response(JSON.stringify([row("QQGG", "2026-10-28", { h: "", ns: 1, eA: 2.12 })]), { headers: { "Cache-Control": "max-age=21600" } }));
    const r = await call("/api/calendar?from=2026-10-28&to=2026-10-28");
    expect(shape(r)).toEqual(["2026-10-28 QQMP amc 8.19", "2026-10-28 QQVF bmo 1.1"]);
  });

  it("a past day the file doesn't hold still goes through the feed and the Nasdaq fill", async () => {
    const r = await call("/api/calendar?from=2026-10-23&to=2026-10-23");
    expect(upstream.some((u) => u.includes("2026-10-23"))).toBe(true);
    expect((r.events as any[]).every((e) => e.d === "2026-10-23")).toBe(true);
  });
});
