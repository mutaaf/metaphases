import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { epsVerdict } from "../../shared/compare";
import { applySettledFigures, settledEps, unvouchedFeedFigures, validateFigures, type SettledFigures } from "../../shared/settledFigures";
import type { EarningsEvent } from "../../shared/types";
import worker from "../../worker/index";

// 0139: BMO and Scotiabank reported before the open on Dec 2. The feed's actuals (CA$3.807954, CA$2.196348) aren't in
// either release, and they came and went by colo: the calendar and The Read called two misses "a beat of 1%". The
// company's adjusted diluted EPS (C$3.74, $2.16), read from its 6-K, replaces the feed's on every surface.

const FIG = figuresFile as unknown as SettledFigures;
const cad = (s: string) => (["BMO", "BNS", "RY", "TD", "CM", "NA"].includes(s) ? "CAD" : "USD");
const row = (s: string, eE: number, eA: number | null, extra: Partial<EarningsEvent> = {}): EarningsEvent =>
  ({ s, d: "2026-12-02", h: "bmo", q: 4, y: 2026, eE, eA, rE: 1e10, rA: null, t: 1, ...extra });

describe("data/settled-figures.json", () => {
  it("passes the gate", () => {
    // Review: the real date (plus a day for UTC skew), so a later entry never turns this test red.
    expect(validateFigures(figuresFile, new Date(Date.now() + 864e5).toISOString().slice(0, 10))).toEqual([]);
  });
  it("holds BMO's adjusted C$3.74 and BNS's adjusted $2.16 for Dec 2, from their 6-Ks", () => {
    expect(settledEps(FIG, "BMO", "2026-12-02", "2026-12-03")).toMatchObject({ eps: 3.74, currency: "CAD", basis: "adjusted", filing: "0001193125-26-485095" });
    expect(settledEps(FIG, "BNS", "2026-12-02", "2026-12-03")).toMatchObject({ eps: 2.16, currency: "CAD", basis: "adjusted", filing: "0001193125-26-484394" });
  });
  it("the gate refuses a vendor-precision figure, a future report and a malformed entry", () => {
    const e = { date: "2026-12-02", quarter: 4, year: 2026, eps: 3.807954, est: 3.7732, currency: "CAD", basis: "adjusted", filing: "0001193125-26-485095", source: "https://www.sec.gov/x", checked: "2026-12-03" };
    expect(validateFigures({ BMO: [e] }, "2026-12-03")).toEqual(["BMO 2026-12-02: eps must be the release's figure, to the cent"]);
    expect(validateFigures({ BMO: [{ ...e, eps: 3.74, date: "2026-12-04", checked: "2026-12-04" }] }, "2026-12-03")).toEqual(["BMO 2026-12-04: a report that hasn't happened has no figures", "BMO 2026-12-04: checked 2026-12-04 is in the future"]);
    expect(validateFigures({ BMO: [{ ...e, eps: 3.74, basis: "street", filing: "1", currency: "C$" }] }, "2026-12-03").length).toBe(3);
    // Bounce 2: the settled consensus travels with the figure, so no other pair can judge the report.
    const { est: _est, ...noEst } = { ...e, eps: 3.74 };
    expect(validateFigures({ BMO: [noEst] }, "2026-12-03")).toEqual(["BMO 2026-12-02: est must be the pre-report consensus, a number in the same currency"]);
    expect(validateFigures({ BMO: [{ ...e, eps: 3.74, est: 37.732 }] }, "2026-12-03")).toEqual(["BMO 2026-12-02: est is too far from eps to be this report's consensus"]);
    expect(validateFigures({ JD: [{ ...e, eps: 3.74 }] }, "2026-12-03")).toEqual(["JD: a per-ADS ADR is checked against Nasdaq (0100, 0103), not settled here"]);
  });
});

