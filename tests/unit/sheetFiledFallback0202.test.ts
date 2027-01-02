import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shownSession } from "../../shared/contestedTime";
import worker from "../../worker/index";
// 0209: C now has a company date in data/date-overrides.json (its own notice), which takes the row off the
// feed-only path this file tests. Hide only that entry here; banks0209Overrides.test.ts covers the company-dated path.
// 0256: MKC and GE now have company dates too (announced0256Overrides.test.ts); hidden here for the same reason.
vi.mock("../../data/date-overrides.json", async (importOriginal) => {
  const real = ((await importOriginal()) as { default: Record<string, unknown> }).default;
  return { default: Object.fromEntries(Object.entries(real).filter(([s]) => !["C", "MKC", "GE"].includes(s))) };
});

// 0202: when Nasdaq's earnings-surprise read fails ("Past report dates unavailable"), the sheet lost the company's filed
// habit (0183 keys it on Nasdaq's past dates) and the feed's projected "after close" came back for McCormick, Abbott,
// Fastenal and GE, all before-the-open filers the calendar (0184) already draws under Before open. The filings need
// no Nasdaq (Regions has since dated its report itself): the sheet now reads the habit from data/settled-sessions.json alone, as the calendar does. NFLX (no entries,
// an after-close reporter) is the control.

const TODAY = "2026-12-15";
// ── through the worker ──
const GE_REPORTS = ["2026-10-20", "2026-07-16", "2026-04-21", "2026-01-22"];
function closes() {
  // Report day +0.4%, next day +4%: the day after carries every move (the reaction test alone says "after the close").
  const timestamp: number[] = [], close: number[] = [];
  let px = 100, bump: number | null = null;
  for (let t = Date.parse("2025-11-03T20:00:00Z"); t <= Date.parse("2026-12-14T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    const iso = d.toISOString().slice(0, 10);
    if (bump != null) { px *= 1 + bump / 100; bump = null; }
    if (GE_REPORTS.includes(iso)) { px *= 1.004; bump = 4; }
    timestamp.push(t / 1000); close.push(px);
  }
  return { timestamp, close };
}
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
class MemKv {
  store = new Map<string, string>();
  async get(k: string) { return this.store.get(k) ?? null; }
  async put(k: string, v: string) { this.store.set(k, v); }
}
const FEED = [
  { symbol: "MKC", date: "2027-01-20", hour: "amc" },
  { symbol: "ABT", date: "2027-01-20", hour: "amc" },
  { symbol: "FAST", date: "2027-01-19", hour: "amc" },
  { symbol: "RF", date: "2027-01-22", hour: "amc" },
  { symbol: "GE", date: "2027-01-20", hour: "amc" },
  { symbol: "NFLX", date: "2027-01-21", hour: "amc" },
  { symbol: "C", date: "2027-01-14", hour: "amc" },
].map((r) => ({ ...r, quarter: 4, year: 2026, epsEstimate: 1.42, epsActual: null, revenueEstimate: 8.2e9, revenueActual: null }));

// Nasdaq's day calendar by date (empty unless a test lists rows).
let NQ_DAY: Record<string, any[]> = {};
let env: any, cache: MemCache, kv: MemKv, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
function stub() {
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: NQ_DAY[url.searchParams.get("date") ?? ""] ?? [] } }));
    // Nasdaq's past report dates are down (the 0202 condition): every earnings-surprise read errors.
    if (url.hostname === "api.nasdaq.com") return new Response("upstream error", { status: 503 });
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response("{}", { status: 404 });
  }));
}
const at = (today: string) => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${today}T15:00:00Z`));
  cache = new MemCache(); kv = new MemKv();
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: kv };
  (globalThis as any).caches = { default: cache };
  stub();
};
beforeEach(() => at(TODAY));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); NQ_DAY = {}; });
const fetchPath = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const get = async (path: string) => (await fetchPath(path)).json() as Promise<any>;
const sessions = async (from: string, to: string) => Object.fromEntries(((await get(`/api/calendar?from=${from}&to=${to}`)).events as any[]).map((e) => [e.s, e.h]));

describe("0202: the sheet keeps the filed habit when Nasdaq's past dates fail", () => {
  it("MKC, ABT, FAST, RF and GE read before the open (the usual time), never the feed's after close; the calendar agrees", async () => {
    const cal = await sessions("2027-01-11", "2027-01-29");
    for (const s of ["MKC", "ABT", "FAST", "RF", "GE"]) {
      const t = await get(`/api/ticker/${s}`);
      expect(t.warnings.join(" ")).toMatch(/past report dates/i); // the Nasdaq read really failed
      expect(t.next.session, s).toBe("bmo");
      // The usual time, never stated as the company's; RF's Jan 22 "prior to market open" notice is the company's own word.
      if (s === "RF") expect(t.next.confirmed).toMatch(/regions/); else expect(t.next.hs, s).toBe("h");
      expect(cal[s], s).toBe("bmo");
    }
  });

  it("an after-close reporter with no filings (NFLX) keeps the feed's time on both", async () => {
    expect((await get(`/api/ticker/NFLX`)).next.session).toBe("amc");
    expect((await sessions("2027-01-21", "2027-01-21")).NFLX).toBe("amc");
  });

  it("Citi (its 8-Ks land after 9:30; 0204 settles it from its 8:00 a.m. wire releases) with Nasdaq listing before the open reads before the open, never after close", async () => {
    NQ_DAY["2027-01-14"] = [{ symbol: "C", time: "time-pre-market", marketCap: "$150,000,000,000" }];
    const t = await get(`/api/ticker/C`);
    expect(shownSession(t.next)).toBe("bmo"); // 0180 read Time TBD while nothing settled it; 0204's release entries do
    expect(t.next.session).toBe("bmo");
  });

  it("review: a contested next session (feed after close, Nasdaq before the open) of a filed symbol settles to the filings with history down", async () => {
    vi.unstubAllGlobals(); vi.useRealTimers(); at("2027-01-05");
    NQ_DAY["2027-01-20"] = [{ symbol: "MKC", time: "time-pre-market", marketCap: "$20,000,000,000" }];
    const t = await get(`/api/ticker/MKC`);
    expect(shownSession(t.next)).toBe("bmo");
  });

  it("inside the confirm horizon (Jan 5) the sheet still follows the filings with Nasdaq down", async () => {
    vi.unstubAllGlobals(); vi.useRealTimers(); at("2027-01-05");
    expect((await get(`/api/ticker/MKC`)).next.session).toBe("bmo");
    expect((await sessions("2027-01-20", "2027-01-20")).MKC).toBe("bmo");
  });
});
