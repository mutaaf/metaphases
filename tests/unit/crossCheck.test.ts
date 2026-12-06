import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildIndex, crossCheck, crossOne, nasdaqDaySessions, windowDays, windowEnd, type NqWindow } from "../../shared/crossCheck";
import type { EarningsEvent } from "../../shared/types";
import worker from "../../worker/index";

// 0015: Finnhub's blank-session dates are often projections. Nasdaq's per-day calendar is a second opinion:
// we say when the two disagree (naming Nasdaq's date), fill a blank session when they agree, and never
// replace either date.

// Shaped like a recorded `api.nasdaq.com/api/calendar/earnings?date=` answer (2026-11-11, trimmed).
const nqDay = (rows: { symbol: string; time: string; marketCap?: string }[]) => ({
  data: { asOf: "Wed, Nov 11, 2026", headers: {}, rows: rows.map((r) => ({ lastYearRptDt: "11/12/2025", lastYearEPS: "$1.00", name: r.symbol, fiscalQuarterEnding: "Oct/2026", epsForecast: "$1.15", noOfEsts: "9", marketCap: r.marketCap ?? "$250,000,000,000", ...r })) },
});

const ev = (s: string, d: string, h: EarningsEvent["h"] = "", extra: Partial<EarningsEvent> = {}): EarningsEvent =>
  ({ s, d, h, q: 1, y: 2027, eE: 1, eA: null, rE: 1e9, rA: null, t: 1, ...extra });

const TODAY = "2026-11-09"; // a Monday
const win = (days: Record<string, Record<string, EarningsEvent["h"]>>, loaded = windowDays(TODAY)): NqWindow => {
  const got = Object.fromEntries(loaded.map((d) => [d, days[d] ?? {}]));
  return { from: TODAY, to: windowEnd(TODAY), loaded, idx: buildIndex(got) };
};

describe("nasdaqDaySessions", () => {
  it("maps Nasdaq's time labels to sessions and keeps only the rows asked for", () => {
    const body = nqDay([
      { symbol: "CSCO", time: "time-after-hours" },
      { symbol: "TJX", time: "time-pre-market" },
      { symbol: "CEG", time: "time-not-supplied" },
      { symbol: "TINY", time: "time-pre-market", marketCap: "$12,000,000" },
      { symbol: "MOG/A", time: "time-pre-market" },
    ]);
    expect(nasdaqDaySessions(body, (_s, cap) => cap >= 1e9)).toEqual({ CSCO: "amc", TJX: "bmo", CEG: "", "MOG.A": "bmo" });
  });

  it("is empty, not a crash, for an odd payload", () => {
    expect(nasdaqDaySessions({ data: { rows: null } })).toEqual({});
    expect(nasdaqDaySessions(null)).toEqual({});
  });
});

