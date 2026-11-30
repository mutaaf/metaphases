import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0129: a past company-dated row whose figures couldn't be read on this load (`fu`, the worker names its day in a
// warning) says "Figures didn't load", never "No figures yet", and the page says it's asking again. Clock frozen at
// Sat 2026-10-31; ADM is an existing universe symbol given a made-up company-dated Oct 27 row.
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");
const DAY = "2026-10-27";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/calendar**", (r) => {
    const to = new URL(r.request().url()).searchParams.get("to") ?? "";
    if (to >= "2026-11-07") return r.fulfill({ contentType: "application/json", body: fx("calendar-2026-11.json") });
    const body = JSON.parse(fx("calendar-2026-10.json"));
    body.events = body.events.filter((e: { s: string }) => e.s !== "ADM");
    body.events.push({ s: "ADM", d: DAY, h: "bmo", q: 3, y: 2026, eE: 1.84, eA: null, rE: 22e9, rA: null, t: 1, o: "https://example.com/adm", fu: 1 });
    body.warnings = [...(body.warnings ?? []), `Figures for ${DAY} didn't load — showing the rest.`];
    r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
});

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`drawer at ${size.width}: a company-dated report whose figures didn't load says so, never "No figures yet"`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto(`./?d=${DAY}&day=${DAY}`);
    const drawer = page.locator(".drawer[role=dialog]");
    const row = drawer.locator(".erow", { hasText: "ADM" });
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId("figures-unread")).toHaveText("Figures didn't load");
    await expect(row).not.toContainText("No figures yet");
    await expect(row.locator("[class*='res-']")).toHaveCount(0);
    // The day's rows loaded: the drawer lists them, it doesn't call the day missing.
    await expect(drawer).not.toContainText("didn't load, so we can't say who reports");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath(`figuresunread-drawer-${size.width}.png`) });
  });
}

test("the month tile names it as figures that didn't load, not upcoming", async ({ page }) => {
  await page.goto(`./?d=${DAY}`);
  const tile = page.locator(".tbtn[aria-label*='Archer']").first();
  await expect(tile).toHaveAttribute("aria-label", /figures didn't load/);
  await expect(tile).not.toHaveAttribute("aria-label", /upcoming/);
});
