// 0037: Market World on the web (/kids/world), the Moon Club map: fogged lands, stars per stop, Luna's rocket,
// and the Captain's Quiz boss that conquers a land.
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { LESSONS } from "../../shared/kidsContent";

const seed = (page: Page, state: object) =>
  page.addInitScript((s) => { try { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("metaphases:kids:v1", JSON.stringify(s)); sessionStorage.setItem("seeded", "1"); } } catch {} }, state);
const base = { guesses: [], lessons: [] as string[], seenBadges: [], piggy: null, quest: [] as string[], questDone: false };
const COAST_UNITS = ["money", "earning", "goals", "spending", "safety", "companies", "shares", "piggy"];

async function noLinksNoOverflow(page: Page) {
  const external = await page.evaluate(() => Array.from(document.querySelectorAll("a[href]")).map((a) => (a as HTMLAnchorElement).href).filter((h) => new URL(h).origin !== location.origin));
  expect(external).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  // No card scrolls inside itself.
  const inner = await page.evaluate(() => Array.from(document.querySelectorAll(".k-world *")).filter((e) => { const s = getComputedStyle(e); return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1; }).length);
  expect(inner).toBe(0);
}

test.describe("Kids Market World (0037)", () => {
  test.use({ lens: "kids" });

  test("a new player sees seven lands, fog past the first, and the rocket on the Lemonade Stand", async ({ page }) => {
    await seed(page, base);
    await page.goto("./kids/world");
    await expect(page.getByRole("heading", { name: /Market World/ })).toBeVisible();
    await expect(page.locator(".k-region")).toHaveCount(7);
    await expect(page.locator(".k-region.fog")).toHaveCount(6);
    await expect(page.locator(".k-region").first()).toContainText("Lemonade Coast");
    const first = page.getByRole("button", { name: /Luna's Lemonade Stand/ });
    await expect(first).toHaveAttribute("aria-label", /Luna's Lemonade Stand.*0 of 3 stars.*Luna's rocket is here/);
    await expect(page.getByRole("button", { name: /Money basics/ })).toHaveAttribute("aria-label", /locked/);
    await expect(page.locator(".k-region.fog").first()).toContainText("Fog hides this land");
    // Stops never overlap each other on the trail.
    const boxes = await page.locator(".k-region").first().locator(".k-stop-node").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
      const [l1, t1, r1, b1] = boxes[a], [l2, t2, r2, b2] = boxes[b];
      expect(l1 < r2 - 1 && l2 < r1 - 1 && t1 < b2 - 1 && t2 < b1 - 1, `stops ${a} and ${b} overlap`).toBe(false);
    }
    await noLinksNoOverflow(page);
  });

  test("finishing the Lemonade Stand earns three stars and unlocks the next stop", async ({ page }) => {
    await seed(page, { ...base, quest: ["company", "shares", "price", "report"], questDone: true });
    await page.goto("./kids/world");
    await expect(page.getByRole("button", { name: /Luna's Lemonade Stand/ })).toHaveAttribute("aria-label", /3 of 3 stars/);
    const money = page.getByRole("button", { name: /Money basics/ });
    await expect(money).toHaveAttribute("aria-label", /0 of 3 stars.*Luna's rocket is here/);
    await money.click();
    await page.getByRole("button", { name: /^Play/ }).click();
    await expect(page).toHaveURL(/\/kids\/school\/money$/);
  });

  test("the Captain's Quiz conquers Lemonade Coast: the flag, the star and the next land open", async ({ page }) => {
    const lessons = LESSONS.filter((l) => COAST_UNITS.includes(l.unit)).map((l) => l.id);
    await seed(page, { ...base, lessons, quest: ["company", "shares", "price", "report"], questDone: true });
    await page.goto("./kids/world");
    const boss = page.getByRole("button", { name: /Captain's Quiz/ });
    await expect(boss).toHaveAttribute("aria-label", /Luna's rocket is here/);
    await boss.click();
    await page.getByRole("button", { name: /^Play/ }).click();
    await expect(page).toHaveURL(/\/kids\/world\/boss\/coast$/);
    await expect(page.locator(".k-world")).toContainText("Five quick questions from this land");
    for (let i = 0; i < 5; i++) {
      await expect(page.locator(".k-boss-card .k-eyebrow")).toContainText(`Question ${i + 1} of 5`);
      await page.locator(".k-answer").first().click();
      await expect(page.locator(".k-feedback")).toBeVisible();
      await page.getByRole("button", { name: i < 4 ? /Next question/ : /See my stars/ }).click();
    }
    await expect(page.locator(".k-world")).toContainText("You planted your flag!");
    await expect(page.getByLabel(/[123] of 3 stars/).first()).toBeVisible();
    await noLinksNoOverflow(page);
    await page.getByRole("button", { name: /Back to the map/ }).click();
    await expect(page).toHaveURL(/\/kids\/world$/);
    await expect(page.locator(".k-region.fog")).toHaveCount(5);
    await expect(page.locator(".k-region").first()).toHaveClass(/conquered/);
    await expect(page.getByRole("button", { name: /Saving and investing/ })).toHaveAttribute("aria-label", /Luna's rocket is here/);
  });

  test("chart games say they live in the app for now, and that charts give clues, not promises", async ({ page }) => {
    const lessons = LESSONS.map((l) => l.id);
    await seed(page, { ...base, lessons, quest: ["company", "shares", "price", "report", "save:jar", "save:tree", "save:choose", "save:check", "dividends:payout", "dividends:snowball", "dividends:real", "dividends:check"], questDone: true, stars: { "coast-boss": 3, "isle-boss": 3 } });
    await page.goto("./kids/world");
    await page.getByRole("button", { name: /Build the candle/ }).click();
    await expect(page.locator(".k-stop")).toContainText("clues, not promises");
    await noLinksNoOverflow(page);
  });

  test("a boss reached by URL before its land is open says so, and offers the map", async ({ page }) => {
    await seed(page, base);
    await page.goto("./kids/world/boss/isle");
    await expect(page.locator(".k-world")).toContainText("Fog hides this land");
    await page.goto("./kids/world/boss/coast");
    await expect(page.locator(".k-world")).toContainText("Get a star on the stop before this one first");
    await page.getByRole("button", { name: /Back to the map/ }).click();
    await expect(page).toHaveURL(/\/kids\/world$/);
  });

  test("Moon School links to the map", async ({ page }) => {
    await seed(page, base);
    await page.goto("./kids/school");
    await page.getByRole("button", { name: /Market World/ }).click();
    await expect(page).toHaveURL(/\/kids\/world$/);
  });
});
