import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { justResult, recordLine, recordShort, tickerShareDesc } from "../../shared/reported";
import { tickerShareTitle } from "../../shared/pending";
import settledFile from "../../data/settled-figures.json" with { type: "json" };

// 0168: LULU's Dec 8 report is now settled from its 8-K ($1.18 graded, $1.74 printed), which outranks every bar this file
// exercises. These cases stand for any report the release hasn't settled, so they run without that entry (0161's pattern).
const SETTLED = settledFile as unknown as Record<string, unknown[] | undefined>;
let settledLulu: unknown[] | undefined;
beforeEach(() => { settledLulu = SETTLED.LULU; delete SETTLED.LULU; });
afterEach(() => { if (settledLulu) SETTLED.LULU = settledLulu; });

// 0157: the day after a report Nasdaq hasn't listed yet. THOR reported $0.03 vs $0.17 before the open on Tue, Dec 8
// (8-K ex. 99.1); lululemon after the close the same day (company date, 4:30 p.m. call). On Dec 9 Nasdaq's history still
// ended in September, `symbol=` listed only THOR's March projection, and the sheets read "versus $0.78 last quarter" (THO)
// or "beaten the estimate in 4 of its last 4" (LULU) as if no report had happened. THO and LULU are their real entries in
// data/date-overrides.json; ZZTH is the same shape with no company date.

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
let nqSurprise: any[] = [];
let symbolRows: any[] = [];
let fhSurprises: any[] = [];
let profile: any = {};

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-09T15:00:00Z")); // 10 am ET, the day after
  cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    // `symbol=` lists future dates only.
    if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: symbolRows.filter((r) => r.date >= "2026-12-09") }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(fhSurprises));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify(profile));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const nq = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
const fh = (symbol: string, period: string, quarter: number, year: number, actual: number, estimate: number) => ({ period, quarter, year, actual, estimate, surprisePercent: ((actual - estimate) / Math.abs(estimate)) * 100, symbol });
/** The calendar route's cached Dec 8 (what /api/calendar served for that day). */
const calDay = (rows: any[]) => cache.store.set(CAL("cal:v3:2026-12-08"), JSON.stringify(rows));

const thoSetup = (sym: string) => {
  profile = { name: "THOR Industries, Inc.", currency: "USD", estimateCurrency: "USD", country: "US" };
  nqSurprise = [nq("Jul 2026", "9/22/2026", 0.78, "0.93"), nq("Apr 2026", "6/3/2026", 1.86, "1.88"), nq("Jan 2026", "3/4/2026", 0.5, "0.4"), nq("Oct 2025", "12/3/2025", 0.6, "0.55")];
  fhSurprises = [fh(sym, "2026-07-31", 4, 2026, 0.78, 0.93), fh(sym, "2026-04-30", 3, 2026, 1.86, 1.88), fh(sym, "2026-01-31", 2, 2026, 0.5, 0.4), fh(sym, "2025-10-31", 1, 2026, 0.6, 0.55)];
  symbolRows = [{ symbol: sym, date: "2027-03-01", hour: "", quarter: 2, year: 2027, epsEstimate: 0.21, epsActual: null, revenueEstimate: 2.1e9, revenueActual: null }];
};

