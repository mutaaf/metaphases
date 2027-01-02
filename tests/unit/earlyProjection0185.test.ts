import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { shareMeta } from "../../worker/index";
import { EARLY_DAYS, earlyProjection, earlyRow, sameQuarterOf, withoutEarly, type SameQuarterFile } from "../../shared/sameQuarter";
import sameQuarterFile from "../../data/same-quarter.json" with { type: "json" };
// 0256: GE now has a company date in data/date-overrides.json (its own notice), which takes the row off the path without a company date that this file tests. Hide only that entry; announced0256Overrides.test.ts covers the company-dated path.
vi.mock("../../data/date-overrides.json", async (importOriginal) => {
  const real = ((await importOriginal()) as { default: Record<string, unknown> }).default;
  return { default: Object.fromEntries(Object.entries(real).filter(([s]) => !["GE"].includes(s))) };
});

// 0185: on Dec 15, 2026 the feed projected BP's December quarter on Thu Jan 14 (after the close), OPCH Jan 11, KSPI Jan 11
// and JKS Jan 19. Each company reported the same quarter last year on Feb 10, Feb 24, Mar 13 and Apr 16, 2026.
const TODAY = "2026-12-15";
const BP_ROWS = [
  { date: "2026-10-30", period: "2026-09" }, { date: "2026-08-04", period: "2026-06" },
  { date: "2026-04-28", period: "2026-03" }, { date: "2026-02-10", period: "2025-12" },
];
// JKS caught up late in April (two reports 13 days apart): the 4th-newest date isn't a year back, the quarter is.
const JKS_ROWS = [
  { date: "2026-10-30", period: "2026-09" }, { date: "2026-08-26", period: "2026-06" },
  { date: "2026-04-29", period: "2026-03" }, { date: "2026-04-16", period: "2025-12" },
];
const GE_ROWS = [
  { date: "2026-10-20", period: "2026-09" }, { date: "2026-07-16", period: "2026-06" },
  { date: "2026-04-21", period: "2026-03" }, { date: "2026-01-22", period: "2025-12" },
];

describe("sameQuarterOf / earlyProjection", () => {
  it("BP: last year's December quarter is Feb 10; Jan 14 is 27 days early → undated, usually early February", () => {
    const sq = sameQuarterOf(BP_ROWS);
    expect(sq).toEqual({ n: "2026-10-30", q: "2025-12", d: "2026-02-10" });
    expect(earlyProjection("2027-01-14", sq, TODAY)).toEqual({ lastYear: "2026-02-10", expected: "2027-02-09", around: "early February" });
  });
  it("JKS: the quarter, not the 4th-newest date, finds last year's report (Apr 16): Jan 19 is early", () => {
    const sq = sameQuarterOf(JKS_ROWS);
    expect(sq?.d).toBe("2026-04-16");
    expect(earlyProjection("2027-01-19", sq, TODAY)).toMatchObject({ lastYear: "2026-04-16", around: "mid-April" });
  });
  it("GE: Jan 20 against Jan 22 last year is within 14 days → unchanged", () => {
    expect(earlyProjection("2027-01-20", sameQuarterOf(GE_ROWS), TODAY)).toBeNull();
  });
  it("the boundary is 14 days before the 52-week anniversary", () => {
    const sq = sameQuarterOf(BP_ROWS)!; // anniversary Feb 9, 2027
    expect(earlyProjection("2027-01-26", sq, TODAY)).toBeNull(); // 14 days
    expect(earlyProjection("2027-01-25", sq, TODAY)).not.toBeNull(); // 15 days
    expect(EARLY_DAYS).toBe(14);
  });
  it("only for the quarter right after the newest report; never for a day already passed (unless asked)", () => {
    const sq = sameQuarterOf(BP_ROWS)!;
    expect(earlyProjection("2027-04-10", sq, TODAY)).toBeNull(); // 162 days after Oct 30: a later quarter
    expect(earlyProjection("2026-12-10", sq, TODAY)).toBeNull(); // passed
    // Passed (or arrived) early day: undated through the usual day's window, late after it; never null, so never named again.
    expect(earlyProjection("2027-01-14", sq, "2027-01-14", true)).toMatchObject({ around: "early February" });
    expect(earlyProjection("2027-01-14", sq, "2027-01-20", true)?.late).toBeUndefined();
    expect(earlyProjection("2027-01-14", sq, "2027-02-10", true)?.late).toBeUndefined();
    expect(earlyProjection("2027-01-14", sq, "2027-02-13", true)).toMatchObject({ late: true });
  });
  it("no history, no same quarter in it, or a malformed period: nothing moves", () => {
    expect(sameQuarterOf([])).toBeNull();
    expect(sameQuarterOf(BP_ROWS.slice(0, 3))).toBeNull();
    expect(sameQuarterOf([{ date: "2026-10-30", period: null }, ...BP_ROWS.slice(1)])).toBeNull();
    expect(earlyProjection("2027-01-14", null, TODAY)).toBeNull();
  });
  it("calendar rows: a company date, a Nasdaq mark or figures are never moved", () => {
    const file: SameQuarterFile = { asOf: TODAY, rows: { BP: sameQuarterOf(BP_ROWS)! } };
    const row = { s: "BP", d: "2027-01-14", h: "amc", eA: null, rA: null };
    expect(earlyRow(row, file, TODAY)).not.toBeNull();
    expect(earlyRow({ ...row, o: "https://bp.com/notice" }, file, TODAY)).toBeNull();
    expect(earlyRow({ ...row, x: "agree" }, file, TODAY)).toBeNull();
    expect(earlyRow({ ...row, x: "differs" }, file, TODAY)).toBeNull();
    // Review: "unknown" is Nasdaq's whole window loaded without the company: no listing, so the rule still holds.
    expect(earlyRow({ ...row, x: "unknown" }, file, TODAY)).not.toBeNull();
    // On the early day and after it (no figures), still off the calendar.
    expect(earlyRow(row, file, "2027-01-14")).not.toBeNull();
    expect(earlyRow(row, file, "2027-01-20")).not.toBeNull();
    expect(earlyRow({ ...row, eA: 0.4 }, file, "2027-01-15")).toBeNull();
    expect(earlyRow({ ...row, xf: 1 as const }, file, TODAY)).toBeNull();
    expect(earlyRow({ ...row, s: "GE" }, file, TODAY)).toBeNull(); // no entry
    expect(withoutEarly([row, { ...row, s: "JPM" }], file, TODAY).map((e) => e.s)).toEqual(["JPM"]);
    expect(earlyRow(row, { ...file, asOf: "2026-12-16" }, TODAY)).toBeNull(); // a file newer than the reading isn't used
  });
  it("the committed file covers the four companies the critic found, each early on its feed day", () => {
    const f = sameQuarterFile as unknown as SameQuarterFile;
    expect(earlyProjection("2027-01-14", f.rows.BP, TODAY)).toMatchObject({ lastYear: "2026-02-10" });
    expect(earlyProjection("2027-01-11", f.rows.OPCH, TODAY)).toMatchObject({ lastYear: "2026-02-24" });
    expect(earlyProjection("2027-01-11", f.rows.KSPI, TODAY)).toMatchObject({ lastYear: "2026-03-13" });
    expect(earlyProjection("2027-01-19", f.rows.JKS, TODAY)).toMatchObject({ lastYear: "2026-04-16" });
    expect(earlyProjection("2027-01-20", f.rows.GE, TODAY)).toBeNull();
    for (const [s, r] of Object.entries(f.rows)) {
      expect(r.n, s).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.d < r.n, s).toBe(true);
      expect(r.q, s).toMatch(/^\d{4}-\d{2}$/);
    }
  });
});

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let pending: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {} } as any;

