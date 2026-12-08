import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import settledDaysFile from "../../data/settled-days.json" with { type: "json" };
import { mergeDayCopies, settledDayRows, settledPulls, SETTLED_FINAL_AGE_DAYS, SETTLED_MIN_AGE_DAYS, type SettledDaysFile } from "../../shared/settledDays";
import type { EarningsEvent } from "../../shared/types";

// 0154 (critic 2026-12-07 19:00): days 1–13 days old were still each colo's own copy. Nov 30–Dec 4 read 43 rows on ATL
// (no WDH, CSIQ, LX; KR's bar the pre-report snapshot 1.1953) and 46 on DUB/CDG (KR 1.16), so the home page's month
// line flipped between "84 in all · 43%" and "81 in all · 36%". A finished day is now served from the committed copy
// once it is 3 days old, and the producer merges every colo's copy into one. Made-up symbols and a made-up override
// (LESSONS 2026-11-06).
vi.mock("../../data/date-overrides.json", () => ({
  default: {
    ZQXB: { date: "2026-12-07", hour: "bmo", quarter: 4, year: 2026, source: "https://example.com/zqxb-date", checked: "2026-11-20" },
  },
}));
const { default: worker } = await import("../../worker/index");

const row = (s: string, d: string, o: Partial<EarningsEvent> = {}): EarningsEvent => ({ s, d, h: "amc", q: 3, y: 2026, eE: 1, eA: 1.1, rE: 1e9, rA: 1.1e9, t: 1, ...o });
const DAY = "2026-12-01";

describe("mergeDayCopies: colo copies of one week → one copy", () => {
  // ATL: the snapshot bar on QQKR, no QQWD. DUB: Finnhub's bar on QQKR, QQWD present.
  const atl = [row("QQKR", DAY, { eE: 1.1953, pr: "s" }), row("QQRY", DAY, { h: "bmo" })];
  const dub = [row("QQKR", DAY, { eE: 1.16 }), row("QQRY", DAY, { h: "bmo", rE: null }), row("QQWD", DAY)];
  it("two copies, one with snapshot estimates and one without, resolve to the same rows in either order", () => {
    const a = mergeDayCopies([atl, dub], [DAY]);
    expect(mergeDayCopies([dub, atl], [DAY])).toEqual(a);
    expect(mergeDayCopies([dub, atl, dub, atl, atl], [DAY])).toEqual(a);
    expect(a[DAY].map((e) => e.s)).toEqual(["QQKR", "QQRY", "QQWD"]); // a colo missing a row doesn't drop it
    expect(a[DAY][0]).toMatchObject({ eE: 1.1953, pr: "s" }); // the pre-report snapshot is the bar wherever one exists
    expect(a[DAY][1].rE).toBe(1e9); // the fuller copy
  });
  it("a feed row beats a Nasdaq fill, and served-only fields are cut back", () => {
    const m = mergeDayCopies([[{ ...row("QQNS", DAY, { h: "", ns: 1 }), x: "agree" } as any], [{ ...row("QQNS", DAY), fu: 1 } as any]], [DAY]);
    expect(m[DAY]).toEqual([row("QQNS", DAY)]);
  });
  it("a company two reads place on different days goes where most put it; a tie to the past check's move", () => {
    const d2 = "2026-12-02";
    const m = mergeDayCopies([[row("QQMV", DAY)], [row("QQMV", DAY)], [{ ...row("QQMV", d2), fd: DAY } as any]], [DAY, d2]);
    expect(m[DAY].map((e) => e.s)).toEqual(["QQMV"]);
    expect(m[d2]).toEqual([]);
    const t = mergeDayCopies([[row("QQMV", DAY)], [{ ...row("QQMV", d2), fd: DAY } as any]], [DAY, d2]);
    expect(t[d2].map((e) => e.s)).toEqual(["QQMV"]);
    expect(mergeDayCopies([[{ ...row("QQMV", d2), fd: DAY } as any], [row("QQMV", DAY)]], [DAY, d2])).toEqual(t);
  });
  it("review: the snapshot copy keeps the bar, but an actual or session another colo has is never lost to it", () => {
    const before = row("QQKR", DAY, { eE: 1.1953, pr: "s", eA: null, rA: null, h: "" });
    const after = row("QQKR", DAY, { eE: 1.16, eA: 1.2, rA: 3e9, h: "bmo" });
    const want = [{ ...before, eA: 1.2, rA: 3e9, h: "bmo" }];
    expect(mergeDayCopies([[before], [after]], [DAY])[DAY]).toEqual(want);
    expect(mergeDayCopies([[after], [before]], [DAY])[DAY]).toEqual(want);
  });
  it("review: on a re-settle the file's copy fills fields but never keeps a company no read lists", () => {
    const prior = { [DAY]: [row("QQKR", DAY, { eA: 1.2 }), row("QQGO", DAY)] };
    const m = mergeDayCopies([[row("QQKR", DAY, { eA: null })]], [DAY], prior);
    expect(m[DAY]).toEqual([row("QQKR", DAY, { eA: 1.2 })]);
  });
  it("withheld rows and days outside the week are not settled", () => {
    const m = mergeDayCopies([[{ ...row("QQOD", DAY), od: true } as any, row("QQXX", "2026-11-24")]], [DAY]);
    expect(m).toEqual({ [DAY]: [] });
  });
});

