import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../../worker/index";
import overridesFile from "../../data/date-overrides.json" with { type: "json" };
import settledFile from "../../data/settled-sessions.json" with { type: "json" };
import { activeOverrides, overrideSession, type DateOverrides } from "../../shared/dateOverrides";
import { applySettledEvents, applySettledRows, filingSession, settledHour, validateSettled, type SettledSessions } from "../../shared/settledSessions";
import type { EarningsEvent } from "../../shared/types";

// 0127: a company-dated past report with no stated session (a call during market hours, or none) is settled from the
// company's own 8-K: accepted before 9:30 a.m. ET on the day = before the open; accepted after 4 p.m. ET with a same-day
// evening call = after the close; anything else stays blank (HP). Date overrides lapse 14 days on and the feed's hour
// (Finnhub had Deere's Nov 25 after the close) comes back, so the settled session lives in a file that doesn't expire.

const SETTLED = settledFile as unknown as SettledSessions;
const OVERRIDES = overridesFile as unknown as DateOverrides;

describe("filingSession", () => {
  it("settles DE and ROAD before the open, INTU after the close, HP nothing (EDGAR acceptance times, UTC)", () => {
    expect(filingSession("2026-11-25", "2026-11-25T11:00:47Z")).toBe("bmo"); // DE, 6:00 a.m. ET
    expect(filingSession("2026-11-19", "2026-11-19T12:19:39Z")).toBe("bmo"); // ROAD, 7:19 a.m. ET
    expect(filingSession("2026-11-19", "2026-11-19T21:08:04Z", "4:30 p.m. ET")).toBe("amc"); // INTU
    expect(filingSession("2026-11-18", "2026-11-18T21:57:07Z")).toBeUndefined(); // HP: evening 8-K, next-morning call
  });

  it("an evening filing alone, or one with a call during market hours, isn't a session", () => {
    expect(filingSession("2026-11-19", "2026-11-19T21:08:04Z")).toBeUndefined();
    expect(filingSession("2026-11-19", "2026-11-19T21:08:04Z", "10 a.m. ET")).toBeUndefined();
  });

  it("a filing during market hours, or on another day, settles nothing", () => {
    expect(filingSession("2026-11-25", "2026-11-25T15:00:00Z")).toBeUndefined(); // 10 a.m. ET
    expect(filingSession("2026-11-25", "2026-11-24T22:00:00Z", "5 p.m. ET")).toBeUndefined(); // the evening before
    expect(filingSession("2026-11-25", "2026-11-26T11:00:00Z")).toBeUndefined();
  });

  it("reads ET with daylight saving: 9:00 a.m. EDT is 13:00Z, 9:45 a.m. EDT is 13:45Z", () => {
    expect(filingSession("2026-08-20", "2026-08-20T13:00:00Z")).toBe("bmo");
    expect(filingSession("2026-08-20", "2026-08-20T13:45:00Z")).toBeUndefined();
    expect(filingSession("2026-11-25", "2026-11-25T14:15:00Z")).toBe("bmo"); // 9:15 a.m. EST
  });
});

describe("data/settled-sessions.json", () => {
  it("passes the gate: every entry's hour is what its filing settles", () => {
    expect(validateSettled(settledFile)).toEqual([]);
  });

  it("holds DE and ROAD before the open, INTU after the close, and nothing for HP", () => {
    expect(settledHour(SETTLED, "DE", "2026-11-25", "2026-11-30")).toBe("bmo");
    expect(settledHour(SETTLED, "ROAD", "2026-11-19", "2026-11-30")).toBe("bmo");
    expect(settledHour(SETTLED, "INTU", "2026-11-19", "2026-11-30")).toBe("amc");
    expect(settledHour(SETTLED, "HP", "2026-11-18", "2026-11-30")).toBeUndefined();
  });

  it("the gate refuses an entry its filing doesn't settle, and a malformed one", () => {
    const bad = { DE: [{ date: "2026-11-25", hour: "amc", filing: "0001104659-26-131741", accepted: "2026-11-25T11:00:47Z", source: "https://www.sec.gov/x" }] };
    expect(validateSettled(bad)).toEqual(["DE 2026-11-25: the filing settles bmo, not amc"]);
    const hp = { HP: [{ date: "2026-11-18", hour: "amc", filing: "0000046765-26-000058", accepted: "2026-11-18T21:57:07Z", source: "https://www.sec.gov/x" }] };
    expect(validateSettled(hp)).toEqual(["HP 2026-11-18: the filing settles nothing, not amc"]);
    expect(validateSettled({ X: [{ date: "2026-11-25", hour: "bmo", filing: "12", accepted: "2026-11-25 06:00", source: "http://x" }] }).length).toBe(3);
  });
});

