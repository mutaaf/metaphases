import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";

// 0128 bounce 1 (critic 2026-11-30 19:00): #241 filled UiPath's bare Dec 3 row only at a colo where someone had
// already opened PATH's sheet, because the remembered estimate (`sheet:est:v1`) lived in each colo's own cache. HEL
// filled after a HEL sheet read; ARN and SEA stayed "—". The document is now shared through KV (the 0083/0111
// pattern): a sheet built on any colo fills the row on every colo, with no Finnhub call from the calendar.

const q3 = { symbol: "PATH", date: "2026-11-12", hour: "amc", quarter: 3, year: 2027, epsEstimate: 0.1954, epsActual: null, revenueEstimate: 451950780, revenueActual: null };
const q4 = { symbol: "PATH", date: "2027-03-09", hour: "amc", quarter: 4, year: 2027, epsEstimate: 0.27, epsActual: null, revenueEstimate: 520000000, revenueActual: null };

/** A colo's cache that honours max-age (the shared document's one-minute copy must expire, as it does live). */
class MemCache {
  store = new Map<string, { v: string; until: number }>();
  async match(req: Request) { const e = this.store.get(req.url); return e && e.until > Date.now() ? new Response(e.v) : undefined; }
  async put(req: Request, res: Response) {
    const age = Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") ?? "")?.[1] ?? 86400);
    this.store.set(req.url, { v: await res.text(), until: Date.now() + age * 1000 });
  }
}
class MemKv {
  store = new Map<string, string>();
  puts: string[] = [];
  async get(k: string) { return this.store.get(k) ?? null; }
  async put(k: string, v: string) { this.puts.push(k); this.store.set(k, v); }
}
let kv: MemKv;
let env: any;
let pending: Promise<unknown>[] = [];
let symbolCalls: string[] = [];
let pathRows: unknown[] = [q3, q4];
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {} } as any;
const colos: Record<string, MemCache> = {};
const on = (colo: string) => { (globalThis as any).caches = { default: (colos[colo] ??= new MemCache()) }; };
const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(pending); pending = [];
  expect(r.status).toBe(200);
  return r.json() as Promise<any>;
};
const RANGES = [["2026-12-03", "2026-12-03"], ["2026-11-30", "2026-12-04"], ["2026-11-30", "2026-12-06"], ["2026-11-30", "2026-12-11"]];
const pathRow = async (from: string, to: string) => (await get(`/api/calendar?from=${from}&to=${to}`)).events.find((e: any) => e.s === "PATH");

describe("0128 bounce 1: one remembered estimate every colo reads", () => {
  beforeEach(() => {
    pending = []; symbolCalls = []; pathRows = [q3, q4];
    for (const k of Object.keys(colos)) delete colos[k];
    kv = new MemKv();
    env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("") }, SUPPORT: kv };
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.pathname.endsWith("/calendar/earnings")) {
        const s = url.searchParams.get("symbol");
        if (s) symbolCalls.push(s);
        return new Response(JSON.stringify({ earningsCalendar: s === "PATH" ? pathRows : [] }));
      }
      if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("a sheet built at HEL fills PATH's Dec 3 row at ARN, SEA, GRU and ATL on every range, with no PATH call from the calendar", async () => {
    on("HEL");
    const sheet = await get("/api/ticker/PATH");
    expect(sheet.next).toMatchObject({ date: "2026-12-03", quarter: 3, year: 2027, epsE: 0.1954, revE: 451950780 });
    const callsAfterSheet = symbolCalls.length;
    for (const colo of ["ARN", "SEA", "GRU", "ATL"]) {
      on(colo);
      for (const [from, to] of RANGES) {
        expect(await pathRow(from, to), `${colo} ${from}..${to}`).toMatchObject({ d: "2026-12-03", h: "amc", eE: sheet.next.epsE, rE: sheet.next.revE, eA: null, rA: null });
      }
    }
    expect(symbolCalls.slice(callsAfterSheet)).not.toContain("PATH");
  });

  it("a later sheet with a new estimate, or none for that day, reaches every colo too", async () => {
    on("HEL");
    await get("/api/ticker/PATH");
    on("ARN");
    expect((await pathRow("2026-12-03", "2026-12-03")).eE).toBe(0.1954);
    // Five minutes on, the estimate moves and SEA builds the sheet.
    vi.setSystemTime(new Date("2026-11-30T15:10:00Z"));
    pathRows = [{ ...q3, epsEstimate: 0.21 }, q4];
    on("SEA");
    expect((await get("/api/ticker/PATH")).next.epsE).toBe(0.21);
    vi.setSystemTime(new Date("2026-11-30T15:12:00Z")); // past ARN's one-minute copy of the shared document
    on("ARN");
    expect((await pathRow("2026-11-30", "2026-12-04")).eE).toBe(0.21);
    // Then the estimate goes away: every colo shows "—", as the sheet does.
    vi.setSystemTime(new Date("2026-11-30T15:20:00Z"));
    pathRows = [{ ...q3, epsEstimate: null, revenueEstimate: null }, q4];
    on("GRU");
    expect((await get("/api/ticker/PATH")).next.epsE).toBeNull();
    vi.setSystemTime(new Date("2026-11-30T15:22:00Z"));
    on("ARN");
    expect(await pathRow("2026-11-30", "2026-12-11")).toMatchObject({ eE: null, rE: null });
  });

  it("writes KV only when the answer changes", async () => {
    for (const colo of ["HEL", "ARN", "SEA"]) {
      on(colo);
      vi.setSystemTime(new Date(Date.now() + 6 * 60_000)); // past the 5-minute sheet cache: a full build each time
      await get("/api/ticker/PATH");
    }
    expect(kv.puts.filter((k) => k.startsWith("sest:"))).toHaveLength(1);
  });

  it("with no sheet anywhere the row stays '—', and the calendar still makes no PATH call", async () => {
    on("ARN");
    for (const [from, to] of RANGES) expect(await pathRow(from, to), `${from}..${to}`).toMatchObject({ eE: null, rE: null });
    expect(symbolCalls).not.toContain("PATH");
  });
});
