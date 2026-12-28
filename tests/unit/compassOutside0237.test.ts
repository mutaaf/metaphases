import { describe, expect, it } from "vitest";
import { classifyOutside, outsideLine } from "../../src/lib/compassUnknown";
import type { TickerResponse } from "../../shared/types";

// 0237: Compass said "We don't follow KBH yet" although KB Home has a full sheet; its next report (Mar 22) is
// just after the two-month window. Window here: today Dec 28 → Feb 25.
const T = "2026-12-28", TO = "2027-02-25";
const profile = { name: "KB Home" } as TickerResponse["profile"];
const next = (n: Partial<NonNullable<TickerResponse["next"]>>) => ({ date: "", session: "", quarter: 1, year: 2027, epsE: null, revE: null, ...n }) as TickerResponse["next"];
const sheet = (p: Partial<Pick<TickerResponse, "profile" | "next" | "history">>) => ({ profile: null, next: null, history: [], ...p }) as Pick<TickerResponse, "profile" | "next" | "history">;

describe("0237: why a non-universe holding has no row in Compass", () => {
  it("a projected report after the window: 'doesn't report in the next two months', with the date", () => {
    const k = classifyOutside(sheet({ profile, next: next({ date: "2027-03-22", session: "amc", projected: true }) }), null, T, TO);
    expect(k).toEqual({ kind: "later", date: "2027-03-22", projected: true });
    expect(outsideLine("KBH", k, TO)).toBe("KBH doesn't report by Feb 25 (next: around Mar 22).");
  });
  it("a confirmed report after the window drops 'around'", () => {
    expect(outsideLine("KBH", classifyOutside(sheet({ profile, next: next({ date: "2027-03-22", session: "amc" }) }), null, T, TO), TO)).toBe("KBH doesn't report by Feb 25 (next: Mar 22).");
  });
  it("a report inside the window that the calendar doesn't list (not a tracked company) is named, and its money isn't counted", () => {
    const k = classifyOutside(sheet({ profile, next: next({ date: "2027-02-08", session: "amc", projected: true }) }), null, T, TO);
    expect(k.kind).toBe("unlisted");
    expect(outsideLine("GTM", k, TO)).toBe("GTM reports around Feb 8, but it isn't in this list, so its money isn't counted above.");
  });
  it("a sheet with no next date (undated, overdue, or none) says the date isn't found, never 'not followed'", () => {
    expect(outsideLine("KBH", classifyOutside(sheet({ profile, next: next({ undated: true, around: "mid-March" }) }), null, T, TO), TO)).toBe("We haven't found KBH's next report date yet. It usually reports mid-March.");
    expect(classifyOutside(sheet({ profile, next: next({ date: "2026-12-20", overdue: true }) }), null, T, TO).kind).toBe("undated");
    expect(classifyOutside(sheet({ profile }), null, T, TO).kind).toBe("undated");
    expect(classifyOutside(sheet({ history: [{}] as TickerResponse["history"] }), null, T, TO).kind).toBe("undated");
  });
  it("nothing anywhere (no profile, no next, no history) is the only 'unfollowed' case", () => {
    const k = classifyOutside(sheet({}), null, T, TO);
    expect(k.kind).toBe("unfollowed");
    expect(outsideLine("ZZZZ", k, TO)).toBeNull();
  });
  it("still loading says nothing; a failed read says we couldn't look, not that we don't follow", () => {
    expect(classifyOutside(null, null, T, TO).kind).toBe("pending");
    expect(outsideLine("KBH", { kind: "pending" }, TO)).toBeNull();
    const k = classifyOutside(null, "HTTP 503", T, TO);
    expect(outsideLine("KBH", k, TO)).toBe("We couldn't look up KBH's next report just now.");
  });

  it("review: an empty sheet from a Finnhub outage is 'couldn't look up', never 'not followed'", () => {
    const k = classifyOutside({ ...sheet({}), warnings: ["Company profile unavailable.", "Upcoming date unavailable."] }, null, T, TO);
    expect(k.kind).toBe("unreached");
    // An unknown symbol's normal warnings (no Nasdaq dates, no prices) don't count as an outage.
    expect(classifyOutside({ ...sheet({}), warnings: ["Past report dates unavailable — reaction history skipped.", "Price history unavailable — setup grade skipped."] }, null, T, TO).kind).toBe("unfollowed");
    // A live quote alone means the symbol exists.
    expect(classifyOutside({ ...sheet({}), quote: { price: 10 } as TickerResponse["quote"] }, null, T, TO).kind).toBe("undated");
  });
  it("review: a report from yesterday awaiting figures says nothing here (its sheet says it)", () => {
    expect(classifyOutside(sheet({ profile, next: next({ date: "2026-12-27", session: "amc", status: "results-pending" }) }), null, T, TO).kind).toBe("recent");
    expect(outsideLine("KBH", { kind: "recent" }, TO)).toBeNull();
  });
  it("review: while the calendar is partial, an in-window date isn't called 'not in this list' yet", () => {
    expect(classifyOutside(sheet({ profile, next: next({ date: "2027-02-08", session: "amc" }) }), null, T, TO, true).kind).toBe("pending");
    // After the window it's still said: the calendar's state can't change that.
    expect(classifyOutside(sheet({ profile, next: next({ date: "2027-03-22", session: "amc" }) }), null, T, TO, true).kind).toBe("later");
  });

  it("live check: a sheet carrying last week's report (figures in) still names the next date", () => {
    const jr = { date: "2026-12-22", session: "amc", quarter: 4, year: 2026, epsE: null, epsA: 1.07, currency: "USD", periodEnd: "2026-11" } as TickerResponse["justReported"];
    const k = classifyOutside({ ...sheet({ profile, next: next({ date: "2027-03-22", session: "amc", projected: true }) }), justReported: jr }, null, T, TO);
    expect(outsideLine("KBH", k, TO)).toBe("KBH doesn't report by Feb 25 (next: around Mar 22).");
  });
});
