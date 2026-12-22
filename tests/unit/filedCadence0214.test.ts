import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { shareMeta } from "../../worker/index";
import { filedCadence, filedQuarterly, skippedQuarter, undatedQuarter, unlistedQuarter } from "../../shared/pending";
import { activeChange } from "../../shared/fiscalChange";
import reportDates from "../../data/report-dates.json" with { type: "json" };
import fiscal from "../../data/fiscal-changes.json" with { type: "json" };

// 0214: with Nasdaq's report dates down, RTX/BKR/TDY named April's Q1 projection as their next report (the December quarter
// skipped), and GLW/AFL/HD/LOW (no feed row at all) said nothing about the report due in January/February. The cadence now
// also comes from the company's own results 8-Ks (data/report-dates.json).

const TODAY = "2026-12-22";
const FILED = (reportDates as any).dates as Record<string, [string, ...unknown[]][]>;

describe("filedCadence", () => {
  it("newest first, up to today, a pre-release inside 30 days of the report left out (GS's Jan 8)", () => {
    expect(filedCadence(FILED.GS, TODAY)).toEqual(["2026-10-13", "2026-07-14", "2026-04-13", "2026-01-15"]);
    expect(filedCadence([["2027-01-20"], ["2026-10-20"]], TODAY)).toEqual(["2026-10-20"]);
    expect(filedCadence(undefined, TODAY)).toEqual([]);
  });
  it("RTX: the feed's April Q1 skips the December quarter, usually late January", () => {
    const c = filedCadence(FILED.RTX, TODAY);
    const skip = skippedQuarter({ date: "2027-04-19", quarter: 1, year: 2027 }, c);
    expect(skip).toEqual({ quarter: 4, year: 2026 });
    expect(undatedQuarter(skip, c, TODAY)).toMatchObject({ quarter: 4, year: 2026, lastYear: "2026-01-27", around: "late January" });
  });
  it("no feed row (GLW, AFL, HD, LOW): the quarter after the newest report, usually when it was a year earlier", () => {
    const usual: Record<string, string> = { GLW: "late January", AFL: "early February", HD: "late February", LOW: "late February" };
    for (const [s, around] of Object.entries(usual)) {
      const c = filedCadence(FILED[s], TODAY);
      const q = unlistedQuarter({ quarter: 3, year: 2026 }, c, TODAY);
      expect(q, s).toEqual({ quarter: 4, year: 2026 });
      expect(undatedQuarter(q, c, TODAY), s).toMatchObject({ around });
    }
  });
  it("unlistedQuarter stays quiet right after a report, for a non-quarterly cadence, or when the quarter doesn't stand for the day", () => {
    const c = ["2026-10-27", "2026-07-28"];
    expect(unlistedQuarter({ quarter: 3, year: 2026 }, c, "2026-11-10")).toBeNull(); // 14 days after: may be the feeds behind
    expect(unlistedQuarter({ quarter: 3, year: 2026 }, ["2026-10-27", "2026-04-28"], TODAY)).toBeNull(); // semiannual
    expect(unlistedQuarter({ quarter: 3, year: 2026 }, c, TODAY, "2026-03-31")).toBeNull(); // an older quarter's end
    expect(unlistedQuarter({ quarter: 3, year: 2026 }, c, TODAY, "2026-09-30")).toEqual({ quarter: 4, year: 2026 });
    expect(unlistedQuarter({ quarter: 4, year: 2026 }, c, TODAY)).toEqual({ quarter: 1, year: 2027 });
  });
  it("review: non-results 8-Ks (LCID's deliveries, BR's December filing) are no quarterly cadence", () => {
    expect(filedQuarterly(filedCadence(FILED.LCID, TODAY))).toBe(false);
    expect(filedQuarterly(filedCadence(FILED.BR, TODAY))).toBe(false);
    expect(filedQuarterly(filedCadence(FILED.RTX, TODAY))).toBe(true);
  });
  it("every universe company with a quarterly 8-K history: a feed next two quarters on is caught, and no row at all names the next quarter", () => {
    const missed: string[] = [];
    for (const [s, rows] of Object.entries(FILED)) {
      if (activeChange(fiscal as any, s, TODAY)) continue; // 0163: a fiscal-year change has its own note
      const c = filedCadence(rows, TODAY);
      if (!filedQuarterly(c)) continue; // not read as a cadence at all (review): never a false skip either
      // Right after a long fiscal-Q4 step (NDSN: Aug 19 → Dec 15, 118 days) 0038's guard can't tell the cadence, with Nasdaq's
      // dates as with these: it stays quiet rather than guess (and its next report is a normal ~90 days on).
      if ((Date.parse(c[0]) - Date.parse(c[1])) / 864e5 > 115) continue;
      // The RTX shape: the feed's next row is two quarters after the newest report.
      const far = new Date(Date.parse(c[0] + "T12:00:00Z") + 182 * 864e5).toISOString().slice(0, 10);
      if (!skippedQuarter({ date: far, quarter: 1, year: 2027 }, c)) missed.push(`${s} skip`);
      if (Date.parse(TODAY) - Date.parse(c[0]) >= 30 * 864e5 && !unlistedQuarter({ quarter: 3, year: 2026 }, c, TODAY)) missed.push(`${s} unlisted`);
    }
    expect(missed).toEqual([]);
  });
});

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
let FEED: any[] = [];
const SURPRISES = [
  { period: "2026-09-30", quarter: 3, year: 2026, estimate: 1.4, actual: 1.7, surprisePercent: 21 },
  { period: "2026-06-30", quarter: 2, year: 2026, estimate: 1.4, actual: 1.6, surprisePercent: 14 },
  { period: "2026-03-31", quarter: 1, year: 2026, estimate: 1.3, actual: 1.5, surprisePercent: 15 },
  { period: "2025-12-31", quarter: 4, year: 2025, estimate: 1.5, actual: 1.6, surprisePercent: 7 },
];
beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  (globalThis as any).caches = { default: new MemCache() };
  FEED = [{ symbol: "RTX", date: "2027-04-19", hour: "", quarter: 1, year: 2027, epsEstimate: 1.83, epsActual: null, revenueEstimate: 2.4e10, revenueActual: null }];
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 503 }); // the 0214 condition
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(SURPRISES));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("/api/ticker with Nasdaq down (0214)", () => {
  it("RTX: next is the December quarter, undated, usually late January; April is never named", async () => {
    const r = await get("/api/ticker/RTX");
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "", undated: true, around: "late January", lastYear: "2026-01-27" });
    expect(r.next.projected).toBeUndefined();
    const read = r.read.join(" ");
    expect(read).toContain("usually out late January");
    expect(read).toContain("skips to the quarter after it");
    expect(read).not.toMatch(/Apr(il)? 19/);
  });
  it("RTX's /t/ share meta names no April date", async () => {
    const m = await shareMeta(new URL("https://mutaafaziz.com/metaphases/t/RTX"), env, ctx);
    await Promise.all(waits); waits = [];
    expect(`${m!.title} ${m!.desc}`).not.toMatch(/Apr/);
    expect(m!.title).toContain("date not found yet (usually late January)");
  });
  it("GLW with no feed row at all: the December quarter, usually late January, said in plain words", async () => {
    FEED = [];
    const r = await get("/api/ticker/GLW");
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "", undated: true, around: "late January" });
    const read = r.read.join(" ");
    expect(read).toContain("Our data feed has no date for it yet");
    expect(read).not.toContain("skips to the quarter after it");
    expect(read).not.toContain("next report date isn't known yet");
  });
  it("HD with no feed row: usually late February", async () => {
    FEED = [];
    const r = await get("/api/ticker/HD");
    expect(r.next).toMatchObject({ undated: true, date: "", around: "late February" });
  });
  it("review: a file behind the feed (its newest reported quarter ended after the file's newest filing) is not the cadence", async () => {
    // RTX reported its December quarter (Jan 27) and the feed has it; the committed file still ends Oct 20.
    vi.setSystemTime(new Date("2027-02-20T15:00:00Z"));
    SURPRISES.unshift({ period: "2026-12-31", quarter: 4, year: 2026, estimate: 1.5, actual: 1.6, surprisePercent: 7 });
    try {
      const r = await get("/api/ticker/RTX");
      expect(r.next?.overdue).toBeUndefined();
      expect(r.next?.undated).toBeUndefined();
      expect(r.read.join(" ")).not.toContain("no results are in our data yet");
    } finally { SURPRISES.shift(); }
  });
  it("review: LCID (delivery 8-Ks) with no feed row says nothing invented", async () => {
    FEED = [];
    const r = await get("/api/ticker/LCID");
    expect(r.next?.undated).toBeUndefined();
    expect(r.next?.overdue).toBeUndefined();
  });
  it("a feed that lists the December quarter keeps it, dated", async () => {
    FEED = [{ ...FEED[0], date: "2027-01-26", quarter: 4, year: 2026 }, FEED[0]];
    const r = await get("/api/ticker/RTX");
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "2027-01-26" });
    expect(r.next.undated).toBeUndefined();
  });
});

describe("/api/ticker with Nasdaq up and no feed row (0214)", () => {
  it("GLW: Nasdaq's own dates give the same undated December quarter", async () => {
    FEED = [];
    const rows = [["Sep 2026", "10/27/2026"], ["Jun 2026", "7/28/2026"], ["Mar 2026", "4/28/2026"], ["Dec 2025", "1/28/2026"]].map(([fiscalQtrEnd, dateReported]) => ({ fiscalQtrEnd, dateReported, eps: 0.9, consensusForecast: "0.85", percentageSurprise: "5" }));
    const prev = (globalThis as any).fetch;
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.hostname === "api.nasdaq.com" && url.pathname.includes("earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows } } }));
      return prev(u);
    }));
    const r = await get("/api/ticker/GLW");
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "", undated: true, around: "late January", lastYear: "2026-01-28" });
  });
});
