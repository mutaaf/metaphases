import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0191: KB Home's Dec 22 Q4 has no row in the feed, so the worker takes Nasdaq's day-calendar consensus
// (`next.estFrom: "nasdaq"`, unit-tested in overrideEstimate0191.test.ts). The sheet labels the number as Nasdaq's and
// leaves revenue as "—".
const kbh = () => {
  const body = JSON.parse(readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8").replaceAll('"NVDA"', '"KBH"'));
  body.profile = { ...body.profile, name: "KB Home" };
  body.justReported = undefined;
  body.next = { date: "2026-11-10", session: "amc", quarter: 4, year: 2026, periodEnd: "2026-11", epsE: 1.19, revE: null, currency: "USD", confirmed: "https://www.prnewswire.com/news-releases/kb-home-to-release-2026-fourth-quarter-and-full-year-earnings-on-december-22-2026-302961013.html", call: "2:00 p.m. PT", estFrom: "nasdaq" };
  body.read = ["KB Home reports Q4 on Tuesday, Nov 10 after the close.", "Nasdaq's consensus is $1.19 a share, versus $1.05 last quarter."];
  return body;
};

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`KBH's sheet shows Nasdaq's $1.19 labelled as Nasdaq's, revenue unknown (${w}×${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/KBH", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(kbh()) }));
    await page.goto("./t/KBH");
    const stats = page.locator(".nc-stats");
    await expect(stats).toContainText("EPS est (Nasdaq)");
    await expect(stats).toContainText("$1.19");
    await expect(stats.locator("div").nth(1).locator("dd")).toHaveText("—");
    const over = await page.evaluate(() => Math.max(...[...document.querySelectorAll("[role=dialog]")].map((d) => d.scrollWidth - d.clientWidth), document.documentElement.scrollWidth - document.documentElement.clientWidth));
    expect(over).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/0191-kbh-sheet-${w}.png` });
  });

  test(`a sheet whose estimate is the feed's keeps the plain label (${w}×${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const body = kbh();
    delete body.next.estFrom;
    await page.route("**/api/ticker/KBH", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(body) }));
    await page.goto("./t/KBH");
    await expect(page.locator(".nc-stats")).toContainText("EPS est");
    await expect(page.locator(".nc-stats")).not.toContainText("(Nasdaq)");
  });
}

// 0191 bounce 1: Nasdaq's day calendar couldn't be read and no earlier reading was remembered (`estMissing`): the sheet
// says the source couldn't be reached, beside the "—", instead of a bare dash that reads as "no one covers this".
for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`KBH's sheet says the estimate source couldn't be reached (${w}×${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const body = kbh();
    body.next = { ...body.next, epsE: null, estMissing: "unreached" };
    delete body.next.estFrom;
    body.read = ["KB Home reports Q4 on Tuesday, Nov 10 after the close."];
    await page.route("**/api/ticker/KBH", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(body) }));
    await page.goto("./t/KBH");
    await expect(page.locator(".nc-stats div").first().locator("dd")).toHaveText("—");
    await expect(page.getByTestId("nc-est-unreached")).toContainText("Couldn't reach the estimate source");
    const over = await page.evaluate(() => Math.max(...[...document.querySelectorAll("[role=dialog]")].map((d) => d.scrollWidth - d.clientWidth), document.documentElement.scrollWidth - document.documentElement.clientWidth));
    expect(over).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/0191b-kbh-unreached-${w}.png` });
  });

  test(`a sheet with an estimate never shows the unreached note (${w}×${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/KBH", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(kbh()) }));
    await page.goto("./t/KBH");
    await expect(page.locator(".nc-stats")).toContainText("$1.19");
    await expect(page.getByTestId("nc-est-unreached")).toHaveCount(0);
  });
}