describe("date overrides: a past company date says its session, or why not", () => {
  // The override itself stays as the notice had it (an `hour` there would apply before the report too); the 8-K's
  // session lives in data/settled-sessions.json, from the report day on.
  const unsettled = (today: string) => Object.entries(activeOverrides(OVERRIDES, today))
    .filter(([s, o]) => !s.startsWith("_") && o.date < today && overrideSession(o) === "" && !settledHour(SETTLED, s, o.date, today) && !/session stays blank/i.test(o.note ?? ""))
    .map(([s]) => s);

  it("every live entry dated before today has an hour, a call that settles one, a settled session, or a note saying it stays blank", () => {
    expect(unsettled(new Date().toISOString().slice(0, 10))).toEqual([]);
  });

  it("on Nov 30 (DE, ROAD, INTU, HP all live) the rule holds, and HP's note says why it stays blank", () => {
    const live = activeOverrides(OVERRIDES, "2026-11-30");
    expect(["DE", "ROAD", "INTU", "HP"].every((s) => s in live)).toBe(true);
    expect(unsettled("2026-11-30")).toEqual([]);
    expect(live.HP.note).toMatch(/session stays blank/);
    // Without the settled file, DE, ROAD and INTU would fail the rule.
    const none = Object.entries(live).filter(([s, o]) => ["DE", "ROAD", "INTU"].includes(s) && overrideSession(o) === "" && !/session stays blank/i.test(o.note ?? ""));
    expect(none.map(([s]) => s).sort()).toEqual(["DE", "INTU", "ROAD"]);
  });
});

describe("applySettled: the filing's session wins on a past report day, whatever the feed said", () => {
  const row = (s: string, d: string, h: EarningsEvent["h"]): EarningsEvent => ({ s, d, h, q: 4, y: 2026, eE: 4.17, eA: 3.89, rE: 1, rA: 1, t: 1 });
  it("Deere's Nov 25 row reads bmo after the entry lapses and the feed says amc (Dec 10)", () => {
    const out = applySettledEvents([row("DE", "2026-11-25", "amc"), row("HP", "2026-11-18", ""), row("DE", "2027-02-18", "bmo")], SETTLED, "2026-12-10");
    expect(out.map((e) => e.h)).toEqual(["bmo", "", "bmo"]);
    expect(applySettledRows("DE", [{ date: "2026-11-25", hour: "amc" }], SETTLED, "2026-12-10")[0].hour).toBe("bmo");
  });
  it("never before the day comes", () => {
    expect(settledHour(SETTLED, "DE", "2026-11-25", "2026-11-24")).toBeUndefined();
  });
});

// Through the worker, with the clock on Dec 10: the DE override has lapsed (Nov 25 + 14), Finnhub serves its row
// after the close, and nothing else (Nasdaq 404s).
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
const deRow = { symbol: "DE", date: "2026-11-25", hour: "amc", quarter: 4, year: 2026, epsEstimate: 4.1688, epsActual: 3.89, revenueEstimate: 10677445374, revenueActual: 10514000000 };
const deNext = { ...deRow, date: "2027-02-18", hour: "bmo", quarter: 1, year: 2027, epsEstimate: 3.5, epsActual: null, revenueActual: null };
const nqDe = { data: { earningsSurpriseTable: { rows: [
  { fiscalQtrEnd: "Oct 2026", dateReported: "11/25/2026", eps: 3.89, consensusForecast: "4.10", percentageSurprise: "-5.12" },
  { fiscalQtrEnd: "Jul 2026", dateReported: "8/20/2026", eps: 4.75, consensusForecast: "4.62", percentageSurprise: "2.81" },
] } } };

