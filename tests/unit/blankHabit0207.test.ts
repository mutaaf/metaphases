import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { applyFiledHabit } from "../../shared/settledSessions";
import { eventProjected } from "../../shared/projected";
import SETTLED from "../../data/settled-sessions.json" with { type: "json" };
import type { EarningsEvent } from "../../shared/types";
import { statedSession } from "../../src/lib/sessionText";
import { weekContext } from "../../src/lib/aiContext";

// 0207: rows the feed gives no time at all (AAPL, MSFT, MCK, CSCO; COR, CAH, DIS, PFGC) read "Time TBD" though every
// recent results 8-K settles the session. They take the filed habit as the usual time (`hs: "h"`), marked `hb` so the
// blank feed time still makes the date a projection on every surface. A company with no settled habit (WMB: mixed sessions) stays blank. 0225: INTC's four
// quarter-spaced after-close 8-Ks now settle its habit even without a settled day.

const TODAY = "2026-12-24";
function flat() {
  const timestamp: number[] = [], close: number[] = [];
  for (let t = Date.parse("2025-11-03T20:00:00Z"); t <= Date.parse("2026-12-18T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    timestamp.push(t / 1000); close.push(100 + (timestamp.length % 7));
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
  { symbol: "AAPL", date: "2027-01-27", hour: "" },
  { symbol: "MSFT", date: "2027-01-26", hour: "" },
  { symbol: "MCK", date: "2027-02-02", hour: "" },
  { symbol: "CSCO", date: "2027-02-09", hour: "" },
  { symbol: "COR", date: "2027-02-02", hour: "" },
  { symbol: "CAH", date: "2027-02-03", hour: "" },
  { symbol: "DIS", date: "2027-02-01", hour: "" },
  { symbol: "PFGC", date: "2027-02-03", hour: "" },
  { symbol: "BLK", date: "2027-01-13", hour: "" },
  { symbol: "INTC", date: "2027-01-28", hour: "" },
  { symbol: "WMB", date: "2027-02-09", hour: "" },
].map((r) => ({ ...r, quarter: 4, year: 2026, epsEstimate: 1.42, epsActual: null, revenueEstimate: 8.2e9, revenueActual: null }));

// Nasdaq's day calendar by date (empty unless a test lists rows).
let NQ_DAY: Record<string, any[]> = {};
let nqDayDown = false;
let env: any, cache: MemCache, kv: MemKv, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
function stub() {
  const chart = flat();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings" && nqDayDown) return new Response("down", { status: 503 });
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
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); NQ_DAY = {}; nqDayDown = false; });
const fetchPath = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const get = async (path: string) => (await fetchPath(path)).json() as Promise<any>;
const sessions = async (from: string, to: string) => Object.fromEntries(((await get(`/api/calendar?from=${from}&to=${to}`)).events as any[]).map((e) => [e.s, e.h]));

const AMC = ["AAPL", "MSFT", "MCK", "CSCO"], BMO = ["COR", "CAH", "DIS", "PFGC", "BLK"];

