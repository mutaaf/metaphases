import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseWatchShare, shortDay, WATCH_SHARE_MAX, watchSharePath, watchShareText } from "../../shared/watchShare";
import { isDeepLink } from "../../src/lib/deepLink";
import { shareMeta } from "../../worker/index";
import universe from "../../data/universe.json" with { type: "json" };

// 0016: a watchlist shared as /w?s=AAPL,MSFT unfurls with the count and the next three reporters' dates.

const KNOWN = new Set(["AAPL", "MSFT", "NVDA", "DIS", "BRK.B", "BF-B"]);
const known = (s: string) => KNOWN.has(s);

describe("parseWatchShare", () => {
  it("upper-cases, de-duplicates and keeps only symbols the universe knows, in order", () => {
    expect(parseWatchShare("aapl,MSFT, nvda,aapl,ZZZZ,<script>,123,brk.b", known)).toEqual(["AAPL", "MSFT", "NVDA", "BRK.B"]);
    expect(parseWatchShare("AAPL MSFT", known)).toEqual(["AAPL", "MSFT"]);
  });
  it("an empty, missing or all-junk list is empty", () => {
    expect(parseWatchShare("", known)).toEqual([]);
    expect(parseWatchShare(null, known)).toEqual([]);
    expect(parseWatchShare(",,,%%%,QQQQQQQQQQQQ", known)).toEqual([]);
  });
  it("caps the list at 40 symbols", () => {
    const many = Array.from({ length: 60 }, (_, i) => `S${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`);
    const out = parseWatchShare(many.join(","), () => true);
    expect(out).toHaveLength(WATCH_SHARE_MAX);
    expect(out).toEqual(many.slice(0, 40));
  });
  it("the share path is base-relative and round-trips", () => {
    expect(watchSharePath(["AAPL", "BRK.B"])).toBe("/w?s=AAPL,BRK.B");
    expect(parseWatchShare(new URLSearchParams(watchSharePath(["AAPL", "BRK.B"]).split("?")[1]).get("s"), known)).toEqual(["AAPL", "BRK.B"]);
  });
  it("a shared list is a deep link (no lens picker)", () => {
    expect(isDeepLink("/w", "?s=AAPL")).toBe(true);
  });
});

describe("watchShareText", () => {
  const today = "2026-12-13";
  it("names the count and the next three reporters by date, projected dates as not confirmed", () => {
    const t = watchShareText(["AAPL", "MSFT", "NVDA", "DIS"], [
      { s: "AAPL", date: "2027-01-28" }, { s: "MSFT", date: "2027-01-26", projected: true }, { s: "NVDA", date: "2027-02-24" }, { s: "DIS", date: "2027-02-03" },
    ], today);
    expect(t.title).toBe("4 earnings to watch · Metaphases");
    expect(t.desc).toBe("Next up: MSFT around Tue Jan 26 (not confirmed), AAPL Thu Jan 28, DIS Wed Feb 3. A shared watchlist on Metaphases: when each company reports, how it has moved before. Explained, never advice.");
  });
  it("one company, a report today, and past dates ignored", () => {
    const t = watchShareText(["AAPL"], [{ s: "AAPL", date: "2026-12-13" }, { s: "AAPL", date: "2026-10-30" }], today);
    expect(t.title).toBe("1 earnings report to watch · Metaphases");
    expect(t.desc).toMatch(/^Next up: AAPL today\. /);
  });
  it("no dates out yet says so; unreadable dates claim nothing", () => {
    expect(watchShareText(["AAPL", "MSFT"], [], today).desc).toMatch(/^AAPL, MSFT\. No report dates are out yet for these\. /);
    const u = watchShareText(["AAPL", "MSFT", "NVDA", "DIS", "BRK.B"], null, today).desc;
    expect(u).toMatch(/^AAPL, MSFT, NVDA and 2 more\. A shared watchlist/);
    expect(u).not.toMatch(/No report dates/);
  });
  it("a list longer than the lookup says \"among the first 8\" and never claims no dates for all of it", () => {
    const syms = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
    expect(watchShareText(syms, [{ s: "B", date: "2026-12-20" }], today).desc).toMatch(/^Next up among the first 8: B Sun Dec 20\. /);
    expect(watchShareText(syms, [], today).desc).toMatch(/^A, B, C and 7 more\. A shared watchlist/);
  });
  it("short days are right in any time zone", () => {
    expect(shortDay("2027-01-28")).toBe("Thu Jan 28");
    expect(shortDay("2026-12-31")).toBe("Thu Dec 31");
  });
});

