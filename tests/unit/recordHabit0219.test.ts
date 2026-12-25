import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import reportDates from "../../data/report-dates.json" with { type: "json" };
import settledDays from "../../data/settled-days.json" with { type: "json" };
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { recordHabitBefore, type ReportDatesFile } from "../../shared/pastDates";
import { applyFiledHabit, filedHabitBefore, type SettledSessions } from "../../shared/settledSessions";
import type { SettledDaysFile } from "../../shared/settledDays";
import type { EarningsEvent } from "../../shared/types";
import worker from "../../worker/index";

// 0219 (critique 2026-12-23): AbbVie's projected Feb 2 report read "After close (projected)" on the calendar, the sheet
// and the Read. All four of its results 8-Ks were accepted at 07:50–07:54 ET, and its Oct 30 report is committed in
// settled-days as before the open. It has no settled-sessions entries, so 0184's filed habit never fired. The company's
// committed record (results 8-Ks after 0211's side-filing filter, backed by a day we settled) now answers the feed's guess.

const TODAY = "2026-12-23";
const SETTLED = settledFile as unknown as SettledSessions;
// settled-days is mocked empty in unit setup (a mutable copy): read the real one from disk.
const DAYS = JSON.parse(readFileSync(new URL("../../data/settled-days.json", import.meta.url), "utf8")) as SettledDaysFile;
const MOCK_DAYS = settledDays as unknown as SettledDaysFile;
const FILE = reportDates as unknown as ReportDatesFile;
const SRC = { settled: SETTLED, days: DAYS, filed: FILE };
const row = (s: string, d: string, h: EarningsEvent["h"], extra: Partial<EarningsEvent> = {}): EarningsEvent => ({ s, d, h, eE: 1, eA: null, rE: 1e9, rA: null, ...extra } as EarningsEvent);
const record = (src: typeof SRC) => (s: string, d: string) => recordHabitBefore(s, src, d, TODAY);

// A synthetic company: four results days (minutes past ET midnight) and one committed day of ours.
const zz = (mins: number[], h: string, extra: Partial<typeof SRC> = {}) => {
  const days = ["2026-10-29", "2026-07-30", "2026-04-30", "2026-01-29"];
  return {
    settled: {},
    days: { days: { "2026-10-29": [{ s: "ZZ", d: "2026-10-29", h, eE: 1, eA: 1.1, rE: 1e9, rA: 1e9 }] } } as unknown as SettledDaysFile,
    filed: { dates: { ZZ: days.map((d, i) => [d, `0000000001-26-00000${i}`, mins[i]]) } } as unknown as ReportDatesFile,
    ...extra,
  };
};

