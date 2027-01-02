import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import settledDaysFile from "../../data/settled-days.json" with { type: "json" };
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { settledReportDays } from "../../shared/pastDates";
import { activeOverrides, EXPIRE_DAYS, type DateOverrides } from "../../shared/dateOverrides";
import { tradingDaysSince } from "../../shared/pending";
import { nyDate } from "../../shared/depth";
import { HOLIDAYS } from "../../shared/market";
import { cmp } from "../../shared/clock";
import type { SettledSessions } from "../../shared/settledSessions";
import type { SettledDaysFile } from "../../shared/settledDays";

vi.mock("../../worker/og", () => ({ loadFonts: async () => [], renderPng: async () => new Uint8Array([137, 80, 78, 71]) }));

// 0246 bounce 2: a burst of cold ticker sheets took the worker down with Cloudflare 1102. Measured in workerd itself
// (scripts/sheet-cpu.mjs), in the state production was in (Nasdaq 520 for ~6 days, so no window day cached anywhere):
// every cold sheet rebuilt the Nasdaq cross-check window and re-parsed the shared KV window document, once or twice
// per sheet, 2.5–5 ms of CPU on top of a cold sheet's ~7 ms, past the free plan's 10 ms. The window and the document
// are now kept per isolate for a minute / 30 s, and the per-call scans of the committed files are memoized or indexed.

