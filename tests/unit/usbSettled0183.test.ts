import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { contestedSession, pastSession, projectedSession, usualSession } from "../../shared/reaction";
import { nasdaqSessionLeads } from "../../shared/sessionLead";
import { settledHabit, settledHour, validateSettled, type SettledSessions } from "../../shared/settledSessions";
import worker from "../../worker/index";
// 0209: USB now has a company date in data/date-overrides.json (its own notice), which takes the row off the
// feed-only path this file tests. Hide only that entry here; banks0209Overrides.test.ts covers the company-dated path.
vi.mock("../../data/date-overrides.json", async (importOriginal) => {
  const real = ((await importOriginal()) as { default: Record<string, unknown> }).default;
  return { default: Object.fromEntries(Object.entries(real).filter(([s]) => !["USB"].includes(s))) };
});

// 0183: U.S. Bancorp's sheet said "Past moves point to after the close" and measured its typical move on the day after,
// though all four of its last results 8-Ks were accepted before 7 a.m. ET. The reaction test (the bigger move wins 3 of 4)
// read a before-the-open report whose move landed on day+1 as an after-close one. The company's own filing is the answer:
// a report day settled in `data/settled-sessions.json` is never overridden by the stock's moves, for the history rows,
// the habit, the contested-time line and the typical move. USB is real (its entries are what's under test); ZZUS is the
// same shape with no filings, the control that shows the moves alone still read "after the close".

const SETTLED = settledFile as unknown as SettledSessions;
const TODAY = "2026-12-15";
const DAY = "2027-01-15"; // USB's projected Q4 report (31 days ahead)
const REPORTS = ["2026-10-15", "2026-07-16", "2026-04-16", "2026-01-20"]; // newest first, USB's report days

describe("0183: USB's settled sessions", () => {
  it("are in the file, valid, and all before the open (accepted 06:47–06:59 ET)", () => {
    expect(validateSettled(settledFile)).toEqual([]);
    for (const d of REPORTS) expect(settledHour(SETTLED, "USB", d, TODAY)).toBe("bmo");
    expect(settledHabit(SETTLED, "USB", REPORTS, TODAY)).toBe("bmo");
  });
});