describe("crossOne", () => {
  it("agrees when Nasdaq lists the company the same day, and fills a blank session from it", () => {
    const w = win({ "2026-11-11": { CSCO: "amc" } });
    expect(crossOne("CSCO", "2026-11-11", "", w)).toEqual({ x: "agree", xh: "amc", h: "amc" });
    expect(crossOne("CSCO", "2026-11-11", "amc", w)).toEqual({ x: "agree", xh: "amc" });
  });

  it("never fills a session Nasdaq doesn't give", () => {
    const w = win({ "2026-11-11": { CEG: "" } });
    expect(crossOne("CEG", "2026-11-11", "", w)).toEqual({ x: "agree" });
  });

  it("differs, naming Nasdaq's day, when Nasdaq lists it on another day", () => {
    const w = win({ "2026-11-12": { CSCO: "amc" } });
    expect(crossOne("CSCO", "2026-11-18", "", w)).toEqual({ x: "differs", xd: "2026-11-12", xh: "amc" });
  });

  it("differs on the same day when the sessions disagree, but not for a during-hours report", () => {
    const w = win({ "2026-11-11": { HP: "amc", XYZ: "bmo" } });
    expect(crossOne("HP", "2026-11-11", "bmo", w)).toEqual({ x: "differs", xd: "2026-11-11", xh: "amc" });
    expect(crossOne("XYZ", "2026-11-11", "dmh", w)).toEqual({ x: "agree", xh: "bmo" });
  });

  it("is unknown only when every day in the window was checked", () => {
    expect(crossOne("NOPE", "2026-11-11", "", win({}))).toEqual({ x: "unknown" });
    const partial = windowDays(TODAY).filter((d) => d !== "2026-11-17");
    expect(crossOne("NOPE", "2026-11-11", "", win({}, partial))).toBeNull();
  });

  it("says nothing about a day whose Nasdaq answer failed", () => {
    const loaded = windowDays(TODAY).filter((d) => d !== "2026-11-11");
    expect(crossOne("CSCO", "2026-11-11", "", win({ "2026-11-12": { CSCO: "amc" } }, loaded))).toBeNull();
  });

  it("flags a projected date past the window when Nasdaq lists the company inside it, within a month", () => {
    const w = win({ "2026-11-20": { ROST: "amc" } });
    expect(crossOne("ROST", "2026-11-30", "", w)).toEqual({ x: "differs", xd: "2026-11-20", xh: "amc" });
    expect(crossOne("ROST", "2027-02-25", "", w)).toBeNull(); // a later quarter: not the same report
    expect(crossOne("OTHER", "2026-11-30", "", w)).toBeNull();
  });

  it("ignores past days Nasdaq doesn't list ahead, days over a week back, and an empty window", () => {
    const w = win({ "2026-11-11": { CSCO: "amc" } });
    expect(crossOne("OTHER", "2026-11-06", "", w)).toBeNull();
    expect(crossOne("CSCO", "2026-11-01", "", w)).toBeNull(); // 8 days back: 0072's overdue rules
    expect(crossOne("CSCO", "2026-11-11", "", { ...w, loaded: [] })).toBeNull();
  });

  it("0078: a figure-less day this past week that Nasdaq still lists ahead is contested, naming Nasdaq's day", () => {
    const w = win({ "2026-11-12": { PDD: "bmo" } });
    expect(crossOne("PDD", "2026-11-06", "bmo", w)).toEqual({ x: "differs", xd: "2026-11-12", xh: "bmo" });
    expect(crossOne("PDD", "2026-11-02", "bmo", w)).toEqual({ x: "differs", xd: "2026-11-12", xh: "bmo" }); // 7 days back
    // crossCheck leaves past rows the past check settled (overdue, moved, or dated by Nasdaq's history) alone.
    const rows = crossCheck([ev("PDD", "2026-11-06", "bmo"), ev("PDD", "2026-11-05", "", { od: true }), ev("PDD", "2026-11-04", "", { nd: 1 })], w);
    expect(rows.map((e) => e.x)).toEqual(["differs", undefined, undefined]);
  });
});

describe("crossCheck", () => {
  it("marks events, keeps both dates, and leaves company-dated and closed-day rows alone", () => {
    const w = win({ "2026-11-11": { CSCO: "amc", AAPL: "bmo" }, "2026-11-19": { ROST: "amc" } });
    const out = crossCheck([
      ev("CSCO", "2026-11-11"),
      ev("ROST", "2026-11-18"),
      ev("AXON", "2026-11-12", "amc", { o: "https://investors.axon.com/" }),
      ev("AAPL", "2026-11-26", "", { c: "Thanksgiving" }),
      ev("ZZZZ", "2026-11-13"),
    ], w);
    expect(out[0]).toMatchObject({ s: "CSCO", d: "2026-11-11", h: "amc", x: "agree" });
    expect(out[1]).toMatchObject({ s: "ROST", d: "2026-11-18", h: "", x: "differs", xd: "2026-11-19", xh: "amc" });
    expect(out[2].x).toBeUndefined();
    expect(out[3].x).toBeUndefined();
    expect(out[4]).toMatchObject({ x: "unknown" });
  });
});

// ── the worker: /api/calendar and /api/ticker ───────────────────────────
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
let nqCalls: string[] = [];
let nqInFlight = 0, nqPeak = 0;
let nasdaq: (day: string) => Response | Promise<Response>;
const fhRow = (symbol: string, date: string, hour = "") => ({ symbol, date, hour, quarter: 1, year: 2027, epsEstimate: 1, epsActual: null, revenueEstimate: 5e9, revenueActual: null });
// Made-up symbols, so no live entry in data/date-overrides.json can win (LESSONS 2026-11-06).
const FH_ROWS = [fhRow("QQXA", "2026-11-11"), fhRow("QQXB", "2026-11-18", "bmo"), fhRow("QQXC", "2026-11-12"), fhRow("QQXD", "2026-11-09"), fhRow("QQXF", "2026-11-09", "bmo"), { ...fhRow("QQXF", "2027-02-22", "bmo"), quarter: 2 },
  { ...fhRow("QQXE", "2026-11-09"), epsEstimate: null, epsActual: 1.1 }]; // no estimate: keeps the 0035 EPS lookup out of these counts