describe("0207: a blank feed time takes the filed habit, and the date stays projected", () => {
  it("the calendar: evening filers after the close, morning filers before the open, usual time, still projected", async () => {
    const events = (await get(`/api/calendar?from=2027-01-11&to=2027-02-12`)).events as any[];
    const by = Object.fromEntries(events.map((e) => [e.s, e]));
    for (const s of [...AMC, ...BMO]) {
      expect(by[s]?.h, s).toBe(AMC.includes(s) ? "amc" : "bmo");
      expect(by[s].hs, s).toBe("h");
      expect(by[s].hb, s).toBe(1);
      expect(eventProjected(by[s], TODAY), s).toBe(true); // BLK is inside the 21-day horizon: still projected
    }
    expect(by.WMB.h).toBe(""); // a mixed record (three evenings, one morning): no made-up session
    expect(by.WMB.hs).toBeUndefined();
    expect(by.INTC).toMatchObject({ h: "amc", hs: "h", hb: 1 }); // 0225: four of four after the close, a quarter apart
  });

  it("the sheet agrees with the grid, Nasdaq failing: usual time, projected, not 'still being checked'", async () => {
    const cal = Object.fromEntries(((await get(`/api/calendar?from=2027-01-11&to=2027-02-12`)).events as any[]).map((e) => [e.s, e.h]));
    for (const s of ["AAPL", "COR", "BLK"]) {
      const t = await get(`/api/ticker/${s}`);
      expect(t.warnings.join(" ")).toMatch(/past report dates/i);
      expect(t.next.session, s).toBe(cal[s]);
      expect(t.next.hs, s).toBe("h");
      expect(t.next.projected, s).toBe(true);
      expect(t.next.unchecked, s).toBeUndefined();
    }
    const wmb = await get(`/api/ticker/WMB`);
    expect(wmb.next.session).toBe("");
    expect(wmb.next.hs).toBeUndefined();
    const intc = await get(`/api/ticker/INTC`); // 0225
    expect(intc.next).toMatchObject({ session: cal.INTC, hs: "h", projected: true });
  });

  it("Nasdaq's own time for that day leads over the habit (expected, never the usual time), on the grid and the sheet", async () => {
    // BLK's filings settle before the open; Nasdaq lists its Jan 13 report after hours. On Jan 4 that day is inside
    // Nasdaq's 14-day window, so its listing fills the blank first and the habit never replaces it.
    at("2027-01-04");
    NQ_DAY["2027-01-13"] = [{ symbol: "BLK", time: "time-after-hours", marketCap: "$150,000,000,000" }];
    const t = await get(`/api/ticker/BLK`); // reads Jan 13 on demand, as a reader opening the sheet does
    expect(t.next.session).toBe("amc");
    expect(t.next.hs).toBe("n");
    const blk = ((await get(`/api/calendar?from=2027-01-11&to=2027-01-15`)).events as any[]).find((e) => e.s === "BLK");
    expect(blk).toMatchObject({ h: "amc", hs: "n" });
    expect(blk.hb).toBeUndefined();
  });

  it("a day Nasdaq hasn't answered for yet stays blank on both surfaces until it does (no habit flipping to Nasdaq's)", async () => {
    at("2027-01-04");
    nqDayDown = true;
    const blk = ((await get(`/api/calendar?from=2027-01-11&to=2027-01-15`)).events as any[]).find((e) => e.s === "BLK");
    expect(blk.h).toBe("");
    expect(blk.hb).toBeUndefined();
    const t = await get(`/api/ticker/BLK`);
    expect(t.next.session).toBe("");
    expect(t.next.unchecked).toBe(true); // short cache and the client's re-read, so Nasdaq's answer arrives
  });

  it("the .ics feed still calls the date tentative (a filled usual time never confirms it)", async () => {
    const text = await (await fetchPath(`/api/ics?s=AAPL,COR`)).text();
    for (const s of ["AAPL", "COR"]) {
      const ev = text.split("BEGIN:VEVENT").find((b) => b.includes(`/t/${s}`)) ?? "";
      expect(ev, s).toMatch(/STATUS:TENTATIVE/);
      expect(ev, s).toMatch(/date not confirmed/);
    }
  });
});

describe("0207: applyFiledHabit and eventProjected with the blank-feed mark", () => {
  const row = (s: string, d: string, extra: Partial<EarningsEvent> = {}): EarningsEvent => ({ s, d, h: "", q: 4, y: 2026, eE: 1, eA: null, rE: null, rA: null, t: 1, ...extra });
  it("fills a blank row with the habit and marks it; a contested or held row stays blank", () => {
    const [a, held, diff, dated] = applyFiledHabit([row("AAPL", "2027-01-27"), row("AAPL", "2027-01-27", { hu: 1, fh: "bmo" } as any), row("AAPL", "2027-01-27", { x: "differs", xd: "2027-01-28" } as any), row("AAPL", "2027-01-27", { o: "https://example.com" })], SETTLED as any, TODAY);
    expect(a).toMatchObject({ h: "amc", hs: "h", hb: 1 });
    expect(held.hb).toBeUndefined();
    expect(diff.h).toBe("");
    expect(dated.hb).toBeUndefined();
  });
  it("leaves the report day itself alone: a habit never decides when results are due", () => {
    const [d] = applyFiledHabit([row("AAPL", TODAY)], SETTLED as any, TODAY);
    expect(d.h).toBe("");
    expect(d.hb).toBeUndefined();
  });
  it("plain-text surfaces (Today, Kids, the week brief, the AI) state no session for a filled row", () => {
    const [a] = applyFiledHabit([row("AAPL", "2027-01-27")], SETTLED as any, TODAY);
    expect(statedSession(a)).toBe("");
    expect(statedSession({ h: "amc" })).toBe("amc");
    expect(weekContext([a], null, "2027-01-25", "2027-01-29", TODAY).events[0].h).toBe("");
  });
  it("the mark keeps a date inside the confirm horizon projected; a timed feed row Nasdaq lists that day isn't", () => {
    expect(eventProjected({ d: "2027-01-05", h: "amc", hb: 1 }, TODAY)).toBe(true);
    expect(eventProjected({ d: "2027-01-05", h: "amc", hb: 1, x: "agree" }, TODAY)).toBe(true); // the blank feed time still decides
    expect(eventProjected({ d: "2027-01-05", h: "amc", x: "agree" }, TODAY)).toBe(false);
    expect(eventProjected({ d: "2027-01-05", h: "amc" }, TODAY)).toBe(true); // 0251 bounce 1: no Nasdaq listing
    expect(eventProjected({ d: TODAY, h: "amc", hb: 1 }, TODAY)).toBe(false); // the report day speaks for itself (0039)
  });
});