describe("0219: the company's committed record settles a projected session", () => {
  it("AbbVie: no settled entries, yet its record (four 7:50 a.m. results days, Oct 30 committed bmo) reads before the open", () => {
    expect(SETTLED.ABBV).toBeUndefined();
    expect(filedHabitBefore(SETTLED, "ABBV", "2027-02-02", TODAY)).toBeUndefined();
    expect(recordHabitBefore("ABBV", SRC, "2027-02-02", TODAY)).toBe("bmo");
  });

  it("an ABBV-shaped company (morning results, an evening side 2.02 ~25 days before each) reads bmo", () => {
    const src = zz([471, 471, 470, 474], "bmo");
    src.filed.dates.ZZ = [["2026-10-29", "0000000001-26-000008", 471], ["2026-10-04", "0000000001-26-000007", 967], ["2026-07-30", "0000000001-26-000006", 471], ["2026-07-05", "0000000001-26-000005", 972], ["2026-04-30", "0000000001-26-000004", 470], ["2026-04-03", "0000000001-26-000003", 965], ["2026-01-29", "0000000001-26-000002", 474], ["2026-01-05", "0000000001-26-000001", 968]] as any;
    expect(recordHabitBefore("ZZ", src, "2027-01-28", TODAY)).toBe("bmo");
  });

  it("a mixed or thin record keeps the feed's hour", () => {
    expect(recordHabitBefore("ZZ", zz([471, 1000, 470, 1000], "bmo"), "2027-01-28", TODAY)).toBeUndefined(); // mixed
    expect(recordHabitBefore("ZZ", zz([471, 600, 600, 470], "bmo"), "2027-01-28", TODAY)).toBeUndefined(); // 2 of 4 timed
    const thin = zz([471, 470], "bmo");
    thin.filed.dates.ZZ = thin.filed.dates.ZZ.slice(0, 2);
    expect(recordHabitBefore("ZZ", thin, "2027-01-28", TODAY)).toBeUndefined(); // two days only
    expect(recordHabitBefore("ZZ", zz([471, 471, 470, 600], "bmo"), "2027-01-28", TODAY)).toBe("bmo"); // 3 of 4, agreeing
  });

  it("needs a day we settled ourselves (or, 0225, four quarter-spaced filings), and that day's committed session must agree", () => {
    expect(recordHabitBefore("ZZ", zz([471, 471, 470, 474], "bmo", { days: { days: {} } as SettledDaysFile }), "2027-01-28", TODAY)).toBe("bmo"); // 0225
    expect(recordHabitBefore("ZZ", zz([471, 471, 470, 600], "bmo", { days: { days: {} } as SettledDaysFile }), "2027-01-28", TODAY)).toBeUndefined(); // 3 of 4 needs a settled day
    expect(recordHabitBefore("ZZ", zz([471, 471, 470, 474], "amc"), "2027-01-28", TODAY)).toBeUndefined();
    expect(recordHabitBefore("ZZ", zz([471, 471, 470, 474], "dmh"), "2027-01-28", TODAY)).toBeUndefined();
    // 0225: a committed row with no session (Visa's Oct 27) neither vetoes nor settles; four quarter-spaced filings do.
    expect(recordHabitBefore("ZZ", zz([471, 471, 470, 474], ""), "2027-01-28", TODAY)).toBe("bmo");
    expect(recordHabitBefore("ZZ", zz([471, 471, 470, 600], ""), "2027-01-28", TODAY)).toBeUndefined();
  });

  it("an old record (newest day more than a quarter before the row) says nothing", () => {
    expect(recordHabitBefore("ZZ", zz([471, 471, 470, 474], "bmo"), "2027-04-28", TODAY)).toBeUndefined();
  });

  it("applyFiledHabit: the projected ABBV row reads bmo as the usual time; a company notice, a mixed record and Nasdaq's backing inside the horizon keep theirs", () => {
    const rec = record(SRC);
    expect(applyFiledHabit([row("ABBV", "2027-02-02", "amc")], SETTLED, TODAY, undefined, rec)[0]).toMatchObject({ h: "bmo", hs: "h" });
    const keep = [row("ABBV", "2027-02-02", "amc", { o: "https://example.com/abbv" }), row("BKR", "2027-01-26", "amc")];
    expect(applyFiledHabit(keep, SETTLED, TODAY, undefined, rec)).toEqual(keep);
    // Inside the confirm horizon with Nasdaq agreeing on the feed's time: two current calendars stand (as 0184).
    expect(applyFiledHabit([row("ABBV", "2027-02-02", "amc", { x: "agree" })], SETTLED, "2027-01-25", undefined, (s, d) => recordHabitBefore(s, SRC, d, "2027-01-25"))[0].h).toBe("amc");
    // Without the record hook, nothing changes (the 0184 behaviour).
    expect(applyFiledHabit([row("ABBV", "2027-02-02", "amc")], SETTLED, TODAY)[0].h).toBe("amc");
  });

  it("never disagrees with the settled filings where both answer (every universe symbol, Feb 2)", () => {
    const off: string[] = [];
    for (const s of Object.keys(FILE.dates)) {
      const f = filedHabitBefore(SETTLED, s, "2027-02-02", TODAY), r = recordHabitBefore(s, SRC, "2027-02-02", TODAY);
      if (f && r && f !== r) off.push(s);
    }
    expect(off).toEqual([]);
  });
});

// ── through the worker ──
const ABBV_REPORTS = ["2026-10-30", "2026-07-31", "2026-04-29", "2026-02-04"];
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const FEED = [{ symbol: "ABBV", date: "2027-02-02", hour: "amc" }]
  .map((r) => ({ ...r, quarter: 4, year: 2026, epsEstimate: 2.65, epsActual: null, revenueEstimate: 1.6e10, revenueActual: null }));
