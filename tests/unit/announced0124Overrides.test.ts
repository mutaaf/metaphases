import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import { applyToRows, validateOverrides, type DateOverrides } from "../../shared/dateOverrides";
import { tickerShareTitle } from "../../shared/pending";
import worker from "../../worker/index";

// 0124: Lululemon (company newsroom, Nov 24): Q3 fiscal 2026 results "will be released Tuesday, December 8, 2026",
// call "at 4:30 p.m. Eastern time". The release names no session, so `hour` stays out and the 4:30 p.m. call that
// day settles after the close (0108). Finnhub still projects Wed Dec 9 after the close (Q3 2027 by its labels);
// Nasdaq agrees with the company (Dec 8). Sweep of the other Dec 1–14 `x: "differs"` rows (read 2026-11-29):
// GME, ASO, THO: no company notice found.

const FILE = overridesFile as unknown as DateOverrides;
const today = "2026-11-29";
// QQLU is LULU's shape with no company notice: a control proving the cross-check ran and would flag LULU without it.
const feed = [
  { symbol: "QQLU", date: "2026-12-09", hour: "amc", quarter: 3, year: 2027, epsEstimate: 0.5, epsActual: null, revenueEstimate: 1e9, revenueActual: null },
  { symbol: "LULU", date: "2026-12-09", hour: "amc", quarter: 3, year: 2027, epsEstimate: 1.126, epsActual: null, revenueEstimate: 2361410364, revenueActual: null },
];

describe("0124 LULU on the company's date", () => {
  it("the entry passes the gate: Tue Dec 8, call 4:30 p.m. ET, no copied session", () => {
    expect(FILE.LULU).toMatchObject({ date: "2026-12-08", quarter: 3, year: 2027, call: "4:30 p.m. ET" });
    expect(FILE.LULU.hour).toBeUndefined();
    expect(FILE.LULU.source).toMatch(/^https:\/\/corporate\.lululemon\.com\//);
    expect(validateOverrides({ LULU: FILE.LULU }, today)).toEqual([]);
  });

  it("Finnhub's Wed Dec 9 row becomes Tue Dec 8 after the close; the share title is firm", () => {
    const out = applyToRows("LULU", [feed[1]], FILE, today);
    expect(out).toEqual([expect.objectContaining({ date: "2026-12-08", hour: "amc", epsEstimate: 1.126 })]);
    const next = { date: out[0].date, session: out[0].hour, quarter: 3, year: 2027, epsE: 1.126, revE: null, confirmed: out[0].source };
    expect(tickerShareTitle("LULU", "LULU", next, undefined)).toBe("LULU reports Tue, Dec 8 after the close · Metaphases");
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

const store = () => (globalThis as any).caches.default.store as Map<string, string>;
const unlock = () => { for (const k of [...store().keys()]) if (k.includes("nq%3Ax%3Alock")) store().delete(k); };
// What the browser does (askFill, 0114 bounce 3): read, run the window's fill when asked, read again (as in gotu0105).
const warm = async (path: string) => {
  let r: any;
  for (let i = 0; i < 6; i++) {
    unlock();
    r = await get(path);
    if (r?.fill) { const q = new URL(`https://x${path}`).searchParams; await get(`/api/xcheck/fill?from=${q.get("from")}&to=${q.get("to")}`); }
  }
  return r;
};

describe("0124 through the worker, with Nasdaq listing Dec 8", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T15:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      // Nasdaq lists both on Tue Dec 8 after hours, as it did on 2026-11-29.
      if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") {
        const rows = url.searchParams.get("date") === "2026-12-08"
          ? [{ symbol: "LULU", time: "time-after-hours", marketCap: "$20,000,000,000" }, { symbol: "QQLU", time: "time-after-hours", marketCap: "$20,000,000,000" }]
          : [{ symbol: "FILLER", time: "time-not-supplied", marketCap: "$5,000,000,000" }];
        return new Response(JSON.stringify({ data: { asOf: "", headers: {}, rows: rows.map((r) => ({ name: r.symbol, epsForecast: "", ...r })) } }));
      }
      if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [] } } }));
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

  for (const range of [["2026-12-07", "2026-12-11"], ["2026-12-08", "2026-12-08"], ["2026-11-30", "2026-12-14"]]) {
    it(`/api/calendar ${range[0]}..${range[1]}: LULU on Dec 8 after the close with the company's link, never Dec 9`, async () => {
      const r = await warm(`/api/calendar?from=${range[0]}&to=${range[1]}`);
      // The control proves Nasdaq's Dec 8 listing was read: with no notice it is flagged (or moved to Nasdaq's day).
      const ctl = r.events.find((e: any) => e.s === "QQLU");
      if (range[0] <= "2026-12-09" && range[1] >= "2026-12-09" || ctl) expect(ctl?.x, "control is cross-checked").toBe("differs");
      const rows = r.events.filter((e: any) => e.s === "LULU");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ d: "2026-12-08", h: "amc", o: FILE.LULU?.source });
      expect(rows[0].x).toBeUndefined();
    });
  }

  it("/api/calendar Dec 9 alone has no LULU", async () => {
    const r = await warm("/api/calendar?from=2026-12-09&to=2026-12-09");
    expect(r.events.filter((e: any) => e.s === "LULU")).toEqual([]);
  });

  it("/api/ticker/LULU: next is Dec 8 after the close, confirmed, with its call", async () => {
    await warm("/api/calendar?from=2026-12-07&to=2026-12-11");
    const r = await get("/api/ticker/LULU");
    expect(r.next).toMatchObject({ date: "2026-12-08", session: "amc", confirmed: FILE.LULU?.source, call: "4:30 p.m. ET" });
    expect(r.next.projected).toBeUndefined();
    expect(r.next.nasdaq).toBeUndefined();
  });

  it("/t/LULU unfurls Tue, Dec 8 after the close, never unconfirmed or Dec 9", async () => {
    await warm("/api/calendar?from=2026-12-07&to=2026-12-11");
    // A tiny HTMLRewriter (Workers-only) that records what the share page sets, as in announced0115Overrides.test.ts.
    vi.stubGlobal("HTMLRewriter", class {
      hs: [string, any][] = [];
      on(sel: string, h: any) { this.hs.push([sel, h]); return this; }
      transform(res: Response) {
        const out: Record<string, string> = {};
        for (const [sel, h] of this.hs) h.element?.({ setInnerContent: (v: string) => { out[sel] = v; }, setAttribute: (_a: string, v: string) => { out[sel] = v; }, getAttribute: (a: string) => (sel.includes("og:title") && a === "property" ? "og:title" : null), append: (v: string) => { out[sel] = v; } });
        return new Response(JSON.stringify(out), { status: res.status, headers: res.headers });
      }
    });
    const r = await worker.fetch(new Request("https://mutaafaziz.com/metaphases/t/LULU"), env, ctx);
    await Promise.all(pending); pending = [];
    const out = (await r.json()) as Record<string, string>;
    expect(out['meta[property="og:title"], meta[name="twitter:title"]']).toMatch(/^LULU reports Tue, Dec 8 after the close/);
    expect(JSON.stringify(out)).not.toMatch(/unconfirmed|Dec 9/i);
  });
});
