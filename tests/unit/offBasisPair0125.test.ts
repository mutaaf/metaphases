import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { epsVerdict, feedEstOffBasis, fillMovedFigures } from "../../shared/compare";
import { settlePastRow, type NqReport } from "../../shared/pastRows";
import type { EarningsEvent } from "../../shared/types";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToEvents, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";

// 0125: the critic's 2026-11-29 19:00 check. After 0123 put CRWD and ZS back on Nov 23, the calendar called Zscaler a
// MISS ($0.12 → −$0.03) and CrowdStrike a BEAT ($0.00 → $0.05) on Nasdaq's GAAP-style pair, while each sheet said
// "basis differs" for the same report. The companies' 8-Ks: ZS non-GAAP $1.23 (GAAP −$0.17), CRWD non-GAAP $0.34.
// Finnhub's own (adjusted) estimates were $1.1944 and $0.3176. When Nasdaq's pair replaces a feed estimate that isn't
// on the pair's basis, the row carries `ob` and is never a Beat or a Miss.
const today = "2026-11-30";
const SRC = "https://www.sec.gov/Archives/edgar/data/1713683/000119312526471211/d115803dex991.htm";
const row = (s: string, eE: number | null, extra: Partial<EarningsEvent> = {}): EarningsEvent =>
  ({ s, d: "2026-11-23", h: "bmo", q: 3, y: 2027, eE, eA: null, rE: null, rA: null, t: 1, o: SRC, ...extra });
const rep = (eps: number, est: number, date = "2026-11-23"): NqReport[] => [{ date, eps, est, pe: "2026-10-31" }, { date: "2026-09-03", eps: 0.14, est: 0.1, pe: "2026-07-31" }];

describe("0125 Nasdaq's pair on another basis from the Street's estimate is never judged", () => {
  it("feedEstOffBasis: adjusted vs GAAP consensus is off basis; a cent apart near zero or within 20% is not", () => {
    expect(feedEstOffBasis(1.1944, 0.12)).toBe(true); // ZS
    expect(feedEstOffBasis(0.3176, 0)).toBe(true); // CRWD
    expect(feedEstOffBasis(-0.0017, -0.01)).toBe(false); // KSS (0120): rounding near zero, same basis
    expect(feedEstOffBasis(1.5566, 1.53)).toBe(false); // URBN
    expect(feedEstOffBasis(null, 0.12)).toBe(false); // no feed estimate: no evidence either way
    expect(feedEstOffBasis(4.57, 3.82)).toBe(false); // LITE (0058): two consensus on one basis, 20% apart, stays judged
    expect(feedEstOffBasis(0.2, 0.15)).toBe(false); // a low base a third apart is not evidence
    expect(feedEstOffBasis(0.4, -0.1)).toBe(true); // a sign change is another measure
  });

  it("epsVerdict: an `ob` row is 'basis differs', never a miss (ZS) or a beat (CRWD)", () => {
    expect(epsVerdict({ eA: -0.03, eE: 0.12, pr: "n" }).v).toBe("miss"); // the bug, without the mark
    expect(epsVerdict({ eA: -0.03, eE: 0.12, pr: "n", ob: 1 }).v).toBe("not-comparable");
    expect(epsVerdict({ eA: 0.05, eE: 0, pr: "n" }).v).toBe("beat");
    expect(epsVerdict({ eA: 0.05, eE: 0, pr: "n", ob: 1 }).v).toBe("not-comparable");
  });

  it("settlePastRow: ZS and CRWD take Nasdaq's pair marked `ob`, revenue stays blank", () => {
    const zs = settlePastRow(row("ZS", 1.1944, { q: 1 }), rep(-0.03, 0.12), true, today);
    expect(zs).toMatchObject({ eA: -0.03, eE: 0.12, pr: "n", ob: 1, rA: null });
    expect(epsVerdict(zs).v).toBe("not-comparable");
    const crwd = settlePastRow(row("CRWD", 0.3176), rep(0.05, 0), true, today);
    expect(crwd).toMatchObject({ eA: 0.05, eE: 0, pr: "n", ob: 1, nd: 1, rA: null });
    expect(epsVerdict(crwd).v).toBe("not-comparable");
  });

  it("settlePastRow: KSS and URBN stay judged (0094/0120 not regressed); no feed estimate leaves no mark", () => {
    const kss = settlePastRow(row("KSS", -0.0017, { o: undefined, d: "2026-11-24", h: "" }), rep(0.32, -0.01, "2026-11-24"), true, today);
    expect(kss.ob).toBeUndefined();
    expect(epsVerdict(kss).v).toBe("beat");
    const urbn = settlePastRow(row("URBN", 1.5566, { o: undefined, d: "2026-11-24", h: "amc" }), rep(1.54, 1.53, "2026-11-24"), true, today);
    expect(urbn.ob).toBeUndefined();
    expect(epsVerdict(urbn).v).toBe("beat");
    const bare = settlePastRow(row("ZS", null, { q: 1 }), rep(-0.03, 0.12), true, today);
    expect(bare.ob).toBeUndefined();
  });

  it("fillMovedFigures: a company-dated row filled from Nasdaq's day is marked the same way", () => {
    const nq = { e: { ZS: 0.12, CRWD: 0, KSS: -0.01 }, a: { ZS: -0.03, CRWD: 0.05, KSS: 0.32 } };
    const out = fillMovedFigures([row("ZS", 1.1944, { q: 1 }), row("CRWD", 0.3176), row("KSS", -0.0017)], "2026-11-23", nq, () => true);
    expect(out.map((e) => [e.s, e.ob ?? 0, epsVerdict(e).v])).toEqual([["ZS", 1, "not-comparable"], ["CRWD", 1, "not-comparable"], ["KSS", 0, "beat"]]);
  });

  it("an override's mark survives the fill when the feed's own row was out of range (no feed estimate)", () => {
    const out = fillMovedFigures([row("ZS", null, { q: 1, ob: 1 })], "2026-11-23", { e: { ZS: 0.12 }, a: { ZS: -0.03 } }, () => true);
    expect(out[0]).toMatchObject({ eA: -0.03, eE: 0.12, ob: 1 });
    expect(settlePastRow(row("CRWD", null, { ob: 1 }), rep(0.05, 0), true, today)).toMatchObject({ eA: 0.05, ob: 1 });
  });

  it("the committed entries mark ZS and CRWD off basis on every range (`basis: \"differs\"`, from the 8-Ks)", () => {
    const FILE = overridesFile as unknown as DateOverrides;
    expect([FILE.ZS.basis, FILE.CRWD.basis]).toEqual(["differs", "differs"]);
    // A Nov 16–27 range never sees the feed's Dec 1 / Dec 2 rows: the entry builds the row and carries the mark.
    const out = applyToEvents([], FILE, "2026-11-16", "2026-11-27", today).filter((e) => e.s === "ZS" || e.s === "CRWD");
    expect(out.map((e) => [e.s, e.d, e.ob])).toEqual([["CRWD", "2026-11-23", 1], ["ZS", "2026-11-23", 1]]);
    // Entries without it are untouched.
    expect(applyToEvents([], FILE, "2026-11-16", "2026-11-27", today).filter((e) => e.s !== "ZS" && e.s !== "CRWD").some((e) => e.ob)).toBe(false);
  });

  it("validateOverrides: basis is \"differs\" or left out", () => {
    const base = { date: "2026-11-23", quarter: 1, year: 2027, source: SRC, checked: "2026-11-29" };
    expect(validateOverrides({ ZS: { ...base, basis: "differs" } }, today)).toEqual([]);
    expect(validateOverrides({ ZS: { ...base, basis: "gaap" } }, today)).toEqual([expect.stringMatching(/^ZS: basis must be "differs"/)]);
  });
});