describe("0157: a company-dated report the calendar has figures for (THOR, Dec 8 before the open)", () => {
  beforeEach(() => {
    thoSetup("THO");
    calDay([{ s: "THO", d: "2026-12-08", h: "bmo", q: 1, y: 2027, eE: 0.17, eA: 0.03, rE: null, rA: null, t: 0, o: "https://finviz.com/news/426491/x", pr: "n" }]);
  });

  it("leads with the report, from the calendar's row, before the March projection", async () => {
    const r = await get("/api/ticker/THO");
    expect(r.justReported).toMatchObject({ date: "2026-12-08", session: "bmo", quarter: 1, year: 2027, epsE: 0.17, epsA: 0.03 });
    // Graded as the calendar grades the same pair (epsVerdict: a gap this wide is on another basis), never as pending.
    expect(r.read[0]).toMatch(/^THOR Industries, Inc\. reported Q1 (yesterday|on Tuesday, Dec 8) before the opening bell: \$0\.03 a share\b/);
    expect(r.read[1]).toMatch(/^THOR Industries, Inc\.'s next report is expected around Monday, Mar 1/);
    expect(justResult(r.justReported).text).not.toBe("Figures not in yet");
  });

  it("never compares the next estimate with a quarter older than the report just out", async () => {
    const r = await get("/api/ticker/THO");
    const all = r.read.join(" ");
    expect(all).not.toMatch(/\$0\.78 last quarter/);
    expect(all).toMatch(/Wall Street expects \$0\.21 a share, versus \$0\.03 last quarter/);
  });

  it("the report heads the history (0039) and the beat record counts it", async () => {
    const r = await get("/api/ticker/THO");
    expect(r.history[0]).toMatchObject({ date: "2026-12-08", epsA: 0.03 });
    expect(r.beatRate.before).toBeUndefined();
    expect(r.read.join(" ")).toMatch(/It has beaten the estimate in 2 of its last 4 reports\./);
  });

  it("the unfurl names the report just out, never the projection three months out", async () => {
    const r = await get("/api/ticker/THO");
    expect(tickerShareTitle("THO", "THOR Industries, Inc.", r.next, r.justReported)).toMatch(/^THO reported Q1: \$0\.03 a share/);
    const desc = tickerShareDesc("THOR Industries, Inc.", r);
    expect(desc).toMatch(/^THOR Industries, Inc\. — Reported Q1 on Tue, Dec 8: \$0\.03 EPS/);
    expect(desc).not.toMatch(/expected around|Mar 1/);
    expect(desc).toMatch(/Beat 2 of its last 4\./);
  });

  it("after JUST_DAYS trading days the projection leads again", async () => {
    vi.setSystemTime(new Date("2026-12-14T15:00:00Z"));
    const r = await get("/api/ticker/THO");
    expect(r.justReported ?? null).toBeNull();
  });
});

describe("0157: a company-dated report with no figures in yet (lululemon, Dec 8 after the close)", () => {
  beforeEach(() => {
    profile = { name: "lululemon athletica inc.", currency: "USD", estimateCurrency: "USD", country: "US" };
    nqSurprise = [nq("Jul 2026", "9/3/2026", 2.06, "1.79"), nq("Apr 2026", "6/4/2026", 1.69, "1.67"), nq("Jan 2026", "3/26/2026", 5.0, "4.8"), nq("Oct 2025", "12/4/2025", 2.5, "2.2")];
    fhSurprises = [fh("LULU", "2026-07-31", 2, 2027, 2.06, 1.79), fh("LULU", "2026-04-30", 1, 2027, 1.69, 1.67), fh("LULU", "2026-01-31", 4, 2026, 5.0, 4.8), fh("LULU", "2025-10-31", 3, 2026, 2.5, 2.2)];
    symbolRows = [];
  });

  it("is reported that day, figures pending, and says so first", async () => {
    const r = await get("/api/ticker/LULU");
    expect(r.justReported).toMatchObject({ date: "2026-12-08", session: "amc", quarter: 3, year: 2027, epsA: null });
    expect(justResult(r.justReported).text).toBe("Figures not in yet");
    expect(r.read[0]).toMatch(/^lululemon athletica inc\. reported Q3 (yesterday|on Tuesday, Dec 8) after the close; the per-share result isn't in our data yet\./);
    expect(tickerShareTitle("LULU", "lululemon athletica inc.", r.next, r.justReported)).toBe("LULU reported Q3 · Metaphases");
    expect(r.read.join(" ")).not.toMatch(/last quarter/);
  });

  it("never says 'beat 4 of its last 4' as if no report had happened", async () => {
    const r = await get("/api/ticker/LULU");
    expect(r.read.join(" ")).not.toMatch(/It has beaten the estimate in 4 of its last 4/);
    expect(recordShort(r.beatRate)).toMatch(/before this report$/);
    expect(tickerShareDesc("lululemon athletica inc.", r)).toMatch(/^lululemon athletica inc\. — Reported Q3 on Tue, Dec 8\. Beat 4 of its last 4 before this report/);
  });

  it("takes Nasdaq's per-date figures the calendar fills a company-dated row with (they're never in the day cache)", async () => {
    cache.store.set(CAL("nq:cal:v3:2026-12-08"), JSON.stringify({ e: { LULU: 0.99 }, a: { LULU: 1.18 } }));
    const r = await get("/api/ticker/LULU");
    expect(r.justReported).toMatchObject({ date: "2026-12-08", session: "amc", epsE: 0.99, epsA: 1.18 });
    expect(r.read[0]).toMatch(/after the close: \$1\.18 a share/);
  });

  it("takes the calendar's figures once its cached day has them", async () => {
    calDay([{ s: "LULU", d: "2026-12-08", h: "amc", q: 3, y: 2027, eE: 0.99, eA: 1.18, rE: null, rA: null, t: 1, o: "https://corporate.lululemon.com/x", pr: "n" }]);
    const r = await get("/api/ticker/LULU");
    expect(r.justReported).toMatchObject({ date: "2026-12-08", session: "amc", epsE: 0.99, epsA: 1.18 });
  });
});

describe("0157: no company date, the feed's next a quarter too far out (THOR-shaped, ZZTH)", () => {
  beforeEach(() => thoSetup("ZZTH"));

  it("the calendar's row with figures for the quarter in between is the report just out", async () => {
    calDay([{ s: "ZZTH", d: "2026-12-08", h: "bmo", q: 1, y: 2027, eE: 0.17, eA: 0.03, rE: null, rA: null, t: 0, pr: "n" }]);
    const r = await get("/api/ticker/ZZTH");
    expect(r.justReported).toMatchObject({ date: "2026-12-08", quarter: 1, epsA: 0.03 });
    expect(r.read.join(" ")).not.toMatch(/\$0\.78 last quarter/);
  });

  it("a passed feed day with no figures and no company date is never called a report", async () => {
    calDay([{ s: "ZZTH", d: "2026-12-08", h: "bmo", q: 1, y: 2027, eE: 0.17, eA: null, rE: null, rA: null, t: 0 }]);
    const r = await get("/api/ticker/ZZTH");
    expect(r.justReported ?? null).toBeNull();
  });

  it("the feed's own newest quarter is the one just before next (no quarter missing): no claim, and no day read", async () => {
    calDay([{ s: "ZZTH", d: "2026-12-08", h: "bmo", q: 1, y: 2027, eE: 0.17, eA: 0.03, rE: null, rA: null, t: 0, pr: "n" }]);
    fhSurprises = [fh("ZZTH", "2026-10-31", 1, 2027, 0.5, 0.4), ...fhSurprises];
    const r = await get("/api/ticker/ZZTH");
    expect(r.justReported ?? null).toBeNull();
  });

  it("a twice-a-year filer (reports six months apart) is never read this way", async () => {
    calDay([{ s: "ZZTH", d: "2026-12-08", h: "bmo", q: 1, y: 2027, eE: 0.17, eA: 0.03, rE: null, rA: null, t: 0, pr: "n" }]);
    nqSurprise = [nqSurprise[0], { ...nqSurprise[1], dateReported: "3/20/2026" }];
    const r = await get("/api/ticker/ZZTH");
    expect(r.justReported ?? null).toBeNull();
  });

  it("nothing cached: the sheet is as before (no new claim)", async () => {
    const r = await get("/api/ticker/ZZTH");
    expect(r.justReported ?? null).toBeNull();
    expect(r.next).toMatchObject({ date: "2027-03-01" });
  });
});

describe("0157: recordLine / recordShort", () => {
  it("names the report the record stops before", () => {
    expect(recordLine({ beats: 1, total: 3, before: "2026-12-08" })).toBe("Before the Tue, Dec 8 report, which isn't counted yet, it had beaten the estimate in 1 of its last 3.");
    expect(recordLine({ beats: 1, total: 3 })).toBe("It has beaten the estimate in 1 of its last 3 reports.");
    expect(recordShort({ beats: 4, total: 4, before: "2026-12-08" })).toBe("beat 4 of its last 4 before this report");
  });
});
