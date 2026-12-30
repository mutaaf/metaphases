import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { readFileSync } from "node:fs";
import estFile from "../../data/est-snapshots.json" with { type: "json" };
import { sheetEstimateKnown, sheetEstimateOf, type DateOverrides } from "../../shared/dateOverrides";
import { committedBar, fillFromSeeds, harvestSnapshots, withBundledSnap, SEED_MAX_AGE_DAYS, seededEstimate, seedNote, validateEstSnapshots, type EstSnapshotsFile } from "../../shared/estSnapshots";
import { SHEET_DEGRADED_TTL, sheetTtl } from "../../shared/sheetCache";
import worker from "../../worker/index";

// 0243 (critic 2026-12-29 19:00): Goldman Sachs dated its Q4 2026 results for Tue Jan 19, 2027 before the open, but its
// sheet read EPS EST "—" and REVENUE EST "—": Finnhub has no Q4 row at all (its next GS row is April's), and Nasdaq's day
// calendar, the 0191 fallback, has answered 520 from Cloudflare since Dec 25. GS was the only one of 186 rows in Jan 16–31
// with no estimate. A dated consensus committed in `data/est-snapshots.json` (`at`, read by hand on 2026-12-30 from
// Finviz's quote page: "EPS next Q 15.37") is now the bar, always labelled with the day it was read, never as live.

const FILE = overridesFile as unknown as DateOverrides;
// tests/unit/setup.ts mocks the file empty for the worker (filled per test here); the real one is read from disk.
const EST = estFile as unknown as EstSnapshotsFile;
const REAL: EstSnapshotsFile = JSON.parse(readFileSync(new URL("../../data/est-snapshots.json", import.meta.url), "utf8"));
const TODAY = "2026-12-30";

// Finnhub's only GS row is April's Q1 (the feed skips Q4 2026); a universe row on Jan 19 keeps the feed's estimate.
const feed = [
  { symbol: "GS", date: "2027-04-12", hour: "bmo", quarter: 1, year: 2027, epsEstimate: 16.1, epsActual: null, revenueEstimate: 16e9, revenueActual: null },
  { symbol: "DHI", date: "2027-01-18", hour: "", quarter: 1, year: 2027, epsEstimate: 2.1, epsActual: null, revenueEstimate: 6.5e9, revenueActual: null },
];

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") } } as any;
let pending: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {} } as any;
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(pending); pending = [];
  return r.json() as Promise<any>;
};
let nasdaqDay: (date: string) => Response;

