import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0166: the recorded /api/macro ends FRED's schedule at Dec 23 (knownThrough), then nothing until the Jan 27 FOMC.
// Days in that stretch say the dates aren't published yet; days FRED covers, and a failed FRED read, never do.
// Clock frozen at Sat 2026-10-31.
const LINE = "aren't published yet";
const fx = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8"));

// The recorded calendars stop in November: answer later weeks as loaded and empty, so the views render.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/calendar**", (r) => {
    const u = new URL(r.request().url());
    const from = u.searchParams.get("from") ?? "", to = u.searchParams.get("to") ?? "";
    const body = fx(to < "2026-11-07" ? "calendar-2026-10.json" : "calendar-2026-11.json");
    if (from > "2026-11-30") Object.assign(body, { from, to, events: [], warnings: [], uncheckedDays: [] });
    return r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
});

async function view(page: import("@playwright/test").Page, d: string, v: "day" | "week") {
  await page.goto(`./?d=${d}&view=${v}`);
  const btn = page.getByRole("button", { name: `${v} view` });
  if (await btn.isVisible()) await btn.click();
}

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test.describe(`at ${size.width}`, () => {
    test.beforeEach(async ({ page }) => { await page.setViewportSize(size); });

    test("the week of Jan 4 says the economic dates aren't published yet, never a blank", async ({ page }) => {
      await view(page, "2027-01-04", "week");
      const line = page.getByTestId("macro-unpub");
      await expect(line).toHaveCount(1);
      await expect(line).toContainText("From Thu, Dec 24: jobs, inflation and retail-sales dates for this stretch aren't published yet.");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    test("the Jan 4 week's brief says the dates aren't published, never 'No major economic releases'", async ({ page }) => {
      await view(page, "2027-01-04", "week");
      const brief = page.locator(".brief");
      if ((await brief.locator(".brief-head").getAttribute("aria-expanded")) !== "true") await brief.locator(".brief-head").click();
      await expect(brief.getByTestId("brief-macro-unpub")).toHaveText("Jobs, inflation and retail-sales dates for this stretch aren't published yet.");
      await expect(brief).not.toContainText("No major economic releases");
    });

    test("on Dec 14, with jobs and CPI past, the strip says the next ones aren't published yet, before the FOMC", async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-12-14T15:00:00-05:00"));
      await page.goto("./");
      await expect(page.locator(".macro-events .macro-ev .ev-name")).toHaveText(["PCE inflation", "GDP growth", "Next jobs & CPI", "FOMC decision"]);
      await expect(page.locator(".macro-ev-unpub")).toContainText("not published yet");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    test("a January day view says it once; Dec 23 (PCE and GDP) and the Dec 14 week don't", async ({ page }) => {
      await view(page, "2027-01-05", "day");
      await expect(page.locator(".dayview").getByTestId("macro-unpub")).toHaveText("Jobs, inflation and retail-sales dates for this stretch aren't published yet.");
      await view(page, "2026-12-23", "day");
      await expect(page.locator(".dayview")).toContainText("PCE inflation");
      await expect(page.getByTestId("macro-unpub")).toHaveCount(0);
      await view(page, "2026-12-14", "week");
      await expect(page.locator(".grid.week")).toBeVisible();
      await expect(page.getByTestId("macro-unpub")).toHaveCount(0);
    });

    test("the strip's 60-day list marks where FRED's schedule ends", async ({ page }) => {
      await page.goto("./");
      await expect(page.locator(".macro-ev-unpub")).toHaveCount(0); // Nov 6 jobs is still ahead
      await page.locator(".macro").getByRole("button", { name: /Expand/ }).click();
      const row = page.locator(".macro-list li.ml-unpub");
      await expect(row).toContainText(/Dec 24/i);
      await expect(row).toContainText(LINE);
      // It sits after the last known date (Dec 23), not before it.
      const dates = await page.locator(".macro-list li .ml-date").allTextContents();
      expect(dates.slice(-3).map((d) => d.toLowerCase())).toEqual(["dec 23", "dec 23", "dec 24"]);
    });
  });
}

test("a failed FRED read shows its own warning only, never the line", async ({ page }) => {
  const m = fx("macro.json");
  m.knownThrough = null;
  m.events = m.events.filter((e: { key: string }) => e.key === "fomc");
  m.warnings = ["Some economic release dates couldn't be loaded."];
  await page.route("**/api/macro", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(m) }));
  await view(page, "2027-01-05", "day");
  await expect(page.locator(".dayview")).toBeVisible();
  await expect(page.getByTestId("macro-unpub")).toHaveCount(0);
  await view(page, "2027-01-04", "week");
  await expect(page.getByTestId("macro-unpub")).toHaveCount(0);
});
