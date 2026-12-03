import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { epsVerdict, revenueVerdict, vsExpected } from "../../shared/compare";
import { actualCurrency, revenueActualOff, epsIn, estimateCurrency, moneyIn, readEstimate, reportingCurrency, tagActualCurrency } from "../../shared/currency";
import { justResult, reportedCard, reportedLine } from "../../shared/reported";
import { tickerShareTitle } from "../../shared/pending";
import type { EarningsEvent } from "../../shared/types";
import { actCur, resultOf } from "../../src/lib/data";
import worker from "../../worker/index";
import { factsFor } from "../../worker/ai/prompts";
import { weekContext } from "../../src/lib/aiContext";

// 0140: VinFast (VFS) reported Q3 before the open on Dec 2. The feed's estimate is in US dollars (−$0.3771, like the
// consensus for a US-listed share), but its actuals are in Vietnamese dong (−12,064.65 a share, 32.9 trillion revenue).
// The drawer printed "ACTUAL −$12064.65 · BASIS DIFFERS", and the sheet's Read said "Wall Street expects −VND 0.46".

const VFS: EarningsEvent = { s: "VFS", d: "2026-12-02", h: "bmo", q: 3, y: 2026, eE: -0.3771, eA: -12064.65, rE: 1225163663, rA: 32855451525000, t: 0, pr: "s" };

describe("actualCurrency: an actual 1,000× its dollar estimate is in another currency", () => {
  it("tags VinFast's dong EPS actual, with or without an estimate; revenue alone never tags the row", () => {
    expect(actualCurrency("VFS", VFS, "USD")).toBe("VND");
    // Review: a known dong reporter's EPS is dong at that size even with no estimate (or a near-zero one).
    expect(actualCurrency("VFS", { eE: null, eA: -12064.65 }, "USD")).toBe("VND");
    expect(actualCurrency("VFS", { eE: -0.4, eA: -0.46 }, "USD")).toBeUndefined();
    // Review: a dollar-per-ADR EPS beside won revenue is still a dollar EPS; the revenue is just unjudged.
    expect(actualCurrency("ZZZZ", { eE: 1.2, eA: 1.25 }, "USD")).toBeUndefined();
    expect(revenueActualOff({ rE: 7e9, rA: 1e13 }, "USD")).toBe(true);
    expect(revenueVerdict({ rE: 7e9, rA: 1e13 }, "USD")).toBe("not-comparable");
    // An unknown company: "" ("local currency"), never dollars.
    expect(actualCurrency("ZZZZ", { eE: -0.38, eA: -12000 }, "USD")).toBe("");
  });
  it("leaves ordinary rows alone: beats, misses, swings, near-zero estimates and non-dollar estimates", () => {
    expect(actualCurrency("AAPL", { eE: 1.6, eA: 1.65, rE: 9e10, rA: 9.1e10 }, "USD")).toBeUndefined();
    expect(actualCurrency("X", { eE: 0.1, eA: 9.5 }, "USD")).toBeUndefined(); // 95×: a one-off, not a currency
    expect(actualCurrency("X", { eE: 0.001, eA: 4.2 }, "USD")).toBeUndefined(); // too near zero to judge
    expect(actualCurrency("TM", { eE: 64.5, eA: 70000 }, "JPY")).toBeUndefined(); // only dollar estimates
    expect(actualCurrency("X", { eE: -0.38, eA: null }, "USD")).toBeUndefined();
    expect(revenueActualOff({ rE: 9e10, rA: 9.1e10 }, "USD")).toBe(false);
  });
  it("tagActualCurrency marks the row, and clears a stale mark", () => {
    const [a, b] = tagActualCurrency([VFS, { ...VFS, s: "AAPL", eE: 1.6, eA: 1.65, rE: 9e10, rA: 9.1e10, ac: "VND" }], () => "USD");
    expect(a.ac).toBe("VND");
    expect(b.ac).toBeUndefined();
    expect(tagActualCurrency([VFS], () => "JPY")[0].ac).toBeUndefined();
  });
});

