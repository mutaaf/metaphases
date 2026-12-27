import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0173: Jabil's Sep 30 quarter is settled from its release at core $4.40 with no estimate on that basis on record (Nasdaq's
// $3.89 is another vendor's), so the row reads "— → $4.40" with no surprise, sits out of the record, and a footnote says
// why the "—" is there. Nasdaq's unprinted $4.17 appears nowhere.
const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");

const jbl = async (r: import("@playwright/test").Route) => {
  const body = JSON.parse(fx("ticker-NVDA.json").replaceAll('"NVDA"', '"JBL"'));
  const [a, b, c, d] = body.history;
  body.history = [
    { ...a, date: "2026-09-30", session: "bmo", epsE: null, epsA: 4.4, surprisePct: null },
    { ...b, date: "2026-06-17", session: "bmo", epsE: 3.1303, epsA: 3.16, surprisePct: 0.949 },
    { ...c, date: "2026-03-18", session: "bmo", epsE: 2.39, epsA: 2.44, surprisePct: 2.092 },
    { ...d, date: "2025-12-17", session: "bmo", epsE: 2.29, epsA: 2.3, surprisePct: 0.437 },
  ];
  body.beatRate = { beats: 2, total: 3, inLine: 1 };
  body.read = ["Wall Street expects $4.09 a share, versus $4.40 last quarter on the same basis as that estimate.", "It has beaten the estimate in 2 of its last 3 reports, and come in line with it in 1."];
  delete body.justReported;
  await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
};

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`${w}px: a settled quarter with no bar shows the release's figure, no verdict, and says why`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/JBL", jbl);
    await page.goto("./t/JBL");
    const card = page.locator("section.card", { hasText: "How it's reacted" });
    const first = card.locator("tbody tr").first();
    await expect(first).toContainText("$4.40");
    await expect(first.locator("td[data-tone]")).toHaveCount(0);
    await expect(card.getByTestId("rx-nobar")).toContainText("isn't in the beat record");
    await expect(page.locator("body")).not.toContainText("4.17");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await card.screenshot({ path: test.info().outputPath(`nobar-${w}.png`) });
  });
}

// 0231: KB Home's Dec 22 Q4 ($1.07) missed a consensus our sources never carried (the feed skipped the quarter, Nasdaq
// is down). The sheet blames our sources, never "no estimate … is on record", which reads as "nobody expected anything".
const kbh = async (r: import("@playwright/test").Route) => {
  const body = JSON.parse(fx("ticker-NVDA.json").replaceAll('"NVDA"', '"KBH"'));
  body.history[0] = { ...body.history[0], date: "2026-10-28", session: "amc", epsE: null, epsA: 1.07, surprisePct: null };
  body.justReported = { date: "2026-10-28", session: "amc", quarter: 4, year: 2026, epsA: 1.07, epsE: null, currency: "USD" };
  await r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
};

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`${w}px: a reported row with no estimate says our sources lacked one (0231)`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.route("**/api/ticker/KBH", kbh);
    await page.goto("./t/KBH");
    await expect(page.getByTestId("jr-result")).toHaveText("No estimate in our sources");
    await expect(page.getByTestId("jr-waiting")).toHaveText("Our sources didn't carry an estimate for this report on the same basis as the company's figure, so we don't call it a beat or a miss.");
    await expect(page.getByTestId("rx-nobar")).toContainText("our sources didn't carry an estimate");
    await expect(page.locator("section.just-reported")).not.toContainText("on record");
    await expect(page.getByTestId("rx-nobar")).not.toContainText("on record");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath(`nobar-kbh-${w}.png`), fullPage: false });
    await page.locator("section.just-reported").screenshot({ path: test.info().outputPath(`nobar-kbh-jr-${w}.png`) });
  });
}
