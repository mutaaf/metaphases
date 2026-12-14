import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import fiscalFile from "../../data/fiscal-changes.json" with { type: "json" };
import { cycleShift, expectedReport, listedDrop, offCycle, validateChanges, withoutListed, type FiscalChanges } from "../../shared/fiscalChange";
import { tickerShareTitle } from "../../shared/pending";
import { tickerShareDesc } from "../../shared/reported";

// 0163: FedEx moved its fiscal year end from May 31 to Dec 31 (effective Jun 1, 2026; 10-Q for the Sep 30 quarter). It
// reported the Sep 30 quarter on Oct 28. Finnhub still projects "Q3 2027" on Mar 17 (the old March report) with a $4.69
// estimate, and the sheet said "FedEx Corp's Q3 report is expected around Wednesday, Mar 17 ... versus $3.74 last quarter".

const FISCAL = fiscalFile as unknown as FiscalChanges;
// FedEx's quarter ends as the feed's quarterly series lists them (the Jun 30 one-month transition stub included).
const FDX_ENDS = ["2025-02-28", "2025-05-31", "2025-08-31", "2025-11-30", "2026-02-28", "2026-05-31", "2026-06-30", "2026-09-30"];

describe("cycleShift: quarter ends that moved onto another cycle", () => {
  it("sees FedEx's move from Feb/May/Aug/Nov to Mar/Jun/Sep/Dec", () => {
    expect(cycleShift(FDX_ENDS)).toEqual({ newest: "2026-09-30" });
    expect(cycleShift([...FDX_ENDS].reverse())).toEqual({ newest: "2026-09-30" });
  });
  it("is null for a steady calendar-quarter company (AAPL-style Sep year) and a steady Aug/Nov one (COST-style)", () => {
    expect(cycleShift(["2025-03-29", "2025-06-28", "2025-09-27", "2025-12-27", "2026-03-28", "2026-06-27", "2026-09-26"])).toBeNull();
    expect(cycleShift(["2025-02-16", "2025-05-11", "2025-08-31", "2025-11-23", "2026-02-15", "2026-05-10", "2026-08-30", "2026-11-22"])).toBeNull();
  });
  it("counts a 52/53-week end in the first days of a month as the month before (no false change)", () => {
    expect(cycleShift(["2025-02-01", "2025-05-03", "2025-08-02", "2025-11-01", "2026-01-31", "2026-05-02", "2026-08-01", "2026-10-31"])).toBeNull();
  });
  it("is null for a change more than a year back that the series has settled into", () => {
    expect(cycleShift(["2023-02-28", "2023-05-31", "2023-08-31", "2023-09-30", "2023-12-31", "2024-03-31", "2024-06-30", "2024-09-30", "2024-12-31"])).toBeNull();
  });
  it("is null for a steady semiannual filer", () => {
    expect(cycleShift(["2023-06-30", "2023-12-31", "2024-06-30", "2024-12-31", "2025-06-30", "2025-12-31", "2026-06-30"])).toBeNull();
  });
  it("needs three steady ends before the change, and no big hole in the series", () => {
    expect(cycleShift(["2026-05-31", "2026-08-31", "2026-09-30", "2026-12-31"])).toBeNull();
    expect(cycleShift(["2024-02-29", "2024-05-31", "2024-08-31", "2026-09-30"])).toBeNull();
    expect(cycleShift([])).toBeNull();
    expect(cycleShift([null, undefined, "junk"])).toBeNull();
  });
});

describe("offCycle: the old habit's row against the new cycle's next report", () => {
  it("FedEx: the Dec 31 quarter plus its 28-day lag is about Jan 28, so Mar 17 is the old habit", () => {
    expect(expectedReport("2026-09-30", "2026-10-28")).toBe("2027-01-28");
    expect(offCycle("2027-03-17", "2026-09-30", "2026-10-28", "2026-12-14")).toBe(true);
  });
  it("keeps a feed that has caught up (a late-January or early-February row)", () => {
    expect(offCycle("2027-01-28", "2026-09-30", "2026-10-28", "2026-12-14")).toBe(false);
    expect(offCycle("2027-02-24", "2026-09-30", "2026-10-28", "2026-12-14")).toBe(false);
  });
  it("never drops when the new cycle's next report has already passed (the series lags a newer quarter)", () => {
    // The day after the Dec 31 quarter's report, before the series lists Dec 31: the real next row is ~90 days out.
    expect(offCycle("2027-04-28", "2026-09-30", "2026-10-28", "2027-01-29")).toBe(false);
  });
  it("uses a 45-day lag when the last report can't be paired", () => {
    expect(expectedReport("2026-09-30", null)).toBe("2027-02-14");
    expect(expectedReport("2026-09-30", "2026-06-01")).toBe("2027-02-14");
  });
});