describe("a dollar estimate beside a dong actual: each in its own currency, no beat, miss or basis claim", () => {
  const tagged = { ...VFS, ac: "VND" };
  it("formats the actual in dong and the estimate in dollars", () => {
    expect(epsIn(tagged.eA, actCur(tagged))).toBe("-₫12064.65");
    expect(epsIn(tagged.eE, "USD")).toBe("-$0.38");
    expect(moneyIn(tagged.rA, actCur(tagged))).toBe("₫32.86T");
    expect(epsIn(-12064.65, "")).toBe("-12064.65 (local currency)");
  });
  it("is never judged, and says it's a currency difference", () => {
    const j = epsVerdict(tagged);
    expect(j).toMatchObject({ v: "not-comparable", fx: true, pct: null });
    expect(revenueVerdict(tagged, "USD")).toBe("not-comparable");
    expect(resultOf(tagged)).toBeNull();
    expect(justResult({ epsA: tagged.eA, epsE: tagged.eE, ac: "VND" }).text).toBe("Other currency");
    expect(vsExpected({ epsA: tagged.eA, epsE: tagged.eE, ac: "VND" }, (v) => epsIn(v, "USD"))).toBe("");
  });
  it("The Read and the share title and card name the dong figure and the dollar estimate, never a basis", () => {
    const line = reportedLine("VinFast", { date: "2026-12-02", session: "bmo", quarter: 3, epsE: -0.3771, epsA: -12064.65, ac: "VND" }, "2026-12-03", (v) => epsIn(v, "USD"), (v) => epsIn(v, "VND"));
    expect(line).toContain("-₫12064.65 a share, in Vietnamese dong");
    expect(line).toContain("The -$0.38 estimate is in US dollars");
    expect(line).not.toMatch(/basis|beat of|miss of|\$12064/);
    const just = { date: "2026-12-02", session: "bmo" as const, quarter: 3, year: 2026, epsE: -0.3771, epsA: -12064.65, currency: "USD", ac: "VND" };
    expect(tickerShareTitle("VFS", "VinFast", null, just)).toBe("VFS reported Q3: -₫12064.65 a share · Metaphases");
    expect(reportedCard({ next: null, justReported: just }, "2026-12-03")?.stat.value).toBe("-₫12064.65");
  });
});

describe("the AI's facts (0140 review)", () => {
  it("name the dong actual in dong, never with $, never as a basis difference", () => {
    const facts = factsFor("ticker", { symbol: "VFS", profile: { name: "VinFast Auto Ltd" }, justReported: { date: "2026-12-02", session: "bmo", quarter: 3, year: 2026, epsE: -0.3771, epsA: -12064.65, currency: "USD", ac: "VND" }, history: [] }).join(" ");
    expect(facts).toContain("EPS -₫12064.65 in Vietnamese dong");
    expect(facts).not.toMatch(/\$12064|different basis/);
    const ev = weekContext([{ ...VFS, t: 1, ac: "VND" }], null, "2026-11-30", "2026-12-04", "2026-12-03").events[0];
    expect(ev).toMatchObject({ eA: null, rA: null, fx: 1 });
    const week = factsFor("week", weekContext([{ ...VFS, t: 1, ac: "VND" }], null, "2026-11-30", "2026-12-04", "2026-12-03")).join(" ");
    expect(week).toContain("another currency from the dollar estimate");
    expect(week).not.toMatch(/12064|different basis/);
  });
});