describe("settledHabit and the reaction helpers", () => {
  const all: SettledSessions = {
    ZA: [
      { date: "2026-10-15", hour: "bmo", filing: "0000000000-26-000001", accepted: "2026-10-15T10:59:47Z", source: "https://example.com/a" },
      { date: "2026-07-16", hour: "bmo", filing: "0000000000-26-000003", accepted: "2026-07-16T10:59:35Z", source: "https://example.com/c" },
    ],
    ZD: [{ date: "2026-10-15", hour: "bmo", filing: "0000000000-26-000001", accepted: "2026-10-15T10:59:47Z", source: "https://example.com/a" }],
    ZB: [
      { date: "2026-10-15", hour: "bmo", filing: "0000000000-26-000001", accepted: "2026-10-15T10:59:47Z", source: "https://example.com/a" },
      { date: "2026-07-16", hour: "amc", filing: "0000000000-26-000002", accepted: "2026-07-16T20:30:00Z", call: "5:00 p.m. ET", source: "https://example.com/b" },
    ],
  };
  it("is the settled session when every settled recent report agrees, else undefined", () => {
    expect(settledHabit(all, "ZA", REPORTS, TODAY)).toBe("bmo");
    expect(settledHabit(all, "ZB", REPORTS, TODAY)).toBeUndefined(); // a split
    expect(settledHabit(all, "ZC", REPORTS, TODAY)).toBeUndefined(); // none
    expect(settledHabit(all, "ZD", REPORTS, TODAY)).toBeUndefined(); // one report isn't "its recent results"
    expect(settledHabit(all, "ZA", ["2026-12-01", "2026-11-01", "2026-10-01", "2026-09-01", "2026-10-15"], TODAY)).toBeUndefined(); // only the last four
    expect(settledHabit(all, "ZA", REPORTS, "2026-10-14")).toBeUndefined(); // not yet out
    expect(settledHabit(all, "ZA", ["2026-11-01", ...REPORTS], TODAY)).toBeUndefined(); // the newest report isn't settled
    expect(settledHabit(SETTLED, "CNXC", ["2026-09-29", "2026-06-29", "2026-03-24", "2026-01-13"], TODAY)).toBeUndefined(); // the habit moved
  });

  // Every report moved the day after: the reaction test alone says "after the close".
  const px: Record<string, number> = {};
  const series = ["2026-10-14", "2026-10-15", "2026-10-16", "2026-07-15", "2026-07-16", "2026-07-17", "2026-04-15", "2026-04-16", "2026-04-17", "2026-01-16", "2026-01-20", "2026-01-21"];
  for (let i = 0; i < series.length; i += 3) { px[series[i]] = 100; px[series[i + 1]] = 100.4; px[series[i + 2]] = 104; }
  const closeOn = (day: string, off: number) => { const i = series.indexOf(day); return i < 0 ? null : px[series[i + off]] ?? null; };

  it("whenever filings settle the session, the reaction test never overrides it", () => {
    expect(contestedSession("amc", "bmo", REPORTS, closeOn)).toBe("amc"); // the moves alone
    expect(contestedSession("amc", "bmo", REPORTS, closeOn, "bmo")).toBe("bmo");
    expect(contestedSession("bmo", "amc", REPORTS, closeOn, "bmo")).toBe("bmo");
    expect(pastSession(undefined, undefined, REPORTS, closeOn)).toBe("amc");
    expect(pastSession(undefined, undefined, REPORTS, closeOn, "bmo")).toBe("bmo");
    expect(pastSession("amc", "amc", REPORTS, closeOn, "bmo")).toBe("bmo"); // a cached feed row is the feed's word
    expect(projectedSession("amc", "amc", REPORTS, closeOn)).toBeNull();
    expect(projectedSession("amc", undefined, REPORTS, closeOn, "bmo")).toBe("bmo");
    expect(projectedSession("bmo", undefined, REPORTS, closeOn, "bmo")).toBeNull();
    expect(usualSession("", REPORTS, closeOn)).toBe("amc");
    expect(usualSession("", REPORTS, closeOn, "bmo")).toBe("bmo");
    expect(nasdaqSessionLeads("amc", "bmo", REPORTS, closeOn)).toBe(false);
    expect(nasdaqSessionLeads("amc", "bmo", REPORTS, closeOn, "bmo")).toBe(true);
    expect(nasdaqSessionLeads("bmo", "amc", REPORTS, closeOn, "bmo")).toBe(false);
  });
});