describe("data/fiscal-changes.json (0163)", () => {
  it("is valid and holds FedEx from its 10-Q", () => {
    expect(validateChanges(FISCAL)).toEqual([]);
    expect(FISCAL.FDX).toMatchObject({ yearEnd: "December", since: "2026-06-01" });
    expect(FISCAL.FDX.source).toMatch(/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/1048911\/.*fdx-20260930\.htm$/);
  });
  it("the validator rejects entries without a filing or with a long life", () => {
    expect(validateChanges({ X: { yearEnd: "Dec", since: "2026-06-01", source: "http://x", checked: "2026-12-14", until: "2027-12-31" } })).toHaveLength(3);
  });
  it("drops projected rows only: a company date or a timed row inside 21 days stays", () => {
    const t = "2026-12-14";
    expect(listedDrop(FISCAL, "FDX", { date: "2027-03-17", session: "" }, t)).toBe(true);
    expect(listedDrop(FISCAL, "FDX", { date: "2027-03-17", session: "", source: "https://investors.fedex.com/x" }, t)).toBe(false);
    expect(listedDrop(FISCAL, "FDX", { date: "2026-12-30", session: "amc" }, t)).toBe(false);
    expect(listedDrop(FISCAL, "UPS", { date: "2027-03-17", session: "" }, t)).toBe(false);
    expect(listedDrop(FISCAL, "FDX", { date: "2027-06-17", session: "" }, "2027-04-01")).toBe(false); // past `until`
    const rows = [{ s: "FDX", d: "2027-03-17", h: "" }, { s: "UPS", d: "2027-03-17", h: "" }];
    expect(withoutListed(rows, FISCAL, t).map((r) => r.s)).toEqual(["UPS"]);
    // A contested timed row inside 21 days (h "" but the feed's `fh`) is a date on the calendar, so it stays.
    expect(withoutListed([{ s: "FDX", d: "2026-12-30", h: "", fh: "amc" }], FISCAL, t)).toHaveLength(1);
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

// Per-symbol upstream: Nasdaq's history, the feed's quarterly eps series, `stock/earnings`, and the `symbol=` rows.
interface Co { name: string; nq: any[]; ends: string[]; fh: any[]; upcoming: any[] }
const nqh = (fiscalQtrEnd: string, dateReported: string, eps: number, consensusForecast: string, percentageSurprise: string) => ({ fiscalQtrEnd, dateReported, eps, consensusForecast, percentageSurprise });
const CO: Record<string, Co> = {
  // As production served FedEx on Dec 11–14: Nasdaq lists only the Sep 2026 quarter; Finnhub projects Mar 17 "Q3 2027".
  FDX: {
    name: "FedEx Corp",
    nq: [nqh("Sep 2026", "10/28/2026", 3.74, "3.24", "15.43")],
    ends: FDX_ENDS,
    fh: [{ period: "2026-09-30", quarter: 3, year: 2026, actual: 3.74, estimate: 3.24, surprisePercent: 15.43, symbol: "FDX" }],
    upcoming: [{ symbol: "FDX", date: "2027-03-17", hour: "", quarter: 3, year: 2027, epsEstimate: 4.6885, epsActual: null, revenueEstimate: 23866346793, revenueActual: null }],
  },
  // A steady calendar-quarter company: its far-out projection keeps projecting as before.
  ACME: {
    name: "Acme Corp",
    nq: [nqh("Sep 2026", "10/29/2026", 1.1, "1.00", "10.00"), nqh("Jun 2026", "7/30/2026", 1.0, "0.95", "5.26"), nqh("Mar 2026", "4/30/2026", 0.9, "0.92", "-2.17"), nqh("Dec 2025", "1/29/2026", 1.2, "1.10", "9.09")],
    ends: ["2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"],
    fh: [{ period: "2026-09-30", quarter: 3, year: 2026, actual: 1.1, estimate: 1.0, surprisePercent: 10, symbol: "ACME" }],
    upcoming: [{ symbol: "ACME", date: "2027-01-28", hour: "", quarter: 4, year: 2026, epsEstimate: 1.25, epsActual: null, revenueEstimate: 5e9, revenueActual: null }],
  },
};
let fiscalSaved: any;
let nqDown = false;

beforeEach(() => {
  waits = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T16:00:00Z"));
  (globalThis as any).caches = { default: new MemCache() };
  fiscalSaved = FISCAL.FDX;
  nqDown = false;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const url = new URL(u);
    const sym = (url.searchParams.get("symbol") ?? /\/company\/([^/]+)\//.exec(url.pathname)?.[1] ?? "").toUpperCase();
    const co = CO[sym];
    if (url.hostname === "api.nasdaq.com" && nqDown) return new Response("busy", { status: 503 });
    if (url.hostname === "api.nasdaq.com" && url.pathname.endsWith("/earnings-surprise")) return new Response(JSON.stringify({ data: { earningsSurpriseTable: { rows: co?.nq ?? [] } } }));
    if (url.hostname === "api.nasdaq.com") return new Response(JSON.stringify({ data: { rows: null } }));
    if (url.pathname.endsWith("/calendar/earnings")) {
      if (co) return new Response(JSON.stringify({ earningsCalendar: co.upcoming }));
      // A range call: the feed's projected FedEx row on Mar 17, beside another company's.
      const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
      const rows = [...CO.FDX.upcoming, { symbol: "UPS", date: "2027-03-17", hour: "", quarter: 1, year: 2027, epsEstimate: 1.5, epsActual: null, revenueEstimate: 2e10, revenueActual: null }];
      return new Response(JSON.stringify({ earningsCalendar: rows.filter((r) => r.date >= from && r.date <= to) }));
    }
    if (url.pathname.endsWith("/stock/earnings") && co) return new Response(JSON.stringify(co.fh));
    if (url.pathname.endsWith("/stock/metric") && co) return new Response(JSON.stringify({ metric: {}, series: { quarterly: { eps: [...co.ends].reverse().map((period) => ({ period, v: 1 })) } } }));
    if (url.pathname.endsWith("/stock/profile2") && co) return new Response(JSON.stringify({ name: co.name, currency: "USD", estimateCurrency: "USD", country: "US" }));
    return new Response("{}", { status: 404 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); FISCAL.FDX = fiscalSaved; });

const get = async (path: string) => {
  const r = await worker.fetch(new Request(`https://mutaafaziz.com/metaphases${path}`), env, ctx);
  await Promise.all(waits); waits = [];
  return r;
};
const json = async (path: string) => (await get(path)).json() as Promise<any>;
const noOldHabit = (s: string) => {
  expect(s).not.toMatch(/Mar(ch)? 17|2027-03-17/);
  expect(s).not.toMatch(/Q3 2027|Q3 report/);
  expect(s).not.toMatch(/4\.69/);
};

describe("0163 through the worker: FedEx's sheet after its fiscal-year change", () => {
  it("has no next report, says why, and quotes no Mar 17, Q3 or $4.69 (curated entry)", async () => {
    const r = await json("/api/ticker/FDX");
    expect(r.next).toBeNull();
    expect(r.fiscal).toEqual({ note: expect.stringMatching(/^FedEx Corp changed its fiscal year to end in December, so its next report isn't on the old schedule/), source: FISCAL.FDX.source });
    const read = (r.read as string[]).join(" ");
    expect(read).toContain(r.fiscal.note);
    expect(read).not.toMatch(/versus \$3\.74 last quarter/);
    expect(read).not.toMatch(/isn't known yet: our data feed doesn't list one/);
    noOldHabit(JSON.stringify(r));
    // The share title and description agree.
    noOldHabit(tickerShareTitle("FDX", r.profile.name, r.next, null));
    noOldHabit(tickerShareDesc(r.profile.name, r));
    // The /t/FDX page's share meta and the og card too.
    noOldHabit(await (await get("/t/FDX")).text());
    noOldHabit(await (await get("/og/t/FDX.svg")).text());
  });

  it("without the curated entry, the moved quarter ends alone leave Mar 17 out (generic)", async () => {
    delete (FISCAL as any).FDX;
    const r = await json("/api/ticker/FDX");
    expect(r.next).toBeNull();
    expect(r.fiscal.note).toMatch(/^FedEx Corp's quarters in our data moved off their old schedule \(the latest ended in Sep 2026\), so we don't show our data feed's projected date/);
    expect(r.fiscal.source).toBeUndefined();
    noOldHabit(JSON.stringify(r));
  });

  it("with Nasdaq down, the curated entry still leaves Mar 17 out (the generic rule's 45-day default lag alone wouldn't)", async () => {
    nqDown = true;
    const r = await json("/api/ticker/FDX");
    expect(r.next).toBeNull();
    expect(r.fiscal?.source).toBe(FISCAL.FDX.source);
    noOldHabit(JSON.stringify(r));
  });

  it("a steady company's projected next report is unchanged", async () => {
    const r = await json("/api/ticker/ACME");
    expect(r.next).toMatchObject({ date: "2027-01-28", quarter: 4, projected: true, epsE: 1.25 });
    expect(r.fiscal).toBeUndefined();
    expect((r.read as string[]).join(" ")).toMatch(/expected around Thursday, Jan 28/);
  });
});

describe("0163 on the calendar: FedEx's old-habit Mar 17 row is left out", () => {
  it("the Mar 15–19 week lists UPS but not FDX", async () => {
    const r = await json("/api/calendar?from=2027-03-15&to=2027-03-19");
    const syms = (r.events as any[]).filter((e) => e.d === "2027-03-17").map((e) => e.s);
    expect(syms).toContain("UPS");
    expect(syms).not.toContain("FDX");
  });
});