describe("the sheet's estimate currency (0140)", () => {
  const usdEps = [-0.46, -0.53, -0.61, -0.68];
  it("a dong label on a dollar-sized estimate is dollars; the filings stay in dong", () => {
    expect(estimateCurrency({ estimateCurrency: "VND", currency: "USD", country: "SG", epsE: -0.4579, usdEps })).toBe("USD");
    expect(reportingCurrency({ estimateCurrency: "VND", epsE: -0.4579, usdEps })).toBe("VND");
    expect(readEstimate("VinFast Auto Ltd", -0.4579, "USD", null)).toBeNull();
    expect(readEstimate("VinFast Auto Ltd", -0.4579, "USD", -0.46)).toMatch(/^Wall Street expects -\$0\.46 a share/);
  });
  it("a real dong- or won-sized estimate keeps its currency, and other currencies are untouched", () => {
    expect(estimateCurrency({ estimateCurrency: "VND", epsE: -12000, usdEps })).toBe("VND");
    expect(estimateCurrency({ estimateCurrency: "KRW", epsE: 4100, usdEps: [3.1, 2.9] })).toBe("KRW");
    expect(estimateCurrency({ estimateCurrency: "CAD", epsE: 2.2, usdEps: [1.6, 1.5] })).toBe("CAD");
    expect(estimateCurrency({ estimateCurrency: "VND", epsE: -0.45 })).toBe("VND"); // no dollar history: no evidence
    // Review: VinFast is known to take dollar estimates, so no upcoming estimate or Nasdaq outage brings "VND" back.
    expect(estimateCurrency({ estimateCurrency: "VND", symbol: "VFS" })).toBe("USD");
    expect(reportingCurrency({ estimateCurrency: "VND", symbol: "VFS" })).toBe("VND");
    expect(reportingCurrency({ estimateCurrency: "CAD", epsE: 2.2, usdEps: [1.6] })).toBeUndefined();
  });
});

