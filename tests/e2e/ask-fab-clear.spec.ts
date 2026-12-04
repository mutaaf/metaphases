import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

// 0077: the floating "Ask" pill never sits on top of a control. At 1440×900 it used to cover the calendar
// toolbar (Next, the month label, day/week/month view) on first load, and at 390×844 the hero's "See this week".
// It steps aside while a keep-clear block (`data-fab-clear`) is under it, and comes back once that scrolls away.
// (Playwright's `click({trial: true})` passed on the covered buttons, so these tests check the topmost element.)

/** Whether the pill is visible, and the visible controls its box overlaps (none when it is hidden). */
const fabState = (page: Page) =>
  page.evaluate(() => {
    const f = document.querySelector<HTMLElement>(".ask-fab");
    if (!f) return { visible: false, hits: [] as string[] };
    const cs = getComputedStyle(f);
    const a = f.getBoundingClientRect();
    if (cs.visibility === "hidden" || cs.display === "none" || !a.width) return { visible: false, hits: [] as string[] };
    const hits: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea")) {
      if (f.contains(el)) continue;
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height || getComputedStyle(el).visibility === "hidden") continue;
      if (b.right > a.left && b.left < a.right && b.bottom > a.top && b.top < a.bottom) hits.push(el.getAttribute("aria-label") || el.textContent!.trim().slice(0, 30));
    }
    return { visible: true, hits };
  });

/** For each date-navigation button (Previous, the month label, Next, day/week/month view): is it the topmost
 *  element at its own centre? */
const topmost = (page: Page) =>
  page.locator(".toolbar .tgroup:last-child button").evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return `${el.getAttribute("aria-label") ?? el.textContent}: ${el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))}`;
  }));
const TOOLBAR = ["Previous: true", "November 2026: true", "Next: true", "day view: true", "week view: true", "month view: true"];

test.describe("desktop", () => {
  test.skip(({ isMobile }) => !!isMobile, "desktop sizes");

  test("calendar toolbar is uncovered right after load at 1440×900, with no scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("./");
    await expect(page.getByRole("button", { name: "Next", exact: true })).toBeVisible();
    await page.waitForTimeout(1000); // past the pill's rise animation (0.4 s delay + 0.5 s)
    await expect.poll(() => topmost(page)).toEqual(TOOLBAR);
    await expect.poll(() => fabState(page).then((s) => s.hits)).toEqual([]);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("at 1280×720 the toolbar is uncovered as it scrolls to the bottom edge", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("./");
    await expect(page.getByRole("button", { name: "Next", exact: true })).toBeAttached();
    await page.waitForTimeout(1000);
    await expect.poll(() => fabState(page)).toEqual({ visible: true, hits: [] }); // below the fold at first paint
    // Bring the toolbar to the very bottom of the screen, right where the pill sits.
    await page.getByRole("button", { name: "Next", exact: true }).evaluate((el) => el.scrollIntoView({ block: "end" }));
    await expect.poll(() => topmost(page)).toEqual(TOOLBAR);
    await expect.poll(() => fabState(page).then((s) => s.hits)).toEqual([]);
  });

  test("the pill steps aside over the toolbar and comes back once it scrolls away", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("./");
    await page.waitForTimeout(1000);
    const fab = page.locator(".ask-fab");
    await expect(fab).toBeHidden(); // the toolbar is under it at first paint (and has its own "Ask AI")
    await page.evaluate(() => window.scrollBy(0, 600));
    await expect(fab).toBeVisible();
    await fab.click({ trial: true, timeout: 3000 }); // (tiles may pass under it while scrolling, as with any floating button)
  });

  // Every route that mounts the pill, in each lens, at a laptop and a phone size.
  const ROUTES = ["./", "./watchlist", "./compass", "./retrace", "./learn", "./about"];
  // Routes where nothing keep-clear sits under the pill at first paint, so it must be visible there.
  const VISIBLE: Record<number, string[]> = { 1440: ["./compass", "./retrace", "./learn", "./about"], 390: ["./compass", "./retrace", "./learn"] };
  for (const lens of ["trader", "everyday", "unset"] as const) {
    test.describe(`lens ${lens}`, () => {
      test.use({ lens });
      for (const [w, h] of [[1440, 900], [390, 844]] as const) {
        test(`the Ask pill covers no control at first paint (${w}×${h})`, async ({ page }) => {
          await page.setViewportSize({ width: w, height: h });
          for (const r of ROUTES) {
            await page.goto(r);
            await page.waitForTimeout(1000);
            await expect.poll(() => fabState(page).then((s) => ({ route: r, hits: s.hits }))).toEqual({ route: r, hits: [] });
            if (VISIBLE[w].includes(r)) await expect.poll(() => fabState(page).then((s) => ({ route: r, visible: s.visible }))).toEqual({ route: r, visible: true });
          }
        });
      }
    });
  }
});

test.describe("phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone only");

  test("the pill stays reachable above the tab bar, and on home once the hero scrolls away", async ({ page }) => {
    for (const r of ["./compass", "./retrace", "./learn", "./"]) {
      await page.goto(r);
      await page.waitForTimeout(1000);
      if (r === "./") await page.evaluate(() => window.scrollBy(0, 700)); // the hero's own buttons sit under it at first paint
      const fab = page.locator(".ask-fab");
      await expect(fab).toBeVisible();
      await fab.click({ trial: true, timeout: 3000 });
      const fb = (await fab.boundingBox())!;
      const tab = await page.locator(".tabbar").boundingBox();
      if (tab) expect(fb.y + fb.height).toBeLessThanOrEqual(tab.y);
    }
  });
});
