import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { shareMeta } from "../../worker/index";
import { skippedQuarter, undatedQuarter } from "../../shared/pending";

// 0187: KB Home on Dec 17, 2026. Nasdaq dates its last four reports Sep 22, Jun 23, Mar 24 and Dec 18 (2025); the feed's only
// upcoming row is Q1 2027, projected Mar 22. The November quarter's usual day is Dec 17 (52 weeks after Dec 18, 2025), so
// today sits inside undatedQuarter's ±3-day lag window. That window used to return null, and the March projection took
// `next` ("Q1 … Around Monday, March 22 · EPS est $0.50"), although Nasdaq's day calendar lists KBH on Dec 22 after hours.
const KBH_REPORTED = ["2026-09-22", "2026-06-23", "2026-03-24", "2025-12-18"];

describe("undatedQuarter inside the lag window (0187)", () => {
  const skip = skippedQuarter({ date: "2027-03-22", quarter: 1, year: 2027 }, KBH_REPORTED);
  it("KBH's November quarter is skipped by the feed", () => {
    expect(skip).toEqual({ quarter: 4, year: 2026 });
  });
  it("Nasdaq lists the company ahead: the skipped quarter stays undated through the window, never null, never late", () => {
    for (const today of ["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]) {
      const u = undatedQuarter(skip, KBH_REPORTED, today, undefined, true);
      expect(u, today).toMatchObject({ quarter: 4, year: 2026, expected: "2026-12-17", lastYear: "2025-12-18", around: "mid-December" });
      expect(u?.late, today).toBeUndefined();
    }
    expect(undatedQuarter(skip, KBH_REPORTED, "2026-12-21", undefined, true)?.late).toBeUndefined(); // review: listed ahead, never "not confirmed"
    expect(undatedQuarter(skip, KBH_REPORTED, "2026-12-21")).toMatchObject({ late: true });
  });
  it("with no listing ahead, the window still says nothing (it may have just reported, with the feeds behind: 0182)", () => {
    expect(undatedQuarter(skip, KBH_REPORTED, "2026-12-17")).toBeNull();
    expect(undatedQuarter(skip, KBH_REPORTED, "2026-12-17", undefined, false)).toBeNull();
  });
});

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const CAL = (key: string) => `https://cache.metaphases.internal/${encodeURIComponent(key)}`;
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let pending: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {} } as any;

// A made-up symbol, so no live date override can win (LESSONS 2026-11-06).
const SYM = "ZZKB";
const TODAY = "2026-12-17";
const q1 = { symbol: SYM, date: "2027-03-22", hour: "amc", quarter: 1, year: 2027, epsEstimate: 0.4954, epsActual: null, revenueEstimate: 1.2e9, revenueActual: null };
const nasdaqRows = [
  { fiscalQtrEnd: "Aug 2026", dateReported: "9/22/2026", eps: 1.15, consensusForecast: "1.1", percentageSurprise: "5" },
  { fiscalQtrEnd: "May 2026", dateReported: "6/23/2026", eps: 1.25, consensusForecast: "1.2", percentageSurprise: "4" },
  { fiscalQtrEnd: "Feb 2026", dateReported: "3/24/2026", eps: 1.05, consensusForecast: "1.0", percentageSurprise: "5" },
  { fiscalQtrEnd: "Nov 2025", dateReported: "12/18/2025", eps: 1.92, consensusForecast: "1.8", percentageSurprise: "7" },
];
/** Seed Nasdaq's folded day-calendar index for today's window: what a warm colo holds (the ticker path never builds it). */
function seedWindow(listed: { d: string; h: "bmo" | "amc" | "" }[]) {
  const days: string[] = [];
  for (let i = 0; i < 15; i++) {
    const t = new Date(TODAY + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + i);
    if (t.getUTCDay() !== 0 && t.getUTCDay() !== 6) days.push(t.toISOString().slice(0, 10));
  }
  const idx: Record<string, { d: string; h: string }[]> = { FILLER: [{ d: days[0], h: "bmo" }] };
  if (listed.length) idx[SYM] = listed;
  (globalThis as any).caches.default.store.set(CAL(`nq:x:idx:v1:${TODAY}`), JSON.stringify({ from: TODAY, to: days[days.length - 1], loaded: days, idx }));
}

