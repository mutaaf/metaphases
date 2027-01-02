import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import universe from "../../data/universe.json";
import { cmp, etClock, etClockLabel, fmtDay, fmtInt, nyDay, nyNow, nyOffsetMin, type DayFormat } from "../../shared/clock";

vi.mock("../../worker/og", () => ({ loadFonts: async () => [], renderPng: async () => new Uint8Array([137, 80, 78, 71]) }));

// 0246: a burst of cold sheets took the worker down with Cloudflare 1102 (health included). The first Intl call in an
// isolate loads ICU, 12–16 ms of CPU, over the free plan's 10 ms per request, and every route made one (todayNY). The
// arithmetic replacements must equal Intl exactly, and the request paths must never touch Intl again.

const NY = "America/New_York";
const PARTS = new Intl.DateTimeFormat("en-US", { timeZone: NY, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const LABEL = new Intl.DateTimeFormat("en-US", { timeZone: NY, hour: "numeric", minute: "2-digit" });
const intlParts = (ms: number) => {
  const p = PARTS.formatToParts(new Date(ms));
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return { day: `${g("year")}-${g("month")}-${g("day")}`, min: Number(g("hour")) * 60 + Number(g("minute")) };
};

describe("New York time without Intl (0246)", () => {
  it("matches Intl every 97 minutes from 2025 through 2030, and a second either side of each DST switch", () => {
    const instants: number[] = [];
    for (let ms = Date.UTC(2025, 0, 1); ms < Date.UTC(2031, 0, 1); ms += 97 * 60_000 + 13_000) instants.push(ms);
    for (const [y, m, d, h] of [[2025, 2, 9, 7], [2025, 10, 2, 6], [2026, 2, 8, 7], [2026, 10, 1, 6], [2027, 2, 14, 7], [2027, 10, 7, 6], [2028, 2, 12, 7], [2028, 10, 5, 6]]) {
      const t = Date.UTC(y, m, d, h);
      instants.push(t - 1000, t, t + 1000);
    }
    const bad: string[] = [];
    for (const ms of instants) {
      const want = intlParts(ms);
      const got = etClock(new Date(ms).toISOString());
      if (got.day !== want.day || got.min !== want.min || nyDay(ms) !== want.day) bad.push(`${new Date(ms).toISOString()} ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
      const label = LABEL.format(new Date(ms));
      if (etClockLabel(ms) !== label) bad.push(`${new Date(ms).toISOString()} ${etClockLabel(ms)} ≠ ${label}`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(nyOffsetMin(Date.UTC(2026, 6, 1))).toBe(-240);
    expect(nyOffsetMin(Date.UTC(2026, 11, 31))).toBe(-300);
  }, 30_000);

  it("nyNow reads what the old todayNY read (local fields are New York's wall clock)", () => {
    for (let ms = Date.UTC(2026, 0, 1, 3, 7, 9); ms < Date.UTC(2027, 0, 1); ms += 5 * 3_600_000 + 61_000) {
      expect(nyNow(ms).getTime()).toBe(new Date(new Date(ms).toLocaleString("en-US", { timeZone: NY })).getTime());
    }
  });

  it("prints days exactly as en-US with timeZone UTC, for every shape the app uses", () => {
    const shapes: [DayFormat, Intl.DateTimeFormatOptions][] = [
      [{ weekday: "long" }, { weekday: "long" }],
      [{ month: "short", day: true }, { month: "short", day: "numeric" }],
      [{ month: "short", day: true, year: true }, { month: "short", day: "numeric", year: "numeric" }],
      [{ weekday: "short", month: "short", day: true }, { weekday: "short", month: "short", day: "numeric" }],
      [{ weekday: "long", month: "short", day: true }, { weekday: "long", month: "short", day: "numeric" }],
      [{ weekday: "long", month: "long", day: true }, { weekday: "long", month: "long", day: "numeric" }],
      [{ weekday: "long", month: "long", day: true, year: true }, { weekday: "long", month: "long", day: "numeric", year: "numeric" }],
    ];
    const bad: string[] = [];
    for (let ms = Date.UTC(2025, 0, 1); ms < Date.UTC(2029, 0, 1); ms += 86_400_000) {
      const day = new Date(ms).toISOString().slice(0, 10);
      for (const [f, o] of shapes) {
        const want = new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
        if (fmtDay(day, f) !== want) bad.push(`${day} ${JSON.stringify(f)}: ${fmtDay(day, f)} ≠ ${want}`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("prints integers as en-US does", () => {
    for (const n of [0, 7, 999, 1000, 12345, 1_000_000, 123_456_789, -1000, -42]) expect(fmtInt(n)).toBe(n.toLocaleString("en-US"));
  });

  it("orders tickers and ISO days as localeCompare did", () => {
    const syms = Object.keys(universe);
    expect([...syms].sort(cmp)).toEqual([...syms].sort((a, b) => a.localeCompare(b)));
    const days = ["2027-01-05", "2026-12-31", "2027-01-15", "2026-02-01", "2027-01-05"];
    expect([...days].sort(cmp)).toEqual([...days].sort((a, b) => a.localeCompare(b)));
  });
});

// ── The request paths never load ICU ──────────────────────────────────────────────────────────────────────────────
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const SYM = "ZZTK";
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function stubUpstreams(nasdaqDown: boolean) {
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname.endsWith("finance.yahoo.com")) {
      const ts = Array.from({ length: 300 }, (_, i) => 1767364200 + i * 86400);
      const c = ts.map((_, i) => 100 + Math.sin(i) * 5);
      return new Response(JSON.stringify({ chart: { result: [{ meta: {}, timestamp: ts, indicators: { quote: [{ open: c, high: c, low: c, close: c, volume: c }] } }] } }));
    }
    if (url.hostname === "api.nasdaq.com") {
      if (nasdaqDown) return new Response("bad gateway", { status: 520 });
      if (url.pathname.includes("/calendar/")) return new Response(JSON.stringify({ data: { rows: null } }));
      return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [{ fiscalQtrEnd: "Sep 2026", dateReported: "10/28/2026", eps: 1.05, consensusForecast: "1.01", percentageSurprise: "3.96" }] } } }));
    }
    if (url.hostname === "api.stlouisfed.org") return new Response(JSON.stringify({ release_dates: [] }));
    const path = url.pathname.replace("/api/v1/", "");
    const sym = url.searchParams.get("symbol");
    if (path === "calendar/earnings") return new Response(JSON.stringify({ earningsCalendar: sym ? [{ symbol: sym, date: "2027-01-28", hour: "amc", quarter: 4, year: 2026, epsEstimate: 1.1, epsActual: null, revenueEstimate: 1e9, revenueActual: null }] : [{ symbol: "AAPL", date: "2027-01-28", hour: "amc", quarter: 1, year: 2027, epsEstimate: 2.5, epsActual: null, revenueEstimate: 1e11, revenueActual: null }] }));
    if (path === "stock/earnings") return new Response(JSON.stringify([{ period: "2026-09-30", quarter: 3, year: 2026, estimate: 1.01, actual: 1.05, surprisePercent: 3.96 }]));
    if (path === "stock/profile2") return new Response(JSON.stringify({ name: "Zeta Tensor Corp", country: "US", currency: "USD", marketCapitalization: 44000, finnhubIndustry: "Technology" }));
    if (path === "quote") return new Response(JSON.stringify({ c: 190.1, d: 1.2, dp: 0.64, pc: 188.9, t: 1798650000 }));
    if (path === "stock/recommendation") return new Response(JSON.stringify([{ buy: 20, hold: 5, sell: 1, strongBuy: 10, strongSell: 0, period: "2026-12-01" }]));
    if (path === "stock/metric") return new Response(JSON.stringify({ metric: { roeTTM: 20 }, series: { quarterly: {} } }));
    return new Response("{}", { status: 404 });
  }));
}

/** Count every way into ICU while `fn` runs. */
async function intlCalls(fn: () => Promise<void>): Promise<string[]> {
  const seen: string[] = [];
  const wrap = (obj: any, key: string, label: string) => {
    const orig = obj[key];
    vi.spyOn(obj, key).mockImplementation(function (this: unknown, ...args: unknown[]) { seen.push(label); return orig.apply(this, args); } as any);
  };
  wrap(Date.prototype, "toLocaleString", "Date#toLocaleString");
  wrap(Date.prototype, "toLocaleDateString", "Date#toLocaleDateString");
  wrap(Date.prototype, "toLocaleTimeString", "Date#toLocaleTimeString");
  wrap(Number.prototype, "toLocaleString", "Number#toLocaleString");
  wrap(String.prototype, "localeCompare", "String#localeCompare");
  wrap(Intl, "DateTimeFormat", "Intl.DateTimeFormat");
  wrap(Intl, "NumberFormat", "Intl.NumberFormat");
  wrap(Intl, "Collator", "Intl.Collator");
  try { await fn(); } finally { vi.restoreAllMocks(); }
  return [...new Set(seen)];
}

describe("request paths make no Intl call (0246)", () => {
  for (const nasdaqDown of [false, true]) {
    it(`a cold sheet, its share page and /api/health${nasdaqDown ? " with Nasdaq down" : ""}`, async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-30T19:00:00Z"));
      (globalThis as any).caches = { default: new MemCache() };
      stubUpstreams(nasdaqDown);
      vi.stubGlobal("HTMLRewriter", class { on() { return this; } transform(r: Response) { return r; } });
      const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("<html><head><title>Metaphases</title></head></html>", { headers: { "Content-Type": "text/html" } }) } } as any;
      const pending: Promise<unknown>[] = [];
      const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {} } as any;
      const statuses: number[] = [];
      const calls = await intlCalls(async () => {
        for (const p of ["/api/health", `/api/ticker/${SYM}`, "/api/ticker/AAPL", `/t/${SYM}`]) {
          const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${p}`), env, ctx);
          await r.text();
          statuses.push(r.status);
        }
        await Promise.all(pending);
      });
      expect(statuses.slice(1)).toEqual([200, 200, 200]);
      expect(calls).toEqual([]);
    });
  }
});
