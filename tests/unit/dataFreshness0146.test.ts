// 0146: Compass read "top 10 holdings as of 2026-11-01" for five weeks because the weekly refresh PR never landed and
// nothing said so. /api/health now reports how old each committed data file is and flags it past 10 days.
import { describe, expect, it } from "vitest";
import { dataAge, dataFreshness, healthData, newestStamp, STALE_DATA_DAYS, UNIVERSE_STAMP_LAG_DAYS } from "../../shared/dataFreshness";
import holdings from "../../data/etf_holdings.json" with { type: "json" };
import universe from "../../data/universe.json" with { type: "json" };

describe("dataAge", () => {
  it("is fresh at 8 days and on the 10th day, stale on the 11th", () => {
    expect(STALE_DATA_DAYS).toBe(10);
    expect(dataAge("etf_holdings", "2026-11-29", "2026-12-07")).toEqual({ name: "etf_holdings", asOf: "2026-11-29", ageDays: 8, stale: false });
    expect(dataAge("etf_holdings", "2026-11-29", "2026-12-09").stale).toBe(false);
    expect(dataAge("etf_holdings", "2026-11-29", "2026-12-10")).toEqual({ name: "etf_holdings", asOf: "2026-11-29", ageDays: 11, stale: true });
  });

  it("the ticket's vector: holdings dated Nov 1 read stale on Dec 5", () => {
    expect(dataAge("etf_holdings", "2026-11-01", "2026-12-05")).toMatchObject({ ageDays: 34, stale: true });
  });

  it("a missing or unreadable date is stale, never silently fresh", () => {
    expect(dataAge("universe", undefined, "2026-12-07")).toEqual({ name: "universe", asOf: null, ageDays: null, stale: true });
    expect(dataAge("universe", "not a date", "2026-12-07")).toEqual({ name: "universe", asOf: null, ageDays: null, stale: true });
  });

  it("accepts a full timestamp and reads its day", () => {
    expect(dataAge("x", "2026-12-01T22:10:00Z", "2026-12-07")).toMatchObject({ asOf: "2026-12-01", ageDays: 6, stale: false });
  });
});

describe("newestStamp", () => {
  it("takes the latest mcAt in the universe, ignoring entries without one", () => {
    expect(newestStamp({ A: { mcAt: "2026-11-20" }, B: {}, C: { mcAt: "2026-11-29" }, D: { mcAt: "2026-11-02" } })).toBe("2026-11-29");
    expect(newestStamp({ A: {} })).toBeUndefined();
  });
});

describe("dataFreshness", () => {
  it("covers the two weekly-refreshed files and stays readable on the committed data", () => {
    const r = dataFreshness(holdings as { asOf?: string }, universe as Record<string, { mcAt?: string }>, "2026-12-07");
    expect(r.map((x) => x.name)).toEqual(["etf_holdings", "universe"]);
    expect(r[0].asOf).toBe((holdings as { asOf: string }).asOf);
    for (const x of r) expect(x.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("the universe's stamp lags its run", () => {
  it("a Friday stamp from a Sunday run isn't stale the day after the next run is due", () => {
    // mcAt Fri Nov 27 (run Sun Nov 29); next run Sun Dec 6; its PR lands Tue Dec 8 → still fresh.
    expect(UNIVERSE_STAMP_LAG_DAYS).toBe(3);
    const u = { A: { mcAt: "2026-11-27" } };
    expect(dataFreshness({ asOf: "2026-11-29" }, u, "2026-12-08")[1]).toMatchObject({ ageDays: 11, stale: false });
    expect(dataFreshness({ asOf: "2026-11-29" }, u, "2026-12-10")[1].stale).toBe(false);
    expect(dataFreshness({ asOf: "2026-11-29" }, u, "2026-12-11")[1].stale).toBe(true);
  });

  it("a holiday-Thursday stamp (Good Friday 2027) gets the same room as its run", () => {
    const u = { A: { mcAt: "2027-03-25" } }; // run Sun Mar 28
    expect(dataFreshness({ asOf: "2027-03-28" }, u, "2027-04-07")[1].stale).toBe(false);
    expect(dataFreshness({ asOf: "2027-03-28" }, u, "2027-04-08")).toEqual([
      { name: "etf_holdings", asOf: "2027-03-28", ageDays: 11, stale: true },
      { name: "universe", asOf: "2027-03-25", ageDays: 14, stale: true },
    ]);
  });
});

describe("healthData (the /api/health fields)", () => {
  it("leaves `stale` out when everything is fresh", () => {
    expect(healthData({ asOf: "2026-11-29" }, { A: { mcAt: "2026-11-27" } }, "2026-12-07")).toEqual({
      data: [
        { name: "etf_holdings", asOf: "2026-11-29", ageDays: 8, stale: false },
        { name: "universe", asOf: "2026-11-27", ageDays: 10, stale: false },
      ],
    });
  });

  it("names only the stale files", () => {
    expect(healthData({ asOf: "2026-11-01" }, { A: { mcAt: "2026-11-27" } }, "2026-12-05").stale).toEqual(["etf_holdings"]);
    expect(healthData({}, {}, "2026-12-05").stale).toEqual(["etf_holdings", "universe"]);
  });
});

describe("the committed data landed (0146)", () => {
  // The Dec 6 refresh (#285) sat green and armed for 3 days. With main's Nov 29 holdings, /api/health would name
  // them stale from Dec 10. Data only ever gets newer, so this stays true once the refresh lands.
  it("main's holdings and universe are both fresh on 2026-12-10", () => {
    const r = healthData(holdings as { asOf?: string }, universe as Record<string, { mcAt?: string }>, "2026-12-10");
    expect(r.stale).toBeUndefined();
    expect((holdings as { asOf: string }).asOf >= "2026-12-06").toBe(true);
  });
});
