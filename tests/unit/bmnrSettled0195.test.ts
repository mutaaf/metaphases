import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { applySettledFigures, validateFigures } from "../../shared/settledFigures";
import { tickerShareDesc } from "../../shared/reported";

// 0195: Bitmine Immersion (BMNR, on the calendar Jan 13) issues no quarterly results release. Its fiscal year ends Aug 31
// and the 10-K (0001628280-26-072846, filed Nov 10) prints only full-year figures (diluted loss $(13.11)), yet the feed
// put +$7.40 on a "Q4" row dated Nov 10, graded a beat against $0.0153, and the Read said "versus $7.40 last quarter".
// Bitmine's diluted loss per share was $(15.98) in its first quarter, $(8.40) in its second and $(0.15) in its third, and
// per-share figures don't add up across quarters while the share count grows ~200x, so no fourth-quarter figure can be
// derived. The Nov 10 report is settled as "no quarterly figure printed" ("—", with the company's own reason), and the
// three 10-Q quarters at the GAAP figures the 10-Qs print (the feed's -$0.05, $0.03 and -$0.012 appear in none of them),
// with no bar: the feed's tiny positive estimates are on another basis.

const FIGS = figuresFile as unknown as Record<string, any[]>;
const UNPRINTED = /Bitmine reports its year in one filing.*doesn't print a fourth-quarter figure/;