describe("applySettledFigures: a CAD row whose feed actual isn't on the release isn't judged a beat", () => {
  const feed = [row("BMO", 3.7732, 3.807954), row("BNS", 2.1993, 2.196348), row("BNS", 2.1817, null, { fu: 1 })];
  it("without the release, the feed's figures read as a beat (the bug)", () => {
    expect(epsVerdict(feed[0]).v).toBe("beat");
  });
  it("with it, BMO is C$3.74 and a miss; BNS is $2.16 and a miss on every colo's copy", () => {
    const out = applySettledFigures(feed, FIG, "2026-12-02", cad);
    expect(out.map((e) => e.eA)).toEqual([3.74, 2.16, 2.16]);
    expect(out.map((e) => epsVerdict(e).v)).toEqual(["miss", "miss", "miss"]);
    expect(out[2].fu).toBeUndefined();
  });
  it("never before the day; on the day, over a pair in another currency too (bounce 2)", () => {
    expect(applySettledFigures(feed, FIG, "2026-12-01", cad)[0].eA).toBe(3.807954);
    expect(applySettledFigures([row("BMO", 2.7, 2.75, { ec: "USD" })], FIG, "2026-12-03", cad)[0]).toMatchObject({ eE: 3.7732, eA: 3.74 });
    // Another day's report never takes Dec 2's figure (reopened: an unsettled CAD feed figure is withheld instead).
    expect(applySettledFigures([row("BMO", 3.7, 3.8, { d: "2026-08-26" })], FIG, "2026-12-03", cad)[0].eA).not.toBe(3.74);
  });
});

// 0139 reopened: RY, TD and CM reported before the open on Dec 3. The feed's figures (CA$4.20788, CA$2.482806,
// CA$2.624576) aren't in the releases; CM's read as "Beat by 1%" against a miss. The releases' adjusted EPS is settled,
// and any non-dollar feed figure no release has settled is never shown or graded.
describe("0139 reopened: the Dec 3 banks and the general rule", () => {
  it("holds RY C$4.13, TD C$2.44 and CM C$2.58 for Dec 3, adjusted, from their 6-Ks", () => {
    expect(settledEps(FIG, "RY", "2026-12-03", "2026-12-03")).toMatchObject({ eps: 4.13, currency: "CAD", basis: "adjusted", filing: "0001193125-26-485872" });
    expect(settledEps(FIG, "TD", "2026-12-03", "2026-12-03")).toMatchObject({ eps: 2.44, currency: "CAD", basis: "adjusted", filing: "0000947263-26-000102" });
    expect(settledEps(FIG, "CM", "2026-12-03", "2026-12-03")).toMatchObject({ eps: 2.58, currency: "CAD", basis: "adjusted", filing: "0001193125-26-485984" });
  });
  it("CM is a miss on C$2.58, not the feed's beat on CA$2.624576", () => {
    const feed = [row("CM", 2.5943, 2.624576, { d: "2026-12-03" }), row("RY", 4.2673, 4.20788, { d: "2026-12-03" }), row("TD", 2.5634, 2.482806, { d: "2026-12-03" })];
    expect(epsVerdict(feed[0]).v).toBe("beat"); // the bug
    const out = applySettledFigures(feed, FIG, "2026-12-03", cad);
    expect(out.map((e) => e.eA)).toEqual([2.58, 4.13, 2.44]);
    expect(out.map((e) => epsVerdict(e).v)).toEqual(["miss", "miss", "miss"]);
  });
  it("a CAD row with a feed actual and no settled entry has no figures, so no beat or miss", () => {
    const [out] = applySettledFigures([row("NA", 2.5943, 2.624576, { d: "2026-12-03", ec: "CAD", rA: 3.1e9 })], FIG, "2026-12-03", cad);
    expect(out.eA).toBeNull();
    expect(out.rA).toBeNull();
    expect(epsVerdict(out).v).toBeNull();
    expect(unvouchedFeedFigures("NA", "CAD", { d: "2026-12-03", eA: 2.624576 }, "2026-12-03")).toBe(true);
  });
  it("leaves dollars, a dollars-per-ADR row, Nasdaq's pair and a report still ahead alone", () => {
    expect(applySettledFigures([row("AAPL", 1.7, 1.8, { d: "2026-12-03" })], FIG, "2026-12-03", cad)[0].eA).toBe(1.8);
    expect(applySettledFigures([row("NA", 1.7, 1.8, { d: "2026-12-03", ec: "USD" })], FIG, "2026-12-03", cad)[0].eA).toBe(1.8);
    expect(applySettledFigures([row("NA", 1.7, 1.8, { d: "2026-12-03", ec: "CAD", pr: "n" })], FIG, "2026-12-03", cad)[0].eA).toBe(1.8);
    expect(unvouchedFeedFigures("NA", "CAD", { d: "2026-12-04", eA: 1.8 }, "2026-12-03")).toBe(false);
    expect(unvouchedFeedFigures("NA", "USD", { d: "2026-12-03", eA: 1.8 }, "2026-12-03")).toBe(false);
    // The per-ADS ADRs' figures are checked against Nasdaq already (0100, 0103).
    expect(unvouchedFeedFigures("JD", "CNY", { d: "2026-11-17", eA: 5.88 }, "2026-12-03")).toBe(false);
  });
});