describe("settledDayRows and settledPulls", () => {
  const file: SettledDaysFile = { days: { [DAY]: [row("QQAA", DAY)], "2026-12-04": [row("QQBB", "2026-12-04")], "2026-11-20": [row("QQCC", "2026-11-20")] } };
  it("serves a day once it is 4 days old (was 14; Nasdaq's late batches of actuals are in by then), and re-settles it until 14", () => {
    expect(SETTLED_MIN_AGE_DAYS).toBe(4);
    expect(SETTLED_FINAL_AGE_DAYS).toBe(14);
    expect(settledDayRows(file, DAY, "2026-12-07")).toHaveLength(1);
    expect(settledDayRows(file, "2026-12-04", "2026-12-08")).toHaveLength(1);
    expect(settledDayRows(file, "2026-12-04", "2026-12-07")).toBeNull();
  });
  it("a live company date the file doesn't serve pulls that company's feed row from a nearby settled day", () => {
    // ZQXB's date is today (not settled): Dec 1 must still lend it its feed row. QQBB's date (Dec 4) is served from the
    // file, which has its row: nothing to pull. QQAA has its row in the file. A date more than 7 days off: nothing.
    expect(settledPulls(file, DAY, "2026-12-08", { ZQXB: "2026-12-07", QQBB: "2026-12-04", QQAA: "2026-12-07", ZQFF: "2026-12-15" })).toEqual(["ZQXB"]);
    expect(settledPulls(file, "2026-11-20", "2026-12-07", { ZQXB: "2026-12-07" })).toEqual([]);
    expect(settledPulls(file, "2026-12-03", "2026-12-07", { ZQXB: "2026-12-07" })).toEqual([]); // not a settled day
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
const colo = (dayCopy?: EarningsEvent[]) => {
  const c = new MemCache();
  (globalThis as any).caches = { default: c };
  if (dayCopy) c.store.set(`https://cache.metaphases.internal/${encodeURIComponent(`cal:v3:${DAY}`)}`, { body: JSON.stringify(dayCopy), exp: Date.now() + 864e5, headers: [] });
};
const DAYS = settledDaysFile as unknown as SettledDaysFile; // the setup's empty copy, filled here
const FILED = [row("QQKR", DAY, { eE: 1.1953, pr: "s" }), row("QQWD", DAY)];
// ATL's own copy: another bar on QQKR, no QQWD, plus the feed row of ZQXB, whose company date is today.
const ATL = [row("QQKR", DAY, { eE: 1.16 }), row("ZQXB", DAY, { q: 4, eE: 2.5, eA: null, rE: 3e9, rA: null })];
let upstream: string[] = [];

beforeEach(() => {
  waits = []; upstream = [];
  DAYS.days[DAY] = FILED;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T15:00:00Z"));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.pathname.endsWith("/calendar/earnings")) upstream.push(`${url.hostname}${url.search.replace(/token=[^&]*/, "")}`);
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: [] }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response(JSON.stringify({}), { status: 200 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete DAYS.days[DAY]; });

const shape = (r: any) => (r.events as any[]).filter((e) => e.d === DAY).map((e) => `${e.s} ${e.h} ${e.eE} ${e.eA}`).sort();

describe("0154: a day 6 days old reads the same on every colo", () => {
  it("ATL (its own copy differs) and a cold DUB give the committed rows, with no upstream calendar call for it", async () => {
    const answers = new Set<string>();
    for (const own of [ATL, undefined, ATL, undefined]) {
      colo(own);
      answers.add(JSON.stringify(shape(await call(`/api/calendar?from=${DAY}&to=${DAY}`))));
    }
    expect([...answers]).toEqual([JSON.stringify(["QQKR amc 1.1953 1.1", "QQWD amc 1 1.1"])]);
    expect(upstream.filter((u) => u.includes(`from=${DAY}`))).toEqual([]);
  });

  it("the company-dated report still takes its feed row's estimate from the settled day (0085), and isn't shown on it", async () => {
    colo(ATL);
    const today = await call("/api/calendar?from=2026-12-07&to=2026-12-07");
    expect(today.events.filter((e: any) => e.s === "ZQXB")).toEqual([expect.objectContaining({ d: "2026-12-07", h: "bmo", eE: 2.5, o: "https://example.com/zqxb-date" })]);
    colo(ATL);
    const settled = await call(`/api/calendar?from=${DAY}&to=${DAY}`);
    expect(settled.events.some((e: any) => e.s === "ZQXB")).toBe(false);
  });

  it("settle=fresh (the producer's re-settle) reads the live copy of a day not yet final", async () => {
    colo(ATL);
    const r = await call(`/api/calendar?from=${DAY}&to=${DAY}&settle=fresh`);
    expect(shape(r)).toContain("QQKR amc 1.16 1.1");
    expect(shape(r).some((x) => x.startsWith("QQWD"))).toBe(false);
  });
});
