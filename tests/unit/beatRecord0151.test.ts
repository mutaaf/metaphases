import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { beatRecord, historyTone, recordLine, recordShort, tickerShareDesc } from "../../shared/reported";
import { surpriseWords } from "../../shared/basisWords";
import { cardSvg } from "../../shared/depth";
import { storyTickerSvg } from "../../shared/story";
import { factsFor } from "../../worker/ai/prompts";

// 0151: the critic's 2026-12-06 07:00 check. The record counted `epsA >= epsE` on the feed's four-decimal estimates,
// while every chip and history row used the half-percent "in line" rule (0142):
//   MRVL Dec 1 $1.1133 → $1.11 (−0.30%), Aug 27 $0.9422 → $0.94 (−0.23%): in line, but counted as misses
//        ("beaten 1 of its last 4"); CHWY Mar 25 $0.09 → $0.09 (no %): in line, counted as a beat.

const h = (epsE: number | null, epsA: number | null, surprisePct: number | null, basis?: "differs") => ({ epsE, epsA, surprisePct, ...(basis ? { basis } : {}) });

describe("historyTone / beatRecord: the record counts by the chips' rule (0151)", () => {
  it("−0.3%, 0% and +0.4% are in line; −0.94% and +6.45% are a miss and a beat", () => {
    expect(historyTone(h(1.1133, 1.11, -0.2964))).toBe("inline");
    expect(historyTone(h(0.38, 0.38, 0))).toBe("inline");
    expect(historyTone(h(1, 1.004, 0.4))).toBe("inline");
    expect(historyTone(h(0.8076, 0.8, -0.941))).toBe("miss");
    expect(historyTone(h(0.62, 0.66, 6.4516))).toBe("beat");
  });
  it("equal figures with no percentage are in line, never a beat (CHWY Mar 25)", () => {
    expect(historyTone(h(0.09, 0.09, null))).toBe("inline");
    expect(surpriseWords(h(0.09, 0.09, null))).toBe("in line");
    expect(historyTone(h(-0.19, 0.1, null))).toBe("beat");
    expect(historyTone(h(0.04, -0.31, null))).toBe("miss");
  });
  it("unjudged rows aren't counted", () => {
    expect(historyTone(h(1, 2, 100, "differs"))).toBeNull();
    expect(historyTone(h(null, 2, null))).toBeNull();
  });
  it("MRVL's four reports: 1 beat, 2 in line, 1 miss", () => {
    const r = beatRecord([h(1.1133, 1.11, -0.2964), h(0.9422, 0.94, -0.2335), h(0.8076, 0.8, -0.941), h(0.62, 0.66, 6.4516)]);
    expect(r).toEqual({ beats: 1, inLine: 2, misses: 1, total: 4 });
    expect(recordLine(r)).toBe("It has beaten the estimate in 1 of its last 4 reports, and come in line with it in 2.");
    expect(recordShort(r)).toBe("beat 1 of its last 4, 2 in line");
    expect(recordLine({ beats: 3, total: 4, inLine: 0 })).toBe("It has beaten the estimate in 3 of its last 4 reports.");
  });
  it("the unfurl names the in-line reports", () => {
    const d = { next: null, justReported: undefined, beatRate: { beats: 1, total: 4, inLine: 2 }, expectedMove: null, setup: { grade: null }, compass: { grade: null } } as any;
    expect(tickerShareDesc("Marvell", d)).toContain("Beat 1 of its last 4, 2 in line");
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
let nqSurprise: any[] = [];
let surprises: any[] = [];
let calRows: any[] = [];
const REPORTS = ["2026-03-05", "2026-05-27", "2026-08-27", "2026-12-01"];

/** Weekday bars for a year, so the setup grade is built. */
function chart() {
  const ts: number[] = [], c: number[] = [];
  let i = 0;
  for (let x = new Date("2025-12-01T20:00:00Z"); x < new Date("2026-12-05T00:00:00Z"); x.setUTCDate(x.getUTCDate() + 1)) {
    const wd = x.getUTCDay();
    if (wd === 0 || wd === 6) continue;
    ts.push(Math.floor(x.getTime() / 1000));
    c.push(100 + (i++ % 7));
  }
  return { chart: { result: [{ timestamp: ts, indicators: { quote: [{ open: c, high: c.map((v) => v + 1), low: c.map((v) => v - 1), close: c }] } }] } };
}

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-06T15:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response(JSON.stringify(chart()));
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nqSurprise } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: calRows.filter((r) => !sym || r.symbol === sym) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(surprises));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const row = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise: "0" });
const cal = (symbol: string, date: string, hour: string, quarter: number, year: number, epsEstimate: number, epsActual: number | null) =>
  ({ symbol, date, hour, quarter, year, epsEstimate, epsActual, revenueEstimate: null, revenueActual: null });