// 0139 bounce 2: the settled CAD figures alternated with Nasdaq's dollar pair (CM US$1.73 → 1.84, "BEAT +6%"; RY
// US$2.94 → 2.95), which replaces a figure-less row whole (`pr: "n"`, `ec: "USD"`). A settled entry wins over every pair.
describe("0139 bounce 2: a settled entry wins over Nasdaq's dollar pair", () => {
  const nq = (s: string, eE: number, eA: number) => row(s, eE, eA, { d: "2026-12-03", pr: "n", ec: "USD", rE: null, rA: null, o: "https://x" });
  it("Nasdaq's pair alone reads as a beat (the bug)", () => {
    expect(epsVerdict(nq("CM", 1.73, 1.84)).v).toBe("beat");
  });
  it("CM and RY carry the release's C$ figure against the settled consensus: a miss, in Canadian dollars, no feed revenue", () => {
    const out = applySettledFigures([nq("CM", 1.73, 1.84), nq("RY", 2.94, 2.95), row("TD", 2.5634, 2.482806, { d: "2026-12-03", rA: 17061243534 })], FIG, "2026-12-03", cad);
    expect(out[0]).toMatchObject({ s: "CM", eE: 2.5943, eA: 2.58, rA: null, o: "https://x" });
    expect(out[1]).toMatchObject({ s: "RY", eE: 4.2673, eA: 4.13, rA: null });
    expect(out[2]).toMatchObject({ s: "TD", eE: 2.5634, eA: 2.44, rA: null, rE: 1e10 });
    for (const e of out) { expect(e.ec).toBeUndefined(); expect(e.pr).toBeUndefined(); expect(e.nA).toBeUndefined(); }
    expect(out.map((e) => epsVerdict(e).v)).toEqual(["miss", "miss", "miss"]);
  });
});

// ── through the worker, Dec 2 at 2 p.m. ET: the feed has its own actuals for both banks ─────────────────────────
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const fh = (symbol: string, epsEstimate: number, epsActual: number) =>
  ({ symbol, date: "2026-12-02", hour: "amc", quarter: 4, year: 2026, epsEstimate, epsActual, revenueEstimate: 10e9, revenueActual: 9.8e9 });
const FH_ROWS = [fh("BMO.TO", 3.7732, 3.807954), fh("BNS.TO", 2.1817, 2.196348)];
const NQ_DAYS: Record<string, string[]> = { "2026-12-02": ["BMO", "BNS"] };
// Dec 4 test: Nasdaq's table (still missing Dec 2) and the feed's next quarter, for the skipped-quarter path.
let nqSurprise: unknown[] = [];
let fhNext: unknown[] = [];
const store = () => (globalThis as any).caches.default.store as Map<string, string>;
const unlock = () => { for (const k of [...store().keys()]) if (k.includes("nq%3Ax%3Alock")) store().delete(k); };

