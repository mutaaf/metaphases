// 0197: /api/health said nasdaq ok (AAPL, cached) while 11 of 13 uncached sheets warned "Past report dates unavailable".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { nasdaqProbeSymbol, noteSheetRead, readFailure, sheetReadsSource, type SheetRead } from "../../shared/nasdaqHealth";

describe("nasdaqProbeSymbol", () => {
  it("rotates with the bucket, never AAPL, never a share-class ticker", () => {
    const syms = ["AAPL", "MSFT", "BRK.B", "KO", "AMZN"];
    const seen = new Set([0, 1, 2, 3, 4, 5].map((b) => nasdaqProbeSymbol(syms, b)));
    expect([...seen].sort()).toEqual(["AMZN", "KO", "MSFT"]);
    expect(nasdaqProbeSymbol(syms, 0)).not.toBe(nasdaqProbeSymbol(syms, 1));
    expect(nasdaqProbeSymbol(["AAPL"], 7)).toBe("MSFT");
  });
});

describe("sheetReadsSource", () => {
  const now = Date.parse("2026-12-24T07:20:00Z");
  const reads = (oks: boolean[], ago = 60_000): SheetRead[] => oks.map((ok) => ({ at: now - ago, ok, ...(ok ? {} : { error: "api.nasdaq.com 403" }) }));
  it("says nothing without a recent read", () => {
    expect(sheetReadsSource([], now)).toBeNull();
    expect(sheetReadsSource(reads([false, false, false], 31 * 60_000), now)).toBeNull();
  });
  it("11 of 13 failing (critic 2026-12-24) is down, with the failure kind", () => {
    const list: SheetRead[] = [];
    for (const r of reads([true, false, false, false, false, true, false, false, false, false, false, false, false])) noteSheetRead(list, r);
    const s = sheetReadsSource(list, now);
    expect(s).toMatchObject({ name: "nasdaq_sheets", ok: false, reads: 10, failed: 9 });
    expect(s?.error).toMatch(/api\.nasdaq\.com 403/);
  });
  it("one or two misses, or a minority, stay ok", () => {
    expect(sheetReadsSource(reads([false, false, true]), now)?.ok).toBe(true);
    expect(sheetReadsSource(reads([false, false, false, true, true, true, true]), now)?.ok).toBe(true);
    expect(sheetReadsSource(reads([false, false, false, true, true, true]), now)?.ok).toBe(false);
  });
  it("review: one company failing again and again counts once", () => {
    const list: SheetRead[] = [];
    for (let i = 0; i < 6; i++) noteSheetRead(list, { at: now - 1000, ok: false, sym: "XYZ", error: "api.nasdaq.com 404" });
    expect(sheetReadsSource(list, now)).toMatchObject({ ok: true, reads: 1, failed: 1 });
    noteSheetRead(list, { at: now - 500, ok: true, sym: "XYZ" });
    expect(sheetReadsSource(list, now)).toMatchObject({ ok: true, failed: 0 });
    for (const sym of ["A", "B", "C"]) noteSheetRead(list, { at: now - 100, ok: false, sym, error: "timeout" });
    expect(sheetReadsSource(list, now)).toMatchObject({ ok: false, reads: 4, failed: 3 });
  });
  it("names the kind of failure", () => {
    expect(readFailure(new Error("api.nasdaq.com 503"))).toBe("api.nasdaq.com 503");
    expect(readFailure(new SyntaxError("Unexpected token"))).toBe("unreadable answer");
    expect(readFailure(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }))).toBe("timeout");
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
let nasdaqUp = true;
let surpriseReads: string[] = [];

describe("0197 through the worker: /api/health", () => {
  beforeEach(() => {
    waits = []; surpriseReads = []; nasdaqUp = true;
    vi.useFakeTimers({ toFake: ["Date"] });
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) {
        const sym = url.pathname.split("/")[3];
        surpriseReads.push(sym);
        // The outage the critic saw: AAPL answers (it's in the fetch cache), every other company 503s.
        if (!nasdaqUp && sym !== "AAPL") return new Response("", { status: 503 });
        return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: [] } } }));
      }
      if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: [] } }));
      if (url.pathname.endsWith("/stock/profile2")) return new Response(JSON.stringify({ name: "Apple Inc", currency: "USD" }));
      if (url.pathname.endsWith("/quote")) return new Response(JSON.stringify({ c: 250, pc: 249, t: 1766500000 }));
      return new Response("{}");
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const health = async () => {
    const r = await worker.fetch(new Request("https://mutaafaziz.com/metaphases/api/health"), env, ctx);
    await Promise.all(waits); waits = [];
    return { status: r.status, body: (await r.json()) as any };
  };
  const nq = (b: any) => (b.sources as any[]).find((x) => x.name === "nasdaq");

  it("Nasdaq down for every company but AAPL: nasdaq ok:false with a short error, and a 503", async () => {
    vi.setSystemTime(new Date("2026-12-24T07:05:00Z"));
    nasdaqUp = false;
    const { status, body } = await health();
    expect(nq(body)).toMatchObject({ ok: false, error: expect.stringMatching(/^Error: [A-Z]+: api\.nasdaq\.com 503$/) });
    expect(nq(body).error.length).toBeLessThan(48);
    expect(body.ok).toBe(false);
    expect(status).toBe(503);
  });

  it("Nasdaq healthy: ok, and one rotating read per five minutes however often health is asked", async () => {
    vi.setSystemTime(new Date("2026-12-24T08:00:30Z"));
    const a = await health();
    expect(nq(a.body)).toMatchObject({ ok: true });
    vi.setSystemTime(new Date("2026-12-24T08:03:00Z"));
    await health();
    const probes = surpriseReads.filter((s) => s !== "AAPL");
    expect(probes).toHaveLength(1);
    vi.setSystemTime(new Date("2026-12-24T08:05:30Z"));
    await health();
    const next = surpriseReads.filter((s) => s !== "AAPL");
    expect(next).toHaveLength(2);
    expect(next[1]).not.toBe(next[0]);
  });

  it("uncached sheets failing turn nasdaq_sheets ok:false even when the probe's company answers", async () => {
    vi.setSystemTime(new Date("2026-12-24T09:00:00Z"));
    nasdaqUp = false;
    for (const s of ["RPM", "MSM", "JEF", "CMC"]) {
      const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases/api/ticker/${s}`), env, ctx);
      await Promise.all(waits); waits = [];
      expect(((await r.json()) as any).warnings?.join(" ")).toMatch(/unavailable/);
    }
    nasdaqUp = true; // the probe's own company answers again
    const { status, body } = await health();
    expect(nq(body)?.ok).toBe(true);
    expect((body.sources as any[]).find((x) => x.name === "nasdaq_sheets")).toMatchObject({ ok: false, failed: 4, error: expect.stringMatching(/api\.nasdaq\.com 503/) });
    expect(status).toBe(503);
  });
});