// ── through the worker, Dec 3 at 3 p.m. ET: the feed's Dec 2 row has dong actuals ─────────────────────────────
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const FH_ROWS = [
  { symbol: "VFS", date: "2026-12-02", hour: "bmo", quarter: 3, year: 2026, epsEstimate: -0.3771, epsActual: -12064.65, revenueEstimate: 1225163663, revenueActual: 32855451525000 },
  { symbol: "VFS", date: "2027-03-15", hour: "bmo", quarter: 4, year: 2026, epsEstimate: -0.4579, epsActual: null, revenueEstimate: 1615966336, revenueActual: null },
];
let NQ = [["Sep 2026", "12/02/2026", -0.46, "-0.38"], ["Jun 2026", "10/19/2026", -0.53, "-0.50"], ["Mar 2026", "06/30/2026", -0.61, "-0.55"], ["Dec 2025", "04/30/2026", -0.68, "-0.60"]]
  .map(([fiscalQtrEnd, dateReported, eps, consensusForecast]) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" }));
const NQ_ALL = NQ;
// Finnhub's per-quarter actuals for VinFast come in dong too.
const FH_EARNINGS = [{ actual: -12064.65, estimate: -0.3771, period: "2026-09-30", quarter: 3, year: 2026, surprisePercent: null, symbol: "VFS" }];
const store = () => (globalThis as any).caches.default.store as Map<string, string>;
const unlock = () => { for (const k of [...store().keys()]) if (k.includes("nq%3Ax%3Alock")) store().delete(k); };

describe("0140 on the worker", () => {
  beforeEach(() => {
    waits = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T20:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") {
        const syms = url.searchParams.get("date") === "2026-12-02" ? ["VFS"] : ["FILLER"];
        return new Response(JSON.stringify({ data: { asOf: "", headers: {}, rows: syms.map((s) => ({ symbol: s, name: s, epsForecast: "", time: s === "FILLER" ? "time-not-supplied" : "time-pre-market", marketCap: "$7,650,000,000" })) } }));
      }
      if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
      if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "VinFast Auto Ltd", country: "SG", currency: "USD", estimateCurrency: "VND", marketCapitalization: 7650.28, ticker: "VFS" }));
      if (url.pathname.endsWith("/calendar/earnings")) {
        const sym = url.searchParams.get("symbol");
        if (sym) return new Response(JSON.stringify({ earningsCalendar: FH_ROWS.filter((r) => r.symbol === sym && r.date >= new Date().toISOString().slice(0, 10)) }));
        const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
        return new Response(JSON.stringify({ earningsCalendar: FH_ROWS.filter((r) => r.date >= from && r.date <= to) }));
      }
      if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH_EARNINGS));
      return new Response(JSON.stringify({}), { status: 200 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); NQ = NQ_ALL; });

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
  const warm = async (range: string) => { let r: any; for (let i = 0; i < 6; i++) { unlock(); r = await call(range); } return r; };

  for (const range of ["/api/calendar?from=2026-11-30&to=2026-12-06", "/api/calendar?from=2026-12-02&to=2026-12-02"]) {
    it(`${range}: VinFast's row says its actuals are in dong, so it's never judged`, async () => {
      const r = await warm(range);
      const vfs = r.events.find((e: EarningsEvent) => e.s === "VFS");
      expect(vfs).toBeTruthy();
      expect(vfs).toMatchObject({ d: "2026-12-02", eA: -12064.65, ac: "VND" });
      expect(epsVerdict(vfs)).toMatchObject({ v: "not-comparable", fx: true });
    });
  }

  it("/api/ticker/VFS: The Read gives the estimate in dollars, and no dong figure reaches the dollar history", async () => {
    await warm("/api/calendar?from=2026-11-30&to=2026-12-06");
    const t = await call("/api/ticker/VFS");
    const read = (t.read as string[]).join(" ");
    expect(read).not.toMatch(/VND 0\.|\$12064|\$12,064/);
    expect(read).toMatch(/expects -\$0\.46 a share/);
    expect(t.next).toMatchObject({ currency: "USD", reportCurrency: "VND" });
    expect(JSON.stringify(t.history)).not.toContain("12064");
    if (t.justReported) expect(t.justReported).toMatchObject({ epsA: -12064.65, ac: "VND" });
    if (t.beatRate) expect(t.beatRate.total).toBeGreaterThan(0);
  });

  // Live on Dec 3 the sheet had no just-reported card for VinFast (the feed's projected Q4 is its next report); the
  // card's own wording is covered above. Whichever way the sheet reads the report, no dong figure is a dollar one.
  it("before Nasdaq lists the report, no dong figure reaches the dollar history, the Read or the card", async () => {
    NQ = NQ_ALL.slice(1);
    await warm("/api/calendar?from=2026-11-30&to=2026-12-06");
    const t = await call("/api/ticker/VFS");
    const read = (t.read as string[]).join(" ");
    expect(read).toMatch(/expects -\$0\.46 a share/);
    expect(read).not.toMatch(/\$12064|VND 0\./);
    expect(JSON.stringify(t.history)).not.toContain("12064");
    if (t.justReported) expect(t.justReported).toMatchObject({ epsA: -12064.65, ac: "VND" });
  });

  // Review: on report day, with no calendar read first (a cold colo), the feed's own row makes the report "reported";
  // the dong figure is tagged, never dropped into "results expected, none in yet".
  it("report day on a cold colo: the sheet says VinFast reported, in dong, ungraded", async () => {
    NQ = NQ_ALL.slice(1);
    vi.setSystemTime(new Date("2026-12-02T19:00:00Z"));
    const t = await call("/api/ticker/VFS");
    expect(t.next?.status).not.toBe("results-pending");
    expect(t.justReported).toMatchObject({ date: "2026-12-02", epsA: -12064.65, currency: "USD", ac: "VND" });
    expect(justResult(t.justReported).text).toBe("Other currency");
    const read = (t.read as string[]).join(" ");
    expect(read).toContain("-₫12064.65 a share, in Vietnamese dong");
    expect(read).not.toMatch(/\$12064|basis|a beat of|a miss of|none in/);
    expect(JSON.stringify(t.history)).not.toContain("12064");
  });
});
