import { test, expect } from "./fixtures";

// 0074 / 0132: Compass "Week by week" draws each week's bar to scale, and a portfolio that spans many report
// weeks scrolls inside its card instead of widening the phone page. Clock frozen at Sat Oct 31, 2026.
// Seven direct holdings, one per week from Nov 2 to Dec 14, with very different dollar amounts.
const HOLD = [
  { s: "ZWA", d: "2026-11-03", v: 8000 },
  { s: "ZWB", d: "2026-11-10", v: 183 },
  { s: "ZWC", d: "2026-11-17", v: 4000 },
  { s: "ZWD", d: "2026-11-24", v: 2000 },
  { s: "ZWE", d: "2026-12-01", v: 600 },
  { s: "ZWF", d: "2026-12-08", v: 6000 },
  { s: "ZWG", d: "2026-12-15", v: 1000 },
];

test.beforeEach(async ({ page }) => {
  const events = HOLD.map((h) => ({ s: h.s, d: h.d, h: "amc", q: 3, y: 2026, eE: 0.5, eA: null, rE: null, rA: null, t: 0 }));
  await page.route("**/api/calendar**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ from: "2026-10-26", to: "2026-12-25", events, warnings: [] }) }));
  await page.addInitScript((holdings) => {
    const k = "metaphases:v1";
    const cur = JSON.parse(localStorage.getItem(k) || "{}");
    localStorage.setItem(k, JSON.stringify({ ...cur, holdings }));
  }, HOLD.map(({ s, v }) => ({ s, v })));
});

const bars = async (page: import("@playwright/test").Page) =>
  page.locator(".wk-bar").evaluateAll((els) => els.map((el) => ({
    fill: el.querySelector(".wk-fill")!.getBoundingClientRect(),
    track: (el.querySelector(".wk-track") ?? el.querySelector(".wk-fill")!.parentElement!).getBoundingClientRect(),
    label: el.querySelector("b")!.getBoundingClientRect(),
  }))).then((b) => b.map((x, i) => ({ ...x, dollars: HOLD[i].v }))); // one holding per week, in date order

for (const [w, h] of [[390, 844], [360, 800], [1440, 900]] as const) {
  test(`Compass week bars are drawn to scale and stay inside the page (${w}×${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ reducedMotion: "reduce" }); // reduced motion still shows the final heights
    await page.goto("./compass");
    await expect(page.locator(".wk-bar")).toHaveCount(7);
    const b = await bars(page);
    const max = Math.max(...b.map((x) => x.dollars));
    const tallest = Math.max(...b.map((x) => x.fill.height));
    expect(tallest).toBeGreaterThanOrEqual(150);
    for (const x of b) {
      expect(Math.abs(x.fill.height - (x.dollars / max) * x.track.height)).toBeLessThanOrEqual(4);
      expect(x.label.top).toBeGreaterThanOrEqual(x.fill.bottom - 0.5); // the $ label sits under its bar
    }
    // An $8K week and a $183 week no longer look the same.
    expect(b[0].fill.height).toBeGreaterThan(b[1].fill.height * 10);
    // No horizontal page scroll once a portfolio spans seven weeks; the strip scrolls inside its own card.
    expect(await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])).toEqual([w, w]);
    // Every Compass card keeps the page gutter; on a phone the week strip really is wider than its box.
    const gutter = w < 760 ? 16 : 0;
    for (const right of await page.locator(".compass > *").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right))) expect(right).toBeLessThanOrEqual(w - gutter + 0.5);
    if (w < 760) expect(await page.locator(".wk-bars").evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await page.locator(".wk-bars").scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`compass-weeks-${w}.png`) });
  });
}

test("Compass week bars grow to their final heights with motion on (390×844)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./compass");
  await expect(page.locator(".wk-bar")).toHaveCount(7);
  await expect.poll(async () => Math.max(...(await bars(page)).map((x) => x.fill.height)), { timeout: 5000 }).toBeGreaterThanOrEqual(150);
});

test("Compass says so plainly when no holding has a dated report in the window (390×844)", async ({ page }) => {
  await page.route("**/api/calendar**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ from: "2026-10-26", to: "2026-12-25", events: [], warnings: [] }) }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./compass");
  await expect(page.getByTestId("wk-empty")).toHaveText("None of your holdings has a dated report in the next nine weeks.");
  await expect(page.locator(".wk-bars")).toHaveCount(0);
});
