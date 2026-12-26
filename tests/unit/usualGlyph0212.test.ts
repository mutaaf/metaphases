import { describe, expect, it } from "vitest";
import { glyphSession, shownSession } from "../../shared/contestedTime";

// 0212: a company date that names no session (WFC Jan 14) comes back as `{session: "", usual: "bmo"}`. The sheet's
// own line says "usually before the open" and the calendar tile draws the habit, so the phone surfaces that draw a
// glyph draw it too, marked as usual (never as the company's word). Anything with a session is unchanged.
describe("glyphSession", () => {
  const wfc = { date: "2027-01-14", session: "" as const, usual: "bmo" as const, confirmed: "https://example.com/wfc" };

  it("draws the usual time when the company named no session", () => {
    expect(shownSession(wfc)).toBe("");
    expect(glyphSession(wfc)).toEqual({ h: "bmo", usual: true });
    expect(glyphSession({ ...wfc, usual: "amc" })).toEqual({ h: "amc", usual: true });
  });

  it("leaves a stated session alone, even with a stray usual", () => {
    expect(glyphSession({ ...wfc, session: "amc" })).toEqual({ h: "amc", usual: false });
    expect(glyphSession({ ...wfc, session: "bmo", usual: undefined })).toEqual({ h: "bmo", usual: false });
  });

  it("never turns a contested time into the habit", () => {
    const contested = { date: "2027-01-14", session: "amc" as const, usual: "bmo" as const, nasdaq: { date: "2027-01-14", session: "bmo" as const } };
    expect(glyphSession(contested)).toEqual({ h: "", usual: false });
  });

  it("no session and no habit stays Time TBD", () => {
    expect(glyphSession({ ...wfc, usual: undefined })).toEqual({ h: "", usual: false });
    expect(glyphSession(null)).toEqual({ h: "", usual: false });
  });
});

describe("glyphSession guards (0212 review)", () => {
  const base = { date: "2027-01-14", session: "" as const, usual: "bmo" as const };
  it.each([["projected", { projected: true as const }], ["feedDay", { feedDay: "2027-01-13" }], ["closed", { closed: "a weekend" }], ["overdue", { overdue: true as const }], ["undated", { undated: true as const }], ["status", { status: "checking" }]])(
    "a stale %s body never draws the habit", (_k, extra) => {
      expect(glyphSession({ ...base, ...extra })).toEqual({ h: "", usual: false });
    });
});
