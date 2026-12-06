import { test, expect } from "./fixtures";
import { readFileSync } from "node:fs";

// 0116: on desktop the 560 px day drawer packed the row into a six-column grid built for the wide day view, so the
// name column got ~40 px: "Royal Bank of Canada" read "R…", and a status line ("Time expected") spilled over the
// EPS column. Measure the *text's* rendered extent (Range rects), not the boxes: the status line overflowed its own box.
const fx = (n: string) => JSON.parse(readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8"));

// A reported day with a Nasdaq-pair actual (the widest figure label) beside a day of estimates with status lines.
const AMD = { s: "AMD", d: "2026-10-22", h: "amc", q: 3, y: 2026, eE: 1.68, eA: 2.09, nA: 1.84, pr: "n", rE: null, rA: null, t: 1 };

const measure = (page: import("@playwright/test").Page) =>
  page.locator(".drawer[role=dialog] .erow").evaluateAll((els) => els.map((row) => {
    const id = row.querySelector(".erow-id") as HTMLElement;
    const name = id.querySelector(".muted") as HTMLElement;
    const drawer = row.closest(".drawer") as HTMLElement;
    const edge = drawer.getBoundingClientRect().left + drawer.clientLeft + drawer.clientWidth - parseFloat(getComputedStyle(drawer).paddingRight);
    // Right edge of what a cell actually paints: its glyphs (clipped where the cell clips) and its chips' boxes.
    const paints = (cell: HTMLElement) => {
      let right = -Infinity;
      const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        const r = document.createRange(); r.selectNodeContents(t);
        const clip = t.parentElement === name ? name.getBoundingClientRect().right : Infinity;
        for (const b of r.getClientRects()) if (b.width) right = Math.max(right, Math.min(b.right, clip));
      }
      for (const c of cell.querySelectorAll<HTMLElement>(".chip")) right = Math.max(right, c.getBoundingClientRect().right);
      return right;
    };
    const cells = ([...row.children] as HTMLElement[]).filter((c) => c.getClientRects().length && !c.classList.contains("tile"));
    const clashes: string[] = [];
    cells.forEach((c, i) => {
      // On a phone the chip wraps under the row by design; only a cell on the same line can be run into.
      const after = cells[i + 1];
      const next = after && after.getBoundingClientRect().top < c.getBoundingClientRect().bottom ? after : undefined;
      const limit = next ? next.getBoundingClientRect().left : edge;
      if (paints(c) > limit + 0.5) clashes.push(`"${c.textContent}" runs into ${next ? `"${next.textContent}"` : "the drawer's edge"}`);
    });
    // Characters of the name that render inside its box (the rest is behind the ellipsis).
    const nb = name.getBoundingClientRect();
    const text = name.firstChild as Text | null;
    const full = text?.length ?? 0;
    let shown = 0;
    for (let i = 0; i < full; i++) {
      const r = document.createRange(); r.setStart(text!, i); r.setEnd(text!, i + 1);
      const b = r.getClientRects()[0];
      if (b && b.right <= nb.right + 0.5) shown++;
    }
    if (name.scrollWidth > name.clientWidth) shown = Math.max(0, shown - 1); // the ellipsis covers the last one
    return { sym: id.querySelector("b")?.textContent, name: name.textContent, shown, full, clashes };
  }));

for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
  test.describe(`at ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });
    for (const day of ["2026-11-09", "2026-10-22"]) {
      test(`0116: every drawer row on ${day} shows a readable name and no cell runs into the next`, async ({ page }) => {
        await page.route("**/api/calendar**", (r) => {
          const to = new URL(r.request().url()).searchParams.get("to") ?? "";
          const cal = fx(to < "2026-11-07" ? "calendar-2026-10.json" : "calendar-2026-11.json");
          cal.events = cal.events.filter((e: { s: string }) => e.s !== "AMD").concat([AMD]);
          // A few rows get the "Time expected" status line, so the long-line case is on screen.
          let n = 0;
          for (const e of cal.events) if (e.d === "2026-11-09" && e.eA == null && n++ < 4) Object.assign(e, { h: e.h || "amc", hs: "n", x: "agree", xh: e.h || "amc" });
          // The longest status chips ("Figures didn't load", "Figures pending") must wrap inside the drawer too.
          const late = cal.events.filter((e: { s: string; d: string; eA: unknown }) => e.d === "2026-10-22" && e.eA != null && e.s !== "AMD").slice(-2);
          if (late[0]) Object.assign(late[0], { eA: null, fu: 1 });
          if (late[1]) Object.assign(late[1], { eA: null, h: "bmo" });
          r.fulfill({ contentType: "application/json", body: JSON.stringify(cal) });
        });
        await page.goto(`./?d=${day}&day=${day}`);
        const drawer = page.locator(".drawer[role=dialog]");
        if (day === "2026-11-09") await expect(drawer.getByTestId("erow-expected").first()).toBeVisible();
        else { await expect(drawer.getByTestId("nq-actual").first()).toBeVisible(); await expect(drawer.getByTestId("figures-unread").first()).toBeVisible(); }
        await page.evaluate(() => document.fonts.ready); // measure the real faces, not the fallbacks
        const rows = await measure(page);
        expect(rows.length).toBeGreaterThan(10);
        for (const r of rows) {
          expect.soft(r.shown, `${r.sym} "${r.name}" shows ${r.shown} characters`).toBeGreaterThanOrEqual(Math.min(10, r.full));
          expect.soft(r.clashes, `${r.sym}`).toEqual([]);
        }
        await page.screenshot({ path: test.info().outputPath(`drawer-names-${viewport.width}-${day}.png`) });
      });
    }
  });
}
