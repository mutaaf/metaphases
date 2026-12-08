import { describe, expect, it } from "vitest";
import { cleanTime, keepTime, TIME_FILTERS, timeWords, timeFilterLabel } from "../../src/lib/timeFilter";
import { loadState } from "../../src/lib/store";

// 0008: a report whose time of day nobody has announced (16% of a peak fortnight) must be explained, and findable.
// The calendar gets a "Time of day" filter with a "Not announced" option, and a tile's accessible name says
// "time not announced" rather than the terse "time tbd".
describe("keepTime (0008)", () => {
  it("no time filter keeps every session", () => {
    for (const h of ["bmo", "dmh", "amc", ""] as const) expect(keepTime("", h)).toBe(true);
  });
  it("'tba' keeps only rows with no session", () => {
    expect(keepTime("tba", "")).toBe(true);
    for (const h of ["bmo", "dmh", "amc"] as const) expect(keepTime("tba", h)).toBe(false);
  });
  it("a session keeps only that session", () => {
    expect(keepTime("bmo", "bmo")).toBe(true);
    expect(keepTime("bmo", "amc")).toBe(false);
    expect(keepTime("amc", "")).toBe(false);
    expect(keepTime("dmh", "dmh")).toBe(true);
  });
  it("an unknown saved value (an older or hand-edited save) filters nothing", () => {
    expect(keepTime("noon" as never, "amc")).toBe(true);
  });
  it("offers Any time first and Time TBD last: one name for chip, button and the drawer's heading", () => {
    expect(TIME_FILTERS[0].key).toBe("");
    expect(TIME_FILTERS.at(-1)).toMatchObject({ key: "tba", label: "Time TBD" });
    expect(timeFilterLabel("tba")).toBe("Time TBD");
    expect(timeFilterLabel("")).toBe("");
    expect(timeFilterLabel("amc")).toBe("After close");
  });
});

describe("timeWords (0008)", () => {
  it("names a known session as before", () => {
    expect(timeWords({ h: "amc" })).toBe("after close");
    expect(timeWords({ h: "bmo", hs: "n" })).toBe("before open (expected)");
  });
  it("a blank session reads 'time not announced', never 'time tbd'", () => {
    expect(timeWords({ h: "" })).toBe("time not announced");
  });
  it("a session held back for a re-check (0114) or contested by the two calendars (0062) isn't 'not announced'", () => {
    expect(timeWords({ h: "", hu: 1, fh: "amc" })).toBe("time being checked");
    expect(timeWords({ h: "", fh: "amc" })).toBe("time unconfirmed");
  });
});

describe("saved prefs (0008)", () => {
  it("an older save without a time filter loads with none", () => {
    const s = loadState(JSON.stringify({ prefs: { filter: "sp500", sector: "" }, wv: 2 }));
    expect(s.prefs.time).toBe("");
    expect(s.prefs.filter).toBe("sp500");
  });
  it("a saved value that isn't a filter loads as none, so nothing reads as narrowed", () => {
    expect(loadState(JSON.stringify({ prefs: { time: "noon" }, wv: 2 })).prefs.time).toBe("");
    expect(loadState(JSON.stringify({ prefs: { time: "tba" }, wv: 2 })).prefs.time).toBe("tba");
    expect(cleanTime(undefined)).toBe("");
  });
});