// A made-up symbol for the sheet, so no live date override can win (LESSONS 2026-11-06); BP's own shape.
const SYM = "ZZBP";
const q4 = { symbol: SYM, date: "2027-01-14", hour: "amc", quarter: 4, year: 2026, epsEstimate: 0.38, epsActual: null, revenueEstimate: 70864535904, revenueActual: null };
const q1 = { ...q4, date: "2027-04-27", quarter: 1, year: 2027 };
const bpNasdaq = [
  { fiscalQtrEnd: "Sep 2026", dateReported: "10/30/2026", eps: 3.26, consensusForecast: "2.66", percentageSurprise: "22" },
  { fiscalQtrEnd: "Jun 2026", dateReported: "8/4/2026", eps: 2.22, consensusForecast: "1.98", percentageSurprise: "12" },
  { fiscalQtrEnd: "Mar 2026", dateReported: "4/28/2026", eps: 1.24, consensusForecast: "0.91", percentageSurprise: "36" },
  { fiscalQtrEnd: "Dec 2025", dateReported: "2/10/2026", eps: 0.18, consensusForecast: "0.2", percentageSurprise: "-10" },
];
const geNasdaq = [
  { fiscalQtrEnd: "Sep 2026", dateReported: "10/20/2026", eps: 2.1, consensusForecast: "1.9", percentageSurprise: "10" },
  { fiscalQtrEnd: "Jun 2026", dateReported: "7/16/2026", eps: 2.0, consensusForecast: "1.8", percentageSurprise: "10" },
  { fiscalQtrEnd: "Mar 2026", dateReported: "4/21/2026", eps: 1.9, consensusForecast: "1.7", percentageSurprise: "10" },
  { fiscalQtrEnd: "Dec 2025", dateReported: "1/22/2026", eps: 1.8, consensusForecast: "1.6", percentageSurprise: "10" },
];
let feed: unknown[];
let nqRows: unknown[];
let calRows: unknown[];

