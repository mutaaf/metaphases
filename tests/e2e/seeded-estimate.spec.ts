import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0243: Goldman's Jan 19 Q4 has no feed row and Nasdaq's calendar isn't answering, so the worker shows the consensus
// committed in data/est-snapshots.json (`next.estFrom: "seed"`, `estAsOf`; unit-tested in seededEstimate0243.test.ts).
// The sheet names the day it was read and never presents it as live.
const gs = () => {
  const body = JSON.parse(readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8").replaceAll('"NVDA"', '"GS"'));
  body.profile = { ...body.profile, name: "Goldman Sachs Group Inc" };
  body.justReported = undefined;
  body.next = { date: "2026-11-10", session: "bmo", quarter: 4, year: 2026, periodEnd: "2026-12", epsE: 15.37, revE: null, currency: "USD", confirmed: "https://www.goldmansachs.com/pressroom/press-releases/2025/updated-conference-call-number-for-4q25-and-2026-earnings-results", call: "9:30 a.m. ET", estFrom: "seed", estAsOf: "2026-10-30", estMissing: "unreached" };
  body.read = ["Goldman Sachs reports Q4 on Tuesday, Nov 10 before the open.", "A consensus we recorded on Oct 30 had $15.37 a share for the next report. It isn't a live read: our data feed has no estimate for it, and Nasdaq's calendar isn't answering."];
  return body;
};

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`GS's sheet shows the recorded $15.37 with the day it was read, not as live (${w}×${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/GS", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(gs()) }));
    await page.goto("./t/GS");
    const stats = page.locator(".nc-stats");
    await expect(stats).toContainText("EPS est (Oct 30)");
    await expect(stats).toContainText("$15.37");
    await expect(stats.locator("div").nth(1).locator("dd")).toHaveText("—");
    await expect(page.getByTestId("nc-est-seed")).toContainText("Consensus as of Oct 30, a figure we recorded then, not a live read");
    await expect(page.getByTestId("nc-est-seed")).toContainText("isn't answering");
    await expect(page.getByTestId("nc-est-unreached")).toHaveCount(0); // the "—" note is only for a missing figure
    const over = await page.evaluate(() => Math.max(...[...document.querySelectorAll("[role=dialog]")].map((d) => d.scrollWidth - d.clientWidth), document.documentElement.scrollWidth - document.documentElement.clientWidth));
    expect(over).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/0243-gs-seed-${w}.png` });
  });
}
