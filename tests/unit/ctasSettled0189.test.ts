import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { overrideSession, type DateOverrides } from "../../shared/dateOverrides";
import { applyFiledHabit, filedHabitBefore, settledHabit, validateSettled, type SettledSessions } from "../../shared/settledSessions";
import type { EarningsEvent } from "../../shared/types";
import worker from "../../worker/index";

// 0189 (critic 2026-12-17 07:00): Cintas read "Time TBD" on its own report day. Its notice names only a 10:00 a.m. ET
// webcast, which settles no session (0108), so on Dec 16 the row's `bmo` was Nasdaq's day listing (`companyDayFill`,
// `hs: "n"`). That fill stops on the report day itself by design (0039), so at midnight UTC the row went blank. No change
// in #370–#373 did it. Every one of Cintas's results 8-Ks is accepted at 8:31 a.m. ET: settled here, and a company-dated
// row with no stated session now takes that filed habit as its usual time (`hs: "h"`).

const SETTLED = settledFile as unknown as SettledSessions;
const FILE = overridesFile as unknown as DateOverrides;
const row = (s: string, d: string, h: EarningsEvent["h"], extra: Partial<EarningsEvent> = {}): EarningsEvent => ({ s, d, h, q: 2, y: 2027, eE: 1, eA: null, rE: 1e9, rA: null, t: 1, ...extra } as EarningsEvent);

describe("0189 Cintas's settled sessions", () => {
  it("the file passes the validator and holds its last five results 8-Ks, all before the open", () => {
    expect(validateSettled(settledFile)).toEqual([]);
    expect(SETTLED.CTAS.map((e) => [e.date, e.hour])).toEqual([
      ["2026-12-17", "bmo"], ["2026-09-23", "bmo"], ["2026-07-15", "bmo"], ["2026-03-25", "bmo"], ["2025-12-18", "bmo"],
    ]);
    expect(settledHabit(SETTLED, "CTAS", ["2026-12-17", "2026-09-23", "2026-07-15", "2026-03-25"], "2026-12-17")).toBe("bmo");
  });

  it("its notice names no session: the 10:00 a.m. ET webcast settles none", () => {
    expect(FILE.CTAS).toMatchObject({ date: "2026-12-17", call: "10:00 a.m. ET" });
    expect(overrideSession(FILE.CTAS)).toBe("");
    expect(filedHabitBefore(SETTLED, "CTAS", "2026-12-17", "2026-12-16")).toBe("bmo");
  });
});

describe("0189 applyFiledHabit on a company-dated row with no stated session", () => {
  const src = "https://example.com/notice";
  it("takes the filed habit as the usual time, the day before and on the report day until figures are in", () => {
    expect(applyFiledHabit([row("CTAS", "2026-12-17", "", { o: src })], SETTLED, "2026-12-16")[0]).toMatchObject({ h: "bmo", hs: "h", o: src });
    expect(applyFiledHabit([row("CTAS", "2027-03-24", "", { o: src })], SETTLED, "2027-03-24")[0]).toMatchObject({ h: "bmo", hs: "h" });
    expect(applyFiledHabit([row("CTAS", "2027-03-24", "", { o: src, eA: 1.5 })], SETTLED, "2027-03-24")[0].h).toBe("");
  });

  it("never touches a session the company stated, nor a company with no filings", () => {
    expect(applyFiledHabit([row("CTAS", "2027-03-24", "amc", { o: src })], SETTLED, "2027-03-20")[0]).toMatchObject({ h: "amc" });
    expect(applyFiledHabit([row("CTAS", "2027-03-24", "amc", { o: src })], SETTLED, "2027-03-20")[0].hs).toBeUndefined();
    expect(applyFiledHabit([row("ZZZZ", "2027-03-24", "", { o: src })], SETTLED, "2027-03-20")[0]).toMatchObject({ h: "" });
    // Review: a Nasdaq-filled session, a held, Nasdaq-led or closed-out row, and a past row all pass through untouched.
    for (const extra of [{ h: "amc", hs: "n" }, { hu: 1, fh: "amc" }, { xf: 1 }, { od: true }] as Partial<EarningsEvent>[]) {
      const e = row("CTAS", "2027-03-24", "", { o: src, ...extra });
      expect(applyFiledHabit([e], SETTLED, "2027-03-20")[0]).toEqual(e);
    }
    const past = row("CTAS", "2027-03-19", "", { o: src });
    expect(applyFiledHabit([past], SETTLED, "2027-03-20")[0]).toEqual(past);
  });

  it("an evening habit beside a market-hours call settles nothing; with no call it holds", () => {
    // KBH: four evening 8-Ks would settle amc only with same-day evening calls; build a synthetic amc filer instead.
    const amc: SettledSessions = { ZZ: [
      { date: "2026-10-20", hour: "amc", filing: "0000000000-26-000001", accepted: "2026-10-20T20:05:00Z", source: "https://example.com/a", call: "4:30 p.m. ET" },
      { date: "2026-07-21", hour: "amc", filing: "0000000000-26-000002", accepted: "2026-07-21T20:05:00Z", source: "https://example.com/b", call: "4:30 p.m. ET" },
    ] };
    expect(applyFiledHabit([row("ZZ", "2027-01-20", "", { o: src })], amc, "2027-01-10", () => "10:00 a.m. ET")[0].h).toBe("");
    expect(applyFiledHabit([row("ZZ", "2027-01-20", "", { o: src })], amc, "2027-01-10")[0]).toMatchObject({ h: "amc", hs: "h" });
  });
});