const nqRows = ABBV_REPORTS.map((d, i) => { const [y, m, dd] = d.split("-"); return { fiscalQtrEnd: ["Sep 2026", "Jun 2026", "Mar 2026", "Dec 2025"][i], dateReported: `${+m}/${+dd}/${y}`, eps: 3.8, consensusForecast: "3.7", percentageSurprise: "1.5" }; });
let env: any, waits: Promise<unknown>[] = [], nasdaqDown = false;
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
function closes() {
  const timestamp: number[] = [], close: number[] = [];
  let px = 100;
  for (let t = Date.parse("2025-11-03T20:00:00Z"); t <= Date.parse("2026-12-22T21:00:00Z"); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    if (ABBV_REPORTS.includes(d.toISOString().slice(0, 10))) px *= 1.03;
    timestamp.push(t / 1000); close.push(px);
  }
  return { timestamp, close };
}
beforeEach(() => {
  waits = []; nasdaqDown = false;
  // The worker reads the (mocked, empty) committed days: give it AbbVie's real Oct 30 row, as production has.
  MOCK_DAYS.days["2026-10-30"] = DAYS.days["2026-10-30"].filter((r) => r.s === "ABBV");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  (globalThis as any).caches = { default: new MemCache() };
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: { get: async () => null, put: async () => {} } };
  const chart = closes();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && nasdaqDown) return new Response("down", { status: 503 });
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqRows } } }));
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify({ chart: { result: [{ timestamp: chart.timestamp, indicators: { quote: [{ open: chart.close, high: chart.close, low: chart.close, close: chart.close }] } }] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999", sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => (sym ? r.symbol === sym : r.date >= from && r.date <= to)) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete MOCK_DAYS.days["2026-10-30"]; });
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("0219 through the worker", () => {
  it("the calendar draws ABBV's Feb 2 before the open, as its usual time", async () => {
    const ev = (await get(`/api/calendar?from=2027-02-02&to=2027-02-02`)).events.find((e: any) => e.s === "ABBV");
    expect(ev).toMatchObject({ h: "bmo", hs: "h" });
  });

  it("the sheet's next report reads before the open (usual time, still projected), with Nasdaq up and down", async () => {
    for (const down of [false, true]) {
      nasdaqDown = down;
      (globalThis as any).caches = { default: new MemCache() };
      const t = await get(`/api/ticker/ABBV`);
      expect(t.next).toMatchObject({ date: "2027-02-02", session: "bmo", hs: "h", projected: true });
      expect(JSON.stringify(t.read ?? "")).not.toMatch(/after (the )?close/i);
    }
  });
});


describe("0219 review: one rule on every surface", () => {
  it("a newer EDGAR-only day settles only when four filings sit a quarter apart (0225); a side 2.02 or a report we lack settles nothing", () => {
    const src = zz([471, 471, 470, 474], "bmo");
    // Our committed day is the second-newest: a newer EDGAR-only day of the same session sits in front of it, a quarter on.
    src.days = { days: { "2026-07-30": [{ s: "ZZ", d: "2026-07-30", h: "bmo", eE: 1, eA: 1.1, rE: 1e9, rA: 1e9 }] } } as unknown as SettledDaysFile;
    expect(recordHabitBefore("ZZ", src, "2027-01-28", TODAY)).toBe("bmo");
    // A side 2.02 five weeks after the committed day (no quarter between them) settles nothing.
    const side = zz([471, 471, 470, 474], "bmo");
    side.days = src.days;
    side.filed.dates.ZZ = [["2026-09-03", "0000000001-26-000009", 471], ...side.filed.dates.ZZ.slice(1)] as any;
    expect(recordHabitBefore("ZZ", side, "2026-10-29", TODAY)).toBeUndefined();
    // A report we lack (a half-year gap between two filings) settles nothing.
    const gap = zz([471, 471, 470, 474], "bmo", { days: { days: {} } as SettledDaysFile });
    gap.filed.dates.ZZ = [["2026-10-29", "0000000001-26-000004", 471], ["2026-04-30", "0000000001-26-000003", 470], ["2026-01-29", "0000000001-26-000002", 474], ["2025-10-30", "0000000001-25-000001", 472]] as any;
    expect(recordHabitBefore("ZZ", gap, "2027-01-28", TODAY)).toBeUndefined();
  });
});
