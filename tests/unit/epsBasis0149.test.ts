import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import basisFile from "../../data/eps-basis.json" with { type: "json" };
import { basisNote, estimateBasis, readBasis, validateBasis, type EpsBasisList } from "../../shared/epsBasis";
import { reportedCard, tickerShareDesc } from "../../shared/reported";
import { tickerShareTitle } from "../../shared/pending";
import { buildIcs, cardSvg } from "../../shared/depth";
import { storyTickerSvg } from "../../shared/story";
import { factsFor } from "../../worker/ai/prompts";
import { GLOSSARY } from "../../src/lib/glossary";
import { EST_TAGS } from "../../shared/epsBasisTags";
import { BASIS_LABEL } from "../../shared/epsBasis";

// 0149: Chewy reports Dec 9. Its $0.19 "Street expects" is a real consensus on GAAP diluted EPS (Nasdaq's forecast
// agrees), while the company headlines adjusted EPS (Q2 8-K ex. 99.1: GAAP diluted $0.20, adjusted diluted $0.36).
// Unlabelled, a first-time investor sees "$0.19 expected" beside a ~$0.4 adjusted headline with no way to tell which
// is wrong. The estimate is labelled with its basis everywhere it's quoted.

const BASIS = basisFile as unknown as EpsBasisList;

describe("data/eps-basis.json (0149)", () => {
  it("every entry is valid and sourced", () => expect(validateBasis(basisFile, new Date(Date.now() + 864e5).toISOString().slice(0, 10))).toEqual([]));
  it("CHWY: estimate GAAP, headline adjusted, from its Q2 8-K", () => {
    expect(estimateBasis(BASIS, "CHWY")).toMatchObject({ estimate: "gaap", headline: "adjusted", filing: "0001628280-26-061011" });
    expect(estimateBasis(BASIS, "AAPL")).toBeUndefined();
    expect(estimateBasis(BASIS, "_readme")).toBeUndefined();
    expect(estimateBasis(BASIS, "constructor")).toBeUndefined();
  });
  it("the client's tag table is the file's, entry for entry", () => {
    const want = Object.fromEntries(Object.keys(BASIS).filter((k) => estimateBasis(BASIS, k)).map((k) => [k, BASIS_LABEL[estimateBasis(BASIS, k)!.estimate]]));
    expect(EST_TAGS).toEqual(want);
  });
  it("the validator refuses unsourced, same-basis or future entries", () => {
    const e = { estimate: "gaap", headline: "adjusted", filing: "0001628280-26-061011", source: "https://www.sec.gov/x.htm", checked: "2026-12-06" };
    expect(validateBasis({ X: e }, "2026-12-06")).toEqual([]);
    expect(validateBasis({ X: { ...e, headline: "gaap" } }, "2026-12-06")).toEqual(["X: the estimate is on the headline basis already, so it needs no entry"]);
    expect(validateBasis({ X: { ...e, estimate: "street" } }, "2026-12-06")).toEqual(['X: estimate and headline must each be "gaap" or "adjusted"']);
    expect(validateBasis({ X: { ...e, filing: "8-K", source: "http://x" } }, "2026-12-06").length).toBe(2);
    expect(validateBasis({ X: { ...e, checked: "2026-12-07" } }, "2026-12-06")).toEqual(["X: checked 2026-12-07 is in the future"]);
    expect(validateBasis({ x1: e }, "2026-12-06")).toEqual(["x1: not a ticker symbol"]);
  });
});

