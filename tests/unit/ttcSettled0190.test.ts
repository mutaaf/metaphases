import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import figuresFile from "../../data/settled-figures.json" with { type: "json" };
import { applySettledFigures, validateFigures } from "../../shared/settledFigures";
import { justResult, reportedLine } from "../../shared/reported";

// 0190: Toro reported Q4 FY2026 on Dec 16 before the open (8-K item 2.02, 0000737758-26-000064, accepted 13:07 UTC). Its
// ex. 99.1 prints adjusted diluted EPS $1.03 (GAAP $1.01) and net sales $1,163.5M. A day and a half later the calendar's
// company-dated row was still bare (`eA`/`rA` null, `fu`), because its figures come from Nasdaq (0129) and Nasdaq had
// nothing for TTC, and the sheet's "Just reported" card said "Figures not in yet". The report is settled from the release,
// and a bare result two trading days after the print no longer says the figures aren't out.

const FIGS = figuresFile as unknown as Record<string, any[]>;

describe("data/settled-figures.json: TTC (0190)", () => {
  it("settles Dec 16 at the release's adjusted $1.03 and $1,163.5M net sales, against the pre-print snapshot bar", () => {
    expect(FIGS.TTC).toEqual([expect.objectContaining({ date: "2026-12-16", quarter: 4, year: 2026, eps: 1.03, est: 0.9831, rev: 1163500000, filing: "0000737758-26-000064", currency: "USD", basis: "adjusted" })]);
    expect(FIGS.TTC[0].source).toMatch(/000073775826000064\/ttc12162026exhibit991\.htm$/);
    expect(validateFigures({ TTC: FIGS.TTC }, "2026-12-18")).toEqual([]);
  });

  it("the bare company-dated calendar row takes the release's figures and loses its 'didn't load' mark", () => {
    const [row] = applySettledFigures([{ s: "TTC", d: "2026-12-16", h: "bmo", q: 4, y: 2026, eE: 0.9848, eA: null, rE: 1120178546, rA: null, o: "https://example.com/n", fu: 1 } as any], { TTC: FIGS.TTC } as any, "2026-12-18");
    expect(row).toMatchObject({ eA: 1.03, eE: 0.9831, rA: 1163500000 });
    expect((row as any).fu).toBeUndefined();
  });
});

describe("0190: a result still bare two trading days after the print isn't 'not in yet'", () => {
  const bare = { epsA: null, epsE: 0.98 };
  it("on the report day and the next it still says the figures aren't in yet", () => {
    expect(justResult(bare).text).toBe("Figures not in yet");
    expect(justResult(bare, false).text).toBe("Figures not in yet");
  });
  it("later, it says we couldn't find them and that the company's release has them", () => {
    const r = justResult(bare, true);
    expect(r.text).not.toMatch(/not in yet/i);
    expect(r.text).toBe("Figures not found");
    expect(r.why).toMatch(/couldn't find/);
    expect(r.why).toMatch(/company's release/);
  });
  it("The Read says the same, never 'isn't in our data yet'", () => {
    const row = { date: "2026-12-16", session: "bmo", quarter: 4, epsE: 0.98, epsA: null };
    const fmt = (v: number) => `$${v.toFixed(2)}`;
    expect(reportedLine("Toro", row, "2026-12-16", fmt)).toMatch(/isn't in our data yet/);
    const late = reportedLine("Toro", row, "2026-12-18", fmt);
    expect(late).not.toMatch(/yet/);
    expect(late).toMatch(/couldn't find/);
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
// The feed's older quarters (production /api/ticker/TTC on Dec 18); Q4 2026 isn't in /stock/earnings yet.
const fh = (period: string, quarter: number, year: number, actual: number, estimate: number) => ({ period, quarter, year, actual, estimate, surprisePercent: Math.round(((actual - estimate) / Math.abs(estimate)) * 1e6) / 1e4, symbol: "TTC" });
const FH: any[] = [fh("2026-07-31", 3, 2026, 1.33, 1.3215), fh("2026-04-30", 2, 2026, 1.6, 1.5158), fh("2026-01-31", 1, 2026, 0.74, 0.6545), fh("2025-10-31", 4, 2025, 0.91, 0.8787)];
let saved: any[] | undefined;

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-18T16:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  saved = FIGS.TTC;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    // Nasdaq answers, with nothing for TTC (the ticket's case: the source answered empty, not a refused read).
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [] } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: [] } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
      const row = { symbol: "TTC", date: "2026-12-16", hour: "bmo", quarter: 4, year: 2026, epsEstimate: 0.9848, epsActual: null, revenueEstimate: 1120178546, revenueActual: null };
      if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [{ ...row, date: "2027-03-05", quarter: 1, year: 2027, epsEstimate: 0.81, revenueEstimate: 1000000000 }] }));
      if (from <= "2026-12-16" && "2026-12-16" <= to) return new Response(JSON.stringify({ earningsCalendar: [row] }));
      return new Response(JSON.stringify({ earningsCalendar: [] }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response(JSON.stringify(FH));
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Toro Company", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); if (saved) FIGS.TTC = saved; else delete FIGS.TTC; });

const json = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r.json() as Promise<any>;
};

describe("0190 through the worker: Nasdaq answers empty for TTC two trading days after its report", () => {
  it("without the entry, the Dec 16 row stays bare (the bug)", async () => {
    delete FIGS.TTC;
    const r = await json("/api/calendar?from=2026-12-16&to=2026-12-16");
    const e = (r.events as any[]).find((x) => x.s === "TTC");
    expect(e).toMatchObject({ eA: null, rA: null });
  });

  it("with Dec 16 settled, the day and the week read $1.03 and $1,163.5M with no 'didn't load' warning", async () => {
    for (const q of ["from=2026-12-16&to=2026-12-16", "from=2026-12-13&to=2026-12-19"]) {
      for (let i = 0; i < 2; i++) {
        const r = await json(`/api/calendar?${q}`);
        const e = (r.events as any[]).find((x) => x.s === "TTC" && x.d === "2026-12-16");
        expect(e).toMatchObject({ eA: 1.03, eE: 0.9831, rA: 1163500000 });
        expect(e.fu).toBeUndefined();
        expect((r.warnings as string[]).join(" ")).not.toMatch(/2026-12-16 didn't load/);
      }
    }
  });

  it("the sheet's just-reported card reads $1.03, a beat on $0.98, never 'Figures not in yet'", async () => {
    const r = await json("/api/ticker/TTC");
    expect(r.justReported).toMatchObject({ date: "2026-12-16", epsA: 1.03, epsE: 0.9831 });
    expect(justResult(r.justReported).text).toMatch(/^Beat by \d+%$/);
    expect(JSON.stringify(r)).not.toMatch(/Figures not in yet|isn't in our data yet/);
  });
});
