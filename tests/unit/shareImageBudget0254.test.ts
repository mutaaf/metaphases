// 0254: a share image (`/og/t`, `/og/d`, `/og/story`) answers an image, never JSON or a 5xx, even when the
// invocation's 50 subrequests are spent. Live (critic 2027-01-01/02): a cold `/og/t/PEP.png` spent them on the sheet
// read, the render's font reads and the `env.ASSETS.fetch` fallback were refused, and the outer handler answered 502
// JSON "Too many subrequests". This harness refuses the 51st Cache/KV/fetch/ASSETS call of each request, as Workers
// Free does. Made-up symbol (LESSONS 2026-11-06).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import { siteCardPng } from "../../worker/ogFallback";

const BUDGET = 50;
let used = 0;
let limit = BUDGET;
const order: string[] = [];
const spend = (what: string) => { used++; order.push(what); if (used > limit) throw new Error("Too many subrequests by single Worker invocation."); };

// resvg/wasm doesn't load in Node. This stand-in costs what og.ts's loadFonts costs on a fresh isolate (the CSS fetch
// and five TTF cache reads) through the same counted globals, and refuses to render without its fonts.
let lastSvg = "";
let renders = 0;
vi.mock("../../worker/og", () => ({
  loadFonts: async () => {
    await fetch("https://fonts.googleapis.com/css2?family=x");
    await Promise.all([1, 2, 3, 4, 5].map((i) => caches.default.match(new Request(`https://fonts.gstatic.com/f${i}.ttf`))));
    return [new Uint8Array([1])];
  },
  renderPng: async (svg: string, _ctx: unknown, _w?: number, fonts?: Uint8Array[]) => {
    if (!fonts) throw new Error("render without fonts reads them now, past the budget");
    renders++; lastSvg = svg;
    return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  },
}));

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { spend(`cache ${req.url.slice(0, 60)}`); const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { spend("put"); this.store.set(req.url, await res.text()); }
}
class MemKv {
  store = new Map<string, string>();
  async get(k: string) { spend(`kv ${k}`); return this.store.get(k) ?? null; }
  async put(k: string, v: string) { spend("kv put"); this.store.set(k, v); }
}

const SYM = "ZZOG";
const next = { symbol: SYM, date: "2026-11-18", hour: "amc", quarter: 3, year: 2027, epsEstimate: 1.25, epsActual: null, revenueEstimate: 5.4e10, revenueActual: null };
const nasdaqRows = [
  { fiscalQtrEnd: "Jul 2026", dateReported: "8/26/2026", eps: 1.05, consensusForecast: "1.01", percentageSurprise: "3.96" },
  { fiscalQtrEnd: "Apr 2026", dateReported: "5/27/2026", eps: 0.96, consensusForecast: "0.93", percentageSurprise: "3.2" },
];
let nasdaqDown = false;
let cache: MemCache;
let pending: Promise<unknown>[] = [];
const env = {
  FINNHUB_API_KEY: "k", FRED_API_KEY: "k",
  ASSETS: { fetch: async () => { spend("assets"); return new Response("assets-og", { headers: { "Content-Type": "image/png" } }); } },
  SUPPORT: new MemKv(),
} as any;
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} } as any;

