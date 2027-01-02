import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyLeads, leadFor, noteLead, unsettledFor, type SessionLeads } from "../../shared/sessionLead";
import { settleContested, shownSession } from "../../shared/contestedTime";
import type { EarningsEvent } from "../../shared/types";
import worker from "../../worker/index";

// 0180: Wells Fargo, Citi and JPMorgan's projected Jan 14 reports read "after the close" (the feed's placeholder) on the
// calendar, the sheet's card and the moon, though Nasdaq lists that same day before the open and the banks have reported
// before the open all year. 0060 already measured past moves on the right session, but a projected day was left out of
// 0104 (Nasdaq's session leads) and, beyond the calendar's 14-day cross-check, the calendar never saw the contest at all.
// Now a projected day's same-day contest is settled as on a dated day: Nasdaq's session leads when every measured report
// moved on it (WFC, C), else the time is contested and reads as unknown (JPM), never the feed's guess. The sheet shares the
// verdict with the calendar and the ICS through 0104's memo. Made-up symbols (LESSONS 2026-11-06): no override can win.

const TODAY = "2026-12-15";
const DAY = "2027-01-14"; // 30 days ahead: projected even with a session (CONFIRM_HORIZON_DAYS 21)
const REPORTS = ["2026-10-13", "2026-07-14", "2026-04-14", "2026-01-14"]; // newest first, bank season

function closes(day: number[], next: number[]) {
  const timestamp: number[] = [], close: number[] = [];
  let px = 100, bump: number | null = null;
  for (let t = Date.parse("2025-11-03T20:00:00Z"); t <= Date.parse("2026-12-14T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    const iso = d.toISOString().slice(0, 10);
    const i = REPORTS.indexOf(iso);
    if (bump != null) { px *= 1 + bump / 100; bump = null; }
    if (i >= 0) { px *= 1 + day[i] / 100; bump = next[i]; }
    timestamp.push(t / 1000); close.push(px);
  }
  return { timestamp, close };
}
// Every report moved on the report day (before the open), as WFC's and C's do.
const BMO_DAY = [-3.1, 2.4, -4.0, 5.2], BMO_NEXT = [0.4, -0.6, 0.9, -1.1];
// Every report moved the day after (after the close).
const AMC_DAY = [0.4, -0.6, 0.9, -1.1], AMC_NEXT = [-3.1, 2.4, -4.0, 5.2];
// A 2–2 split: the moves don't settle it (JPM-shaped).
const MIX_DAY = [5, 5, 1, 1], MIX_NEXT = [1, 1, 5, 5];

const row = (s: string, d: string, h: EarningsEvent["h"], extra: Partial<EarningsEvent> = {}): EarningsEvent =>
  ({ s, d, h, q: 4, y: 2026, eE: 1.87, eA: null, rE: 2e10, rA: null, t: 1, ...extra }) as EarningsEvent;

describe("the unsettled memo (`u`)", () => {
  const memos: SessionLeads = { ZZJP: { d: DAY, h: "bmo", f: "amc", at: TODAY, u: 1 } };
  it("is written, re-stamped and dropped like a lead, and a lead turning unsettled is a change", () => {
    const m = noteLead(null, "ZZJP", DAY, { h: "bmo", f: "amc", u: 1 }, TODAY)!;
    expect(m.ZZJP).toEqual({ d: DAY, h: "bmo", f: "amc", at: TODAY, u: 1 });
    expect(noteLead(m, "ZZJP", DAY, { h: "bmo", f: "amc", u: 1 }, "2026-12-16")).toBeNull();
    expect(noteLead(m, "ZZJP", DAY, { h: "bmo", f: "amc" }, "2026-12-16")!.ZZJP).toEqual({ d: DAY, h: "bmo", f: "amc", at: "2026-12-16" });
    expect(noteLead(m, "ZZJP", DAY, null, "2026-12-16")).toEqual({});
  });
  it("is never read as a lead (no session headlined), only as a contest", () => {
    expect(leadFor(memos, "ZZJP", DAY, "amc", TODAY)).toBeNull();
    expect(unsettledFor(memos, "ZZJP", DAY, "amc", TODAY)).toMatchObject({ h: "bmo" });
    expect(unsettledFor({ ZZJP: { ...memos.ZZJP, u: undefined } }, "ZZJP", DAY, "amc", TODAY)).toBeNull();
  });
  it("flags the calendar row as contested, so it shows Time TBD with the feed's session kept", () => {
    const e = applyLeads([row("ZZJP", DAY, "amc")], memos, TODAY)[0];
    expect(e).toMatchObject({ h: "amc", x: "differs", xd: DAY, xh: "bmo" });
    expect(e.hs).toBeUndefined();
    expect(settleContested(e)).toMatchObject({ h: "", fh: "amc" });
  });
  it("a company date, figures in, current agreement or another feed session: untouched", () => {
    const keep = [
      row("ZZJP", DAY, "bmo", { o: "https://example.com/ir" }),
      row("ZZJP", DAY, "amc", { eA: 1.9 }),
      row("ZZJP", DAY, "amc", { x: "agree" }),
      row("ZZJP", DAY, "bmo"),
      row("ZZJP", "2027-01-15", "amc"),
    ];
    expect(applyLeads(keep, memos, TODAY)).toEqual(keep);
  });
});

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
const SYM = "ZZWF";
const nqRows = REPORTS.map((d) => { const [y, m, dd] = d.split("-"); return { fiscalQtrEnd: "Sep 2026", dateReported: `${+m}/${+dd}/${y}`, eps: 1.87, consensusForecast: "1.85", percentageSurprise: "1.08" }; });
let cache: MemCache, kv: MemKv, env: any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
let feedHour = "amc";
let historyDown = false, dayDown = false;

function stub(chart: { timestamp: number[]; close: number[] }) {
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return dayDown ? new Response("no", { status: 503 }) : new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com" && historyDown) return new Response("no", { status: 503 });
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqRows } } }));
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      const rows = [{ symbol: SYM, date: DAY, hour: feedHour, quarter: 4, year: 2026, epsEstimate: 1.87, epsActual: null, revenueEstimate: 2e10, revenueActual: null }];
      return new Response(JSON.stringify({ earningsCalendar: rows.filter((r) => (sym ? r.symbol === sym : DAY >= from && DAY <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response("{}", { status: 404 });
  }));
}
beforeEach(() => {
  waits = []; feedHour = "amc"; historyDown = false; dayDown = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  cache = new MemCache(); kv = new MemKv();
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: kv };
  (globalThis as any).caches = { default: cache };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string, raw = false) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return raw ? r.text() : r.json();
};
const nasdaqSays = (h: "bmo" | "amc" | "") => cache.store.set(CAL(`nq:x:v1:${DAY}`), JSON.stringify({ [SYM]: h }));
/** Another colo: no Nasdaq days, no sheet copy, no local KV copies. */
const goCold = () => { for (const k of [...cache.store.keys()]) if (/nq%3Ax%3A|tk%3A|sl%3Alocal|xc%3Alocal|cal%3A/.test(k)) cache.store.delete(k); };
const calRow = async () => ((await get(`/api/calendar?from=2027-01-11&to=2027-01-15`)) as any).events.find((x: any) => x.s === SYM);