describe("worker /api/ticker: the record agrees with the history's chips (0151)", () => {
  beforeEach(() => {
    calRows = [cal("MRVL", "2027-03-04", "amc", 4, 2027, 1.2, null)];
    surprises = [
      { period: "2026-10-31", quarter: 3, year: 2027, estimate: 1.1133, actual: 1.11, surprisePercent: -0.2964 },
      { period: "2026-07-31", quarter: 2, year: 2027, estimate: 0.9422, actual: 0.94, surprisePercent: -0.2335 },
      { period: "2026-04-30", quarter: 1, year: 2027, estimate: 0.8076, actual: 0.8, surprisePercent: -0.941 },
      { period: "2026-01-31", quarter: 4, year: 2026, estimate: 0.62, actual: 0.66, surprisePercent: 6.4516 },
    ];
    nqSurprise = [row("Oct 2026", "12/1/2026", 1.11, "1.1133"), row("Jul 2026", "8/27/2026", 0.94, "0.9422"), row("Apr 2026", "5/27/2026", 0.8, "0.8076"), row("Jan 2026", "3/5/2026", 0.66, "0.62")];
  });

  it("1 beat and 3 in line: no track-record score, and the grade says why (never 'no recent results')", async () => {
    surprises = surprises.map((x, i) => (i === 3 ? x : { ...x, actual: x.estimate, surprisePercent: 0 }));
    nqSurprise = [row("Oct 2026", "12/1/2026", 1.1133, "1.1133"), row("Jul 2026", "8/27/2026", 0.9422, "0.9422"), row("Apr 2026", "5/27/2026", 0.8076, "0.8076"), row("Jan 2026", "3/5/2026", 0.66, "0.62")];
    const r = (await (await get("/api/ticker/MRVL")).json()) as any;
    expect(r.beatRate).toEqual({ beats: 1, total: 4, inLine: 3 });
    const track = r.setup.factors.find((f: any) => f.key === "track");
    expect(track.score).toBeNull();
    expect(track.why).toMatch(/came in line/);
  });

  it("0169: one graded report among four (GME): the Read says it in words, never '0 of its last 1'", async () => {
    surprises = surprises.map((x, i) => (i === 0 ? { ...x, actual: x.estimate, surprisePercent: 0 } : { ...x, estimate: null, surprisePercent: null }));
    nqSurprise = [row("Oct 2026", "12/1/2026", 1.1133, "1.1133"), row("Jul 2026", "8/27/2026", 0.94, "N/A"), row("Apr 2026", "5/27/2026", 0.8, "N/A"), row("Jan 2026", "3/5/2026", 0.66, "N/A")];
    const r = (await (await get("/api/ticker/MRVL")).json()) as any;
    expect(r.beatRate).toEqual({ beats: 0, total: 1, inLine: 1, of: 4 });
    expect(r.read).toContain("Only one of its last 4 reports has an estimate we can grade it against, and that one came in line with it.");
    expect(JSON.stringify(r.read)).not.toMatch(/of its last [01]\b/);
    expect(r.setup.factors.find((f: any) => f.key === "track")?.why).toBe("Only one recent report could be graded against the estimate, so there's no beat-or-miss habit to judge.");
  });

  it("MRVL: 1 beat, 2 in line, 1 miss; The Read and the unfurl say so", async () => {
    const r = (await (await get("/api/ticker/MRVL")).json()) as any;
    expect(r.history.map((x: any) => x.date)).toEqual([...REPORTS].reverse());
    expect(r.beatRate).toEqual({ beats: 1, total: 4, inLine: 2 });
    // Every sheet: the record's counts equal the history rows by tone.
    const tones = r.history.map(historyTone);
    expect(tones.filter((t: string) => t === "beat").length).toBe(r.beatRate.beats);
    expect(tones.filter((t: string) => t === "inline").length).toBe(r.beatRate.inLine);
    expect(tones.filter(Boolean).length).toBe(r.beatRate.total);
    expect(r.read).toContain("It has beaten the estimate in 1 of its last 4 reports, and come in line with it in 2.");
    // The setup grade's track record is beats over beats and misses (1 of 2), not 1 of 4.
    const rec = r.setup.factors.flatMap((f: any) => f.inputs ?? []).find((i: any) => i.label === "Beat rate (in line left out)");
    expect(rec?.value).toBe("50%");
    expect(tickerShareDescOf(r)).toContain("Beat 1 of its last 4, 2 in line");
  });
});

const tickerShareDescOf = (r: any) => tickerShareDesc("Marvell", r);

describe("cards and AI facts carry the in-line count (0151)", () => {
  const base = { symbol: "MRVL", name: "Marvell", when: "Thu, Mar 4", session: "amc" as const, move: 6, epsE: 1.2, beats: 1, total: 4 };
  it("the share card labels the in-line reports above '1 of 4'", () => {
    const svg = cardSvg({ ...base, inLine: 2 });
    expect(svg).toContain("BEATS · 2 IN LINE");
    expect(svg).toContain(">1 of 4<");
    expect(cardSvg(base)).toContain("BEAT RECORD");
  });
  it("the story card says it in the label, keeping the value short", () => {
    const svg = storyTickerSvg({ ...base, does: "Chips", grade: "B", inLine: 2 });
    expect(svg).toContain("QUALITY GRADE · BEAT RECORD · 2 IN LINE");
    expect(svg).toContain("B · 1 of 4");
  });
  it("the AI facts name the in-line reports", () => {
    const facts = factsFor("ticker", { symbol: "MRVL", beatRate: { beats: 1, total: 4, inLine: 2 } }).join("\n");
    expect(facts).toContain("Beat the EPS estimate in 1 of the last 4 reports (2 came in line");
  });
});