describe("labels (0149)", () => {
  const b = { estimate: "gaap", headline: "adjusted" } as const;
  it("the basis line names both bases and never an adjusted figure", () => {
    const t = basisNote("Chewy, Inc.", b);
    expect(t).toMatch(/GAAP/);
    expect(t).toMatch(/headlines adjusted EPS/);
    expect(t).not.toMatch(/\$\d/);
  });
  it("The Read's bullet names the basis on the estimate itself", () => {
    const line = "Wall Street expects $0.19 a share, versus $0.20 last quarter.";
    expect(readBasis("Chewy, Inc.", line, "$0.19", b)).toMatch(/^Wall Street expects \$0\.19 a share on a GAAP basis, versus \$0\.20 last quarter\. This estimate is on GAAP/);
    expect(readBasis("Chewy, Inc.", null, "$0.19", b)).toMatch(/^Wall Street expects \$0\.19 a share on a GAAP basis\. This estimate/);
  });
  it("the share cards and calendar file carry the label", () => {
    const card = cardSvg({ symbol: "CHWY", name: "Chewy", when: "Wed, Dec 9", session: "bmo", move: 8, beats: 4, total: 4, epsE: 0.1893, estTag: "GAAP" });
    expect(card).toContain("STREET GAAP EPS EST");
    expect(cardSvg({ symbol: "X", name: "X", when: null, session: "", move: null, beats: null, total: null, epsE: 1 })).toContain("STREET EPS EST");
    const story = storyTickerSvg({ symbol: "CHWY", name: "Chewy", does: "", when: "Wed", session: "bmo", epsE: 0.1893, estTag: "GAAP", move: null, grade: null, beats: null, total: null });
    expect(story).toContain("$0.19 a share (GAAP)");
    const ics = buildIcs([{ symbol: "CHWY", name: "Chewy", date: "2026-12-09", session: "bmo", quarter: 3, year: 2027, epsE: 0.1893, estTag: "GAAP", url: "https://x" }], new Date("2026-12-06T00:00:00Z"));
    expect(ics.replace(/\r\n /g, "")).toContain("Street expects $0.19 GAAP EPS");
  });
  it("the AI preview is told the estimate is GAAP and never to compare the adjusted figure with it", () => {
    // Checked on the server by symbol: the client's context can neither add nor remove it.
    const facts = factsFor("ticker", { symbol: "CHWY", next: { date: "2026-12-09", session: "bmo", quarter: 3, year: 2027, epsE: 0.1893, currency: "USD" }, history: [] }).join("\n");
    expect(facts).toMatch(/Every EPS estimate for this company in these facts is on GAAP/);
    const forged = factsFor("ticker", { symbol: "AAPL", next: { date: "2026-12-09", session: "bmo", quarter: 3, year: 2027, epsE: 1.5, currency: "USD", estBasis: { est: "gaap", headline: "adjusted" } }, history: [] }).join("\n");
    expect(forged).not.toMatch(/GAAP/);
    const week = factsFor("week", { events: [{ d: "2026-12-09", h: "bmo", s: "CHWY", n: "Chewy", eE: 0.1893 }, { d: "2026-12-09", h: "bmo", s: "AAPL", n: "Apple", eE: 1.5 }] }).join("\n");
    expect(week).toMatch(/CHWY[^\n]*the EPS estimate is GAAP/);
    expect(week).not.toMatch(/AAPL[^\n]*GAAP/);
  });
  it("the glossary explains the label", () => expect(GLOSSARY.gaapeps?.def).toMatch(/GAAP/));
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
let nqSurprise: any[] = [];
let surprises: any[] = [];
let calRows: any[] = [];
let profCur = "USD";
let sym = "CHWY";

beforeEach(() => {
  waits = [];
  profCur = "USD";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: calRows.filter((r) => !sym || r.symbol === sym) }));
    }
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Chewy, Inc.", country: "US", currency: profCur, estimateCurrency: profCur, ticker: sym }));
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(surprises));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};
const row = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
// Chewy's next report as production shows it (company notice: Wed Dec 9 before the open).
const chwyNext = [{ symbol: "CHWY", date: "2026-12-09", hour: "bmo", quarter: 3, year: 2027, epsEstimate: 0.1893, epsActual: null, revenueEstimate: 3408179529, revenueActual: null }];
// Nasdaq's table exactly as api.nasdaq.com served it on 2026-12-06.
const chwyNq = [
  row("Jul 2026", "9/9/2026", 0.16, "0.18", "-11.11"), row("Apr 2026", "6/10/2026", 0.26, "0.24", "8.33"),
  row("Jan 2026", "3/25/2026", 0.09, "0.09", "0"), row("Oct 2025", "12/10/2025", 0.14, "0.12", "16.67"),
];


const chwySurprises = [
  { period: "2026-09-30", quarter: 2, year: 2027, estimate: 0.18, actual: 0.2 },
  { period: "2026-06-30", quarter: 1, year: 2027, estimate: 0.24, actual: 0.26 },
];

