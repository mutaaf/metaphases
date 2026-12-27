import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { applySettledFigures, validateFigures } from "../../shared/settledFigures";
import { tickerShareDesc } from "../../shared/reported";

// 0173: Jabil reports Dec 16. Its sheet's history quoted Nasdaq's $4.17 for fiscal Q4 2026 (Sep 30), a figure the 8-K
// never prints (GAAP $3.76, core $4.40), counted it as a beat of Nasdaq's $3.89, and the Read said "the two sources report
// different figures". It is settled from the 8-K's ex. 99.1 at core $4.40. No bar on the feed's basis is known for a report
// this old, and Nasdaq's $3.89 is another vendor's basis (0170 lesson), so the entry's `est` is null: the row shows $4.40
// with no surprise %, and the beat record leaves it out.

const FIGS = figuresFile as unknown as Record<string, any[]>;

describe("data/settled-figures.json: JBL (0173)", () => {
  it("settles Sep 30 at the 8-K's core $4.40 with the release's revenue and no bar", () => {
    expect(FIGS.JBL).toEqual([expect.objectContaining({ date: "2026-09-30", quarter: 4, year: 2026, eps: 4.4, est: null, rev: 10616000000, filing: "0001628280-26-063890", currency: "USD", basis: "adjusted" })]);
    expect(validateFigures({ JBL: FIGS.JBL }, "2026-12-13")).toEqual([]);
  });

  it("validateFigures: a null bar must say why; a missing or non-number bar is still rejected", () => {
    const base = { ...FIGS.JBL[0] };
    expect(validateFigures({ JBL: [{ ...base, note: undefined }] }, "2026-12-13").join()).toMatch(/needs a note/);
    expect(validateFigures({ JBL: [{ ...base, est: undefined }] }, "2026-12-13").join()).toMatch(/est must be/);
    expect(validateFigures({ JBL: [{ ...base, est: "3.89" }] }, "2026-12-13").join()).toMatch(/est must be/);
  });

  it("a calendar row on the settled day shows $4.40 with no estimate, so no verdict", () => {
    const [row] = applySettledFigures([{ s: "JBL", d: "2026-09-30", h: "bmo", eA: 4.17, eE: 3.89, pr: "n" } as any], { JBL: FIGS.JBL } as any, "2026-12-13");
    expect(row).toMatchObject({ eA: 4.4, eE: null, rA: 10616000000 });
    expect(row.pr).toBeUndefined();
  });
});

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
// Nasdaq's report history for JBL as production served it on Dec 13 (api.nasdaq.com earnings-surprise).
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
const NQ = [nqh("Aug 2026", "9/30/2026", 4.17, "3.89", "7.2"), nqh("May 2026", "6/17/2026", 3.16, "3.13", "0.96"), nqh("Feb 2026", "3/18/2026", 2.44, "2.39", "2.09"), nqh("Nov 2025", "12/17/2025", 2.3, "2.29", "0.44")];
// The feed's quarters: Aug 2026 is the release's core $4.40 (the Read's "versus $4.40 last quarter"), with no estimate known.
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number | null) => ({ period, quarter, year, actual, estimate, surprisePercent: null, symbol: "JBL" });
const FH: any[] = [fh("2026-08-31", 4, 2026, 4.4, null), fh("2026-05-31", 3, 2026, 3.16, 3.1303), fh("2026-02-28", 2, 2026, 2.44, null), fh("2025-11-30", 1, 2026, 2.3, null)];
let saved: any[] | undefined;

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-13T16:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  saved = FIGS.JBL;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "JBL", date: "2026-12-16", hour: "bmo", quarter: 1, year: 2027, epsEstimate: 4.0907, epsActual: null, revenueEstimate: 11029594910, revenueActual: null },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Jabil Inc.", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (saved) FIGS.JBL = saved; else delete FIGS.JBL; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const json = async (path: string) => (await get(path)).json() as Promise<any>;
const row = (r: any, date: string) => (r.history as any[]).find((x) => x.date === date);

describe("0173 through the worker: Jabil's history quotes only figures its releases print", () => {
  it("without the entry, Nasdaq's unprinted $4.17 is the history, graded against $3.89, and the Read hedges (the bug)", async () => {
    delete FIGS.JBL;
    const r = await json("/api/ticker/JBL");
    expect(row(r, "2026-09-30")).toMatchObject({ epsA: 4.17, epsE: 3.89 });
    expect((r.read as string[]).join(" ")).toMatch(/two sources report different figures/);
  });

  it("with Sep 30 settled, it reads $4.40 with no bar or surprise, out of the beat record; $4.17 and the hedge are gone", async () => {
    const r = await json("/api/ticker/JBL");
    const sep = row(r, "2026-09-30");
    expect(sep).toMatchObject({ epsA: 4.4, epsE: null });
    expect(sep.surprisePct ?? null).toBeNull();
    const read = (r.read as string[]).join(" ");
    expect(read).toMatch(/\$4\.09 a share/);
    expect(read).toMatch(/\$4\.40 last quarter/);
    expect(read).not.toMatch(/two sources report different figures/);
    expect(JSON.stringify(r)).not.toMatch(/4\.17|3\.89/);
    // The other rows keep their pairs; the record counts only them (Jun and Mar beats, Dec in line).
    expect(row(r, "2026-06-17")).toMatchObject({ epsA: 3.16 });
    expect(r.beatRate).toMatchObject({ beats: 2, total: 3, inLine: 1 });
    const desc = tickerShareDesc(r.profile?.name ?? "Jabil Inc.", r);
    expect(desc).not.toMatch(/4\.17/);
  });
});

describe("0173: the history explains a row with no bar", () => {
  it("noBarFootnote names a '—' estimate beside an actual, and only then", async () => {
    const { noBarFootnote } = await import("../../shared/basisWords");
    expect(noBarFootnote([{ epsE: null, epsA: 4.4 }, { epsE: 3.13, epsA: 3.16 }])).toMatch(/isn't in the beat record/);
    expect(noBarFootnote([{ epsE: 3.13, epsA: 3.16 }, { epsE: null, epsA: null }])).toBeNull();
    expect(noBarFootnote([{ epsE: null, epsA: 4.4, basis: "differs" }])).toBeNull();
  });
});

describe("0173 review: no-bar edges", () => {
  it("a note that merely mentions a bar doesn't excuse a null est", () => {
    const base = { ...FIGS.JBL[0] };
    expect(validateFigures({ JBL: [{ ...base, note: "Read the release; the bar chart is nice." }] }, "2026-12-13").join()).toMatch(/needs a note/);
  });

  it("the AI facts never say 'against an estimate of —' for a just-reported report with no bar", async () => {
    const { factsFor } = await import("../../worker/ai/prompts");
    const f = factsFor("ticker", { symbol: "JBL", justReported: { date: "2026-12-16", quarter: 1, year: 2027, epsA: 4.4, epsE: null, currency: "USD" } }).join("\n");
    expect(f).toMatch(/Our sources didn't carry an estimate on that figure's basis/);
    expect(f).not.toMatch(/estimate of —/);
  });

  it("a feed estimate for the settled quarter never pairs with $4.40 (settledDollarPair writes the null bar)", async () => {
    FH[0] = { ...FH[0], estimate: 3.95 };
    try {
      const r = await json("/api/ticker/JBL");
      expect(row(r, "2026-09-30")).toMatchObject({ epsA: 4.4, epsE: null });
      expect(JSON.stringify(r)).not.toMatch(/3\.95/);
      expect(r.beatRate).toMatchObject({ beats: 2, total: 3 });
    } finally { FH[0] = { ...FH[0], estimate: null }; }
  });
});
