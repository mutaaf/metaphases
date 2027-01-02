import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { shareMeta } from "../../worker/index";
import { siteCardPng } from "../../worker/ogFallback";
// resvg's wasm doesn't load in node: the PNG step is stubbed, everything before it is real.
vi.mock("../../worker/og", () => ({ loadFonts: async () => [], renderPng: async () => new Uint8Array([137, 80, 78, 71]) }));
import { dayCardData, dayCardInRange, dayCardLine, dayCardSvg, dayLabel } from "../../shared/dayCard";
import { isRealDay, SHARE_DAY } from "../../shared/dayPath";
import { isDeepLink } from "../../src/lib/deepLink";
import type { EarningsEvent } from "../../shared/types";
import universe from "../../data/universe.json" with { type: "json" };
const U = universe as unknown as Record<string, { mc?: number }>;

// 0009: every day has a share link (/d/YYYY-MM-DD) that unfurls with the date, the count and a card naming the day's
// five biggest reporters with their phase glyphs and how many are S&P 500 companies.

const row = (s: string, h: EarningsEvent["h"], x: Partial<EarningsEvent> = {}) => ({ s, d: "2027-04-14", h, q: 1, y: 2027, eE: 1, eA: null, rE: null, rA: null, t: 1, ...x }) as EarningsEvent;
const INFO: Record<string, { n: string; mc: number; sp?: boolean }> = {
  BIG: { n: "Big Co", mc: 900, sp: true }, MID: { n: "Mid & Sons", mc: 500, sp: true }, SML: { n: "Small Inc", mc: 100 },
  A: { n: "A Co", mc: 400, sp: true }, B: { n: "B Co", mc: 300 }, C: { n: "C Co", mc: 200, sp: true },
};
const info = (s: string) => INFO[s];

describe("dayCardData / dayCardSvg", () => {
  it("names the five biggest by market cap, counts every report and the S&P 500 ones", () => {
    const evs = [row("SML", "bmo"), row("A", "amc"), row("BIG", "amc"), row("B", "dmh"), row("C", "bmo"), row("MID", "bmo")];
    const d = dayCardData("Wednesday, April 14", null, evs, "2026-12-09", info);
    expect(d.rows.map((r) => r.symbol)).toEqual(["BIG", "MID", "A", "B", "C"]);
    expect(d.total).toBe(6);
    expect(d.sp500).toBe(4);
    expect(dayCardLine(d)).toBe("6 reports · 4 in the S&P 500");
    const svg = dayCardSvg(d);
    expect(svg).toContain("Wednesday, April 14");
    expect(svg).toContain("6 reports · 4 in the S&amp;P 500");
    expect(svg).toContain("Mid &amp; Sons"); // escaped
    expect(svg).toContain("+1 MORE");
    expect(svg).not.toContain(">SML<");
  });
  it("a date the company hasn't confirmed (projected, or disputed by Nasdaq) gets the dashed ring, never a session", () => {
    const d = dayCardData("x", null, [row("BIG", ""), row("MID", "amc", { x: "differs" }), row("A", "amc", { o: "https://ir.example.com" })], "2026-12-09", info);
    expect(d.rows.map((r) => r.session)).toEqual(["", "", "amc"]);
    // A dashed ring is drawn for each unconfirmed row; a waning (after-close) glyph for A.
    expect((dayCardSvg(d).match(/stroke-dasharray/g) ?? []).length).toBe(2);
  });
  it("a quiet day, a holiday and a day with no S&P 500 names say so in plain words", () => {
    expect(dayCardLine(dayCardData("x", null, [], "2026-12-09", info))).toBe("A quiet day: no report we follow");
    expect(dayCardLine(dayCardData("x", "Christmas", [], "2026-12-09", info))).toBe("Market closed for Christmas");
    expect(dayCardLine(dayCardData("x", null, [row("SML", "bmo")], "2026-12-09", info))).toBe("1 report · none in the S&P 500");
    expect(dayCardSvg(dayCardData("x", null, [], "2026-12-09", info))).not.toContain("MORE");
  });
  it("the day label is the same in every time zone, with the year when it isn't this one", () => {
    expect(dayLabel("2026-12-10")).toBe("Thursday, December 10");
    expect(dayLabel("2026-12-10", "2026-12-09")).toBe("Thursday, December 10");
    expect(dayLabel("2027-01-12", "2026-12-09")).toBe("Tuesday, January 12, 2027");
  });
  it("cards are drawn from a month back (the feed's reach) to a year ahead", () => {
    expect(dayCardInRange("2026-11-04", "2026-12-09")).toBe(true);
    expect(dayCardInRange("2026-11-03", "2026-12-09")).toBe(false);
    expect(dayCardInRange("2027-12-09", "2026-12-09")).toBe(true);
    expect(dayCardInRange("2027-12-10", "2026-12-09")).toBe(false);
  });
});