beforeEach(() => {
  pending = [];
  feed = [q4, q1];
  nqRows = bpNasdaq;
  calRows = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.includes("earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqRows } } }));
    if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: url.searchParams.get("symbol") ? feed : calRows }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(pending); pending = [];
  return r;
};

describe("/api/ticker: a projection weeks before last year's same-quarter report isn't the report day (0185)", () => {
  it("BP's shape: next is the December quarter, date not found yet, usually early February; Jan 14 is never named", async () => {
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "", undated: true, early: 1, lastYear: "2026-02-10", around: "early February", periodEnd: "2026-12", epsE: 0.38 }); // same quarter: its estimate stands
    expect(r.next.projected).toBeUndefined();
    const read = r.read.join(" ");
    expect(read).toContain("Q4 report date hasn't been found yet");
    expect(read).toContain("Tuesday, Feb 10");
    expect(read).toContain("Our data feed projects a day weeks before that");
    expect(read).not.toContain("skips to the quarter after it");
    expect(read).not.toMatch(/Jan(uary)? 14/);
    expect(read).not.toMatch(/Apr(il)? 27/);
  });

  it("the /t/ unfurl never names Jan 14", async () => {
    const m = await shareMeta(new URL(`https://mutaafaziz.com/metaphases/t/${SYM}`), env, ctx);
    await Promise.all(pending); pending = [];
    expect(m!.title).toBe(`${SYM}'s Q4 report: date not found yet (usually early February) · Metaphases`);
    expect(`${m!.title} ${m!.desc}`).not.toMatch(/Jan(uary)? 14/);
  });

  it("GE's shape (Jan 20 against Jan 22 last year) keeps its projected date", async () => {
    nqRows = geNasdaq;
    feed = [{ ...q4, date: "2027-01-20", hour: "bmo" }];
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next).toMatchObject({ date: "2027-01-20", projected: true });
    expect(r.next.undated).toBeUndefined();
  });

  it("once the early day passes with no results, it's still 'date not found yet', never 'expected Jan 14'", async () => {
    vi.setSystemTime(new Date("2027-01-20T15:00:00Z"));
    feed = [q1];
    // The calendar's cached row for the passed day (Finnhub's `symbol=` lists future dates only).
    calRows = [{ ...q4 }];
    await get(`/api/calendar?from=2027-01-14&to=2027-01-14`);
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next.overdue).toBeUndefined();
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "", undated: true, around: "early February" });
    expect(r.read.join(" ")).not.toMatch(/Jan(uary)? 14/);
  });
});

describe("review: the early day itself, the day after, and the hand-off after the lookback (0185)", () => {
  it("on Jan 14 after the close and on Jan 15 the sheet never names Jan 14 (no 'results expected', no 'date being checked')", async () => {
    vi.setSystemTime(new Date("2027-01-14T23:00:00Z"));
    feed = [q4, q1];
    let r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next.status).toBeUndefined();
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "", undated: true, around: "early February" });
    expect(r.read.join(" ")).not.toMatch(/Jan(uary)? 14/);
    vi.setSystemTime(new Date("2027-01-15T15:00:00Z"));
    feed = [q1];
    calRows = [{ ...q4 }];
    await get(`/api/calendar?from=2027-01-14&to=2027-01-14`);
    r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next.status).toBeUndefined();
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "", undated: true, periodEnd: "2026-12" });
    expect(r.read.join(" ")).not.toMatch(/Jan(uary)? 14/);
  });

  it("JKS's shape in February (no cached row left): still 'usually mid-April' from the same quarter, never overdue", async () => {
    vi.setSystemTime(new Date("2027-02-10T15:00:00Z"));
    nqRows = [
      { fiscalQtrEnd: "Sep 2026", dateReported: "10/30/2026", eps: -0.03, consensusForecast: "-1.14", percentageSurprise: "0" },
      { fiscalQtrEnd: "Jun 2026", dateReported: "8/26/2026", eps: -1.79, consensusForecast: "-0.7", percentageSurprise: "0" },
      { fiscalQtrEnd: "Mar 2026", dateReported: "4/29/2026", eps: -1.52, consensusForecast: "-1.59", percentageSurprise: "0" },
      { fiscalQtrEnd: "Dec 2025", dateReported: "4/16/2026", eps: -2.29, consensusForecast: "-2", percentageSurprise: "0" },
    ];
    feed = [{ ...q1, date: "2027-04-29", hour: "bmo" }];
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next.overdue).toBeUndefined();
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "", undated: true, lastYear: "2026-04-16", around: "mid-April" });
  });
});

describe("/api/calendar leaves an early projection off its day (0185)", () => {
  it("BP's Jan 14 row (feed: after the close) is gone; a row within 14 days of its anniversary stays", async () => {
    vi.setSystemTime(new Date("2026-12-16T15:00:00Z")); // the committed file's day (it isn't read before its asOf)
    calRows = [
      { symbol: "BP", date: "2027-01-14", hour: "amc", quarter: 4, year: 2026, epsEstimate: 0.37, epsActual: null, revenueEstimate: 70864535904, revenueActual: null },
      { symbol: "GE", date: "2027-01-20", hour: "bmo", quarter: 4, year: 2026, epsEstimate: 2.09, epsActual: null, revenueEstimate: 13675931017, revenueActual: null },
    ];
    const r = await (await get(`/api/calendar?from=2027-01-11&to=2027-01-22`)).json() as any;
    const syms = r.events.map((e: any) => `${e.s} ${e.d}`);
    expect(syms).not.toContain("BP 2027-01-14");
    expect(syms).toContain("GE 2027-01-20");
  });
});