describe("data/settled-figures.json: BMNR (0195)", () => {
  it("settles the three 10-Q quarters at their printed GAAP loss and Nov 10 as no printed figure", () => {
    expect(FIGS.BMNR).toEqual([
      expect.objectContaining({ date: "2026-01-13", quarter: 1, year: 2026, eps: -15.98, est: null, basis: "reported", filing: "0001493152-26-002084" }),
      expect.objectContaining({ date: "2026-04-14", quarter: 2, year: 2026, eps: -8.4, est: null, basis: "reported", filing: "0001493152-26-016560" }),
      expect.objectContaining({ date: "2026-07-14", quarter: 3, year: 2026, eps: -0.15, est: null, basis: "reported", filing: "0001628280-26-048157" }),
      expect.objectContaining({ date: "2026-11-10", quarter: 4, year: 2026, eps: null, est: null, basis: "reported", filing: "0001628280-26-072846" }),
    ]);
    expect(FIGS.BMNR[3].unprinted).toMatch(UNPRINTED);
    expect(FIGS.BMNR[3].rev).toBeUndefined();
    expect(validateFigures({ BMNR: FIGS.BMNR }, "2026-12-19")).toEqual([]);
  });

  it("the validator holds an unprinted entry to no figures at all, and a reason", () => {
    const base = { ...FIGS.BMNR[3] };
    expect(validateFigures({ BMNR: [{ ...base, unprinted: undefined }] }, "2026-12-19")).toEqual([expect.stringMatching(/unprinted/)]);
    expect(validateFigures({ BMNR: [{ ...base, est: 0.0153 }] }, "2026-12-19").join(" ")).toMatch(/no figure has no bar/);
    expect(validateFigures({ BMNR: [{ ...base, rev: 64942000 }] }, "2026-12-19").join(" ")).toMatch(/no figure has no revenue/);
    expect(validateFigures({ BMNR: [{ ...FIGS.BMNR[2], unprinted: "x" }] }, "2026-12-19").join(" ")).toMatch(/unprinted is only for/);
  });

  it("the calendar row on Nov 10 drops the feed's $7.40 and $0.0153 and says why", () => {
    const [row] = applySettledFigures([{ s: "BMNR", d: "2026-11-10", h: "amc", q: 4, y: 2026, eE: 0.0153, eA: 7.4, rE: 61047000, rA: 64942000 } as any], { BMNR: FIGS.BMNR } as any, "2026-12-19");
    expect(row).toMatchObject({ eA: null, eE: null, rA: null, rE: null, np: 1 });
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
// The feed's quarters as production served them on Dec 19 (/api/ticker/BMNR history: 7.40/0.0153, -0.012/0.1275, 0.03/0, -0.05/0.153).
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number | null) => ({ period, quarter, year, actual, estimate, surprisePercent: estimate ? Math.round(((actual - estimate) / Math.abs(estimate)) * 1e6) / 1e4 : null, symbol: "BMNR" });
const FH: any[] = [fh("2026-08-31", 4, 2026, 7.4, 0.0153), fh("2026-05-31", 3, 2026, -0.012, 0.1275), fh("2026-02-28", 2, 2026, 0.03, 0), fh("2025-11-30", 1, 2026, -0.05, 0.153)];
// Nasdaq's history shape for the "Nasdaq up" path. It can't be read from the sandbox, so these mirror the feed's pairs on
// Bitmine's filing days; the test is that the settled entries win whatever Nasdaq says.
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
const NQ = [nqh("Aug 2026", "11/10/2026", 7.4, "0.02", "N/A"), nqh("May 2026", "7/14/2026", -0.012, "0.13", "N/A"), nqh("Feb 2026", "4/14/2026", 0.03, "0", "N/A"), nqh("Nov 2025", "1/13/2026", -0.05, "0.15", "N/A")];
let nasdaqUp = false;
let saved: any[] | undefined;

beforeEach(() => {
  waits = [];
  nasdaqUp = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-19T16:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  saved = FIGS.BMNR;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return nasdaqUp ? new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: NQ } } })) : new Response("busy", { status: 503 });
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "BMNR", date: "2027-01-13", hour: "", quarter: 1, year: 2027, epsEstimate: 0.1224, epsActual: null, revenueEstimate: 92310000, revenueActual: null },
      ] }));
      // The range call: the feed's Nov 10 row as the recorded November fixture has it (+$7.40 against $0.0153).
      const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
      if (from <= "2026-11-10" && "2026-11-10" <= to) return new Response(JSON.stringify({ earningsCalendar: [
        { symbol: "BMNR", date: "2026-11-10", hour: "amc", quarter: 4, year: 2026, epsEstimate: 0.0153, epsActual: 7.4, revenueEstimate: 61047000, revenueActual: 64942000 },
      ] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "BitMine Immersion Technologies, Inc.", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (saved) FIGS.BMNR = saved; else delete FIGS.BMNR; });

const json = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("0195 through the worker: Bitmine's history never quotes +$7.40", () => {
  it("without the entries, the feed's unprinted +$7.40 is last quarter (the bug)", async () => {
    delete FIGS.BMNR;
    const r = await json("/api/ticker/BMNR");
    expect(JSON.stringify(r.history)).toMatch(/7\.4\b/);
    expect((r.read as string[]).join(" ")).toMatch(/\$7\.40 last quarter/);
  });

  for (const up of [false, true]) {
    it(`with the entries (Nasdaq ${up ? "up" : "down"}), Q4 reads "—" with Bitmine's reason and the 10-Q quarters their printed loss`, async () => {
      nasdaqUp = up;
      const r = await json("/api/ticker/BMNR");
      const h = r.history as any[];
      expect(h.map((x) => x.epsA)).toEqual([null, -0.15, -8.4, -15.98]);
      expect(h.every((x) => x.epsE === null && (x.surprisePct ?? null) === null)).toBe(true);
      expect(h[0].unprinted).toMatch(UNPRINTED);
      if (up) expect(h.map((x) => x.date)).toEqual(["2026-11-10", "2026-07-14", "2026-04-14", "2026-01-13"]);
      const all = JSON.stringify(r);
      expect(all).not.toMatch(/\b7\.4\b|0\.0153|-0\.012\b|"epsA":0\.03\b|"epsA":-0\.05\b/);
      const read = (r.read as string[]).join(" ");
      expect(read).not.toMatch(/\$7\.40|last quarter's \$/i);
      expect(read).toMatch(/Wall Street expects \$0\.12 a share for the next report\. Bitmine reports its year in one filing.*may not be on the same basis/);
      // No quarter has a bar on the figure's basis, so nothing is a beat or a miss.
      expect(r.beatRate?.total ?? 0).toBe(0);
      expect(tickerShareDesc(r.profile?.name ?? "BitMine", r)).not.toMatch(/7\.40/);
    });
  }

  it("/api/calendar's Nov 10 row reads no figure, never +$7.40", async () => {
    const r = await json("/api/calendar?from=2026-11-10&to=2026-11-10");
    const e = (r.events as any[]).find((x) => x.s === "BMNR" && x.d === "2026-11-10");
    expect(e).toMatchObject({ eA: null, eE: null, rA: null, np: 1 });
  });
});

describe("0195 on the sheet: the report history", () => {
  it("footnotes the unprinted quarter with Bitmine's reason, and only that one", async () => {
    const { unprintedNotes, noBarFootnote } = await import("../../shared/basisWords");
    const r = (date: string, epsA: number | null, extra = {}) => ({ date, session: "" as const, period: date, epsE: null, epsA, surprisePct: null, move: null, ...extra });
    const history = [r("2026-11-10", null, { unprinted: FIGS.BMNR[3].unprinted }), r("2026-07-14", -0.15), r("2026-04-14", -8.4), r("2026-01-13", -15.98)];
    expect(unprintedNotes(history, () => "the Nov 10 report")).toEqual([{ key: "np-2026-11-10", text: "\"—\" for the Nov 10 report: Bitmine reports its year in one filing (the 10-K); it doesn't print a fourth-quarter figure." }]);
    expect(unprintedNotes(history.slice(1), () => "x")).toEqual([]);
    // The printed losses with no bar still get the no-bar footnote.
    expect(noBarFootnote(history)).toMatch(/no estimate on the same basis/);
  });
});

describe("0195 review: a row with no printed figure is never 'figures didn't load'", () => {
  it("markUnreadFigures leaves an np row alone, even company-dated with Nasdaq unread", async () => {
    const { markUnreadFigures, unreadKey } = await import("../../shared/figuresUnread");
    const row = { s: "BMNR", d: "2026-11-10", h: "amc", q: 4, y: 2026, eE: null, eA: null, rE: null, rA: null, o: "https://www.sec.gov/", np: 1 } as any;
    const bare = { ...row, np: undefined };
    const unread = new Map([[unreadKey("BMNR", "2026-11-10"), true]]);
    expect(markUnreadFigures([row], unread, "2026-12-19")).toEqual({ events: [row], warnings: [] });
    expect(markUnreadFigures([bare], unread, "2026-12-19").events[0]).toMatchObject({ fu: 1 }); // without np, the existing rule
  });
});