class MemCache {
  store = new Map<string, string>();
  async match(r: Request) { const v = this.store.get(r.url); return v === undefined ? undefined : new Response(v); }
  async put(r: Request, res: Response) { this.store.set(r.url, await res.text()); }
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const WINDOW_DAYS = ["2026-12-31", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-11", "2027-01-12", "2027-01-13"];
/** The shared window as production held it on 2026-12-30: every day fetched before Nasdaq went down, so none usable. */
const staleShare = () => JSON.stringify({ days: Object.fromEntries(WINDOW_DAYS.map((d) => [d, { h: { QQZZ: "bmo", QQYY: "amc" }, c: { QQZZ: 12000 }, at: Date.now() - 30 * 3600_000 }])) });

function harness() {
  const reads: string[] = [];
  const cache = new MemCache();
  const counting = { match: async (r: Request) => { reads.push(decodeURIComponent(r.url).slice("https://cache.metaphases.internal/".length)); return cache.match(r); }, put: (r: Request, s: Response) => cache.put(r, s) };
  (globalThis as any).caches = { default: counting };
  const kvReads: string[] = [];
  const share = staleShare();
  const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: { get: async (k: string) => { kvReads.push(k); return k === "nqw:v1" ? share : null; }, put: async () => {} } } as any;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com") return new Response("bad gateway", { status: 520 });
    if (url.hostname.endsWith("finance.yahoo.com")) {
      const ts = Array.from({ length: 300 }, (_, i) => 1767364200 + i * 86400);
      const c = ts.map((_, i) => 100 + Math.sin(i) * 5);
      return new Response(JSON.stringify({ chart: { result: [{ meta: {}, timestamp: ts, indicators: { quote: [{ open: c, high: c, low: c, close: c, volume: c }] } }] } }));
    }
    const path = url.pathname.replace("/api/v1/", "");
    const sym = url.searchParams.get("symbol");
    // A feed-dated next report inside the window (no company date): the sheet cross-checks it against Nasdaq's window
    // and reads that one day on demand.
    if (path === "calendar/earnings") return new Response(JSON.stringify({ earningsCalendar: sym ? [{ symbol: sym, date: "2027-01-07", hour: "amc", quarter: 4, year: 2026, epsEstimate: 1.1, epsActual: null, revenueEstimate: 1e9, revenueActual: null }] : [] }));
    if (path === "stock/earnings") return new Response(JSON.stringify([{ period: "2026-09-30", quarter: 3, year: 2026, estimate: 1.01, actual: 1.05, surprisePercent: 3.96 }]));
    if (path === "stock/profile2") return new Response(JSON.stringify({ name: "Zeta Tensor Corp", country: "US", currency: "USD", marketCapitalization: 44000, finnhubIndustry: "Technology" }));
    if (path === "quote") return new Response(JSON.stringify({ c: 190.1, d: 1.2, dp: 0.64, pc: 188.9, t: 1798650000 }));
    if (path === "stock/metric") return new Response(JSON.stringify({ metric: { roeTTM: 20 }, series: { quarterly: {} } }));
    return new Response("[]");
  }));
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {} } as any;
  const sheet = async (sym: string) => {
    const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases/api/ticker/${sym}`), env, ctx);
    const body = (await r.json()) as any;
    await Promise.all(pending.splice(0));
    expect(r.status).toBe(200);
    return body;
  };
  /** Reads of the window's sources: this colo's copy of the KV document, the window's days and their stale copies. */
  const windowReads = () => reads.filter((k) => k.startsWith("nqw:local:v1") || k.startsWith("nq:x:v1:") || k.startsWith("nq:x:stale:v1:"));
  return { sheet, reads, windowReads, kvReads, cache, counting };
}

describe("a burst of cold sheets with Nasdaq down rebuilds the window once a minute, not per sheet (0246)", () => {
  it("five cold sheets in a minute read the window's sources once; a minute later they're read again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T15:00:00Z"));
    const h = harness();
    const first = await h.sheet("QQTA");
    const once = h.windowReads().length;
    expect(once).toBeGreaterThan(0);
    // The sheet still says what it said before: the date, and that Nasdaq couldn't be checked.
    expect(first.next?.date).toBe("2027-01-07");
    for (const s of ["QQTB", "QQTC", "QQTD", "QQTE"]) await h.sheet(s);
    // Before 0246 bounce 2 every cold sheet repeated all of them: 5 × the first sheet's reads.
    // Only the next report's own day is looked up per sheet, in this colo's cache (one read, nothing to parse while it
    // misses). The KV document's copy and the other window days aren't read again.
    expect(h.windowReads().slice(once)).toEqual(Array(4).fill("nq:x:v1:2027-01-07"));
    vi.setSystemTime(new Date("2026-12-31T15:01:01Z"));
    await h.sheet("QQTF");
    expect(h.windowReads().length).toBeGreaterThan(once);
  });

  it("the KV document is fetched at most once for the burst", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T16:00:00Z"));
    const h = harness();
    for (const s of ["QQUA", "QQUB", "QQUC", "QQUD", "QQUE", "QQUF"]) await h.sheet(s);
    expect(h.kvReads.filter((k) => k === "nqw:v1").length).toBeLessThanOrEqual(1);
    expect(h.reads.filter((k) => k.startsWith("nqw:local:v1")).length).toBeLessThanOrEqual(2);
  });

  it("a different cache (another test, another colo copy) never sees the remembered window", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T17:00:00Z"));
    const a = harness();
    await a.sheet("QQVA");
    const b = harness();
    await b.sheet("QQVB");
    expect(b.windowReads().length).toBe(a.windowReads().length);
  });
});

// ── The per-call scans are memoized or indexed, with answers unchanged ───────────────────────────────────────────────
const SETTLED = settledFile as unknown as SettledSessions;
const DAYS = settledDaysFile as unknown as SettledDaysFile;
const OVERRIDES = overridesFile as unknown as DateOverrides;
const dayNumRef = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000;

/** settledReportDays as it was: every settled day's rows scanned on every call. */
function settledReportDaysRef(sym: string, src: { settled: SettledSessions; days: SettledDaysFile | null; extra?: string[] }, today: string): string[] {
  const out: string[] = [];
  const add = (d: unknown) => { if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && d < today && !out.some((x) => Math.abs(dayNumRef(x) - dayNumRef(d)) <= 3)) out.push(d); };
  for (const e of src.settled[sym] ?? []) add(e.date);
  for (const [day, rows] of Object.entries(src.days?.days ?? {})) if (rows?.some((r) => r.s === sym && (r.eA != null || r.rA != null))) add(day);
  for (const d of src.extra ?? []) add(d);
  return out.sort((a, b) => cmp(b, a));
}

describe("memoized scans answer exactly as before (0246)", () => {
  it("settledReportDays from the per-symbol index equals the full scan, for every symbol in both files", () => {
    const syms = new Set([...Object.keys(SETTLED), ...Object.values(DAYS.days).flatMap((rows) => (rows ?? []).map((r) => r.s))]);
    const bad: string[] = [];
    for (const today of ["2026-11-15", "2026-12-31", "2027-02-01"]) {
      for (const s of syms) {
        const src = { settled: SETTLED, days: DAYS, filed: null, extra: ["2026-10-02"] };
        const got = settledReportDays(s, src, today), want = settledReportDaysRef(s, src, today);
        if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${s} ${today}: ${got} ≠ ${want}`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(syms.size).toBeGreaterThan(100);
    expect(settledReportDays("AAPL", { settled: SETTLED, days: null, filed: null }, "2026-12-31")).toEqual(settledReportDaysRef("AAPL", { settled: SETTLED, days: null }, "2026-12-31"));
  });

  it("activeOverrides is computed once per day, frozen, and equal to the filter", () => {
    for (const today of ["2026-11-01", "2026-12-31", "2027-01-20", "2026-12-31"]) {
      const a = activeOverrides(OVERRIDES, today);
      expect(activeOverrides(OVERRIDES, today)).toBe(a);
      expect(Object.isFrozen(a)).toBe(true);
      // As before: `_readme` (no date) never counts. The committed file's entries, each kept while within EXPIRE_DAYS of its date.
      const want = Object.fromEntries(Object.entries(OVERRIDES).filter(([, o]) => typeof o?.date === "string" && dayNumRef(today) - dayNumRef(o.date) <= EXPIRE_DAYS));
      expect(a).toEqual(want);
    }
    // Another overrides object (a test's) gets its own answer.
    const mine: DateOverrides = { QQAA: { ...OVERRIDES.ARM, date: "2026-12-30" } };
    expect(Object.keys(activeOverrides(mine, "2026-12-31"))).toEqual(["QQAA"]);
  });

  it("tradingDaysSince's memo equals the walk; a custom holiday list is never memoized", () => {
    const hol = new Set(HOLIDAYS.map((x) => x.date));
    const walk = (day: string, today: string, set: ReadonlySet<string>) => {
      let n = 0;
      for (let t = Date.parse(day + "T12:00:00Z") + 86_400_000; t <= Date.parse(today + "T12:00:00Z"); t += 86_400_000) {
        const d = new Date(t), iso = d.toISOString().slice(0, 10), wd = d.getUTCDay();
        if (wd !== 0 && wd !== 6 && !set.has(iso)) n++;
      }
      return n;
    };
    for (const [day, today] of [["2025-12-01", "2026-12-31"], ["2026-12-24", "2026-12-31"], ["2026-12-31", "2026-12-31"], ["2027-01-05", "2026-12-31"], ["2026-11-25", "2026-12-01"]]) {
      expect(tradingDaysSince(day, today)).toBe(walk(day, today, hol));
      expect(tradingDaysSince(day, today)).toBe(walk(day, today, hol));
    }
    expect(tradingDaysSince("2026-12-24", "2026-12-31", new Set(["2026-12-28"]))).toBe(walk("2026-12-24", "2026-12-31", new Set(["2026-12-28"])));
    expect(tradingDaysSince("2026-12-24", "2026-12-31", new Set())).toBe(walk("2026-12-24", "2026-12-31", new Set()));
  });

  it("nyDate's memo prints what toISOString prints", () => {
    for (let t = 1735000000; t < 1800000000; t += 86400 * 3 + 977) {
      expect(nyDate(t)).toBe(new Date(t * 1000).toISOString().slice(0, 10));
      expect(nyDate(t)).toBe(new Date(t * 1000).toISOString().slice(0, 10));
    }
  });
});