// ── through the worker ──
function closes() {
  // Report day +0.4%, next day +4%: the day after carries every move.
  const timestamp: number[] = [], close: number[] = [];
  let px = 100, bump: number | null = null;
  for (let t = Date.parse("2025-11-03T20:00:00Z"); t <= Date.parse("2026-12-14T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    const iso = d.toISOString().slice(0, 10);
    if (bump != null) { px *= 1 + bump / 100; bump = null; }
    if (REPORTS.includes(iso)) { px *= 1.004; bump = 4; }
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
const CAL = (k: string) => `https://cache.metaphases.internal/${encodeURIComponent(k)}`;
const nqRows = REPORTS.map((d, i) => { const [y, m, dd] = d.split("-"); return { fiscalQtrEnd: ["Sep 2026", "Jun 2026", "Mar 2026", "Dec 2025"][i], dateReported: `${+m}/${+dd}/${y}`, eps: 1.34, consensusForecast: "1.32", percentageSurprise: "1.5" }; });
let feedDown = false;
let env: any, cache: MemCache, kv: MemKv, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
function stub() {
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqRows } } }));
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (feedDown && url.searchParams.get("symbol")) return new Response("rate limited", { status: 429 });
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      const rows = ["USB", "ZZUS"].map((s) => ({ symbol: s, date: DAY, hour: "amc", quarter: 4, year: 2026, epsEstimate: 1.42, epsActual: null, revenueEstimate: 8.2e9, revenueActual: null }));
      return new Response(JSON.stringify({ earningsCalendar: rows.filter((r) => (sym ? r.symbol === sym : DAY >= from && DAY <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response("{}", { status: 404 });
  }));
}
beforeEach(() => {
  waits = []; feedDown = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  cache = new MemCache(); kv = new MemKv();
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: kv };
  (globalThis as any).caches = { default: cache };
  stub();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const nasdaqSays = (h: Record<string, string>) => cache.store.set(CAL(`nq:x:v1:${DAY}`), JSON.stringify(h));

describe("0183 through the worker: a USB-shaped history whose moves land on day+1", () => {
  it("the control (no filings): the moves alone read after the close", async () => {
    nasdaqSays({ ZZUS: "bmo" });
    const t = await get(`/api/ticker/ZZUS`);
    expect(t.moveSession).toMatchObject({ session: "amc" });
    expect(t.moveSession.filed).toBeUndefined();
    expect(t.history.map((h: any) => h.session)).toEqual(["amc", "amc", "amc", "amc"]);
  });

  it("USB, contested (feed after the close, Nasdaq before the open): the filings settle it before the open everywhere", async () => {
    nasdaqSays({ USB: "bmo" });
    const t = await get(`/api/ticker/USB`);
    expect(t.history.map((h: any) => h.session)).toEqual(["bmo", "bmo", "bmo", "bmo"]);
    // Measured on the report day itself (+0.4%), never the day after (+4%).
    for (const h of t.history) expect(h.move).toBeCloseTo(0.4, 1);
    expect(t.expectedMove).toBeCloseTo(0.4, 1);
    expect(t.moveSession).toEqual({ feed: "amc", nasdaq: "bmo", session: "bmo", filed: 1 });
    expect(t.next.session).toBe("bmo");
    expect(t.next.leadFiled).toBe(1);
    const read = t.read.join(" ");
    expect(read).toContain("Nasdaq's calendar lists it before the opening bell, and the company's own filings put its recent results out at that time too; our data feed says after the close.");
    expect(read).toContain("past moves are measured on the day the company's own filings say its recent results came out: the report day");
    expect(read).not.toContain("moves after its recent reports all fit");
    expect(read).not.toContain("as for a report after the close");
    // The calendar follows the sheet's verdict.
    const e = ((await get(`/api/calendar?from=2027-01-11&to=2027-01-15`)).events as any[]).find((x) => x.s === "USB");
    expect(e.h).toBe("bmo");
  });

  it("review: the data feed's symbol call fails mid-contest: the filings still settle the habit (no feed needed)", async () => {
    // A contest remembered from an earlier read (0060's memo): it is all a degraded build has to go on.
    cache.store.set(CAL("ms:v1:USB"), JSON.stringify({ date: "2026-12-01", feed: "amc", nasdaq: "bmo" }));
    feedDown = true;
    const t = await get(`/api/ticker/USB`);
    expect(t.history.map((h: any) => h.session)).toEqual(["bmo", "bmo", "bmo", "bmo"]);
    expect(t.moveSession).toMatchObject({ session: "bmo", filed: 1 });
    expect(t.read.join(" ")).not.toContain("we can't tell which day the market reacted");
  });

  it("USB, uncontested (Nasdaq lists no time): the projected after-the-close placeholder gives way to the filings' session", async () => {
    nasdaqSays({});
    const t = await get(`/api/ticker/USB`);
    expect(t.history.map((h: any) => h.session)).toEqual(["bmo", "bmo", "bmo", "bmo"]);
    expect(t.expectedMove).toBeCloseTo(0.4, 1);
    expect(t.next).toMatchObject({ session: "bmo", hs: "h", projected: true });
  });
});
