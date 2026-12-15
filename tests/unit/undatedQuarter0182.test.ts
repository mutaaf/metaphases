import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { shareMeta } from "../../worker/index";
import { partOfMonth, skippedQuarter, tickerShareTitle, undatedQuarter } from "../../shared/pending";

// 0182: Goldman Sachs on Dec 15, 2026. Nasdaq dates its last four reports (Oct 13, Jul 14, Apr 13, Jan 15); the feed's only
// upcoming row is Q1 2027, projected Apr 12. The December quarter (usually out mid-January) has no feed row at all.
const GS_REPORTED = ["2026-10-13", "2026-07-14", "2026-04-13", "2026-01-15"];

describe("undatedQuarter", () => {
  it("GS: the December quarter is next, expected around Jan 14 (52 weeks after Jan 15), usually mid-January", () => {
    const skip = skippedQuarter({ date: "2027-04-12", quarter: 1, year: 2027 }, GS_REPORTED);
    expect(skip).toEqual({ quarter: 4, year: 2026 });
    expect(undatedQuarter(skip, GS_REPORTED, "2026-12-15")).toEqual({ quarter: 4, year: 2026, expected: "2027-01-14", lastYear: "2026-01-15", around: "mid-January" });
  });
  it("ahead of the usual day: undated; from it to 3 days after: nothing said (may have just reported); then late", () => {
    const skip = { quarter: 4, year: 2026 };
    expect(undatedQuarter(skip, GS_REPORTED, "2027-01-13")).toMatchObject({ expected: "2027-01-14" });
    expect(undatedQuarter(skip, GS_REPORTED, "2027-01-13")?.late).toBeUndefined();
    expect(undatedQuarter(skip, GS_REPORTED, "2027-01-14")).toBeNull();
    expect(undatedQuarter(skip, GS_REPORTED, "2027-01-17")).toBeNull();
    expect(undatedQuarter(skip, GS_REPORTED, "2027-01-18")).toMatchObject({ late: true });
  });
  it("with two dated reports only, the cadence dates the expectation and no habit is claimed", () => {
    // Last Aug 4, prev May 7 (89 days) → Nov 1.
    expect(undatedQuarter({ quarter: 3, year: 2026 }, ["2026-08-04", "2026-05-07"], "2026-10-20")).toEqual({ quarter: 3, year: 2026, expected: "2026-11-01" });
    expect(undatedQuarter({ quarter: 3, year: 2026 }, ["2026-08-04", "2026-05-07"], "2026-11-04")).toBeNull(); // AXON's shape: 0038's
  });
  it("nothing skipped, nothing undated", () => {
    expect(undatedQuarter(null, GS_REPORTED, "2026-12-15")).toBeNull();
  });
  it("partOfMonth", () => {
    expect(partOfMonth("2026-01-05")).toBe("early January");
    expect(partOfMonth("2026-01-15")).toBe("mid-January");
    expect(partOfMonth("2026-10-28")).toBe("late October");
  });
  it("the share title names no date", () => {
    const t = tickerShareTitle("GS", "Goldman", { date: "", session: "", quarter: 4, undated: true, around: "mid-January" });
    expect(t).toBe("GS's Q4 report: date not found yet (usually mid-January) · Metaphases");
    expect(t).not.toMatch(/Apr/);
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

// A made-up symbol, so no live date override can win (LESSONS 2026-11-06).
const SYM = "ZZGS";
const q1 = { symbol: SYM, date: "2027-04-12", hour: "", quarter: 1, year: 2027, epsEstimate: 19.51, epsActual: null, revenueEstimate: 19415182378, revenueActual: null };
const nasdaqRows = [
  { fiscalQtrEnd: "Sep 2026", dateReported: "10/13/2026", eps: 17.01, consensusForecast: "12.4", percentageSurprise: "37" },
  { fiscalQtrEnd: "Jun 2026", dateReported: "7/14/2026", eps: 12.11, consensusForecast: "10.5", percentageSurprise: "15" },
  { fiscalQtrEnd: "Mar 2026", dateReported: "4/13/2026", eps: 14.12, consensusForecast: "12.3", percentageSurprise: "15" },
  { fiscalQtrEnd: "Dec 2025", dateReported: "1/15/2026", eps: 12.38, consensusForecast: "11.6", percentageSurprise: "7" },
];
let feed: unknown[];

beforeEach(() => {
  pending = [];
  feed = [q1];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.includes("earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nasdaqRows } } }));
    if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: feed }));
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

describe("/api/ticker never skips GS's December quarter (0182)", () => {
  it("next is the quarter ending Dec 2026, with no date, and April is never presented as the next report", async () => {
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "", undated: true, periodEnd: "2026-12", around: "mid-January", lastYear: "2026-01-15", epsE: null });
    expect(r.next.projected).toBeUndefined();
    const read = r.read.join(" ");
    expect(read).toContain("Q4 report date hasn't been found yet");
    expect(read).toContain("Thursday, Jan 15");
    expect(read).toContain("mid-January");
    expect(read).not.toMatch(/Apr(il)? 12/);
    expect(read).not.toContain("next report date isn't known yet"); // one sentence, not two
    expect(read).not.toContain("Going into the report");
  });

  it("the /t/ share meta names no April date and says the December quarter's date isn't found", async () => {
    const m = await shareMeta(new URL(`https://mutaafaziz.com/metaphases/t/${SYM}`), env, ctx);
    await Promise.all(pending); pending = [];
    expect(m!.title).toBe(`${SYM}'s Q4 report: date not found yet (usually mid-January) · Metaphases`);
    expect(m!.desc).toContain("Q4 report date not found yet (usually mid-January)");
    expect(`${m!.title} ${m!.desc}`).not.toMatch(/Apr/);
  });

  it("bank week (review): Jan 12 is still undated, and after the lag window it's 'not confirmed', never April", async () => {
    vi.setSystemTime(new Date("2027-01-12T15:00:00Z"));
    let r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, undated: true, date: "" });
    vi.setSystemTime(new Date("2027-01-19T15:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() }; // a fresh colo, not the Jan 12 sheet
    r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, overdue: true, date: "", periodEnd: "2026-12" });
    expect(r.read.join(" ")).toContain("Q4 report date is not confirmed yet: our data feed has no date for it");
    expect(r.read.join(" ")).not.toMatch(/Apr(il)? 12/);
  });

  it("a feed that lists the December quarter keeps it as next, dated", async () => {
    feed = [{ ...q1, date: "2027-01-14", quarter: 4, year: 2026, epsEstimate: 12.5 }, q1];
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "2027-01-14" });
    expect(r.next.undated).toBeUndefined();
  });

  it("the very next quarter after a normal gap is untouched (no skip)", async () => {
    feed = [{ ...q1, date: "2027-01-14", quarter: 4, year: 2026 }];
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next.undated).toBeUndefined();
  });
});
