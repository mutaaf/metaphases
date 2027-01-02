import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { applyFiledHabit, filedHabitBefore, validateSettled, type SettledSessions } from "../../shared/settledSessions";
import type { EarningsEvent } from "../../shared/types";
import worker from "../../worker/index";
// 0256: GE and UAL now have a company date in data/date-overrides.json (its own notice), which takes the row off the path without a company date that this file tests. Hide only those entries; announced0256Overrides.test.ts covers the company-dated path.
vi.mock("../../data/date-overrides.json", async (importOriginal) => {
  const real = ((await importOriginal()) as { default: Record<string, unknown> }).default;
  return { default: Object.fromEntries(Object.entries(real).filter(([s]) => !["GE", "UAL"].includes(s))) };
});

// 0184: 21 projected January reports (GE, DAL, TRV…) sat under "After close" on /api/calendar, the day view and the ICS,
// though every one of their last four results 8-Ks was accepted before the open and #360 settled those days. The sheet's
// `next` already took the filed habit (0183); the calendar row read the feed's placeholder. Now every surface follows the
// company's filings for a row it hasn't dated. GE and DAL are real (their settled entries are under test); NFLX and UAL
// (after-close reporters, no entries) are the controls that must not move.

const SETTLED = settledFile as unknown as SettledSessions;
const TODAY = "2026-12-15";
const row = (s: string, d: string, h: EarningsEvent["h"], extra: Partial<EarningsEvent> = {}): EarningsEvent => ({ s, d, h, eE: 1, eA: null, rE: 1e9, rA: null, ...extra } as EarningsEvent);

describe("0184: the filed habit before a row's day", () => {
  it("is the settled session when the newest settled report is last quarter's, else undefined", () => {
    expect(filedHabitBefore(SETTLED, "GE", "2027-01-20", TODAY)).toBe("bmo");
    expect(filedHabitBefore(SETTLED, "DAL", "2027-01-11", TODAY)).toBe("bmo");
    expect(filedHabitBefore(SETTLED, "NFLX", "2027-01-18", TODAY)).toBeUndefined();
    // CNXC: only its two older (before-open) 8-Ks are settled; its newer reports moved after 4 p.m. and aren't in the
    // file, so filings from March say nothing about January.
    expect(filedHabitBefore(SETTLED, "CNXC", "2027-01-12", TODAY)).toBeUndefined();
  });

  it("the validator rejects a settled bmo whose 8-K was accepted at 9:30 a.m. ET or later", () => {
    expect(validateSettled(settledFile)).toEqual([]);
    const at = (accepted: string) => validateSettled({ ZZ: [{ date: "2026-10-20", hour: "bmo", filing: "0000000000-26-000001", accepted, source: "https://example.com/a" }] });
    expect(at("2026-10-20T13:29:59Z")).toEqual([]); // 9:29 a.m. EDT
    expect(at("2026-10-20T13:30:00Z")[0]).toContain("settles nothing, not bmo"); // 9:30 a.m. EDT
    expect(at("2026-10-20T14:05:00Z")[0]).toContain("settles nothing, not bmo");
  });
});