// Through the worker, with Nasdaq unreadable (production's health showed api.nasdaq.com 520 on Dec 17).
const feed = [
  { symbol: "CTAS", date: "2026-12-17", hour: "", quarter: 2, year: 2027, epsEstimate: 1.393, epsActual: null, revenueEstimate: 3089232863, revenueActual: null },
  { symbol: "GIS", date: "2026-12-17", hour: "bmo", quarter: 2, year: 2027, epsEstimate: 0.94, epsActual: null, revenueEstimate: 4.7e9, revenueActual: null },
];
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let pending: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {} } as any;
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(pending); pending = [];
  return r.json() as Promise<any>;
};

describe("0189 /api/calendar for Cintas's report day", () => {
  const at = (iso: string) => {
    vi.setSystemTime(new Date(iso));
  };
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings")) {
        const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999";
        const sym = url.searchParams.get("symbol");
        return new Response(JSON.stringify({ earningsCalendar: feed.filter((r) => sym ? r.symbol === sym : r.date >= from && r.date <= to) }));
      }
      return new Response("{}", { status: 520 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("the day before: before the open, as its usual time (the filed habit), on the company's date", async () => {
    at("2026-12-16T15:00:00Z");
    const r = await get("/api/calendar?from=2026-12-17&to=2026-12-17");
    expect(r.events.find((e: any) => e.s === "CTAS")).toMatchObject({ d: "2026-12-17", h: "bmo", hs: "h", o: FILE.CTAS.source });
  });

  it("review: the ICS and the sheet agree the day before, with Nasdaq down", async () => {
    at("2026-12-16T15:00:00Z");
    const ics = (await (await worker.fetch(new Request("https://mutaafaziz.com/metaphases/api/ics?s=CTAS"), env, ctx)).text()).replace(/\r\n /g, "");
    await Promise.all(pending); pending = [];
    const block = ics.split("BEGIN:VEVENT").find((b) => b.includes("/t/CTAS")) ?? "";
    expect(block).toMatch(/before the open/i);
    expect(block).toMatch(/expected|usual|not confirmed/i); // the usual time, never stated as Cintas's word
    const t = await get("/api/ticker/CTAS");
    expect(t.next).toMatchObject({ date: "2026-12-17", session: "", confirmed: FILE.CTAS.source, usual: "bmo" });
  });

  it("on the report day: before the open, settled by today's 8-K (no longer just the usual time)", async () => {
    at("2026-12-17T15:00:00Z");
    const ev = (await get("/api/calendar?from=2026-12-17&to=2026-12-17")).events.find((e: any) => e.s === "CTAS");
    expect(ev).toMatchObject({ d: "2026-12-17", h: "bmo" });
    expect(ev.hs).toBeUndefined();
  });
});
