import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0180: a projected date (no company notice, more than 21 days out) whose feed session Nasdaq contradicts on that same
// day. WFC/C-shaped: every recent report moved on Nasdaq's session, so it leads (expected, the feed's named). JPM-shaped:
// the moves don't settle it, so the time reads as unconfirmed. Either way the date stays "Around …" and nothing says the
// feed's "after the close" as fact. Unit-tested in projectedContest0180.test.ts; here, how it reads at 390×844 and 1440×900.
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");
const noSideScroll = async (page: import("@playwright/test").Page) =>
  expect(await page.evaluate(() => Math.max(...[...document.querySelectorAll("[role=dialog]")].map((d) => d.scrollWidth - d.clientWidth), document.documentElement.scrollWidth - document.documentElement.clientWidth))).toBeLessThanOrEqual(0);
const sheet = (sym: string, next: Record<string, unknown>) => async (r: import("@playwright/test").Route) => {
  const body = JSON.parse(fx("ticker-NVDA.json").replaceAll('"NVDA"', JSON.stringify(sym)));
  body.next = { ...body.next, date: "2026-12-10", quarter: 4, year: 2026, projected: true, ...next };
  delete body.next.confirmed;
  if (!("nasdaq" in next)) delete body.next.nasdaq;
  await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
};

for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`${vp.width}: a projected date Nasdaq's session leads on reads Around, before the open (expected)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.route("**/api/ticker/WFC", sheet("WFC", { session: "bmo", hs: "n", feedSession: "amc" }));
    await page.goto("./t/WFC");
    const card = page.locator(".next-card");
    await expect(card.locator("h3")).toContainText("Around");
    await expect(card.getByTestId("nc-session")).toContainText("Before open (expected)");
    await expect(card.getByTestId("nc-feed-session")).toContainText("Our data feed says after the close");
    await expect(card.getByTestId("nc-projected")).toContainText("The date shown is our data feed's projection");
    await expect(card).not.toContainText("date and time shown");
    await noSideScroll(page);
    await page.screenshot({ path: test.info().outputPath(`projected-lead-${vp.width}.png`) });
  });

  test(`${vp.width}: a projected date whose time the two calendars contest reads Around, time unconfirmed`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.route("**/api/ticker/JPM", sheet("JPM", { session: "amc", nasdaq: { date: "2026-12-10", session: "bmo" } }));
    await page.goto("./t/JPM");
    const card = page.locator(".next-card");
    await expect(card.locator("h3")).toContainText("Around");
    await expect(card.getByTestId("nc-session")).toContainText("Time unconfirmed");
    await expect(card.getByTestId("nc-xcheck")).toContainText("Our data feed lists it after the close; Nasdaq's calendar, before the open.");
    await expect(card.getByTestId("nc-projected")).toContainText("The date shown is our data feed's projection");
    await noSideScroll(page);
    await page.screenshot({ path: test.info().outputPath(`projected-contest-${vp.width}.png`) });
  });
}
