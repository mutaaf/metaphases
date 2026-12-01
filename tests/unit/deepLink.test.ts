// 0025: a shared link renders what was shared; the "How do you invest?" picker never covers it.
import { describe, expect, it } from "vitest";
import { isDeepLink, sharedDaySearch } from "../../src/lib/deepLink";

describe("isDeepLink (0025)", () => {
  it("treats shared surfaces as deep links", () => {
    expect(isDeepLink("/t/WES", "")).toBe(true);
    expect(isDeepLink("/t/brk.b", "")).toBe(true);
    expect(isDeepLink("/", "?t=QCOM")).toBe(true);
    expect(isDeepLink("/check", "")).toBe(true);
    expect(isDeepLink("/check", "?text=%24UBER")).toBe(true);
    expect(isDeepLink("/today", "")).toBe(true);
    expect(isDeepLink("/w/abc", "")).toBe(true);
  });
  it("treats a shared day drawer (?day=) as a deep link (0065)", () => {
    expect(isDeepLink("/", "?day=2026-11-17")).toBe(true);
    expect(isDeepLink("/", "?day=2026-11-02&utm=x")).toBe(true);
    expect(isDeepLink("/", "?day=")).toBe(false);
    expect(isDeepLink("/", "?day=tuesday")).toBe(false);
    expect(isDeepLink("/", "?day=2026-13-45")).toBe(false);
    expect(isDeepLink("/", "?day=2026-02-30")).toBe(false);
    expect(isDeepLink("/", "?day=2028-02-29")).toBe(true);
    expect(isDeepLink("/compass", "?day=2026-11-17")).toBe(false);
  });
  it("keeps the picker for a plain first visit", () => {
    expect(isDeepLink("/", "")).toBe(false);
    expect(isDeepLink("/", "?utm=x")).toBe(false);
    expect(isDeepLink("/", "?t=")).toBe(false);
    expect(isDeepLink("/compass", "")).toBe(false);
    expect(isDeepLink("/t/", "")).toBe(false);
    // Only what App.tsx actually opens as a sheet counts.
    expect(isDeepLink("/t/123", "")).toBe(false);
    expect(isDeepLink("/t/ABCDEFGHIJK", "")).toBe(false);
  });
});

describe("sharedDaySearch (0130)", () => {
  // A stand-in view: the calendar month of the anchor.
  const month = (a: string): [string, string] => [`${a.slice(0, 7)}-01`, `${a.slice(0, 7)}-31`];
  const week = (a: string): [string, string] => (a <= "2026-12-06" && a >= "2026-11-30" ? ["2026-11-30", "2026-12-04"] : [a, a]);
  it("moves the calendar to a shared day in any month", () => {
    expect(sharedDaySearch("?day=2026-11-24", month, "2026-12-01")).toBe("?day=2026-11-24&d=2026-11-24");
    expect(sharedDaySearch("?day=2027-01-13&utm_source=x", month, "2026-12-01")).toBe("?day=2027-01-13&utm_source=x&d=2027-01-13");
  });
  it("moves it when the link's own ?d= range doesn't hold the day in this view", () => {
    expect(sharedDaySearch("?d=2026-12-01&day=2026-12-17", week, "2026-12-01")).toBe("?d=2026-12-17&day=2026-12-17");
    expect(sharedDaySearch("?d=junk&day=2026-12-17", month, "2026-11-02")).toBe("?d=2026-12-17&day=2026-12-17");
  });
  it("leaves a day already on screen, a bad day or no day alone", () => {
    expect(sharedDaySearch("?day=2026-12-03", week, "2026-12-01")).toBeNull();
    expect(sharedDaySearch("?d=2026-12-01&day=2026-12-17", month, "2026-11-02")).toBeNull();
    expect(sharedDaySearch("?d=2026-10-15&day=2026-10-15", month, "2026-11-02")).toBeNull();
    expect(sharedDaySearch("?day=2026-13-45", month, "2026-11-02")).toBeNull();
    expect(sharedDaySearch("?day=", month, "2026-11-02")).toBeNull();
    expect(sharedDaySearch("?t=AAPL", month, "2026-11-02")).toBeNull();
    expect(sharedDaySearch("", month, "2026-11-02")).toBeNull();
  });
});