const store = () => (globalThis as any).caches.default.store as Map<string, string>;
/** A minute passes: the per-colo builder lock expires. */
const unlock = () => { for (const k of [...store().keys()]) if (k.includes("nq%3Ax%3Alock")) store().delete(k); };

beforeEach(() => {
  waits = []; nqCalls = []; nqInFlight = 0; nqPeak = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-09T15:00:00Z")); // Monday 10 AM ET
  (globalThis as any).caches = { default: new MemCache() };
  nasdaq = (day) => new Response(JSON.stringify(nqDay(
    day === "2026-11-09" ? [{ symbol: "QQXD", time: "time-pre-market" }, { symbol: "QQXE", time: "time-pre-market" }] :
    day === "2026-11-11" ? [{ symbol: "QQXA", time: "time-after-hours" }] :
    day === "2026-11-12" ? [{ symbol: "QQXF", time: "time-pre-market" }] : // 0078: PDD-shaped, the feed says Mon 11-09
    day === "2026-11-17" ? [{ symbol: "QQXB", time: "time-pre-market" }] :
    [{ symbol: "FILLER", time: "time-not-supplied" }],
  )));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") {
      nqCalls.push(url.searchParams.get("date")!);
      nqInFlight++; nqPeak = Math.max(nqPeak, nqInFlight);
      await Promise.resolve();
      try { return await nasdaq(url.searchParams.get("date")!); } finally { nqInFlight--; }
    }
    // 0078: QQXF reports quarterly (Aug 10, May 11), so Feb 22 skips the Nov quarter and the sheet looks back for it.
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: url.pathname.includes("/QQXF/")
      ? [{ dateReported: "8/10/2026", eps: 1, consensusForecast: 1, fiscalQtrEnd: "Jun 2026" }, { dateReported: "5/11/2026", eps: 1, consensusForecast: 1, fiscalQtrEnd: "Mar 2026" }] : [] } } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      if (sym) return new Response(JSON.stringify({ earningsCalendar: FH_ROWS.filter((r) => r.symbol === sym) }));
      const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
      return new Response(JSON.stringify({ earningsCalendar: FH_ROWS.filter((r) => r.date >= from && r.date <= to) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response(JSON.stringify({}), { status: 200 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const call = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  const body = (await r.json()) as any;
  // 0114 bounce 3: what the browser does with `fill` (askFill): the window's fill, in a request of its own.
  if (body?.fill) {
    const q = new URL(`https://x${path}`).searchParams;
    await worker.fetch(new Request(`https://mutaafaziz.com/metaphases/api/xcheck/fill?from=${q.get("from")}&to=${q.get("to")}`), env, ctx);
    await Promise.all(waits); waits = [];
  }
  return body;
};
const WEEKS = "/api/calendar?from=2026-11-09&to=2026-11-20";
/** Requests a minute apart until the window has folded (5 builds of 2 days); returns the last calendar. */
const warm = async () => { let r: any; for (let i = 0; i < 6; i++) { unlock(); r = await call(WEEKS); } return r; };

describe("/api/calendar cross-check (0015)", () => {
  it("marks agree / differs / unknown, fills a session only on agreement, and skips reported rows", async () => {
    const r = await warm();
    const by = (s: string) => r.events.find((e: EarningsEvent) => e.s === s);
    expect(by("QQXA")).toMatchObject({ d: "2026-11-11", h: "amc", x: "agree" });
    expect(by("QQXB")).toMatchObject({ d: "2026-11-18", h: "bmo", x: "differs", xd: "2026-11-17", xh: "bmo" });
    expect(by("QQXC")).toMatchObject({ d: "2026-11-12", h: "", x: "unknown" });
    expect(by("QQXE").x).toBeUndefined(); // figures in: the date is settled
    expect(r.warnings).toEqual([]);
    expect(r.unchecked).toBeUndefined();
    expect(nqCalls.length).toBe(10);
  });

  it("fetches at most 2 Nasdaq days per request, one builder per colo per minute, and none once the window is folded", async () => {
    await call(WEEKS);
    expect(nqCalls.length).toBe(2);
    expect(nqPeak).toBeLessThanOrEqual(2);
    await call(WEEKS); // same minute: the lock holds
    expect(nqCalls.length).toBe(2);
    await warm();
    const n = nqCalls.length;
    unlock();
    await call("/api/calendar?from=2026-11-16&to=2026-11-20");
    expect(nqCalls.length).toBe(n);
  });

  it("a cold month view (its weekly chunks fired at once) makes at most a few Nasdaq calls in total", async () => {
    await Promise.all([["2026-11-09", "2026-11-15"], ["2026-11-16", "2026-11-22"], ["2026-11-23", "2026-11-29"], ["2026-11-30", "2026-12-06"]]
      .map(([f, t]) => worker.fetch(new Request(`https://mutaafaziz.com/metaphases/api/calendar?from=${f}&to=${t}`), env, ctx)));
    await Promise.all(waits); waits = [];
    expect(nqCalls.length).toBeLessThanOrEqual(4); // only chunks overlapping the window may build, 2 days each
  });

  it("leaves the calendar intact when Nasdaq fails, with no warning, and doesn't ask again for 15 minutes", async () => {
    nasdaq = () => new Response("nope", { status: 503 });
    const r = await call(WEEKS);
    const qqxa = r.events.find((e: EarningsEvent) => e.s === "QQXA");
    expect(qqxa).toMatchObject({ d: "2026-11-11", h: "" });
    expect(qqxa.x).toBeUndefined();
    expect(r.warnings).toEqual([]);
    expect(r.unchecked).toBe(10);
    const first = [...nqCalls];
    unlock();
    await call(WEEKS);
    expect(nqCalls.slice(first.length).some((d) => first.includes(d))).toBe(false); // failed days are remembered
  });

  it("never retries a 429 on this optional path", async () => {
    nasdaq = () => new Response("slow down", { status: 429 });
    await call(WEEKS);
    expect(nqCalls.length).toBe(2);
  });

  it("a well-formed empty day (rows: null) is a real answer, not a failure", async () => {
    nasdaq = (day) => new Response(JSON.stringify(day === "2026-11-12" ? { data: { asOf: "Thu, Nov 12, 2026", headers: null, rows: null } } : nqDay([{ symbol: "FILLER", time: "time-not-supplied" }])));
    const r = await warm();
    expect(r.events.find((e: EarningsEvent) => e.s === "QQXC").x).toBe("unknown");
    expect(r.unchecked).toBeUndefined();
  });

  it("doesn't call Nasdaq for ranges far from the next two weeks", async () => {
    await call("/api/calendar?from=2027-03-01&to=2027-03-05");
    expect(nqCalls).toEqual([]);
    // 0148: a past week the feed has dropped asks Nasdaq's per-date calendar for its rows (at most 2 calls a minute).
    // That is the fill, not the cross-check: no window day is read.
    await call("/api/calendar?from=2026-10-05&to=2026-10-09");
    expect(nqCalls.length).toBeLessThanOrEqual(2);
    expect(nqCalls.every((d) => d >= "2026-10-05" && d <= "2026-10-09")).toBe(true);
  });
});

describe("/api/ticker cross-check (0015)", () => {
  it("names Nasdaq's date on the sheet when the calendar found a disagreement, with no extra upstream calls", async () => {
    await warm();
    const before = nqCalls.length;
    const t = await call("/api/ticker/QQXB");
    expect(t.next).toMatchObject({ date: "2026-11-18", session: "bmo", nasdaq: { date: "2026-11-17", session: "bmo" } });
    expect(nqCalls.length).toBe(before);
  });

  it("fills a blank session when both agree, and says nothing extra", async () => {
    await warm();
    const t = await call("/api/ticker/QQXA");
    expect(t.next).toMatchObject({ date: "2026-11-11", session: "amc" });
    expect(t.next.nasdaq).toBeUndefined();
  });

  it("a filled session feeds the report-day state: a before-open report with no figures at 10 AM is 'results expected'", async () => {
    await warm();
    const t = await call("/api/ticker/QQXD");
    expect(t.next).toMatchObject({ date: "2026-11-09", session: "bmo", status: "results-pending" });
  });

  it("0078: on the feed's day, a date Nasdaq lists three days later isn't 'results expected': it's unconfirmed, naming both days", async () => {
    await warm();
    const t = await call("/api/ticker/QQXF");
    expect(t.next.status).toBeUndefined();
    expect(t.next).toMatchObject({ date: "2026-11-09", nasdaq: { date: "2026-11-12", session: "bmo" } });
    expect(t.read[0]).toMatch(/report date isn't confirmed: our data feed put it on Monday, Nov 9, but Nasdaq's calendar lists Thursday, Nov 12 before the opening bell, and no results are in our data yet/);
    expect(t.read.join(" ")).not.toMatch(/were expected|reports Q/);
    // The calendar files the same row as contested, with both days.
    const cal = await call("/api/calendar?from=2026-11-09&to=2026-11-13");
    expect(cal.events.find((e: EarningsEvent) => e.s === "QQXF")).toMatchObject({ d: "2026-11-09", x: "differs", xd: "2026-11-12" });
  });

  it("0078: the day after, the contested quarter is still the next report with Nasdaq's day, not 'results expected' or overdue", async () => {
    await warm();
    for (const [day, iso] of [["Tue", "2026-11-10T15:00:00Z"], ["Wed", "2026-11-11T15:00:00Z"]]) {
      vi.setSystemTime(new Date(iso));
      unlock(); await call("/api/calendar?from=2026-11-09&to=2026-11-13"); // the colo's window for the new day
      const t = await call("/api/ticker/QQXF");
      expect(t.next.status, day).toBeUndefined();
      expect(t.next.overdue, day).toBeUndefined();
      expect(t.next, day).toMatchObject({ date: "2026-11-09", quarter: 1, nasdaq: { date: "2026-11-12", session: "bmo" } });
      expect(t.read[0], day).toMatch(/report date isn't confirmed: our data feed put it on Monday, Nov 9, but Nasdaq's calendar lists Thursday, Nov 12/);
    }
  });

  it("without a cached window, the sheet is unchanged and Nasdaq's calendar is read only for the report's own day", async () => {
    const t = await call("/api/ticker/QQXB");
    expect(t.next).toMatchObject({ date: "2026-11-18", session: "bmo" });
    expect(t.next.nasdaq).toBeUndefined();
    // 0060: the next report's day is read on demand even when Finnhub gives a session (one shared, cached call), so a
    // session the two calendars disagree on is caught without waiting for the window; no other day is fetched.
    expect(nqCalls).toEqual(["2026-11-18"]);
  });
});

// ── 0061: a cold read says which days on screen are still being checked ──
describe("/api/calendar on a cold window (0061)", () => {
  const NEXT_WEEK = "/api/calendar?from=2026-11-16&to=2026-11-20";
  const raw = (path: string) => worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);

  it("names the range's unchecked days, fills those days first, and the next read carries the flag", async () => {
    const res = await raw(NEXT_WEEK);
    const r = await res.json() as any;
    await Promise.all(waits); waits = [];
    expect(r.unchecked).toBe(10);
    expect(r.uncheckedDays).toEqual(["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"]);
    expect(r.fill).toBe(1); // 0114 bounce 3: the browser is asked to fill, too
    expect(r.events.find((e: EarningsEvent) => e.s === "QQXB").x).toBeUndefined();
    // An unflagged answer isn't kept for 10 minutes by the browser.
    expect(Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") ?? "")![1])).toBeLessThanOrEqual(60);
    // The build (after the response, last in the invocation: 0114 bounce 3) spends its two days on the range asked
    // for, not on this week's days nobody is looking at.
    expect(nqCalls.sort()).toEqual(["2026-11-16", "2026-11-17"]);
    expect(nqPeak).toBeLessThanOrEqual(2);
    unlock();
    const again = await call(NEXT_WEEK);
    expect(again.uncheckedDays).toEqual(["2026-11-18", "2026-11-19", "2026-11-20"]);
    expect(nqCalls.slice(2).sort()).toEqual(["2026-11-18", "2026-11-19"]); // still the range's days first
    unlock();
    // QQXB's own day (Nov 18) has loaded now, so the row can be judged.
    const third = await call(NEXT_WEEK);
    expect(third.events.find((e: EarningsEvent) => e.s === "QQXB")).toMatchObject({ x: "differs", xd: "2026-11-17", xh: "bmo" });
    expect(third.uncheckedDays).toEqual(["2026-11-20"]);
  });



  it("a fully checked range carries no uncheckedDays and the usual cache life", async () => {
    await warm();
    const res = await raw(NEXT_WEEK);
    const r = await res.json() as any;
    expect(r.uncheckedDays).toBeUndefined();
    expect(res.headers.get("Cache-Control")).toContain("max-age=600");
  });

  it("a range past the window never lists unchecked days", async () => {
    const r = await call("/api/calendar?from=2026-11-30&to=2026-12-04");
    expect(r.uncheckedDays).toBeUndefined();
  });

  it("a Nasdaq outage lists the days too (the client says it's still checking, never that it checked)", async () => {
    nasdaq = () => new Response("nope", { status: 503 });
    const r = await call(NEXT_WEEK);
    expect(r.uncheckedDays).toHaveLength(5);
    expect(r.warnings).toEqual([]);
  });
});