// Through the worker on Sun Dec 13 2026: one Finnhub symbol= call per company (cached), company dates applied.
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k" } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const meta = async (path: string) => { const m = await shareMeta(new URL(`https://mutaafaziz.com/metaphases${path}`), env, ctx); await Promise.all(waits); waits = []; return m; };
const FEED: Record<string, { date: string; hour: string }[]> = {
  AAPL: [{ date: "2027-01-28", hour: "amc" }],
  MSFT: [{ date: "2026-12-22", hour: "amc" }],
  NVDA: [{ date: "2027-02-24", hour: "amc" }],
};
let calls: string[] = [];
let failFeed = false;
let failOnly = "";

beforeEach(() => {
  waits = []; calls = []; failFeed = false; failOnly = "";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-13T17:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.pathname.endsWith("/calendar/earnings") && url.searchParams.get("symbol")) {
      const s = url.searchParams.get("symbol")!;
      calls.push(s);
      if (failFeed || s === failOnly) return new Response("busy", { status: 503 });
      return new Response(JSON.stringify({ earningsCalendar: (FEED[s] ?? []).map((r) => ({ symbol: s, quarter: 1, year: 2027, epsEstimate: 1, ...r })) }));
    }
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("0016 through the worker", () => {
  it("/w?s=AAPL,MSFT,NVDA unfurls with the count and real next-report dates", async () => {
    const m = await meta("/w?s=AAPL,MSFT,nvda,AAPL,NOTREAL");
    expect(m?.title).toBe("3 earnings to watch · Metaphases");
    // MSFT's date is 9 days out with a session; the others are more than 21 days out, so the feed's projection (0007).
    expect(m?.desc).toMatch(/^Next up: MSFT Tue Dec 22, AAPL around Thu Jan 28 \(not confirmed\), NVDA around Wed Feb 24 \(not confirmed\)\. /);
    expect(calls.sort()).toEqual(["AAPL", "MSFT", "NVDA"]);
    // A second unfurl of the same list is served from cache.
    await meta("/w?s=AAPL,MSFT,NVDA");
    expect(calls).toHaveLength(3);
  });
  it("an empty or all-junk list gets the generic shared-list page, never a 500", async () => {
    for (const p of ["/w", "/w?s=", "/w?s=%3Cscript%3E,ZZZZZZ"]) {
      const m = await meta(p);
      expect(m?.title).toBe("A shared watchlist · Metaphases");
    }
    expect(calls).toEqual([]);
  });
  it("when the feed is down the unfurl names the companies and claims no dates", async () => {
    failFeed = true;
    const m = await meta("/w?s=AAPL,MSFT");
    expect(m?.title).toBe("2 earnings to watch · Metaphases");
    expect(m?.desc).toMatch(/^AAPL, MSFT\. A shared watchlist/);
  });
  it("one company's call failing is enough to claim no dates (never a wrong \"next up\")", async () => {
    failOnly = "NVDA";
    const m = await meta("/w?s=AAPL,MSFT,NVDA");
    expect(m?.desc).toMatch(/^AAPL, MSFT, NVDA\. A shared watchlist/);
  });
  it("a feed date on a market holiday is said as not confirmed", async () => {
    FEED.DIS = [{ date: "2026-12-25", hour: "bmo" }];
    const m = await meta("/w?s=DIS");
    expect(m?.desc).toMatch(/^Next up: DIS around Fri Dec 25 \(not confirmed\)\. /);
    delete FEED.DIS;
  });
  it("a cold 40-symbol list reads only the first 8, inside the 50-subrequest budget", async () => {
    const forty = Object.keys(universe).filter((s) => /^[A-Z]{1,5}$/.test(s)).slice(0, 40);
    let sub = 0;
    const cache = (globalThis as any).caches.default as MemCache;
    const m0 = cache.match.bind(cache), p0 = cache.put.bind(cache);
    cache.match = async (r: Request) => { sub++; return m0(r); };
    cache.put = async (r: Request, res: Response) => { sub++; return p0(r, res); };
    const f0 = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (u: string, i?: RequestInit) => { sub++; return (f0 as any)(u, i); }));
    const m = await meta(`/w?s=${forty.join(",")}`);
    expect(m?.title).toBe("40 earnings to watch · Metaphases");
    expect(calls).toEqual(forty.slice(0, 8));
    expect(sub).toBeLessThanOrEqual(30);
  });
});