beforeEach(() => {
  pending = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.includes("earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nasdaqRows } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: [q1] }));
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

describe("/api/ticker on the skipped quarter's usual day, Nasdaq listing it ahead (0187)", () => {
  it("next is the November quarter, undated; never March's Q1 or its $0.50", async () => {
    seedWindow([{ d: "2026-12-22", h: "amc" }]);
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, date: "", undated: true, epsE: null });
    expect(r.next.date).not.toMatch(/^2027/);
    const read = r.read.join(" ");
    expect(read).toContain("Q4 report date hasn't been found yet");
    expect(read).not.toMatch(/Mar(ch)? 22/);
    expect(read).not.toContain("$0.50");
  });

  it("the /t/ share meta names the Q4 report and no March date", async () => {
    seedWindow([{ d: "2026-12-22", h: "amc" }]);
    const m = await shareMeta(new URL(`https://mutaafaziz.com/metaphases/t/${SYM}`), env, ctx);
    await Promise.all(pending); pending = [];
    expect(m!.title).toBe(`${SYM}'s Q4 report: date not found yet (usually mid-December) · Metaphases`);
    expect(`${m!.title} ${m!.desc}`).not.toMatch(/Mar|\$0\.50/);
  });

  it("control: with no Nasdaq listing ahead, the window stays quiet as 0182 had it (the feed's row stands)", async () => {
    seedWindow([]);
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next).toMatchObject({ quarter: 1, year: 2027, date: "2027-03-22" });
  });

  it("a listing that is not ahead (yesterday) says nothing about the skipped quarter", async () => {
    seedWindow([{ d: "2026-12-16", h: "amc" }]); // yesterday: not ahead
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next.undated).toBeUndefined();
  });
});

describe("listings that don't show the quarter ahead (0187 review)", () => {
  it("a listing on the feed's own day is that row, not the skipped quarter", async () => {
    seedWindow([{ d: "2027-03-22", h: "amc" }]);
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next.undated).toBeUndefined();
  });
  it("a before-the-open listing today, after the open (10:00 ET), is no longer ahead", async () => {
    seedWindow([{ d: TODAY, h: "bmo" }]);
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next.undated).toBeUndefined();
  });
  it("an after-the-close listing today, at 10:00 ET, is still ahead", async () => {
    seedWindow([{ d: TODAY, h: "amc" }]);
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next).toMatchObject({ quarter: 4, year: 2026, undated: true });
  });
  it("no cached window at all: the window goes quiet as 0182 had it", async () => {
    const r = await (await get(`/api/ticker/${SYM}`)).json() as any;
    expect(r.next).toMatchObject({ quarter: 1, year: 2027 });
  });
});

describe("KB Home's own notice dates the Q4 report (0187, data/date-overrides.json)", () => {
  it("/api/ticker/KBH: next is Tue Dec 22 after the close, confirmed, never March", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.hostname === "api.nasdaq.com" && url.pathname.includes("earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nasdaqRows } } }));
      if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: [] } }));
      if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: [{ ...q1, symbol: "KBH" }] }));
      if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
      return new Response("{}", { status: 404 });
    }));
    const r = await (await get(`/api/ticker/KBH`)).json() as any;
    expect(r.next).toMatchObject({ date: "2026-12-22", session: "amc", quarter: 4, year: 2026 });
    expect(r.next.confirmed).toContain("prnewswire.com");
    expect(r.next.projected).toBeUndefined();
    expect(r.read.join(" ")).not.toMatch(/Mar(ch)? 22/);
  });
});
