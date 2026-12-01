import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0131 (critic 2026-12-01): a cold read whose company-dated figures didn't load warns "Figures for <day> didn't load"
// (0129). The season strip still headlined "262 S&P 500 reports · 84% beat" as fact while 44 reports' figures were
// missing. Totals built from such a day say "at least" and "partial" until the retry fills it; the calendar still
// lists the day's rows (it loaded). Clock frozen at Sat 2026-10-31; Oct 22's 44 graded reports lose their figures while
// `cold` holds (the fixture's own failed days are cleared so only this one counts).
const DAY = "2026-10-22";
const fx = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8"));

let cold = true;
test.beforeEach(async ({ page }) => {
  cold = true;
  await page.route("**/api/calendar**", (r) => {
    const u = new URL(r.request().url());
    const from = u.searchParams.get("from") ?? "", to = u.searchParams.get("to") ?? "";
    const body = fx(to < "2026-11-07" ? "calendar-2026-10.json" : "calendar-2026-11.json");
    body.warnings = [];
    if (cold && from <= DAY && DAY <= to) {
      body.events = body.events.map((e: { d: string; eA: number | null }) => (e.d === DAY && e.eA != null ? { ...e, eA: null, rA: null, o: "https://example.com/ir", fu: 1 } : e));
      body.warnings = [`Figures for ${DAY} didn't load — showing the rest.`];
    }
    return r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
});

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`the season strip says "at least" and "partial" while a day's figures are missing, then settles (${size.width})`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("./");
    const s = page.locator(".season-slim");
    await expect(s).toContainText("partial: 1 trading day didn't fully load");
    await expect(s.locator("b").first()).toHaveText(/^at least /);
    // The quiet retry (0026) comes at 4 s and 12 s; hand it fresh figures now so a slow runner still sees it settle.
    cold = false;
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath(`figurespartial-strip-${size.width}.png`) });
    // The retry reads the range again; its figures are back, so the count is whole.
    await expect(s).not.toContainText("partial", { timeout: 15_000 });
    await expect(s.locator("b").first()).not.toHaveText(/at least/);
  });
}

test("Retrace says its counts are partial while a day's figures are missing, and the scoreboard is a floor", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./retrace");
  await expect(page.getByText(/Partial: 1 trading day didn't fully load \(some reports' figures are missing\)/)).toBeVisible();
  const sb = page.locator("section.season");
  await expect(sb.locator(".season-partial").first()).toContainText(/Partial: 1 trading day didn't fully load/);
  await expect(sb.locator(".season-stats b").first()).toContainText(/at least/i);
  await page.screenshot({ path: test.info().outputPath("figurespartial-retrace-390.png"), fullPage: true });
});

test("the calendar still lists the day's rows: a figures-only day is never marked as a day that didn't load", async ({ page }) => {
  await page.goto(`./?d=${DAY}&day=${DAY}`);
  const drawer = page.locator(".drawer[role=dialog]");
  await expect(drawer.locator(".erow").first()).toBeVisible();
  await expect(drawer).not.toContainText("didn't load, so we can't say who reports");
});