describe("0139 on the worker", () => {
  beforeEach(() => {
    waits = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T19:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") {
        const syms = NQ_DAYS[url.searchParams.get("date") ?? ""] ?? ["FILLER"];
        return new Response(JSON.stringify({ data: { asOf: "", headers: {}, rows: syms.map((s) => ({ symbol: s, name: s, epsForecast: "", time: s === "FILLER" ? "time-not-supplied" : "time-pre-market", marketCap: "$100,000,000,000" })) } }));
      }
      if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise } } }));
      if (url.pathname.endsWith("/calendar/earnings")) {
        const sym = url.searchParams.get("symbol");
        if (sym) return new Response(JSON.stringify({ earningsCalendar: [...FH_ROWS, ...fhNext as typeof FH_ROWS].filter((r) => r.symbol === `${sym}.TO` && r.date >= new Date().toISOString().slice(0, 10)) }));
        const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
        return new Response(JSON.stringify({ earningsCalendar: FH_ROWS.filter((r) => r.date >= from && r.date <= to) }));
      }
      if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
      return new Response(JSON.stringify({}), { status: 200 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); nqSurprise = []; fhNext = []; });

  const call = async (path: string) => {
    const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
    await Promise.all(waits); waits = [];
    const body = (await r.json()) as any;
    if (body?.fill) {
      const q = new URL(`https://x${path}`).searchParams;
      await worker.fetch(new Request(`https://mutaafaziz.com/metaphases/api/xcheck/fill?from=${q.get("from")}&to=${q.get("to")}`), env, ctx);
      await Promise.all(waits); waits = [];
    }
    return body;
  };
  const RANGE = "/api/calendar?from=2026-11-30&to=2026-12-06";
  const warm = async () => { let r: any; for (let i = 0; i < 8; i++) { unlock(); r = await call(RANGE); } return r; };

  it("the calendar gives BMO C$3.74 and BNS $2.16, never the feed's figures", async () => {
    const r = await warm();
    const by = Object.fromEntries(r.events.filter((e: EarningsEvent) => ["BMO", "BNS"].includes(e.s)).map((e: EarningsEvent) => [e.s, e]));
    expect(by.BMO).toMatchObject({ d: "2026-12-02", eA: 3.74 });
    expect(by.BNS).toMatchObject({ d: "2026-12-02", eA: 2.16 });
    expect(epsVerdict(by.BMO).v).toBe("miss");
    expect(epsVerdict(by.BNS).v).toBe("miss");
  });

  for (const [s, eps, shown] of [["BMO", 3.74, "CA$3.74"], ["BNS", 2.16, "CA$2.16"]] as const) {
    it(`/t/${s}: the sheet and The Read give the release's ${shown}, a miss, and say where it came from`, async () => {
      await warm();
      const t = await call(`/api/ticker/${s}`);
      expect(t.justReported).toMatchObject({ date: "2026-12-02", epsA: eps, currency: "CAD" });
      const read = (t.read as string[]).join(" ");
      // The history row and the beat record use the same figure (the calendar's cached day still holds the feed's).
      expect(t.history[0]).toMatchObject({ date: "2026-12-02", epsA: eps });
      expect(t.beatRate).toEqual({ beats: 0, total: 1 });
      expect(read).not.toMatch(/a beat|above the estimate/i);
      expect(read).not.toMatch(/3\.81|2\.20/);
      expect(read).toContain(`${shown} a share`);
      expect(read).toMatch(/a miss of 1%/);
      expect(read).toMatch(/adjusted figure from the company's own release/);
    });
  }

  // Review: the HEL case. A colo whose feed has no actual for the day still gives the release's figure everywhere,
  // the history row and beat record included (calendarRowNear used to skip a cached row with no actual).
  it("a colo whose feed has no actual yet gives the same figures, history and record", async () => {
    const saved = FH_ROWS.map((r) => r.epsActual);
    for (const r of FH_ROWS) (r as { epsActual: number | null }).epsActual = null;
    try {
      const r = await warm();
      const by = Object.fromEntries(r.events.filter((e: EarningsEvent) => ["BMO", "BNS"].includes(e.s)).map((e: EarningsEvent) => [e.s, e]));
      expect(by.BMO.eA).toBe(3.74);
      expect(by.BNS.eA).toBe(2.16);
      const t = await call("/api/ticker/BMO");
      expect(t.justReported).toMatchObject({ epsA: 3.74 });
    } finally { FH_ROWS.forEach((r, i) => { (r as { epsActual: number | null }).epsActual = saved[i]; }); }
  });

  // Review: two trading days on (Fri Dec 4), on a colo whose cached Dec 2 has no figures and whose Nasdaq table hasn't
  // listed the report, the calendar still gives the release's figure and the sheet never calls the report missing.
  it("Dec 4 on a colo with no feed figures: the calendar keeps the release's figure, the sheet never says not confirmed", async () => {
    const saved = FH_ROWS.map((r) => [r.epsActual, r.revenueActual] as const);
    for (const r of FH_ROWS) Object.assign(r, { epsActual: null, revenueActual: null });
    nqSurprise = [["Jul 2026", "08/26/2026", 3.23, "3.08"], ["Apr 2026", "05/27/2026", 3.21, "3.10"], ["Jan 2026", "02/25/2026", 3.04, "2.90"], ["Oct 2025", "12/04/2025", 2.97, "2.79"]]
      .map(([fiscalQtrEnd, dateReported, eps, consensusForecast]) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" }));
    fhNext = [{ ...fh("BMO.TO", 3.6, 0), date: "2027-02-24", quarter: 1, year: 2027, epsActual: null, revenueActual: null }];
    try {
      await warm();
      vi.setSystemTime(new Date("2026-12-04T19:00:00Z"));
      const r = await warm();
      expect(r.events.find((e: EarningsEvent) => e.s === "BMO")).toMatchObject({ d: "2026-12-02", eA: 3.74 });
      const t = await call("/api/ticker/BMO");
      const read = (t.read as string[]).join(" ");
      expect(read).not.toMatch(/no results yet|not confirmed/i);
      expect(t.next?.overdue).toBeFalsy();
    } finally { FH_ROWS.forEach((r, i) => { Object.assign(r, { epsActual: saved[i][0], revenueActual: saved[i][1] }); }); }
  });
  // 0139 reopened: Dec 3, 2 p.m. ET. The feed has CIBC's CA$2.624576 (the release says adjusted C$2.58).
  describe("Dec 3: CIBC", () => {
    const CM = { ...fh("CM.TO", 2.5943, 2.624576), date: "2026-12-03", revenueEstimate: 8.5e9, revenueActual: 8.2e9 };
    const D3 = "/api/calendar?from=2026-11-30&to=2026-12-06";
    const warm3 = async () => { let r: any; for (let i = 0; i < 8; i++) { unlock(); r = await call(D3); } return r; };
    beforeEach(() => { FH_ROWS.push(CM); NQ_DAYS["2026-12-03"] = ["CM"]; vi.setSystemTime(new Date("2026-12-03T19:00:00Z")); });
    afterEach(() => { FH_ROWS.splice(FH_ROWS.indexOf(CM), 1); delete NQ_DAYS["2026-12-03"]; });

    it("settled: the calendar, the sheet and The Read give the release's C$2.58, a miss", async () => {
      const r = await warm3();
      const row = r.events.find((e: EarningsEvent) => e.s === "CM");
      expect(row).toMatchObject({ d: "2026-12-03", eA: 2.58 });
      expect(epsVerdict(row).v).toBe("miss");
      const t = await call("/api/ticker/CM");
      expect(t.justReported).toMatchObject({ date: "2026-12-03", epsA: 2.58, currency: "CAD" });
      const read = (t.read as string[]).join(" ");
      expect(read).not.toMatch(/a beat|2\.62/);
      expect(read).toContain("CA$2.58 a share");
    });

    // Bounce 2: Nasdaq's table lists Dec 3 in dollars (1.73 → 1.84, +6.4%); the sheet's history and beat record read
    // it with or without the calendar's cached day.
    for (const cold of [true, false]) it(`the sheet's history and beat record take the settled C$2.58, not Nasdaq's US$1.84 beat (${cold ? "cold" : "warm"} calendar)`, async () => {
      nqSurprise = [["Oct 2026", "12/03/2026", 1.84, "1.73", "6.36"], ["Jul 2026", "08/27/2026", 1.96, "1.80", "8.9"]]
        .map(([fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise]) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise }));
      if (!cold) await warm3();
      const t = await call("/api/ticker/CM");
      expect(t.history[0]).toMatchObject({ date: "2026-12-03", epsE: 2.5943, epsA: 2.58, cur: "CAD" });
      expect(t.history[0].surprisePct).toBeLessThan(0);
      // Dec 3 counts as the miss it is; August's dollar pair stands (Nasdaq's newest actual matches C$2.58 in dollars, 0100).
      expect(t.beatRate).toEqual({ beats: 1, total: 2 });
      const all = JSON.stringify([t.read, t.history[0], t.justReported]);
      expect(all).not.toMatch(/1\.84|a beat|Beat by|4 of its last/);
    });

    it("unsettled: a CAD feed actual gives no figure and no beat or miss, on the calendar or the sheet", async () => {
      const saved = (FIG as any).CM;
      delete (FIG as any).CM;
      try {
        const r = await warm3();
        const row = r.events.find((e: EarningsEvent) => e.s === "CM");
        expect(row).toMatchObject({ d: "2026-12-03", eA: null, rA: null });
        const t = await call("/api/ticker/CM");
        expect(t.justReported?.epsA ?? null).toBeNull();
        const all = JSON.stringify([t.read, t.justReported, t.history, t.beatRate, t.next]);
        expect(all).not.toMatch(/2\.62|a beat|a miss|Beat by|Missed by/i);
        expect(t.beatRate?.total ?? 0).toBe(0);
      } finally { (FIG as any).CM = saved; }
    });
  });
});