describe("worker: Deere's Nov 25 report after its company date lapses (clock Dec 10)", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T15:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/company/DE/earnings-surprise") return new Response(JSON.stringify(nqDe));
      if (url.hostname === "api.nasdaq.com") return new Response("{}", { status: 404 });
      if (url.pathname.endsWith("/calendar/earnings")) {
        const sym = url.searchParams.get("symbol");
        if (sym === "DE") return new Response(JSON.stringify({ earningsCalendar: [deRow, deNext] }));
        if (sym) return new Response(JSON.stringify({ earningsCalendar: [] }));
        const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
        return new Response(JSON.stringify({ earningsCalendar: [deRow].filter((r) => r.date >= from && r.date <= to) }));
      }
      if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("/api/calendar gives DE on Nov 25 before the open, not the feed's after the close", async () => {
    for (const q of ["from=2026-11-23&to=2026-11-29", "from=2026-11-25&to=2026-11-25", "from=2026-11-16&to=2026-11-27"]) {
      const r = await get(`/api/calendar?${q}`);
      const de = r.events.filter((e: any) => e.s === "DE");
      expect(de, q).toEqual([expect.objectContaining({ d: "2026-11-25", h: "bmo" })]);
    }
  });

  it("/api/ticker/DE: the Nov 25 history row is before the open", async () => {
    const r = await get("/api/ticker/DE");
    const row = r.history.find((h: any) => h.date === "2026-11-25");
    expect(row).toBeDefined();
    expect(row.session).toBe("bmo");
  });
});

// Nov 30, all four company dates still live: the calendar rows the critic read (blank sessions, company-dated).
describe("worker: Nov 16–27 on Nov 30 (company dates live)", () => {
  const fh = (symbol: string, date: string, hour: string, quarter: number, year: number) =>
    ({ symbol, date, hour, quarter, year, epsEstimate: 1, epsActual: 1.1, revenueEstimate: 1, revenueActual: 1 });
  const rows = [fh("DE", "2026-11-25", "amc", 4, 2026), fh("ROAD", "2026-11-19", "amc", 4, 2026), fh("INTU", "2026-11-19", "amc", 1, 2027), fh("HP", "2026-11-18", "", 4, 2026)];
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.hostname === "api.nasdaq.com") return new Response("{}", { status: 404 });
      if (url.pathname.endsWith("/calendar/earnings")) {
        if (url.searchParams.get("symbol")) return new Response(JSON.stringify({ earningsCalendar: [] }));
        const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
        return new Response(JSON.stringify({ earningsCalendar: rows.filter((r) => r.date >= from && r.date <= to) }));
      }
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("DE and ROAD before the open, INTU after the close, HP blank, on every range shape", async () => {
    for (const q of ["from=2026-11-16&to=2026-11-27", "from=2026-11-16&to=2026-11-22", "from=2026-11-19&to=2026-11-19", "from=2026-11-23&to=2026-11-29"]) {
      const r = await get(`/api/calendar?${q}`);
      const h = (s: string) => r.events.find((e: any) => e.s === s)?.h;
      if (q !== "from=2026-11-23&to=2026-11-29") { expect(h("ROAD"), q).toBe("bmo"); expect(h("INTU"), q).toBe("amc"); }
      if (q === "from=2026-11-16&to=2026-11-27" || q === "from=2026-11-16&to=2026-11-22") expect(h("HP"), q).toBe("");
      if (q === "from=2026-11-16&to=2026-11-27" || q === "from=2026-11-23&to=2026-11-29") expect(h("DE"), q).toBe("bmo");
    }
  });
});