describe("applyFiledHabit", () => {
  it("a projected after-close row of a before-open filer reads before the open; the controls are unchanged", () => {
    const out = applyFiledHabit([row("GE", "2027-01-20", "amc"), row("DAL", "2027-01-11", "amc"), row("NFLX", "2027-01-18", "amc"), row("UAL", "2027-01-18", "amc"), row("GE", "2027-01-20", "bmo", { s: "XX" } as any)], SETTLED, TODAY);
    expect(out.map((e) => e.h)).toEqual(["bmo", "bmo", "amc", "amc", "bmo"]);
  });

  it("marks the session as the usual time, and holds on the report day itself until figures are in", () => {
    expect(applyFiledHabit([row("GE", "2027-01-20", "amc")], SETTLED, TODAY)[0]).toMatchObject({ h: "bmo", hs: "h" });
    expect(applyFiledHabit([row("DAL", "2027-01-11", "amc")], SETTLED, "2027-01-11")[0]).toMatchObject({ h: "bmo", hs: "h" });
    expect(applyFiledHabit([row("DAL", "2027-01-11", "amc", { eA: 1.1 })], SETTLED, "2027-01-11")[0].h).toBe("amc");
    // Held while Nasdaq's day is checked (Time TBD): the filings answer it.
    const held = applyFiledHabit([row("DAL", "2027-01-11", "", { fh: "amc", hu: 1 })], SETTLED, "2027-01-11")[0];
    expect(held).toMatchObject({ h: "bmo", hs: "h" });
    expect(held.hu).toBeUndefined();
    // A held row with no filings stays held.
    expect(applyFiledHabit([row("UAL", "2027-01-12", "", { fh: "amc", hu: 1 })], SETTLED, "2027-01-12")[0]).toMatchObject({ h: "", hu: 1 });
  });

  it("review: one recent filing plus ones over a year old make no habit", () => {
    const old: SettledSessions = { ZZ: [
      { date: "2026-10-20", hour: "bmo", filing: "0000000000-26-000001", accepted: "2026-10-20T10:30:00Z", source: "https://example.com/a" },
      { date: "2025-07-16", hour: "bmo", filing: "0000000000-25-000002", accepted: "2025-07-16T10:30:00Z", source: "https://example.com/b" },
    ] };
    expect(filedHabitBefore(old, "ZZ", "2027-01-20", TODAY)).toBeUndefined();
  });

  it("never touches a company-dated, past or reported row", () => {
    const keep = [
      row("GE", "2027-01-20", "amc", { o: "https://example.com/ge" }),
      row("GE", "2026-12-10", "amc"),
      row("GE", "2027-01-20", "amc", { eA: 1.2 }),
    ];
    expect(applyFiledHabit(keep, SETTLED, TODAY)).toEqual(keep);
  });

  it("bounce 1: a row projected onto a market holiday (MMM on MLK Day) takes the filed habit and keeps its holiday caveat", () => {
    const mmm = applyFiledHabit([row("MMM", "2027-01-18", "amc", { c: "MLK Day" })], SETTLED, TODAY)[0];
    expect(mmm).toMatchObject({ h: "bmo", hs: "h", c: "MLK Day" });
    // An after-close filer on the same holiday (NFLX: no entries) keeps the feed's time.
    expect(applyFiledHabit([row("NFLX", "2027-01-18", "amc", { c: "MLK Day" })], SETTLED, TODAY)[0]).toMatchObject({ h: "amc", c: "MLK Day" });
  });

  it("inside the confirm horizon: the filings win unless Nasdaq backs or leads the feed's time", () => {
    const today = "2026-12-28"; // DAL's Jan 11 is 14 days out: a timed feed row is no longer called projected
    expect(applyFiledHabit([row("DAL", "2027-01-11", "amc")], SETTLED, today)[0].h).toBe("bmo");
    expect(applyFiledHabit([row("DAL", "2027-01-11", "amc", { x: "agree" })], SETTLED, today)[0].h).toBe("amc");
    expect(applyFiledHabit([row("DAL", "2027-01-11", "amc", { hs: "n" })], SETTLED, today)[0].h).toBe("amc");
    // A contest Nasdaq raised on the filings' side resolves to them: no contest left, and (0251) Nasdaq's same-day
    // listing at that time is kept as an agreement, the evidence that keeps the row dated inside the horizon.
    const c = applyFiledHabit([row("DAL", "2027-01-11", "amc", { x: "differs", xd: "2027-01-11", xh: "bmo" })], SETTLED, today)[0];
    expect(c).toMatchObject({ h: "bmo", hs: "h", x: "agree", xh: "bmo" });
    expect(c.xd).toBeUndefined();
    // A projection (far out) ignores Nasdaq's agreement: its listing that far ahead is a projection too.
    expect(applyFiledHabit([row("DAL", "2027-01-11", "amc", { x: "agree" })], SETTLED, TODAY)[0].h).toBe("bmo");
  });
});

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
  { symbol: "GE", date: "2027-01-20", hour: "amc" },
  { symbol: "DAL", date: "2027-01-11", hour: "amc" },
  { symbol: "NFLX", date: "2027-01-19", hour: "amc" },
  { symbol: "UAL", date: "2027-01-12", hour: "amc" },
  { symbol: "MMM", date: "2027-01-18", hour: "amc" }, // bounce 1: projected onto MLK Day
].map((r) => ({ ...r, quarter: 4, year: 2026, epsEstimate: 1.42, epsActual: null, revenueEstimate: 8.2e9, revenueActual: null }));
const DAL_REPORTS = ["2026-10-09", "2026-07-10", "2026-04-08", "2026-01-13"];
const MMM_REPORTS = ["2026-10-20", "2026-07-21", "2026-04-21", "2026-01-20"];
const nqRowsFor = (dates: string[]) => dates.map((d, i) => { const [y, m, dd] = d.split("-"); return { fiscalQtrEnd: ["Sep 2026", "Jun 2026", "Mar 2026", "Dec 2025"][i], dateReported: `${+m}/${+dd}/${y}`, eps: 1.34, consensusForecast: "1.32", percentageSurprise: "1.5" }; });
// Nasdaq's day calendar by date (empty unless a test lists rows).
let NQ_DAY: Record<string, any[]> = {};
let env: any, cache: MemCache, kv: MemKv, waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
function stub() {
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: NQ_DAY[url.searchParams.get("date") ?? ""] ?? [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqRowsFor(url.pathname.includes("/DAL/") ? DAL_REPORTS : url.pathname.includes("/MMM/") ? MMM_REPORTS : GE_REPORTS) } } }));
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

