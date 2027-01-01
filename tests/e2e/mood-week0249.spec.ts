// 0249: the calm Market Mood line says "Reports this week will set the tone" only when the calendar has reports this
// week. An empty week says so and names the next report day. (Frozen clock: Sat Oct 31, so "this week" is Nov 2–6.)
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8"));
const SHOTS = process.env.SHOTS_DIR;
test.use({ lens: "everyday" });

const calm = () => { const m = fx("macro.json"); m.mood.score = 50; m.mood.label = "Neutral"; return JSON.stringify(m); };

for (const size of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`an empty week names the next report day (${size.width}px)`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.route("**/api/macro", (r) => r.fulfill({ contentType: "application/json", body: calm() }));
    await page.route("**/api/calendar**", (r) => {
      const u = new URL(r.request().url());
      const body = fx("calendar-2026-11.json");
      // Nothing until Mon Nov 9: the week of Nov 2 has no reports.
      body.events = body.events.filter((e: { d: string }) => e.d >= "2026-11-09");
      body.from = u.searchParams.get("from"); body.to = u.searchParams.get("to"); body.warnings = [];
      for (const k of ["loadingDays", "warming", "uncheckedDays"]) delete body[k];
      r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.goto("./today");
    const story = page.locator(".story");
    await expect(story).toHaveClass(/story-mood/);
    await expect(story.locator(".st-line")).toHaveText("Neither scared nor greedy. No reports in the week ahead; the next ones are on Mon, Nov 9.");
    await expect(story).not.toContainText("this week will set the tone");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/0249-empty-${size.width}.png` });
  });
}

test("a busy week reads as before", async ({ page }) => {
  await page.route("**/api/macro", (r) => r.fulfill({ contentType: "application/json", body: calm() }));
  await page.goto("./today");
  await expect(page.locator(".story.story-mood .st-line")).toHaveText("Neither scared nor greedy. Reports this week will set the tone.");
});
