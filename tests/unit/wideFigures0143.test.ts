import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import universe from "../../data/universe.json" with { type: "json" };

// 0143 (split from 0141): live 2026-12-05, at the same colo, `/api/calendar?from=2026-12-03&to=2026-12-03` gave PVH
// 2.87 and COO 1.08 (Nasdaq's pair for their company-dated Dec 3 reports), while the week and month reads gave both
// `eA: null, fu: 1` on every read, 36 hours after the 8-Ks. The day read had cached Nasdaq's Dec 3 copy; the wide reads
// spent the invocation's 50 subrequests on their week reads before the past-figures step could read that cache, so a
// refused cache read looked like a miss. Same budgeted harness as coldFigures0129 (the 51st call is refused).

class MemCache {
  store = new Map<string, { body: string; exp: number }>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined || v.exp <= Date.now() ? undefined : new Response(v.body); }
  async put(req: Request, res: Response) {
    const age = Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") ?? "")?.[1] ?? 86400);
    this.store.set(req.url, { body: await res.text(), exp: Date.now() + age * 1000 });
  }
}
class MemKv { store = new Map<string, string>(); async get(k: string) { return this.store.get(k) ?? null; } async put(k: string, v: string) { this.store.set(k, v); } }

const DAY = "2026-12-03";
// symbol → [Nasdaq consensus, Nasdaq actual]
const TWO: Record<string, [number, number]> = { PVH: [2.6, 2.87], COO: [1.07, 1.08] };
const fh = (symbol: string, date: string, hour = "", eA: number | null = null) => ({ symbol, date, hour, quarter: 3, year: 2027, epsEstimate: 1.4, epsActual: eA, revenueEstimate: 3e9, revenueActual: eA == null ? null : 3.1e9 });
const TRACKED = Object.keys(universe).filter((s) => !(s in TWO)).slice(0, 160);
const BUSY = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"];
const FEED = [
  ...Object.keys(TWO).map((s) => fh(s, DAY)),
  ...TRACKED.map((s, i) => fh(s, BUSY[i % BUSY.length], i % 2 ? "bmo" : "amc", BUSY[i % BUSY.length] < "2026-12-05" ? 1.5 : null)),
];
const nqRow = (s: string) => ({ symbol: s, name: s, time: "time-pre-market", marketCap: "$9,000,000,000", eps: `$${TWO[s][1].toFixed(2)}`, epsForecast: `$${TWO[s][0].toFixed(2)}`, surprise: (((TWO[s][1] - TWO[s][0]) / TWO[s][0]) * 100).toFixed(2) });

let kv: MemKv; let env: any; let colo = "ORD";
let colos: Record<string, MemCache> = {};
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const BUDGET = 50; let used = 0; let peak = 0;
const spend = () => { used++; peak = Math.max(peak, used); if (used > BUDGET) throw new Error("Too many subrequests."); };

beforeEach(() => {
  waits = []; used = 0; peak = 0; colos = {};
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T15:00:00Z"));
  kv = new MemKv();
  const raw = async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/calendar/earnings") {
      const d = url.searchParams.get("date");
      const rows = d === DAY ? Object.keys(TWO).map(nqRow) : [{ symbol: "FILLER", name: "F", time: "time-not-supplied", marketCap: "$5,000,000,000", eps: "$1.00", epsForecast: "$1.00", surprise: "0" }];
      return new Response(JSON.stringify({ data: { asOf: "", headers: {}, rows } }));
    }
    if (url.hostname === "api.nasdaq.com") {
      const s = url.pathname.split("/")[3];
      const rows = TWO[s] ? [{ fiscalQtrEnd: "Oct 2026", dateReported: "12/03/2026", eps: TWO[s][1], consensusForecast: TWO[s][0], percentageSurprise: 1 }] : [];
      return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows } } }));
    }
    if (url.pathname.endsWith("/calendar/earnings")) {
      const sym = url.searchParams.get("symbol");
      if (sym) return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => r.symbol === sym) }));
      const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!;
      return new Response(JSON.stringify({ earningsCalendar: FEED.filter((r) => r.date >= from && r.date <= to) }));
    }
    if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
    return new Response(JSON.stringify({}), { status: 200 });
  };
  vi.stubGlobal("fetch", async (u: any) => { spend(); return raw(String(u)); });
  (globalThis as any).caches = { get default() { const c = (colos[colo] ??= new MemCache()); return { match: async (r: Request) => { spend(); return c.match(r); }, put: async (r: Request, s: Response) => { spend(); return c.put(r, s); } }; } };
  env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: { get: async (k: string) => { spend(); return kv.get(k); }, put: async (k: string, v: string) => { spend(); return kv.put(k, v); } } };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const run = async (c: string, path: string) => {
  colo = c; used = 0; peak = 0;
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.allSettled(waits); waits = [];
  return r.json() as Promise<any>;
};
const pick = (r: any, s: string) => r.events.filter((e: any) => e.s === s && e.d === DAY);

// The client asks in 7-day chunks (`CAL_CHUNK_DAYS`), so the first two are what the week and month views send; the
// wider ones are curl readers and the ticket's live check.
const WIDE = [["2026-11-30", "2026-12-06"], ["2026-12-01", "2026-12-07"], ["2026-12-01", "2026-12-31"], ["2026-11-29", "2026-12-12"], ["2026-12-02", "2026-12-20"]];

describe("0143: a past day's figures the one-day read has read the same on every range shape", () => {
  for (const [from, to] of WIDE) {
    it(`after the day read, ${from}..${to} (budget spent) gives PVH and COO the day read's actual, never "didn't load"`, async () => {
      const day = await run("ORD", `/api/calendar?from=${DAY}&to=${DAY}`);
      for (const [s, [, eA]] of Object.entries(TWO)) {
        const [e] = pick(day, s);
        expect(e?.eA, `${s} day read`).toBeCloseTo(eA, 2);
      }
      const r = await run("ORD", `/api/calendar?from=${from}&to=${to}`);
      expect(peak, "the case: the wide read really runs out of subrequests").toBeGreaterThan(BUDGET);
      for (const [s, [, eA]] of Object.entries(TWO)) {
        const rows = pick(r, s);
        expect(rows, s).toHaveLength(1);
        expect(rows[0].fu, `${s} marked "didn't load" though the day's copy is cached here`).toBeUndefined();
        expect(rows[0].eA, s).toBeCloseTo(eA, 2);
        expect(rows[0].eA, `${s} same as the day read`).toBe(pick(day, s)[0].eA);
      }
      // Every company-dated Dec 3 row the day read filled reads the same here: the rule, not just the two names. (Other
      // Dec 3 rows this synthetic Nasdaq never lists may still say "didn't load"; that warning is honest, so not asserted.)
      for (const e of day.events.filter((x: any) => x.d === DAY && x.o && x.eA != null)) {
        const w = r.events.find((x: any) => x.s === e.s && x.d === DAY);
        expect(w, e.s).toBeDefined();
        expect([w.eA, w.fu], e.s).toEqual([e.eA, undefined]);
      }
    });
  }

  it("a colo that never read the day still marks the rows (or fills them), never shows them bare (0129 holds)", async () => {
    const r = await run("SEA", "/api/calendar?from=2026-12-01&to=2026-12-31");
    for (const [s, [, eA]] of Object.entries(TWO)) {
      const [e] = pick(r, s);
      if (e.eA != null) { expect(e.eA, s).toBeCloseTo(eA, 2); continue; }
      expect(e.fu, `${s} bare with no mark`).toBe(1);
    }
  });
});
