// 0020 attempt 2: `/og/story/recap.png` reads the week `/api/calendar` served the page (one cache read) and never calls
// upstream. Attempt 1 re-ran calendar() inside the image route, spent the invocation's 50 subrequests and answered 502
// JSON live (LESSONS 2026-12-29). Clock frozen on Saturday Oct 31 2026; the recorded week has Oct 26's reports.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import worker, { keepRecapWeek } from "../../worker/index";
import { siteCardPng } from "../../worker/ogFallback";
import type { CalendarResponse } from "../../shared/types";
import { recapSnapshot } from "../../shared/weekRecap";

let renders = 0;
let lastSvg = "";
vi.mock("../../worker/og", () => ({ loadFonts: async () => [], renderPng: async (svg: string) => { renders++; lastSvg = svg; return new Uint8Array([137, 80, 78, 71]); } }));

const CAL = JSON.parse(readFileSync(new URL("../fixtures/calendar-2026-10.json", import.meta.url), "utf8")) as CalendarResponse;
const SAT = "2026-10-31";
const SNAP = "https://cache.metaphases.internal/recap-week/v1/2026-10-26/2026-10-30";
// 0254: the site card now comes from the bundle (no subrequest), not env.ASSETS.
const SITE_CARD = Buffer.from(siteCardPng()).toString("base64");

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) { const v = this.store.get(req.url); return v === undefined ? undefined : new Response(v); }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}
let cache: MemCache;
let upstream = 0;
let pending: Promise<unknown>[] = [];
const env = { FINNHUB_API_KEY: "k", FRED_API_KEY: "k", ASSETS: { fetch: async () => new Response(SITE_CARD, { headers: { "Content-Type": "image/png" } }) } } as any;
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {} } as any;
const get = (path: string) => worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);

beforeEach(() => {
  renders = 0; upstream = 0; pending = []; lastSvg = "";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${SAT}T16:00:00Z`));
  cache = new MemCache();
  (globalThis as any).caches = { default: cache };
  vi.stubGlobal("fetch", vi.fn(async () => { upstream++; throw new Error("no upstream in the image route"); }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("what the worker keeps of the week (recapSnapshot)", () => {
  const clean = { ...CAL, warnings: [] };
  it("keeps only a clean read of exactly the recap week, and only its reported rows", () => {
    const rows = recapSnapshot(clean, "2026-10-26", "2026-10-30", SAT)!;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((e) => e.eA != null && e.d >= "2026-10-26" && e.d <= "2026-10-30")).toBe(true);
    expect(rows.map((e) => e.s)).toContain("VZ");
  });
  it("keeps nothing for another range, another weekday, a failed day or a day still loading", () => {
    expect(recapSnapshot(clean, "2026-10-01", "2026-10-31", SAT)).toBeNull();
    expect(recapSnapshot(clean, "2026-10-26", "2026-10-29", "2026-10-29")).toBeNull();
    expect(recapSnapshot(CAL, "2026-10-26", "2026-10-30", SAT)).toBeNull(); // the recording says Oct 27–30 didn't load
    expect(recapSnapshot({ ...clean, loadingDays: ["2026-10-30"] }, "2026-10-26", "2026-10-30", SAT)).toBeNull();
    expect(recapSnapshot({ ...clean, uncheckedDays: ["2026-10-30"] }, "2026-10-26", "2026-10-30", SAT)).toBeNull();
  });
});

describe("/og/story/recap.png", () => {
  it("with no served week on this colo: the site card, as an image, with no upstream call", async () => {
    const r = await get("/og/story/recap.png?s=VZ,NUE");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("image/png");
    expect(Buffer.from(await r.arrayBuffer()).toString("base64")).toBe(SITE_CARD);
    expect(renders).toBe(0);
    expect(upstream).toBe(0);
  });

  it("with the served week: her companies judged from it, with no upstream call", async () => {
    cache.store.set(SNAP, JSON.stringify(recapSnapshot({ ...CAL, warnings: [] }, "2026-10-26", "2026-10-30", SAT)));
    const r = await get("/og/story/recap.png?s=VZ,NUE");
    expect(r.headers.get("Content-Type")).toBe("image/png");
    expect(renders).toBe(1);
    expect(lastSvg).toContain("My companies");
    expect(lastSvg).toContain("2 reported");
    expect(upstream).toBe(0);
  });

  it("an unreadable copy is no copy: the site card", async () => {
    cache.store.set(SNAP, "not json");
    const r = await get("/og/story/recap.png");
    expect(r.headers.get("Content-Type")).toBe("image/png");
    expect(Buffer.from(await r.arrayBuffer()).toString("base64")).toBe(SITE_CARD);
    expect(upstream).toBe(0);
  });

  it("a copy missing one of her companies (older or partial) is not drawn short: the site card", async () => {
    const rows = recapSnapshot({ ...CAL, warnings: [] }, "2026-10-26", "2026-10-30", SAT)!.filter((e) => e.s !== "NUE");
    cache.store.set(SNAP, JSON.stringify(rows));
    const r = await get("/og/story/recap.png?s=VZ,NUE");
    expect(Buffer.from(await r.arrayBuffer()).toString("base64")).toBe(SITE_CARD);
    expect(renders).toBe(0);
  });

  it("a list with a ticker we don't follow: the site card, not a card without it", async () => {
    cache.store.set(SNAP, JSON.stringify(recapSnapshot({ ...CAL, warnings: [] }, "2026-10-26", "2026-10-30", SAT)));
    const r = await get("/og/story/recap.png?s=VZ,ZZQX");
    expect(Buffer.from(await r.arrayBuffer()).toString("base64")).toBe(SITE_CARD);
    expect(renders).toBe(0);
  });
});

describe("the calendar keeps the week for the image (keepRecapWeek)", () => {
  it("a clean read of the recap week is written where the image route reads it, and the card renders from it", async () => {
    keepRecapWeek("2026-10-26", "2026-10-30", { ...CAL, warnings: [] }, ctx);
    await Promise.all(pending);
    expect(cache.store.has(SNAP)).toBe(true);
    const r = await get("/og/story/recap.png?s=VZ,NUE");
    expect(renders).toBe(1);
    expect(lastSvg).toContain("2 reported");
    expect(upstream).toBe(0);
  });
  it("another range or a read with a failed day writes nothing", async () => {
    keepRecapWeek("2026-10-01", "2026-10-31", { ...CAL, warnings: [] }, ctx);
    keepRecapWeek("2026-10-26", "2026-10-30", CAL, ctx);
    await Promise.all(pending);
    expect(cache.store.size).toBe(0);
  });
});