describe("applySettledEvents drops the marks of a guessed, held or contested session", () => {
  it("hs/fh/hu/xh go; a same-day session contest goes; a contest about another day stays", () => {
    const base: EarningsEvent = { s: "DE", d: "2026-11-25", h: "amc", q: 4, y: 2026, eE: 4, eA: 3.89, rE: 1, rA: 1, t: 1 };
    const [a] = applySettledEvents([{ ...base, hs: "n", fh: "amc", hu: 1, x: "differs", xd: "2026-11-25", xh: "amc" } as EarningsEvent], SETTLED, "2026-11-30");
    expect(a).toEqual({ ...base, h: "bmo" });
    const [b] = applySettledEvents([{ ...base, x: "differs", xd: "2026-11-26" } as EarningsEvent], SETTLED, "2026-11-30");
    expect(b).toMatchObject({ h: "bmo", x: "differs", xd: "2026-11-26" });
  });
});

// Review: `symbol=` returns future dates only, so the day after the print the sheet's last report comes from the
// calendar's cached day rows, which are the raw feed's (Nov 25 after the close). The habit and the next report's
// session must read the filing's session there too.
describe("worker: Deere on Dec 10 when symbol= lists only February (calendar cache warm)", () => {
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T15:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/company/DE/earnings-surprise") return new Response(JSON.stringify(nqDe));
      if (url.hostname === "api.nasdaq.com") return new Response("{}", { status: 404 });
      if (url.pathname.endsWith("/calendar/earnings")) {
        const sym = url.searchParams.get("symbol");
        if (sym === "DE") return new Response(JSON.stringify({ earningsCalendar: [deNext] }));
        if (sym) return new Response(JSON.stringify({ earningsCalendar: [] }));
        const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
        return new Response(JSON.stringify({ earningsCalendar: [deRow].filter((r) => r.date >= from && r.date <= to) }));
      }
      if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("the Nov 25 row, the older rows' habit and February's session all read before the open", async () => {
    await get("/api/calendar?from=2026-11-23&to=2026-11-29");
    const r = await get("/api/ticker/DE");
    const s = Object.fromEntries(r.history.filter((h: any) => h.date.length === 10).map((h: any) => [h.date, h.session]));
    expect(s["2026-11-25"]).toBe("bmo");
    expect(s["2026-08-20"]).toBe("bmo");
    expect(r.next).toMatchObject({ date: "2027-02-18", session: "bmo" });
  });
});

describe("worker: Intuit's sheet on Nov 30 (company date live)", () => {
  const intu = { symbol: "INTU", date: "2026-11-19", hour: "", quarter: 1, year: 2027, epsEstimate: 2.7497, epsActual: 2.91, revenueEstimate: 4391554665, revenueActual: 4354000000 };
  const nqIntu = { data: { earningsSurpriseTable: { rows: [
    { fiscalQtrEnd: "Oct 2026", dateReported: "11/19/2026", eps: 2.91, consensusForecast: "2.75", percentageSurprise: "5.82" },
    { fiscalQtrEnd: "Jul 2026", dateReported: "8/25/2026", eps: 2.80, consensusForecast: "2.70", percentageSurprise: "3.70" },
  ] } } };
  beforeEach(() => {
    pending = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-30T15:00:00Z"));
    (globalThis as any).caches = { default: new MemCache() };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u);
      if (url.hostname === "api.nasdaq.com" && url.pathname === "/api/company/INTU/earnings-surprise") return new Response(JSON.stringify(nqIntu));
      if (url.hostname === "api.nasdaq.com") return new Response("{}", { status: 404 });
      if (url.pathname.endsWith("/calendar/earnings")) {
        const sym = url.searchParams.get("symbol");
        if (sym === "INTU") return new Response(JSON.stringify({ earningsCalendar: [intu] }));
        if (sym) return new Response(JSON.stringify({ earningsCalendar: [] }));
        const from = url.searchParams.get("from") ?? "", to = url.searchParams.get("to") ?? "";
        return new Response(JSON.stringify({ earningsCalendar: [intu].filter((r) => r.date >= from && r.date <= to) }));
      }
      if (url.pathname.endsWith("/stock/earnings")) return new Response("[]");
      return new Response("{}", { status: 404 });
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("/api/ticker/INTU: the Nov 19 history row is after the close", async () => {
    const r = await get("/api/ticker/INTU");
    expect(r.history.find((h: any) => h.date === "2026-11-19")?.session).toBe("amc");
  });
});
