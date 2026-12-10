// 0018: Add from a screenshot (Compass). Your own key reads it, you confirm every row, nothing saves without a tap.
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";

// A real (tiny) PNG, so the browser's decode + downscale path runs for real.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const KEY = { provider: "anthropic", key: "sk-ant-test-vision", model: "claude-haiku-5-5", models: ["claude-haiku-5-5"], verified: true };
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("metaphases:v1") || "{}").holdings ?? []);

async function open(page: Page, ai?: object, holdings?: object[]) {
  await page.goto("./compass");
  await page.evaluate(([a, h]) => {
    if (a) localStorage.setItem("metaphases:ai:v1", JSON.stringify(a));
    if (h) { const cur = JSON.parse(localStorage.getItem("metaphases:v1") || "{}"); localStorage.setItem("metaphases:v1", JSON.stringify({ ...cur, holdings: h })); }
  }, [ai ?? null, holdings ?? null] as const);
  await page.reload();
}

test("reads a screenshot on your key, lets you fix rows, saves only on a tap", async ({ page }) => {
  const calls: { key: string; body: any }[] = [];
  await page.route("**/api/ai/vision", (r) => {
    calls.push({ key: r.request().headers()["x-mp-key"], body: r.request().postDataJSON() });
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ holdings: [{ s: "VOO", v: 25012.4 }, { s: "NVDA", v: 3104.88 }, { s: "SPAXX", v: 1520.33 }], warnings: ["One line couldn't be read as a ticker and a dollar value, so it was left out."] }) });
  });
  await open(page, KEY);
  await page.getByTestId("shot-file").setInputFiles({ name: "positions.png", mimeType: "image/png", buffer: PNG });

  const review = page.getByRole("region", { name: "Check what we read" });
  await expect(review).toBeVisible();
  await expect(review).toContainText("nothing is saved yet");
  await expect(review).toContainText("One line couldn't be read");
  expect(calls).toHaveLength(1);
  expect(calls[0].key).toBe("sk-ant-test-vision");
  expect(calls[0].body).toMatchObject({ provider: "anthropic", model: "claude-haiku-5-5" });
  expect(calls[0].body.image).toMatch(/^data:image\/jpeg;base64,/);
  expect(await saved(page)).toEqual([]); // a draft, not saved

  await review.getByRole("button", { name: "Remove SPAXX" }).click();
  await review.getByLabel("Value of NVDA").fill("3000");
  await expect(page.getByTestId("shot-total")).toContainText("2 holdings");
  await review.getByRole("button", { name: "Save these holdings" }).click();

  await expect(review).toBeHidden();
  expect(await saved(page)).toEqual([{ s: "VOO", v: 25012.4 }, { s: "NVDA", v: 3000 }]);
  await expect(page.getByLabel("Your holdings")).toHaveValue("VOO 25012.4\nNVDA 3000");
  await expect(page.locator(".stat").first()).toContainText("$28");
  const sw = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sw).toBeLessThanOrEqual(0);
});

test("Add to my holdings sums a ticker you already have; Cancel saves nothing", async ({ page }) => {
  await page.route("**/api/ai/vision", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ holdings: [{ s: "AAPL", v: 1000 }, { s: "MSFT", v: 500 }], warnings: [] }) }));
  await open(page, KEY, [{ s: "AAPL", v: 4000 }]);
  const file = page.getByTestId("shot-file");
  await file.setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  const review = page.getByRole("region", { name: "Check what we read" });
  await review.getByRole("button", { name: "Cancel" }).click();
  await expect(review).toBeHidden();
  expect(await saved(page)).toEqual([{ s: "AAPL", v: 4000 }]);

  await file.setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await review.getByRole("button", { name: "Add to my holdings" }).click();
  expect(await saved(page)).toEqual([{ s: "AAPL", v: 5000 }, { s: "MSFT", v: 500 }]);
});

test("without your own key it explains and links AI settings, and sends nothing", async ({ page }) => {
  let hit = false;
  await page.route("**/api/ai/vision", (r) => { hit = true; r.abort(); });
  await open(page);
  await page.getByRole("button", { name: "Add from a screenshot" }).click();
  await expect(page.getByText("Reading a screenshot needs your own Anthropic, OpenAI or Google key")).toBeVisible();
  await page.getByTestId("shot").getByRole("button", { name: "AI settings" }).click();
  await expect(page.getByRole("dialog", { name: "AI settings" })).toBeVisible();
  expect(hit).toBe(false);
});

test("a provider error shows in plain words and keeps your holdings", async ({ page }) => {
  await page.route("**/api/ai/vision", (r) => r.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "Anthropic didn't accept that key. Check it in AI settings." }) }));
  await open(page, KEY, [{ s: "VOO", v: 100 }]);
  await page.getByTestId("shot-file").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("Anthropic didn't accept that key")).toBeVisible();
  expect(await saved(page)).toEqual([{ s: "VOO", v: 100 }]);
});

/** Paste an image made in the page (w×h) into the holdings box, the way a phone or desktop paste arrives. */
const pasteImage = (page: Page, w: number, h: number) => page.evaluate(async ([w, h]) => {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d")!.fillRect(0, 0, w / 2, h / 2);
  const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
  const dt = new DataTransfer();
  dt.items.add(new File([blob], "shot.png", { type: "image/png" }));
  const ta = document.getElementById("holdings-input")!;
  ta.focus();
  ta.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
}, [w, h] as const);

test("pasting a screenshot into the holdings box reads it; a full-page capture asks for a crop", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/ai/vision", (r) => { calls++; r.fulfill({ contentType: "application/json", body: JSON.stringify({ holdings: [{ s: "QQQ", v: 12000 }], warnings: [] }) }); });
  await open(page, KEY);
  await pasteImage(page, 300, 4000);
  await expect(page.getByText("That screenshot is very long")).toBeVisible();
  expect(calls).toBe(0);
  await pasteImage(page, 400, 800);
  await expect(page.getByRole("region", { name: "Check what we read" }).getByLabel("Ticker 1")).toHaveValue("QQQ");
  expect(calls).toBe(1);
});