beforeEach(() => {
  pending = [];
  EST.days["2027-01-19"] = { GS: REAL.days["2027-01-19"].GS };
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T18:00:00Z`));
  (globalThis as any).caches = { default: new MemCache() };
  nasdaqDay = () => new Response("error code: 520", { status: 520 });
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") return nasdaqDay(url.searchParams.get("date") ?? "");
    if (url.hostname === "api.nasdaq.com") return new Response("error code: 520", { status: 520 });
    if (url.pathname.endsWith("/calendar/earnings")) {
      const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999";
      const sym = url.searchParams.get("symbol");
      return new Response(JSON.stringify({ earningsCalendar: feed.filter((r) => (sym ? r.symbol === sym : true) && r.date >= from && r.date <= to) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Goldman Sachs Group Inc", currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => {
  vi.useRealTimers(); vi.unstubAllGlobals();
  delete EST.days["2027-01-19"];
});

describe("the committed GS seed (0243)", () => {
  it("Goldman's notice dates Q4 2026 on Jan 19 before the open, and the file seeds its consensus with the day and place it was read", () => {
    expect(FILE.GS).toMatchObject({ date: "2027-01-19", hour: "bmo", quarter: 4, year: 2026 });
    expect(REAL.days["2027-01-19"].GS).toEqual({ eE: 15.37, rE: null, at: "2026-12-30", src: "https://finviz.com/quote.ashx?t=GS" });
    expect(validateEstSnapshots(REAL)).toEqual([]);
  });
  it("validation: `at` is a day on or before the report, `src` says where", () => {
    const bad = (v: object) => validateEstSnapshots({ days: { "2027-01-19": { GS: { eE: 15.37, rE: null, ...v } as any } } });
    expect(bad({ at: "2027-01-20" })[0]).toMatch(/at must be/);
    expect(bad({ at: "Dec 30" })[0]).toMatch(/at must be/);
    expect(bad({ at: "2026-12-30", src: " " })[0]).toMatch(/src must/);
    expect(bad({ at: "2026-12-30", src: "https://example.com" })).toEqual([]);
  });
});

describe("seededEstimate / fillFromSeeds (0243)", () => {
  const file: EstSnapshotsFile = { days: { "2027-01-19": { GS: { eE: 15.37, rE: null, at: "2026-12-30" }, MS: { eE: 2.4, rE: 1.8e10 } } } };
  it("only a dated entry for the report's own day, read on or before it, today or earlier, and not too old", () => {
    expect(seededEstimate(file, "GS", "2027-01-19", TODAY)).toEqual({ eE: 15.37, rE: null, at: "2026-12-30" });
    expect(seededEstimate(file, "MS", "2027-01-19", TODAY)).toBeUndefined(); // undated: a feed bar, not a seed
    expect(seededEstimate(file, "GS", "2027-01-20", TODAY)).toBeUndefined();
    expect(seededEstimate(file, "GS", "2027-01-19", "2026-12-29")).toBeUndefined(); // read "tomorrow"
    const old: EstSnapshotsFile = { days: { "2027-03-01": { GS: { eE: 15, rE: null, at: "2027-01-10" } } } };
    expect(SEED_MAX_AGE_DAYS).toBe(45);
    expect(seededEstimate(old, "GS", "2027-03-01", "2027-02-20")).toBeUndefined(); // 50 days before the report
  });
  const row = { s: "GS", d: "2027-01-19", h: "bmo" as const, q: 4, y: 2026, eE: null, eA: null, rE: null, rA: null, t: 1 as const, o: "https://example.com/gs" };
  it("a bare company-dated row takes the seed, marked with its day; anything else is left alone", () => {
    expect(fillFromSeeds([row], file, TODAY)[0]).toMatchObject({ eE: 15.37, rE: null, ez: "2026-12-30" });
    expect(fillFromSeeds([{ ...row, o: undefined }], file, TODAY)[0].eE).toBeNull(); // not company-dated
    expect(fillFromSeeds([{ ...row, eE: 15.1 }], file, TODAY)[0]).toMatchObject({ eE: 15.1 });
    expect(fillFromSeeds([{ ...row, eE: 15.1 }], file, TODAY)[0].ez).toBeUndefined();
    expect(fillFromSeeds([{ ...row, rE: 1.5e10 }], file, TODAY)[0].eE).toBeNull();
    expect(fillFromSeeds([{ ...row, eA: 16 }], file, TODAY)[0].eE).toBeNull(); // figures in: the post-print bar is another step
    expect(fillFromSeeds([row], file, TODAY, () => "CAD")[0].eE).toBeNull(); // a dollar seed never fills another currency
  });
  it("snap:est never files a seeded row as the feed's estimate, and a newer pre-print read over a seed stays dated", () => {
    const f: EstSnapshotsFile = { days: { "2027-01-19": { GS: { eE: 15.37, rE: null, at: "2026-12-30" } } } };
    expect(harvestSnapshots(f, [{ ...row, eE: 15.37, ez: "2026-12-30" }], "2027-01-02")).toEqual([]);
    expect(harvestSnapshots(f, [{ ...row, eE: 15.2 }], "2027-01-08")).toEqual(["2027-01-19 GS"]);
    expect(f.days["2027-01-19"].GS).toEqual({ eE: 15.2, rE: null, at: "2027-01-08" });
  });
  it("a seeded sheet is no reading for the 0128 document, and never wipes a remembered Nasdaq one", () => {
    const next = { date: "2027-01-19", quarter: 4, year: 2026, epsE: 15.37, revE: null, currency: "USD", confirmed: "https://example.com/gs", estFrom: "seed" };
    expect(sheetEstimateOf(next)).toBeNull();
    expect(sheetEstimateKnown(next)).toBe(false);
  });
  it("review: a hand-read seed (`src`) is never an unlabelled post-print bar; a dated feed read still is", () => {
    const f: EstSnapshotsFile = { days: { "2027-01-19": { GS: { eE: 15.37, rE: null, at: "2026-12-30", src: "https://example.com" }, MS: { eE: 2.4, rE: 1.8e10, at: "2027-01-08" } } } };
    expect(withBundledSnap({}, f, "2027-01-19")).toEqual({ MS: { eE: 2.4, rE: 1.8e10, at: "2027-01-08" } });
    expect(committedBar(f, "GS", "2027-01-19")).toBeUndefined();
    expect(committedBar(f, "MS", "2027-01-19")).toMatchObject({ eE: 2.4 });
  });
  it("the note names the day and never calls the figure live", () => {
    expect(seedNote("2026-12-30", true)).toMatch(/^Consensus as of Dec 30, a figure we recorded then, not a live read/);
    expect(seedNote("2026-12-30", true)).toContain("isn't answering");
    expect(seedNote("2026-12-30", false)).toContain("doesn't list it yet");
  });
});

describe("Goldman's Jan 19 report through the worker with Nasdaq down (0243)", () => {
  it("/api/ticker/GS: next carries the seeded 15.37, labelled with Dec 30, and still says Nasdaq didn't answer", async () => {
    const r = await get("/api/ticker/GS");
    expect(r.next).toMatchObject({ date: "2027-01-19", session: "bmo", quarter: 4, year: 2026, epsE: 15.37, revE: null, estFrom: "seed", estAsOf: "2026-12-30", estMissing: "unreached" });
    const read = r.read.join(" ");
    expect(read).toContain("A consensus we recorded on Dec 30 had $15.37 a share for the next report. It isn't a live read");
    expect(read).not.toMatch(/Wall Street expects \$15\.37/);
    expect(sheetTtl(r)).toBe(SHEET_DEGRADED_TTL); // Nasdaq is asked again soon
  });

  it("/api/calendar: GS's Jan 19 row carries the same estimate as its sheet, marked as the seed; DHI keeps the feed's", async () => {
    const sheet = await get("/api/ticker/GS");
    const cal = await get("/api/calendar?from=2027-01-18&to=2027-01-24");
    const gs = cal.events.find((e: any) => e.s === "GS");
    expect(gs).toMatchObject({ d: "2027-01-19", h: "bmo", eE: sheet.next.epsE, rE: null, ez: "2026-12-30" });
    expect(gs.eE).toBe(15.37);
    const dhi = cal.events.find((e: any) => e.s === "DHI");
    expect(dhi).toMatchObject({ eE: 2.1 });
    expect(dhi.ez).toBeUndefined();
  });

  it("with no seed either: the estimate stays unknown and the sheet still says the source couldn't be reached", async () => {
    delete EST.days["2027-01-19"].GS;
    const r = await get("/api/ticker/GS");
    expect(r.next).toMatchObject({ date: "2027-01-19", epsE: null, revE: null, estMissing: "unreached" });
    expect(r.next.estFrom).toBeUndefined();
    const cal = await get("/api/calendar?from=2027-01-18&to=2027-01-24");
    expect(cal.events.find((e: any) => e.s === "GS")).toMatchObject({ eE: null });
  });

  it("a live Nasdaq consensus wins over the seed", async () => {
    nasdaqDay = (d) => new Response(JSON.stringify(d === "2027-01-19"
      ? { data: { rows: [{ symbol: "GS", epsForecast: "$15.41", time: "time-pre-market", noOfEsts: "9", marketCap: "$180,000,000,000", fiscalQuarterEnding: "Dec/2026" }] } }
      : { data: { rows: [] } }));
    const r = await get("/api/ticker/GS");
    expect(r.next).toMatchObject({ epsE: 15.41, estFrom: "nasdaq" });
    expect(r.next.estAsOf).toBeUndefined();
  });

  it("review: on report morning, no figures yet, the sheet keeps the labelled seed", async () => {
    vi.setSystemTime(new Date("2027-01-19T14:00:00Z"));
    const r = await get("/api/ticker/GS");
    expect(r.next).toMatchObject({ date: "2027-01-19", epsE: 15.37, estFrom: "seed", estAsOf: "2026-12-30" });
  });
});
