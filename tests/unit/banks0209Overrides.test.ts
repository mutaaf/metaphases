import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { applyToEvents, applyToRows, overrideSession, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import { applyFiledHabit, type SettledSessions } from "../../shared/settledSessions";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0209 (critic 2026-12-20): JPMorgan published its Jan 14, 2027 date (results about 6:45 a.m. ET) in May 2025, yet the
// grid and sheet called it "expected … not yet confirmed". The same sweep of the big banks' own notices (read
// 2026-12-21) found six more: C (8 a.m. ET, its Sept 2025 notice), WFC and MS agree with the feed's day; USB agrees too; BNY sat on the feed's Mon Jan 11
// with no time (the company says Fri Jan 15, 6:30 a.m.); and GS's January report had no feed row at all (its next was
// Apr 12). BAC's notice (Mar 2026) was found later by 0256; PNC was added by 0200. Feed rows below are production's on 2026-12-21.

const FILE = overridesFile as unknown as DateOverrides;
const SETTLED = settledFile as unknown as SettledSessions;
// 0242: the universe members this file relies on, pinned here: the weekly refresh changes data/universe.json
// (index changes), and an override keeps its row in or out of it (announced0200Overrides.test.ts, "outside the universe").
const U: Record<string, unknown> = Object.fromEntries(["BNY", "C", "GS", "JPM", "MS", "USB", "WFC"].map((s) => [s, 1]));
const today = "2026-12-21";
type Case = { s: string; date: string; h: "bmo" | ""; filed?: "bmo"; feedD?: string; feedH?: string; title: string };
const CASES: Case[] = [
  { s: "JPM", date: "2027-01-14", h: "bmo", feedD: "2027-01-14", feedH: "bmo", title: "JPM reports Thu, Jan 14 before the open · Metaphases" },
  { s: "C", date: "2027-01-14", h: "bmo", feedD: "2027-01-14", feedH: "bmo", title: "C reports Thu, Jan 14 before the open · Metaphases" },
  { s: "WFC", date: "2027-01-14", h: "", filed: "bmo", feedD: "2027-01-14", feedH: "bmo", title: "" },
  { s: "MS", date: "2027-01-14", h: "bmo", feedD: "2027-01-14", feedH: "bmo", title: "MS reports Thu, Jan 14 before the open · Metaphases" },
  { s: "BNY", date: "2027-01-15", h: "bmo", feedD: "2027-01-11", feedH: "", title: "BNY reports Fri, Jan 15 before the open · Metaphases" },
  { s: "USB", date: "2027-01-15", h: "bmo", feedD: "2027-01-15", feedH: "bmo", title: "USB reports Fri, Jan 15 before the open · Metaphases" },
  { s: "GS", date: "2027-01-19", h: "bmo", title: "GS reports Tue, Jan 19 before the open · Metaphases" },
];
const feed = [
  ...CASES.filter((c) => c.feedD).map((c, i) => ({ symbol: c.s, date: c.feedD!, hour: c.feedH!, quarter: 4, year: 2026, epsEstimate: 2 + i / 10, epsActual: null, revenueEstimate: 1e10 + i, revenueActual: null })),
  { symbol: "GS", date: "2027-04-12", hour: "", quarter: 1, year: 2027, epsEstimate: 19.5, epsActual: null, revenueEstimate: 1.9e10, revenueActual: null },
];

describe("0209 the big banks' own report dates, Jan 14 – 19 2027", () => {
  for (const c of CASES) {
    it(`${c.s}: a company entry for ${c.date} ${c.h || "(no stated session)"} that passes the gate through Jan 20 (0196 re-reads it before then)`, () => {
      expect(FILE[c.s], c.s).toMatchObject({ date: c.date, quarter: 4, year: 2026 });
      expect(overrideSession(FILE[c.s])).toBe(c.h);
      expect(FILE[c.s].source).toMatch(/^https:\/\//);
      // Read 2026-12-21 (JPM, C, WFC, MS re-read 2026-12-29, which holds them through their tail); the others hold to Jan 20, so 0196 re-reads them by then.
      // From the entry's own read on (a re-read stamps a later `checked`, and a date before it reads "in the future").
      const checked = FILE[c.s].checked as string;
      for (const d of [today, checked, "2027-01-14", "2027-01-19", "2027-01-20"].filter((d) => d >= checked)) expect(validateOverrides({ [c.s]: FILE[c.s] }, d), d).toEqual([]);
    });

    it(`${c.s}: the sheet's next report is the company's, with the feed's estimate${c.title ? "; the share title is firm" : ""}`, () => {
      const rows = feed.filter((r) => r.symbol === c.s);
      const out = applyToRows(c.s, rows, FILE, today).filter((r) => r.quarter === 4);
      expect(out).toEqual([expect.objectContaining({ date: c.date, hour: c.h, source: FILE[c.s].source })]);
      if (c.feedD) expect(out[0].epsEstimate).toBe(rows[0].epsEstimate);
      if (!c.title) return;
      const next = { date: c.date, session: c.h, quarter: 4, year: 2026, epsE: out[0].epsEstimate, revE: null, confirmed: out[0].source };
      expect(tickerShareTitle(c.s, c.s, next, undefined)).toBe(c.title);
    });
  }

  it("WFC names no release time for 4Q26: its own results 8-Ks give the usual time, marked as habit", () => {
    for (const c of CASES.filter((x) => x.filed)) {
      const ev = applyToEvents([{ s: c.s, d: c.feedD!, h: c.feedH as "bmo", q: 4, y: 2026, eE: 1, eA: null, rE: 1e9, rA: null, t: 1 }], FILE, "2027-01-11", "2027-01-15", today);
      const out = applyFiledHabit(ev, SETTLED, today, (s) => FILE[s]?.call).filter((e) => e.s === c.s);
      expect(out, c.s).toEqual([expect.objectContaining({ d: c.date, h: c.filed, hs: "h", o: FILE[c.s].source })]);
    }
  });

  it("BNY: the feed's Mon Jan 11 row moves to Fri Jan 15; GS gets a Jan 19 row the feed never had", () => {
    const ev = [
      { s: "BNY", d: "2027-01-11", h: "" as const, q: 4, y: 2026, eE: 2.37, eA: null, rE: 5.8e9, rA: null, t: 1 },
    ];
    const wk = applyToEvents(ev, FILE, "2027-01-11", "2027-01-15", today);
    expect(wk.filter((e) => e.s === "BNY")).toEqual([expect.objectContaining({ d: "2027-01-15", h: "bmo", eE: 2.37, sd: "2027-01-11" })]);
    const gs = applyToEvents([], FILE, "2027-01-18", "2027-01-22", today).filter((e) => e.s === "GS");
    expect(gs).toEqual([expect.objectContaining({ d: "2027-01-19", h: "bmo", q: 4, y: 2026, o: FILE.GS.source })]);
  });

  it("BAC: its Mar 2026 notice (Fri Jan 15, about 6:45 a.m. ET) was found later by 0256 and is its own entry", () => {
    expect(FILE.BAC).toMatchObject({ date: "2027-01-15", hour: "bmo", quarter: 4, year: 2026 });
    expect(FILE.BAC.source).toMatch(/^https:\/\/newsroom\.bankofamerica\.com\//);
  });
});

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

describe("0209 through the worker", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-21T15:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings")) {
        const from = url.searchParams.get("from") ?? "0000", to = url.searchParams.get("to") ?? "9999";
        const sym = url.searchParams.get("symbol");
        const rows = feed.filter((r) => sym ? r.symbol === sym : r.date >= from && r.date <= to);
        return new Response(JSON.stringify({ earningsCalendar: rows }));
      }
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("/api/calendar 2027-01-11..15: JPM, C, WFC, MS on Jan 14 and BNY, USB on Jan 15, each with the company's link; no BNY on Jan 11", async () => {
    const r = await get("/api/calendar?from=2027-01-11&to=2027-01-15");
    for (const c of CASES.filter((x) => x.date <= "2027-01-15")) {
      const rows = r.events.filter((e: any) => e.s === c.s);
      expect(rows, c.s).toHaveLength(1);
      expect(rows[0], c.s).toMatchObject({ d: c.date, h: c.h || c.filed, o: FILE[c.s].source });
    }
    expect(r.events.filter((e: any) => e.d === "2027-01-11" && e.s === "BNY")).toHaveLength(0);
  });

  it("/api/calendar 2027-01-18..22: GS on Tue Jan 19 before the open", async () => {
    const r = await get("/api/calendar?from=2027-01-18&to=2027-01-22");
    expect(r.events.filter((e: any) => e.s === "GS")).toEqual([expect.objectContaining({ d: "2027-01-19", h: "bmo", o: FILE.GS.source })]);
  });

  for (const s of ["JPM", "GS", "BNY"]) {
    it(`/api/ticker/${s}: next is the company's date, confirmed, not projected`, async () => {
      const r = await get(`/api/ticker/${s}`);
      const c = CASES.find((x) => x.s === s)!;
      expect(r.next).toMatchObject({ date: c.date, session: "bmo", confirmed: FILE[s].source });
      expect(r.next.projected).toBeFalsy();
    });
  }
  it("/api/ticker/WFC: the company's date, and the filings' usual time (before the open), never a stated one", async () => {
    const r = await get("/api/ticker/WFC");
    expect(r.next).toMatchObject({ date: "2027-01-14", session: "", confirmed: FILE.WFC.source, usual: "bmo" });
    expect(r.next.projected).toBeFalsy();
  });
});