describe("report day (review): the estimate it was judged against keeps its label", () => {
  const j = { date: "2026-12-09", session: "bmo" as const, quarter: 3, year: 2027, epsE: 0.1893, epsA: 0.2, currency: "USD", estBasis: { est: "gaap" as const, headline: "adjusted" as const } };
  it("title and unfurl say 'vs $0.19 GAAP expected'", () => {
    expect(tickerShareTitle("CHWY", "Chewy", null, j)).toContain("$0.20 a share vs $0.19 GAAP expected");
    const d: any = { next: null, justReported: j, beatRate: null, expectedMove: null, setup: { grade: null }, compass: { grade: null } };
    expect(tickerShareDesc("Chewy, Inc.", d)).toContain("vs $0.19 GAAP expected");
    const { estBasis: _e, ...plain } = j;
    expect(tickerShareTitle("CHWY", "Chewy", null, plain)).toContain("vs $0.19 expected");
  });
  it("the share card's 'going in' stat names the basis", () => {
    const d: any = { next: { date: "2026-12-09", session: "bmo", quarter: 3, year: 2027, epsE: 0.1893, revE: null, currency: "USD", status: "results-pending", estBasis: { est: "gaap", headline: "adjusted" } } };
    expect(reportedCard(d, "2026-12-09")?.stat.label).toBe("GAAP EPS EST GOING IN");
  });
});

describe("worker /api/ticker/CHWY and /t/CHWY (0149)", () => {
  beforeEach(() => { sym = "CHWY"; calRows = chwyNext; surprises = chwySurprises; nqSurprise = []; });

  it("next carries the basis; The Read names it on the estimate and says the company headlines adjusted EPS", async () => {
    const r = await get("/api/ticker/CHWY");
    expect(r.next).toMatchObject({ date: "2026-12-09", epsE: 0.1893, estBasis: { est: "gaap", headline: "adjusted" } });
    const est = r.read.find((l: string) => l.startsWith("Wall Street expects"));
    expect(est).toMatch(/^Wall Street expects \$0\.19 a share on a GAAP basis/);
    expect(est).toMatch(/headlines adjusted EPS/);
    expect(r.read.filter((l: string) => /Wall Street expects/.test(l)).length).toBe(1);
  });

  it("the unfurl says 'Street expects $0.19 GAAP EPS', never a bare 'Street expects $0.19 EPS'", async () => {
    const r = await get("/api/ticker/CHWY");
    const desc = tickerShareDesc("Chewy, Inc.", r);
    expect(desc).toContain("Street expects $0.19 GAAP EPS, not the adjusted figure it headlines");
    expect(desc).not.toContain("Street expects $0.19 EPS");
  });

  it("a company not on the list is unchanged", async () => {
    sym = "ZZZZ";
    calRows = chwyNext.map((c) => ({ ...c, symbol: "ZZZZ" }));
    const r = await get("/api/ticker/ZZZZ");
    expect(r.next.estBasis).toBeUndefined();
    expect(tickerShareDesc("Zed", r)).toContain("Street expects $0.19 EPS");
    expect(r.read.join(" ")).not.toMatch(/GAAP/);
  });

  it("the day after it reports: justReported carries the basis and The Read says what the estimate was on", async () => {
    vi.setSystemTime(new Date("2026-12-10T15:00:00Z"));
    calRows = [{ ...chwyNext[0], epsActual: 0.2, revenueActual: 3.41e9 }];
    surprises = [{ period: "2026-12-31", quarter: 3, year: 2027, estimate: 0.1893, actual: 0.2 }, ...chwySurprises];
    nqSurprise = [row("Oct 2026", "12/9/2026", 0.2, "0.19", "5.26"), ...chwyNq];
    const r = await get("/api/ticker/CHWY");
    expect(r.justReported).toMatchObject({ date: "2026-12-09", estBasis: { est: "gaap", headline: "adjusted" } });
    expect(r.read.join(" ")).toMatch(/The \$0\.19 estimate it was measured against is on GAAP \(official\) earnings a share/);
  });

  it("results pending on report day keep the label on the estimate going in", () => {
    const d: any = { next: { date: "2026-12-09", session: "bmo", quarter: 3, year: 2027, epsE: 0.1893, revE: null, currency: "USD", status: "results-pending", estBasis: { est: "gaap", headline: "adjusted" } }, beatRate: null, expectedMove: null, setup: { grade: null }, compass: { grade: null } };
    expect(tickerShareDesc("Chewy, Inc.", d)).toContain("(estimate going in $0.19 GAAP EPS, not the adjusted figure it headlines)");
  });
});
