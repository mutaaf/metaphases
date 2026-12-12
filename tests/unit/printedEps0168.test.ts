import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { applySettledFigures, printedOf, validateFigures, type SettledFigures } from "../../shared/settledFigures";
import { epsVerdict } from "../../shared/compare";
import { reportedCard, tickerShareDesc } from "../../shared/reported";
import type { EarningsEvent } from "../../shared/types";

// 0168: Lululemon reported fiscal Q3 on Dec 8 after the close. Its release (8-K 0001397187-26-000149, ex. 99.1) says
// "Diluted earnings per share were $1.74 ... This includes $0.56 per share related to tariff refunds and associated
// interest, net of tax", and prints no adjusted EPS. The feed's $1.18 is $1.74 less those $0.56, graded like for like
// against the $1.1296 bar (the CMH snapshot, 0164). The sheet, the card and the unfurl said $1.18 and never named the
// $1.74 a reader sees in the news, and the calendar row showed no revenue result. 0162's mechanism, LULU's data.

const FIG = figuresFile as unknown as SettledFigures;

describe("data/settled-figures.json: LULU Q3 fiscal 2026 (0168)", () => {
  it("grades the ex-items $1.18 against the $1.1296 bar, carries the printed $1.74 and net revenue $2,343,394K", () => {
    const f = FIG.LULU?.find((x) => x.date === "2026-12-08");
    expect(f).toMatchObject({ eps: 1.18, est: 1.1296, printed: 1.74, basis: "adjusted", currency: "USD", rev: 2343394000, filing: "0001397187-26-000149" });
    expect(printedOf(f)).toEqual({ printed: 1.74, excludes: "tariff refunds and associated interest" });
    expect(validateFigures({ LULU: FIG.LULU }, "2026-12-12")).toEqual([]);
  });
});

describe("0168 the calendar row", () => {
  const row = { s: "LULU", d: "2026-12-08", h: "amc", q: 3, y: 2027, eE: 1.1296, eA: 1.18, rE: 2361046836, rA: null, t: 1, pr: "s" } as EarningsEvent;
  it("carries pA 1.74 and the release's net revenue, still a beat on $1.18 vs $1.1296", () => {
    const [out] = applySettledFigures([row], FIG, "2026-12-12");
    expect(out).toMatchObject({ eA: 1.18, eE: 1.1296, pA: 1.74, rA: 2343394000 });
    expect(epsVerdict(out).v).toBe("beat");
  });
});

// Through the worker on Dec 12: the calendar's Dec 8 row cached with the feed's $1.18 against the $1.1296 bar, no revenue.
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
const NQ_BASE = [nqh("Jul 2026", "9/3/2026", 1.75, "1.7"), nqh("Apr 2026", "6/4/2026", 1.6, "1.55"), nqh("Jan 2026", "3/26/2026", 5.1, "5"), nqh("Oct 2025", "12/11/2025", 2.59, "2.2")];
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number) => ({ period, quarter, year, actual, estimate, surprisePercent: ((actual - estimate) / Math.abs(estimate)) * 100, symbol: "LULU" });
const FH = [fh("2026-07-31", 2, 2027, 1.75, 1.7), fh("2026-04-30", 1, 2027, 1.6, 1.55), fh("2026-01-31", 4, 2026, 5.1, 5)];
const LULU_ROW = { s: "LULU", d: "2026-12-08", h: "amc", q: 3, y: 2027, eE: 1.1296, eA: 1.18, rE: 2361046836, rA: null, t: 1, pr: "s" } as Partial<EarningsEvent>;

beforeEach(() => {
  waits = [];
  NQ = NQ_BASE;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T13:00:00Z"));
  const cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  cache.store.set(CAL("cal:v3:2026-12-08"), JSON.stringify([LULU_ROW]));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "LULU", date: "2026-12-08", hour: "amc", quarter: 3, year: 2027, epsEstimate: 1.1296, epsActual: 1.18, revenueEstimate: 2361046836, revenueActual: null },
        { symbol: "LULU", date: "2027-03-25", hour: "amc", quarter: 4, year: 2027, epsEstimate: 3.4, epsActual: null, revenueEstimate: 3.08e9, revenueActual: null },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "lululemon athletica inc", currency: "USD", estimateCurrency: "USD", country: "US" }));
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

describe("0168 through the worker: Lululemon's $1.18 always stands beside the $1.74 its release prints", () => {
  it("the Read line that quotes $1.18 says $1.74 and why, still a beat on $1.18", async () => {
    const r = await json("/api/ticker/LULU");
    const line = (r.read as string[]).find((l) => /reported Q3/.test(l));
    expect(line).toMatch(/\$1\.18 a share against \$1\.13 expected, a beat of 4%\./);
    expect(line).toContain("That $1.18 excludes tariff refunds and associated interest");
    expect(line).toContain("release says $1.74 a share");
    expect(r.justReported).toMatchObject({ epsA: 1.18, epsE: 1.1296, printed: 1.74 });
  });
  it("the calendar row carries pA 1.74 and the release's net revenue", async () => {
    const e = ((await json("/api/calendar?from=2026-12-08&to=2026-12-08")).events as EarningsEvent[]).find((x) => x.s === "LULU");
    expect(e).toMatchObject({ eA: 1.18, eE: 1.1296, pA: 1.74, rA: 2343394000 });
  });
  it("og:description for /t/LULU contains 1.74", async () => {
    const r = await json("/api/ticker/LULU");
    expect(tickerShareDesc(r.profile?.name ?? "lululemon athletica inc", r)).toContain("($1.18 excludes tariff refunds and associated interest; the release says $1.74)");
    // The reported card names the printed figure in its headline and keeps the graded one as the stat.
    expect(reportedCard(r, "2026-12-12")).toEqual({ headline: "Reported Q3 Tue, Dec 8 · release says $1.74", stat: { label: "EPS EXCL. ONE-TIME ITEMS", value: "$1.18" } });
  });
});