beforeEach(() => {
  used = 0; limit = BUDGET; order.length = 0; pending = []; nasdaqDown = false; renders = 0; lastSvg = "";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-10T14:00:00Z"));
  cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  env.SUPPORT = new MemKv();
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    spend(`fetch ${String(u).slice(0, 60)}`);
    const url = new URL(u);
    if (url.hostname === "fonts.googleapis.com") return new Response("@font-face{}");
    if (url.hostname.endsWith("finance.yahoo.com")) return new Response("Not Found", { status: 404 });
    if (url.hostname === "api.nasdaq.com") {
      if (nasdaqDown) return new Response("error code: 520", { status: 520 });
      if (url.pathname.includes("/calendar/")) return new Response(JSON.stringify({ data: { rows: url.searchParams.get("date") === next.date ? [{ symbol: SYM, time: "time-after-hours", marketCap: "$50,000,000,000" }] : null } }));
      return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: nasdaqRows } } }));
    }
    if (url.hostname === "api.stlouisfed.org") return new Response(JSON.stringify({ release_dates: [] }));
    const path = url.pathname.replace("/api/v1/", "");
    if (path === "calendar/earnings") return new Response(JSON.stringify({ earningsCalendar: url.searchParams.get("symbol") === SYM ? [next] : [] }));
    if (path === "stock/earnings") return new Response(JSON.stringify([{ period: "2026-07-31", quarter: 2, year: 2027, estimate: 1.01, actual: 1.05, surprisePercent: 3.96 }]));
    if (path === "stock/profile2") return new Response(JSON.stringify({ name: "Zeta Og Corp", country: "US", currency: "USD", marketCapitalization: 4400000 }));
    if (path === "quote") return new Response(JSON.stringify({ c: 190.1, d: 1.2, dp: 0.64, pc: 188.9, t: 1794319200 }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** One invocation: its waitUntil work counts against the same budget. */
const call = async (path: string) => {
  used = 0; order.length = 0;
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  const bytes = new Uint8Array(await r.arrayBuffer());
  await Promise.all(pending); pending = [];
  return { status: r.status, type: r.headers.get("Content-Type"), cc: r.headers.get("Cache-Control") ?? "", bytes };
};
const isPng = (b: Uint8Array) => [137, 80, 78, 71].every((v, i) => b[i] === v);
const SITE = siteCardPng();
const isSiteCard = (b: Uint8Array) => b.length === SITE.length && b.every((v, i) => v === SITE[i]);

describe("the embedded site card", () => {
  it("is a 1200×630 PNG", () => {
    expect(isPng(SITE)).toBe(true);
    const dv = new DataView(SITE.buffer, SITE.byteOffset);
    expect([dv.getUint32(16), dv.getUint32(20)]).toEqual([1200, 630]);
  });
});

describe("a cold /og/t/ card", () => {
  for (const down of [false, true]) {
    it(`draws the real card, fonts read before the sheet (Nasdaq ${down ? "failing" : "up"})`, async () => {
      nasdaqDown = down;
      const r = await call(`/og/t/${SYM}.png`);
      expect(r.status).toBe(200);
      expect(r.type).toBe("image/png");
      expect(renders).toBe(1);
      expect(lastSvg).toContain(SYM);
      const fontsAt = order.findIndex((w) => w.includes("fonts.googleapis"));
      const sheetAt = order.findIndex((w) => w.includes("finnhub") || w.includes("nasdaq"));
      expect(fontsAt).toBeGreaterThanOrEqual(0);
      expect(fontsAt).toBeLessThan(sheetAt);
      expect(fontsAt).toBeLessThan(10);
      expect(isSiteCard(r.bytes)).toBe(false);
      // A sheet built inside the image route may have lost reads that leave no warning: kept 30 s, never 6 h (review).
      expect(Number(/max-age=(\d+)/.exec(r.cc)?.[1])).toBeLessThanOrEqual(30);
    }, 20000);
  }

  it("once the page or /api/ticker has built the sheet, the card is kept 6 hours", async () => {
    limit = 1000;
    await call(`/api/ticker/${SYM}`);
    limit = BUDGET;
    const r = await call(`/og/t/${SYM}.png`);
    expect(isSiteCard(r.bytes)).toBe(false);
    expect(r.cc).toBe("public, max-age=21600");
    expect(lastSvg).toContain("Reports Wed, Nov 18, after the close");
    expect(used).toBeLessThan(15);
  }, 20000);

  it("with the budget all but spent: the site card as an image, with no further subrequest, never JSON or a 5xx", async () => {
    for (const l of [0, 3, 9, 20]) {
      limit = l;
      const r = await call(`/og/t/${SYM}.png`);
      expect(r.status).toBe(200);
      expect(r.type).toBe("image/png");
      expect(isPng(r.bytes)).toBe(true);
      expect(order).not.toContain("assets");
    }
  }, 20000);

  it("a card drawn from a sheet the budget cut short is kept briefly, and never states the date as fact", async () => {
    nasdaqDown = true;
    limit = 14; // fonts and the card's cache reads fit; most of the sheet's reads are refused
    const r = await call(`/og/t/${SYM}.png`);
    expect(r.type).toBe("image/png");
    expect(isSiteCard(r.bytes)).toBe(false); // the fonts came first, so the card is still drawn
    expect(renders).toBe(1);
    expect(Number(/max-age=(\d+)/.exec(r.cc)?.[1])).toBeLessThanOrEqual(30);
    expect(lastSvg).not.toContain("Nov 18"); // the date read was refused, so no date is drawn
    expect(lastSvg).not.toContain("No report date yet"); // a failed read is never drawn as "no date"
    expect(lastSvg).toContain("Report date didn't load");
  }, 20000);
});

describe("the other share images on a full budget draw their own card, fonts first", () => {
  for (const p of ["/og/d/2026-11-12.png", `/og/story/t/${SYM}.png`]) {
    it(p, async () => {
      const r = await call(p);
      expect(r.type).toBe("image/png");
      expect(isSiteCard(r.bytes)).toBe(false);
      expect(renders).toBe(1);
      const fontsAt = order.findIndex((w) => w.includes("fonts.googleapis"));
      const dataAt = order.findIndex((w) => w.startsWith("fetch") && !w.includes("fonts."));
      expect(fontsAt).toBeGreaterThanOrEqual(0);
      if (dataAt >= 0) expect(fontsAt).toBeLessThan(dataAt);
    }, 20000);
  }
});

describe("a story card with no data to draw", () => {
  it("a recap with no served copy answers the site card without reading the fonts", async () => {
    const r = await call("/og/story/recap.png");
    expect(isSiteCard(r.bytes)).toBe(true);
    expect(order.some((w) => w.includes("fonts."))).toBe(false);
    expect(used).toBeLessThanOrEqual(3);
  });
});

describe("the other share images on a spent budget", () => {
  const routes = ["/og/d/2026-11-12.png", "/og/story/mood.png", "/og/story/week.png", `/og/story/t/${SYM}.png`, "/og/story/recap.png?s=NOPE"];
  for (const p of routes) {
    it(`${p} answers an image for every budget`, async () => {
      for (const l of [0, 1, 6, 12, 50]) {
        limit = l;
        const r = await call(p);
        expect(r.status, `${p} at ${l}`).toBe(200);
        expect(r.type, `${p} at ${l}`).toBe("image/png");
        expect(isPng(r.bytes)).toBe(true);
        expect(order).not.toContain("assets");
      }
    }, 30000);
  }
});