describe("0184 through the worker", () => {
  it("the calendar draws GE and DAL before the open; NFLX and UAL stay after the close", async () => {
    expect(await sessions("2027-01-11", "2027-01-22")).toMatchObject({ GE: "bmo", DAL: "bmo", NFLX: "amc", UAL: "amc" });
  });

  it("GE's sheet: next before the open (usual time), history settled, the typical move measured on the report day", async () => {
    const t = await get(`/api/ticker/GE`);
    expect(t.next).toMatchObject({ session: "bmo", hs: "h", projected: true });
    expect(t.history.slice(0, 4).map((h: any) => h.session)).toEqual(["bmo", "bmo", "bmo", "bmo"]);
    for (const h of t.history.slice(0, 4)) expect(h.move).toBeCloseTo(0.4, 1); // never the day after's +4%
    expect(t.expectedMove).toBeCloseTo(0.4, 1);
  });

  // 0220: Delta's Dec 22 notice dates the report Tue Jan 12 (call 10 a.m. ET, no session named), so its row now sits on
  // the company's day with no stated hour, and the filed habit must still read before the open there.
  it("inside the confirm horizon (Dec 29, Jan 12 is 14 days out) DAL still reads before the open on the calendar and the sheet", async () => {
    vi.unstubAllGlobals(); vi.useRealTimers(); at("2026-12-29");
    expect((await sessions("2027-01-11", "2027-01-11")).DAL).toBeUndefined();
    expect((await sessions("2027-01-12", "2027-01-12")).DAL).toBe("bmo");
    // The sheet states the company's date with no session of its own and the filings' habit as the usual time (0091).
    expect((await get(`/api/ticker/DAL`)).next).toMatchObject({ date: "2027-01-12", session: "", usual: "bmo" });
  });

  it("review: on the report day (Jan 12, before figures) DAL still reads before the open on the calendar and the sheet", async () => {
    vi.unstubAllGlobals(); vi.useRealTimers(); at("2027-01-12");
    expect((await sessions("2027-01-12", "2027-01-12")).DAL).toBe("bmo");
    // The sheet states the company's date with no session of its own and the filings' habit as the usual time (0091).
    expect((await get(`/api/ticker/DAL`)).next).toMatchObject({ date: "2027-01-12", session: "", usual: "bmo" });
  });

  // 0220 review: DAL is company-dated now, so GE's projected timed row carries the horizon and report-day cases.
  it("inside the confirm horizon (Jan 8, Jan 20 is 12 days out) GE's projected row reads before the open on the calendar and the sheet", async () => {
    vi.unstubAllGlobals(); vi.useRealTimers(); at("2027-01-08");
    expect((await sessions("2027-01-20", "2027-01-20")).GE).toBe("bmo");
    expect((await get(`/api/ticker/GE`)).next).toMatchObject({ date: "2027-01-20", session: "bmo", hs: "h" });
  });

  it("on GE's projected report day (Jan 20, before figures) it still reads before the open on the calendar and the sheet", async () => {
    vi.unstubAllGlobals(); vi.useRealTimers(); at("2027-01-20");
    expect((await sessions("2027-01-20", "2027-01-20")).GE).toBe("bmo");
    expect((await get(`/api/ticker/GE`)).next).toMatchObject({ date: "2027-01-20", session: "bmo" });
  });

  it("the ICS (Dec 31, inside the horizon and Nasdaq's window, where it states a time) puts DAL before the open and UAL after the close", async () => {
    vi.unstubAllGlobals(); vi.useRealTimers(); at("2026-12-31");
    // 0251 bounce 1: UAL's feed row states a time only where Nasdaq lists it that day (read into the window first), so
    // the day moved from Dec 28 (Jan 12 was 15 days out, past Nasdaq's 14-day window) to Dec 31.
    NQ_DAY["2027-01-12"] = [{ symbol: "UAL", time: "time-after-hours", marketCap: "$30,000,000,000" }];
    await get(`/api/calendar?from=2027-01-11&to=2027-01-12`);
    await get(`/api/calendar?from=2027-01-11&to=2027-01-12&_r=1`);
    const ics = await (await fetchPath(`/api/ics?s=DAL,UAL`)).text();
    const ev = (sym: string) => ics.replace(/\r\n /g, "").split("BEGIN:VEVENT").find((b) => b.includes(`/t/${sym}`)) ?? "";
    expect(ev("DAL")).toMatch(/before the open/i);
    expect(ev("DAL")).not.toMatch(/after the close/i);
    expect(ev("DAL")).toMatch(/expected|usual|not confirmed/i); // the usual time, never stated as the company's
    expect(ev("UAL")).toMatch(/after the close/i);
  });

  it("bounce 1: MMM's row projected onto MLK Day reads before the open on the calendar, the sheet, the ICS and the day unfurl, caveat kept", async () => {
    const ev = ((await get(`/api/calendar?from=2027-01-11&to=2027-01-22`)).events as any[]).find((e) => e.s === "MMM");
    expect(ev).toMatchObject({ h: "bmo", hs: "h", c: "MLK Day" });
    const t = await get(`/api/ticker/MMM`);
    expect(t.next.session).not.toBe("amc");
    expect(["bmo", ""]).toContain(t.next.session);
    expect(t.history.slice(0, 4).map((h: any) => h.session)).toEqual(["bmo", "bmo", "bmo", "bmo"]);
    const page = await (await fetchPath(`/d/2027-01-18`)).text();
    expect(page).not.toMatch(/MMM[^"<]*after (the )?close/i);
    vi.unstubAllGlobals(); vi.useRealTimers(); at("2027-01-05"); // inside the horizon, where the ICS states a time
    const ics = await (await fetchPath(`/api/ics?s=MMM`)).text();
    const block = ics.replace(/\r\n /g, "").split("BEGIN:VEVENT").find((b) => b.includes(`/t/MMM`)) ?? "";
    // The ICS states no time for a holiday projection: the caveat, never the feed's half of the day.
    expect(block).toMatch(/not confirmed/i);
    expect(block).not.toMatch(/after the close/i);
    expect((await get(`/api/ticker/MMM`)).next.session).not.toBe("amc");
  });

  it("review: Nasdaq's own Jan 18 listing (after hours, a projection too) doesn't hand MMM's sheet back the feed's time", async () => {
    NQ_DAY["2027-01-18"] = [{ symbol: "MMM", time: "time-after-hours", marketCap: "$70,000,000,000" }];
    const t = await get(`/api/ticker/MMM`);
    expect(t.next.session).toBe("bmo");
    expect(((await get(`/api/calendar?from=2027-01-18&to=2027-01-18`)).events as any[]).find((e) => e.s === "MMM")?.h).toBe("bmo");
  });
});