// Through the worker: the Nov 23 – Dec 4 read with Finnhub's projected rows for both (ZS Dec 2, CRWD Dec 1), the
// committed Nov 23 overrides, and Nasdaq's histories dating both reports Nov 23.
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const NQ: Record<string, any[]> = {
  ZS: [{ fiscalQtrEnd: "Oct 2026", dateReported: "11/23/2026", eps: -0.03, consensusForecast: 0.12, percentageSurprise: "-125" }, { fiscalQtrEnd: "Jul 2026", dateReported: "9/3/2026", eps: 0.14, consensusForecast: 0.1, percentageSurprise: "40" }],
  CRWD: [{ fiscalQtrEnd: "Oct 2026", dateReported: "11/23/2026", eps: 0.05, consensusForecast: 0, percentageSurprise: "N/A" }, { fiscalQtrEnd: "Jul 2026", dateReported: "8/26/2026", eps: 0.01, consensusForecast: -0.02, percentageSurprise: "150" }],
};
const calRows = [
  { symbol: "ZS", date: "2026-12-02", hour: "", quarter: 1, year: 2027, epsEstimate: 1.1944, epsActual: null, revenueEstimate: 9.3e8, revenueActual: null },
  { symbol: "CRWD", date: "2026-12-01", hour: "amc", quarter: 3, year: 2027, epsEstimate: 0.3176, epsActual: null, revenueEstimate: 1.55e9, revenueActual: null },
];

describe("0125 the Nov 23 calendar read", () => {
  beforeEach(() => {
    waits = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) {
        const sym = url.pathname.split("/")[3]?.toUpperCase() ?? "";
        return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ[sym] ?? [] } } }));
      }
      if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
      if (url.pathname.endsWith("/calendar/earnings")) {
        const sym = url.searchParams.get("symbol");
        const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "9";
        return new Response(JSON.stringify({ earningsCalendar: calRows.filter((r) => (!sym || r.symbol === sym) && (sym || (r.date >= from && r.date <= to))) }));
      }
      if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(async () => { await Promise.allSettled(waits); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it.each([["2026-11-23", "2026-12-04"], ["2026-11-16", "2026-11-27"], ["2026-11-23", "2026-11-23"]])("ZS and CRWD sit on Nov 23 with no Beat or Miss and no invented revenue (%s – %s)", async (from, to) => {
    const res = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases/api/calendar?from=${from}&to=${to}`), env, ctx);
    const body = (await res.json()) as { events: EarningsEvent[] };
    const mine = body.events.filter((e) => e.s === "ZS" || e.s === "CRWD");
    expect(mine.map((e) => [e.s, e.d]).sort()).toEqual([["CRWD", "2026-11-23"], ["ZS", "2026-11-23"]]);
    for (const e of mine) {
      expect(epsVerdict(e).v, e.s).not.toBe("beat");
      expect(epsVerdict(e).v, e.s).not.toBe("miss");
      expect(e.rA ?? null, e.s).toBeNull();
    }
  });
});

describe("0125 a non-dollar estimate is another currency, not another basis", () => {
  it("PDD's yuan estimate beside Nasdaq's dollar pair leaves no mark (0097)", () => {
    const out = fillMovedFigures([{ ...row("PDD", 18.5), d: "2026-11-19" }], "2026-11-19", { e: { PDD: 2.61 }, a: { PDD: 2.99 } }, () => false);
    expect(out[0]).toMatchObject({ eE: 2.61, eA: 2.99, ec: "USD" });
    expect(out[0].ob).toBeUndefined();
  });
});