describe("0180 through the worker: a projected bank-season day", () => {
  it("WFC-shaped (feed after the close, Nasdaq and every report before the open): before the open on the sheet and calendar", async () => {
    stub(closes(BMO_DAY, BMO_NEXT));
    nasdaqSays("bmo");
    const t: any = await get(`/api/ticker/${SYM}`);
    expect(t.next).toMatchObject({ date: DAY, session: "bmo", hs: "n", feedSession: "amc", projected: true });
    expect(shownSession(t.next)).toBe("bmo");
    const read = t.read.join(" ");
    expect(read).toContain("is expected around Thursday, Jan 14, but we haven't found the company's announcement of the date yet.");
    expect(read).toContain("Nasdaq's calendar lists it before the opening bell");
    expect(read).toContain("our data feed says after the close.");
    expect(JSON.parse(kv.store.get("sl:v1")!)[SYM]).toEqual({ d: DAY, h: "bmo", f: "amc", at: TODAY });
    // The share card still calls a projected date "Around …", with no session glyph.
    const svg = String(await get(`/og/t/${SYM}.svg`, true));
    expect(svg).toContain("Around Thu, Jan 14");
    for (const cold of [false, true]) {
      if (cold) goCold();
      const e = await calRow();
      expect(e).toMatchObject({ d: DAY, h: "bmo", hs: "n", fh: "amc" });
      expect(settleContested(e).h).toBe("bmo");
    }
    // The ICS already gives a projected date no session at all.
    expect(String(await get(`/api/ics?s=${SYM}`, true))).toContain(`SUMMARY:${SYM} earnings · date not confirmed`);
  });

  it("the reverse (feed before the open, Nasdaq and every report after the close): after the close", async () => {
    feedHour = "bmo";
    stub(closes(AMC_DAY, AMC_NEXT));
    nasdaqSays("amc");
    const t: any = await get(`/api/ticker/${SYM}`);
    expect(t.next).toMatchObject({ date: DAY, session: "amc", hs: "n", feedSession: "bmo", projected: true });
    goCold();
    expect(await calRow()).toMatchObject({ h: "amc", hs: "n", fh: "bmo" });
  });

  it("JPM-shaped (the moves don't settle it): unknown on the sheet and calendar, never the feed's after the close", async () => {
    stub(closes(MIX_DAY, MIX_NEXT));
    nasdaqSays("bmo");
    const t: any = await get(`/api/ticker/${SYM}`);
    expect(t.next).toMatchObject({ date: DAY, projected: true, nasdaq: { date: DAY, session: "bmo" } });
    expect(t.next.feedSession).toBeUndefined();
    expect(shownSession(t.next)).toBe("");
    const read = t.read.join(" ");
    expect(read).toContain("is expected around Thursday, Jan 14");
    expect(read).toContain("The time isn't confirmed either: our data feed says after the close, Nasdaq's calendar before the opening bell.");
    expect(read).not.toMatch(/reports Q4 on/);
    expect(String(await get(`/og/t/${SYM}.svg`, true))).toContain("Around Thu, Jan 14");
    expect(JSON.parse(kv.store.get("sl:v1")!)[SYM]).toEqual({ d: DAY, h: "bmo", f: "amc", at: TODAY, u: 1 });
    for (const cold of [false, true]) {
      if (cold) goCold();
      const e = await calRow();
      expect(e.hs).toBeUndefined();
      expect(settleContested(e)).toMatchObject({ h: "", fh: "amc" });
      // 0180 re-review: the raw row itself never states the feed's placeholder (C read h "amc" on the API while every
      // surface drew Time TBD): Time TBD, the feed's kept in `fh`, both calendars named in x/xd/xh.
      expect(e).toMatchObject({ h: "", fh: "amc", x: "differs", xd: DAY, xh: "bmo" });
    }
    expect(String(await get(`/api/ics?s=${SYM}`, true))).toContain(`SUMMARY:${SYM} earnings · date not confirmed`);
  });

  it("STT-shaped (Nasdaq agrees with the feed): unchanged, nothing recorded, and an old verdict dropped", async () => {
    kv.store.set("sl:v1", JSON.stringify({ [SYM]: { d: DAY, h: "bmo", f: "amc", at: "2026-12-14", u: 1 } }));
    stub(closes(AMC_DAY, AMC_NEXT));
    nasdaqSays("amc");
    const t: any = await get(`/api/ticker/${SYM}`);
    expect(t.next).toMatchObject({ date: DAY, session: "amc", projected: true });
    expect(t.next.hs).toBeUndefined();
    expect(t.next.nasdaq).toBeUndefined();
    expect(t.next.feedSession).toBeUndefined();
    expect(JSON.parse(kv.store.get("sl:v1")!)).toEqual({});
    goCold();
    const e = await calRow();
    expect(e).toMatchObject({ h: "amc" });
    expect(e.x).toBeUndefined();
  });

  it("review: the report history can't be read: a recorded lead is never overwritten as unsettled", async () => {
    kv.store.set("sl:v1", JSON.stringify({ [SYM]: { d: DAY, h: "bmo", f: "amc", at: "2026-12-14" } }));
    historyDown = true;
    stub(closes(BMO_DAY, BMO_NEXT));
    nasdaqSays("bmo");
    const t: any = await get(`/api/ticker/${SYM}`);
    expect(shownSession(t.next)).not.toBe("amc");
    expect(JSON.parse(kv.store.get("sl:v1")!)[SYM]).toEqual({ d: DAY, h: "bmo", f: "amc", at: "2026-12-14" });
  });

  for (const [label, memo, want] of [
    ["lead", { d: DAY, h: "bmo", f: "amc", at: "2026-12-14" }, { session: "bmo", hs: "n", feedSession: "amc" }],
    ["unsettled", { d: DAY, h: "bmo", f: "amc", at: "2026-12-14", u: 1 }, { session: "amc", nasdaq: { date: DAY, session: "bmo" } }],
  ] as const) {
    it(`review: Nasdaq's day can't be read: the sheet follows the shared ${label} verdict, as the calendar does`, async () => {
      kv.store.set("sl:v1", JSON.stringify({ [SYM]: memo }));
      dayDown = true;
      stub(closes(BMO_DAY, BMO_NEXT));
      const t: any = await get(`/api/ticker/${SYM}`);
      expect(t.next).toMatchObject({ ...want, projected: true });
      expect(JSON.parse(kv.store.get("sl:v1")!)[SYM]).toEqual(memo); // not re-stamped or dropped on no evidence
    });
  }

  it("review: an unsettled verdict is dropped once the day is no longer projected and Nasdaq agrees", async () => {
    // 0251 bounce 1: inside Nasdaq's 14-day window, where its same-day listing is the evidence that dates the row (17 days
    // out, beyond the window, a timed feed row with Nasdaq at the feed's time now stays projected).
    vi.setSystemTime(new Date("2027-01-02T15:00:00Z")); // 12 days out: timed, Nasdaq lists it that day, not projected
    kv.store.set("sl:v1", JSON.stringify({ [SYM]: { d: DAY, h: "bmo", f: "amc", at: "2027-01-01", u: 1 } }));
    stub(closes(BMO_DAY, BMO_NEXT));
    nasdaqSays("amc");
    const t: any = await get(`/api/ticker/${SYM}`);
    expect(t.next.projected).toBeUndefined();
    expect(JSON.parse(kv.store.get("sl:v1")!)).toEqual({});
  });

  it("no verdict yet (nobody opened the sheet): the calendar row is as before", async () => {
    stub(closes(BMO_DAY, BMO_NEXT));
    const e = await calRow();
    expect(e).toMatchObject({ h: "amc" });
    expect(e.hs).toBeUndefined();
  });
});
