// 0160: in the plain-English lens, the first sentence under a drug maker's name said it "sells software and tech
// services" ("Biotechnology" contains "technology"), and THOR "makes cars". The sheet and Hype Check share whatTheyDo.
import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

const nvda = readFileSync(new URL("../fixtures/ticker-NVDA.json", import.meta.url), "utf8");
const as = (sym: string, name: string, industry: string) => {
  const d = JSON.parse(nvda.replaceAll('"NVDA"', JSON.stringify(sym)));
  d.profile = { ...d.profile, name, industry };
  return JSON.stringify(d);
};

test.describe("what they do (0160)", () => {
  test.use({ lens: "everyday" });

  test("a biotech's sheet says it works on medicines, not software", async ({ page }) => {
    await page.route("**/api/ticker/AMGN", (r) => r.fulfill({ contentType: "application/json", body: as("AMGN", "Amgen Inc", "Biotechnology") }));
    await page.goto("./?t=AMGN");
    const does = page.locator(".sheet .sheet-does");
    await expect(does).toHaveText("Amgen works on medicines, healthcare or medical devices.");
    await expect(does).not.toContainText("software");
    const box = await does.boundingBox();
    const lh = parseFloat(await does.evaluate((el) => getComputedStyle(el).lineHeight));
    expect(box!.height).toBeLessThanOrEqual(lh * 2 + 1); // still fits in two lines under the name
  });

  test("a long name plus its line (Broadridge) still fits in two lines under the name", async ({ page }) => {
    await page.route("**/api/ticker/BR", (r) => r.fulfill({ contentType: "application/json", body: as("BR", "Broadridge Financial Solutions Inc", "Professional Services") }));
    await page.goto("./?t=BR");
    const does = page.locator(".sheet .sheet-does");
    await expect(does).toContainText("back office");
    const box = await does.boundingBox();
    const lh = parseFloat(await does.evaluate((el) => getComputedStyle(el).lineHeight));
    expect(box!.height).toBeLessThanOrEqual(lh * 2 + 1);
  });

  test("Hype Check's 'What it is' for Gilead says medicines", async ({ page }) => {
    await page.route("**/api/ticker/GILD", (r) => r.fulfill({ contentType: "application/json", body: as("GILD", "Gilead Sciences, Inc.", "Biotechnology") }));
    await page.goto("./check?text=" + encodeURIComponent("$GILD"));
    await expect(page.locator(".hc-does")).toContainText("works on medicines");
    await expect(page.locator(".hc-does")).not.toContainText("software");
  });

  test("THOR's sheet says RVs, not cars", async ({ page }) => {
    await page.route("**/api/ticker/THO", (r) => r.fulfill({ contentType: "application/json", body: as("THO", "Thor Industries Inc", "Automobiles") }));
    await page.goto("./?t=THO");
    const does = page.locator(".sheet .sheet-does");
    await expect(does).toContainText("RVs and camper trailers");
    await expect(does).not.toContainText("cars");
  });

  // 0192/0208: KB Home (outside the universe, Finnhub "Consumer products") read as a household-goods maker.
  test("KB Home's sheet says it builds homes, not everyday things", async ({ page }) => {
    await page.route("**/api/ticker/KBH", (r) => r.fulfill({ contentType: "application/json", body: as("KBH", "KB Home", "Consumer products") }));
    await page.goto("./?t=KBH");
    const does = page.locator(".sheet .sheet-does");
    await expect(does).toHaveText("KB Home builds and sells new homes.");
    const box = await does.boundingBox();
    const lh = parseFloat(await does.evaluate((el) => getComputedStyle(el).lineHeight));
    expect(box!.height).toBeLessThanOrEqual(lh * 2 + 1);
  });

  test("Hype Check's 'What it is' for Apple says devices, not software", async ({ page }) => {
    await page.route("**/api/ticker/AAPL", (r) => r.fulfill({ contentType: "application/json", body: as("AAPL", "Apple Inc.", "Technology") }));
    await page.goto("./check?text=" + encodeURIComponent("$AAPL"));
    await expect(page.locator(".hc-does")).toContainText("Apple makes iPhones, Macs and other devices");
    await expect(page.locator(".hc-does")).not.toContainText("software");
  });
});

test.describe("health insurers and the What to watch card (0213)", () => {
  test.use({ lens: "everyday" });

  test("UnitedHealth's sheet says health insurance and the card uses its short name", async ({ page }) => {
    await page.route("**/api/ticker/UNH", (r) => r.fulfill({ contentType: "application/json", body: as("UNH", "UnitedHealth Group Incorporated", "Health Care") }));
    await page.goto("./?t=UNH");
    const does = page.locator(".sheet .sheet-does");
    await expect(does).toContainText("health insurance");
    await expect(does).not.toContainText("medicines");
    const box = await does.boundingBox();
    const lh = parseFloat(await does.evaluate((el) => getComputedStyle(el).lineHeight));
    expect(box!.height).toBeLessThanOrEqual(lh * 3 + 1); // the longest new line; at most three lines at 390
    await expect(page.locator(".ai-preview .aip-cta")).toContainText("A plain-English preview of UnitedHealth Group's report");
  });

  test("Meta's What to watch card drops 'Inc.'", async ({ page }) => {
    await page.route("**/api/ticker/META", (r) => r.fulfill({ contentType: "application/json", body: as("META", "Meta Platforms, Inc.", "Media") }));
    await page.goto("./?t=META");
    const cta = page.locator(".ai-preview .aip-cta");
    await expect(cta).toContainText("preview of Meta Platforms's report");
    await expect(cta).not.toContainText("Inc.");
  });
});
