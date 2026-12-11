import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { applySettledFigures, printedOf, validateFigures, type SettledFigures } from "../../shared/settledFigures";
import { epsVerdict } from "../../shared/compare";
import { printedNote, reportedCard, tickerShareDesc } from "../../shared/reported";
import { tickerShareTitle } from "../../shared/pending";
import type { EarningsEvent } from "../../shared/types";

// 0162: Costco reported fiscal Q1 on Dec 10 after the close. Its release (8-K ex. 99.1) says "$5.66 per diluted share"
// and names $0.73 of one-offs; it prints no adjusted EPS. The feed's $4.93 is $5.66 less those items, graded (like for
// like) against the $5.0201 bar: "a miss of 2%". A reader who sees $5.66 in the news must find it here too, beside
// $4.93, with what $4.93 leaves out, on the calendar row, the sheet, the Read, the history row and the unfurl.

const FIG = figuresFile as unknown as SettledFigures;
const COST = { date: "2026-12-10", quarter: 1, year: 2027, eps: 4.93, est: 5.0201, currency: "USD", basis: "adjusted", rev: 75767000000, printed: 5.66, excludes: "one-time tax benefits and tariff refunds", filing: "0000909832-26-000181", source: "https://www.sec.gov/Archives/edgar/data/909832/000090983226000181/costex9918-k121026.htm", checked: "2026-12-11" };

describe("data/settled-figures.json: COST Q1 fiscal 2027 (0162)", () => {
  it("grades the ex-items $4.93 against the $5.0201 bar and carries the release's printed $5.66", () => {
    expect(FIG.COST?.find((f) => f.date === "2026-12-10")).toMatchObject({ eps: 4.93, est: 5.0201, printed: 5.66, basis: "adjusted", rev: 75767000000, filing: "0000909832-26-000181" });
    expect(printedOf(FIG.COST?.[0])).toEqual({ printed: 5.66, excludes: "one-time tax benefits and tariff refunds" });
  });
  it("the gate checks every printed entry: on sec.gov, to the cent, not the graded figure, and says what it excludes", () => {
    expect(validateFigures({ COST: [COST] }, "2026-12-11")).toEqual([]);
    const bad = (x: object) => validateFigures({ COST: [{ ...COST, ...x }] }, "2026-12-11");
    expect(bad({ printed: 4.93 })).toEqual(["COST 2026-12-10: printed is the graded eps: leave it out"]);
    expect(bad({ printed: 5.6612 })).toEqual(["COST 2026-12-10: printed must be the release's figure, to the cent"]);
    expect(bad({ printed: "5.66" })).toEqual(["COST 2026-12-10: printed must be the release's diluted EPS, a number"]);
    expect(bad({ excludes: "" })).toEqual(["COST 2026-12-10: excludes must say in a few plain words what eps leaves out"]);
    expect(bad({ excludes: undefined })).toEqual(["COST 2026-12-10: excludes must say in a few plain words what eps leaves out"]);
    expect(bad({ source: "https://investor.costco.com/release" })).toEqual(["COST 2026-12-10: a printed figure's source must be the filing on sec.gov"]);
    // An entry without a printed figure is unchanged (AVGO, the banks).
    const { printed: _p, excludes: _x, ...plain } = COST;
    expect(validateFigures({ COST: [{ ...plain, source: "https://investor.costco.com/release" }] }, "2026-12-11")).toEqual([]);
  });
});

describe("0162 the calendar row", () => {
  const row = { s: "COST", d: "2026-12-10", h: "amc", q: 1, y: 2027, eE: 5.0201, eA: 4.93, rE: 75976096176, rA: 75767000000, t: 1, pr: "s" } as EarningsEvent;
  it("carries the printed figure (pA) beside the graded pair, still a miss on $4.93 vs $5.0201", () => {
    const [out] = applySettledFigures([row], FIG, "2026-12-11");
    expect(out).toMatchObject({ eA: 4.93, eE: 5.0201, pA: 5.66 });
    expect(epsVerdict(out).v).toBe("miss");
  });
  it("never before the day, and never on another report", () => {
    expect(applySettledFigures([row], FIG, "2026-12-09")[0].pA).toBeUndefined();
    expect(applySettledFigures([{ ...row, d: "2026-09-24", eA: 6.6, eE: 6.48 }], FIG, "2026-12-11")[0].pA).toBeUndefined();
  });
});

describe("0162 share copy names both figures", () => {
  const j = { date: "2026-12-10", session: "amc" as const, quarter: 1, year: 2027, epsE: 5.0201, epsA: 4.93, currency: "USD", printed: 5.66, excludes: "one-time tax benefits and tariff refunds" };
  const sheet = { next: null, justReported: j, beatRate: { beats: 3, total: 4 }, expectedMove: 2.1, setup: { grade: "A-" }, compass: { grade: "C" } } as any;
  it("og:description says $5.66 and why it differs from $4.93", () => {
    const d = tickerShareDesc("Costco Wholesale Corp", sheet);
    expect(d).toContain("$4.93 EPS vs $5.02 expected ($4.93 excludes one-time tax benefits and tariff refunds; the release says $5.66)");
  });
  it("og:title and the share card name the printed figure", () => {
    expect(tickerShareTitle("COST", "Costco", null, j)).toBe("COST reported Q1: $4.93 a share excluding one-time items ($5.66 including them) vs $5.02 expected · Metaphases");
    expect(reportedCard(sheet, "2026-12-11")).toEqual({ headline: "Reported Q1 Thu, Dec 10 · release says $5.66", stat: { label: "EPS EXCL. ONE-TIME ITEMS", value: "$4.93" } });
  });
  it("a report with no printed figure reads as before", () => {
    const { printed: _p, excludes: _x, ...plain } = j;
    expect(printedNote(plain)).toBe("");
    expect(tickerShareTitle("COST", "Costco", null, plain)).toBe("COST reported Q1: $4.93 a share vs $5.02 expected · Metaphases");
    expect(reportedCard({ ...sheet, justReported: plain }, "2026-12-11")?.stat.label).toBe("EPS ACTUAL");
  });
});

