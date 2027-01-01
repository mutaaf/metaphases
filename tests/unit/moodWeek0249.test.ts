// 0249: Market Mood's calm line may only say "reports this week" when the calendar has reports this week.
import { describe, expect, it } from "vitest";
import { moodPlain, weekEndOf, weekFromCalendar, weekReports } from "../../shared/plain";

const ev = (...d: string[]) => d.map((x) => ({ d: x }));

describe("0249 mood line follows the week's reports", () => {
  it("the week ends on Friday; a weekend looks at the week ahead", () => {
    expect(weekEndOf("2026-12-31")).toBe("2027-01-01");
    expect(weekEndOf("2026-12-28")).toBe("2027-01-01");
    expect(weekEndOf("2027-01-01")).toBe("2027-01-01");
    expect(weekEndOf("2026-10-31")).toBe("2026-11-06");
    expect(weekEndOf("2026-11-01")).toBe("2026-11-06");
  });

  it("the holiday week of Dec 28 with no reports names the next report day (Tue, Jan 5)", () => {
    const w = weekReports(ev("2027-01-05", "2027-01-06", "2027-01-07"), "2026-12-31");
    expect(w).toEqual({ today: "2026-12-31", count: 0, next: "2027-01-05" });
    const { line } = moodPlain(50, w);
    expect(line).not.toMatch(/this week will set the tone/);
    expect(line).toBe("Neither scared nor greedy. No reports this week; the next ones are on Tue, Jan 5.");
  });

  it("a busy week reads as before (the frozen 2026-10-31 Saturday looks at Nov 2–6)", () => {
    const w = weekReports(ev("2026-11-03", "2026-11-04"), "2026-10-31");
    expect(w.count).toBe(2);
    expect(moodPlain(50, w).line).toBe("Neither scared nor greedy. Reports this week will set the tone.");
  });

  it("an empty weekend window says the week ahead, and no next day means no date", () => {
    expect(moodPlain(50, weekReports(ev("2026-11-10"), "2026-10-31")).line).toBe("Neither scared nor greedy. No reports in the week ahead; the next ones are on Tue, Nov 10.");
    expect(moodPlain(50, weekReports([], "2026-12-31")).line).toBe("Neither scared nor greedy. No reports this week.");
  });

  it("a week the calendar couldn't read is unknown, never empty or busy", () => {
    const w = weekReports([], "2026-12-31", ["2027-01-01"]);
    expect(w.count).toBeNull();
    expect(moodPlain(50, w).line).toBe("Neither scared nor greedy. The next reports will set the tone.");
    expect(moodPlain(50).line).toBe("Neither scared nor greedy. The next reports will set the tone.");
    // A failed day outside the week doesn't blind it.
    expect(weekReports([], "2026-12-31", ["2027-01-05"]).count).toBe(0);
  });

  it("no band claims reports this week when the week has none", () => {
    const empty = weekReports(ev("2027-01-05"), "2026-12-31");
    for (let s = 0; s <= 100; s++) {
      for (const w of [empty, null, weekReports([], "2026-12-31", ["2026-12-31"])]) {
        const { headline, line } = moodPlain(s, w);
        // Only the empty-week sentence itself ("No reports this week") may mention this week.
        expect(`${headline} ${line}`.replace(/No reports this week/, "")).not.toMatch(/this week/i);
      }
    }
  });

  it("reads a calendar answer the way Today and the story card both ask for it", () => {
    const base = { from: "2026-12-31", to: "2027-01-09", events: ev("2027-01-05", "2027-01-06"), warnings: [] as string[] };
    expect(weekFromCalendar(base, "2026-12-31")).toEqual({ today: "2026-12-31", count: 0, next: "2027-01-05" });
    expect(weekFromCalendar(null, "2026-12-31")).toBeNull();
    expect(weekFromCalendar({ ...base, warnings: ["Couldn't load 2027-01-01 — showing the rest."] }, "2026-12-31")!.count).toBeNull();
    expect(weekFromCalendar({ ...base, warnings: ["Couldn't load 2027-01-07 — showing the rest."] }, "2026-12-31")!.count).toBe(0);
    expect(weekFromCalendar({ ...base, warnings: ["Something went wrong"] }, "2026-12-31")!.count).toBeNull();
    expect(weekFromCalendar({ ...base, loadingDays: ["2026-12-31"] }, "2026-12-31")!.count).toBeNull();
    expect(weekFromCalendar({ ...base, warming: ["2027-01-01"] }, "2026-12-31")!.count).toBeNull();
    // An answer that stops before Friday can't call the week empty.
    expect(weekFromCalendar({ ...base, to: "2026-12-31" }, "2026-12-31")!.count).toBeNull();
    // A Saturday whose answer starts Monday (the frozen fixture) knows the week; one starting Tuesday doesn't.
    expect(weekFromCalendar({ ...base, from: "2026-11-02", to: "2026-12-04", events: ev("2026-11-03") }, "2026-10-31")!.count).toBe(1);
    expect(weekFromCalendar({ ...base, from: "2026-11-03", to: "2026-12-04", events: ev("2026-11-09") }, "2026-10-31")!.count).toBeNull();
    // A busy week stays busy even with a failed day in it.
    expect(weekFromCalendar({ ...base, events: ev("2026-12-31"), warnings: ["Couldn't load 2027-01-01"] }, "2026-12-31")!.count).toBe(1);
  });

  it("self-review: holiday placeholders and passed projections aren't reports, and a hole before the next day names none", () => {
    // A projection onto New Year's Day (c) doesn't make the week busy, nor MLK Day the next report day.
    expect(weekReports([{ d: "2027-01-01", c: "New Year's Day" }, { d: "2027-01-05" }], "2026-12-31")).toEqual({ today: "2026-12-31", count: 0, next: "2027-01-05" });
    expect(weekReports([{ d: "2027-01-18", c: "MLK Day" }, { d: "2027-01-19" }], "2027-01-11").next).toBe("2027-01-19");
    expect(weekReports([{ d: "2026-12-31", od: true }], "2026-12-31").count).toBe(0);
    // Mon Jan 4 didn't load: Tue Jan 5 may not be the next report day.
    const base = { from: "2026-12-31", to: "2027-01-09", events: ev("2027-01-05"), warnings: ["Couldn't load 2027-01-04 — showing the rest."] };
    const w = weekFromCalendar(base, "2026-12-31")!;
    expect(w).toEqual({ today: "2026-12-31", count: 0, next: null });
    expect(moodPlain(50, w).line).toBe("Neither scared nor greedy. No reports this week.");
    // Overseas names still pending: an empty week is unknown; a busy one stays busy.
    expect(weekFromCalendar({ ...base, warnings: [], pending: 3 }, "2026-12-31")!.count).toBeNull();
    expect(weekFromCalendar({ ...base, warnings: [], pending: 3, events: ev("2027-01-01") }, "2026-12-31")!.count).toBe(1);
  });
});
