import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0126: on Nov 29 the strip headlined "at least 61% of the S&P 500 reported · counting since Oct 28". The feed's month
// of history missed the banks and mega-caps, so the bold % read "the season is half done" when it was nearly over.
// Clock frozen at 2026-10-31 (the season opened Oct 12): here the feed has dropped everything before Oct 19, so the
// count starts after the season opened. The strip shows how many reports it counts and since when, never a share.
const GONE: string[] = [];
for (let t = Date.UTC(2026, 8, 14); t <= Date.UTC(2026, 9, 16); t += 86400000) { const d = new Date(t); if (d.getUTCDay() % 6) GONE.push(d.toISOString().slice(0, 10)); }
const goneWarning = (d: string) => `Couldn't load ${d} — our data feed no longer has reports from that far back.`;
const fx = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8"));

test.beforeEach(async ({ page }) => {
  await page.route("**/api/calendar**", async (r) => {
    const u = new URL(r.request().url());
    const from = u.searchParams.get("from") ?? "", to = u.searchParams.get("to") ?? "";
    const body = fx(to < "2026-11-07" ? "calendar-2026-10.json" : "calendar-2026-11.json");
    body.events = body.events.filter((e: { d: string }) => !GONE.includes(e.d));
    body.warnings = GONE.filter((d) => d >= from && d <= to).map(goneWarning);
    return r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
});

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`a count that starts after the season opened is never a % of the S&P 500 (${size.width})`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("./");
    const s = page.locator(".season-slim");
    await expect(s).toContainText(/\d+ S&P 500 reports since Oct 19/i);
    await expect(s).toContainText(/\d+% beat on EPS/);
    await expect(s).not.toContainText(/of the S&P 500 reported/);
    await expect(s.locator(".season-bar")).toHaveCount(0);
    // The sentence wraps to two lines at most (the eyebrow sits on its own row on a phone).
    const text = s.locator(":scope > span").last();
    const lines = await text.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight || "20")));
    expect(lines).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath(`season-share-${size.width}.png`) });
  });
}

test("the Retrace scoreboard says the count and its start, not a reported share", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./retrace");
  const s = page.locator("section.season");
  await expect(s).toContainText(/reports since Oct 19/i);
  await expect(s.locator("h4")).toContainText(/Oct 19/i);
  await expect(s).not.toContainText("last six weeks");
  await expect(s).not.toContainText(/at least/i); // every day since Oct 19 loaded: the count is whole
  await expect(s.locator(".season-track")).toHaveCount(0);
  await expect(s.locator(".season-stats")).not.toContainText(/Reported\s*(at least )?\d+%/);
  await s.screenshot({ path: test.info().outputPath("season-share-retrace-390.png") });
});