// Through the worker on Dec 11, the day after: a feed-only report (Nasdaq hasn't listed it), the calendar's Dec 10 row
// cached with the feed's $4.93 against the $5.0201 bar.
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const CAL = (k: string) => `https://cache.metaphases.internal/${encodeURIComponent(k)}`;
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
let NQ: any[] = [];
const NQ_BASE = [nqh("Aug 2026", "9/24/2026", 6.6, "6.48"), nqh("May 2026", "5/28/2026", 4.6, "4.5"), nqh("Feb 2026", "3/5/2026", 4.4, "4.3"), nqh("Nov 2025", "12/11/2025", 4.5, "4.27")];
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number) => ({ period, quarter, year, actual, estimate, surprisePercent: ((actual - estimate) / Math.abs(estimate)) * 100, symbol: "COST" });
const FH = [fh("2026-08-31", 4, 2026, 6.6, 6.48), fh("2026-05-31", 3, 2026, 4.6, 4.5), fh("2026-02-28", 2, 2026, 4.4, 4.3)];
const COST_ROW = { s: "COST", d: "2026-12-10", h: "amc", q: 1, y: 2027, eE: 5.0201, eA: 4.93, rE: 75976096176, rA: 75767000000, t: 1, pr: "s" } as Partial<EarningsEvent>;

beforeEach(() => {
  waits = [];
  NQ = NQ_BASE;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T20:00:00Z"));
  const cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  cache.store.set(CAL("cal:v3:2026-12-10"), JSON.stringify([COST_ROW]));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "COST", date: "2026-12-10", hour: "amc", quarter: 1, year: 2027, epsEstimate: 5.0201, epsActual: 4.93, revenueEstimate: 75976096176, revenueActual: 75767000000 },
        { symbol: "COST", date: "2027-03-03", hour: "amc", quarter: 2, year: 2027, epsEstimate: 5.23, epsActual: null, revenueEstimate: 7.3e10, revenueActual: null },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Costco Wholesale Corp", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const json = async (path: string) => (await get(path)).json() as Promise<any>;

describe("0162 through the worker: Costco's $4.93 always stands beside the $5.66 its release prints", () => {
  it("the Read line that quotes $4.93 says $5.66 and why; the card carries both; still graded on $4.93", async () => {
    const r = await json("/api/ticker/COST");
    const line = (r.read as string[]).find((l) => /reported Q1/.test(l));
    expect(line).toMatch(/\$4\.93 a share against \$5\.02 expected, a miss of 2%\./);
    expect(line).toContain("That $4.93 excludes one-time tax benefits and tariff refunds; Costco Wholesale Corp's release says $5.66 a share");
    // The generic "adjusted figure from the company's own release" line would say $4.93 is printed: it isn't.
    expect(r.read.join(" ")).not.toMatch(/is the adjusted figure from the company's own release/);
    expect(r.justReported).toMatchObject({ epsA: 4.93, epsE: 5.0201, printed: 5.66, excludes: "one-time tax benefits and tariff refunds" });
  });
  it("the calendar row carries pA 5.66", async () => {
    const e = ((await json("/api/calendar?from=2026-12-10&to=2026-12-10")).events as EarningsEvent[]).find((x) => x.s === "COST");
    expect(e).toMatchObject({ eA: 4.93, eE: 5.0201, pA: 5.66 });
  });
  it("og:description for /t/COST contains 5.66 (shareMeta builds it from this response; no HTMLRewriter in node)", async () => {
    const r = await json("/api/ticker/COST");
    const og = tickerShareDesc(r.profile?.name ?? "Costco Wholesale Corp", r);
    expect(og).toContain("$4.93 EPS vs $5.02 expected ($4.93 excludes one-time tax benefits and tariff refunds; the release says $5.66)");
    expect(tickerShareTitle("COST", "Costco", r.next, r.justReported)).toContain("$5.66 including them");
  });
  it("review: once Nasdaq lists the report a day off (Dec 11 for an after-close print), the Read and the history row still name $5.66", async () => {
    NQ = [nqh("Nov 2026", "12/11/2026", 4.93, "5.02"), ...NQ_BASE];
    const r = await json("/api/ticker/COST");
    expect(r.read.join(" ")).toContain("release says $5.66 a share");
    const h = (r.history as any[]).find((x) => Math.abs(Date.parse(x.date) - Date.parse("2026-12-10")) <= 864e5 && x.epsA === 4.93);
    expect(h).toMatchObject({ epsA: 4.93, printed: 5.66 });
    if (r.justReported) expect(r.justReported.printed).toBe(5.66);
  });
});