describe("the /d/ share path", () => {
  it("matches /d/<anything> and only real days count", () => {
    expect("/d/2026-11-04".match(SHARE_DAY)?.[1]).toBe("2026-11-04");
    expect("/d/2026-13-45".match(SHARE_DAY)?.[1]).toBe("2026-13-45");
    expect(isRealDay("2026-11-04")).toBe(true);
    expect(isRealDay("2026-13-45")).toBe(false);
    expect(isRealDay("2026-02-30")).toBe(false);
    expect(isRealDay("tuesday")).toBe(false);
  });
  it("is a deep link (no 'How do you invest?' picker), valid or not", () => {
    expect(isDeepLink("/d/2026-11-04", "")).toBe(true);
    expect(isDeepLink("/d/nope", "")).toBe(true);
  });
});

// Through the worker on Tue Apr 13 2027, with Wednesday Apr 14's rows in this colo's cache (no Finnhub calls on unfurls).
class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
  async delete(req: Request) { return this.store.delete(req.url); }
}
// 0254: the site card comes from the bundle (no subrequest), not env.ASSETS.
const siteCard = async (r: Response) => r.headers.get("Content-Type") === "image/png" && Buffer.from(await r.arrayBuffer()).equals(Buffer.from(siteCardPng()));
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response("fallback-og", { headers: { "Content-Type": "image/png" } }) } } as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException() {} } as any;
const CAL = (k: string) => `https://cache.metaphases.internal/${encodeURIComponent(k)}`;
const APR14 = [row("WFC", "bmo"), row("AAPL", "amc"), row("JPM", "bmo"), row("NVDA", "amc"), row("MSFT", "amc"), row("ABT", "bmo")].map((e) => ({ ...e, d: "2027-04-14" }));

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-04-13T20:00:00Z"));
  const cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  cache.store.set(CAL("cal:v3:2027-04-14"), JSON.stringify(APR14));
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) return new Response(JSON.stringify({ earningsCalendar: [] }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const meta = (path: string) => shareMeta(new URL(`https://mutaafaziz.com/metaphases${path}`), env, ctx);

describe("0009 through the worker", () => {
  it("/d/2027-04-14 unfurls with the date, the count and the day card image", async () => {
    const m = await meta("/d/2027-04-14");
    expect(m?.title).toBe("6 earnings on Wednesday, April 14 · Metaphases");
    // 0242: the order is by market cap in the committed universe, which the weekly refresh changes (MSFT passed NVDA
    // on Dec 27), so the expected names are derived from it rather than pinned to one week's caps.
    const top = APR14.map((e) => e.s).sort((a, b) => (U[b]?.mc ?? 0) - (U[a]?.mc ?? 0)).slice(0, 4);
    expect(m?.desc).toMatch(new RegExp(`^${top.join(", ")} and 2 more \\(6 in all\\)`));
    expect(m?.image).toBe("https://mutaafaziz.com/metaphases/og/d/2027-04-14.png");
  });
  it("the drawer's ?day= link unfurls the same way, card included", async () => {
    expect(await meta("/?day=2027-04-14")).toEqual(await meta("/d/2027-04-14"));
  });
  it("a /d/ link that isn't a real day gets plain words, not the home page's pitch or a 404", async () => {
    const m = await meta("/d/2026-13-45");
    expect(m?.title).toBe("That date isn't on the calendar · Metaphases");
    expect(m?.image).toBeUndefined();
  });
  it("/og/d/2027-04-14.svg lists the five biggest with their glyphs and the S&P 500 count", async () => {
    const r = await get("/og/d/2027-04-14.svg");
    expect(r.headers.get("Content-Type")).toContain("image/svg+xml");
    const svg = await r.text();
    expect(svg).toContain("Wednesday, April 14");
    expect(svg).toContain("6 reports · 6 in the S&amp;P 500");
    expect(svg).not.toContain(">ABT<"); // sixth by market cap
    for (const s of ["NVDA", "AAPL", "MSFT", "JPM"]) expect(svg).toContain(`>${s}<`);
    expect(svg).toContain("+1 MORE");
  });
  it("/og/d/2027-04-14.png returns a PNG", async () => {
    const r = await get("/og/d/2027-04-14.png");
    expect(r.headers.get("Content-Type")).toBe("image/png");
    expect(r.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect([...new Uint8Array(await r.arrayBuffer())]).toEqual([137, 80, 78, 71]);
  });
  it("a day outside the feed's reach unfurls with the date and the site card, never \"0 earnings\"", async () => {
    const m = await meta("/d/2027-01-05"); // three months back from Apr 13 2027
    expect(m?.title).toBe("Earnings on Tuesday, January 5 · Metaphases");
    expect(m?.image).toBeUndefined();
    expect(await siteCard(await get("/og/d/2027-01-05.png"))).toBe(true);
    expect(await siteCard(await get("/og/d/2029-01-05.png"))).toBe(true);
  });
  it("an /og/d/ image for a date that isn't real falls back to the site card", async () => {
    expect(await siteCard(await get("/og/d/2026-13-45.png"))).toBe(true);
  });
});
