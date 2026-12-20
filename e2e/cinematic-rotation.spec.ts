import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

async function enter(page: Page) {
  await page.locator("#showroom").evaluate(node => {
    window.scrollBy({ top: node.getBoundingClientRect().top - 50, behavior: "instant" });
  });
}

const selected = "#showroom [role=tab][aria-selected=true]";
const progress = selected + ' span[aria-hidden="true"]';

if (isCinematicEnabled()) {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".cinematic-word").first()).toBeAttached();
    await page.mouse.move(1, 1);
  });

  test("X6 idle six-second advance keeps focus, scroll and live region quiet", async ({ page }) => {
    await enter(page);
    const bar = page.locator(progress);
    await expect(bar).toHaveCSS("animation-play-state", "running");
    await expect(bar).toHaveCSS("animation-duration", "6s");
    const before = await page.evaluate(() => scrollY);
    const focus = await page.evaluateHandle(() => document.activeElement);
    await page.waitForTimeout(5500);
    await expect(page.locator(selected)).toHaveText("Websites");
    await expect(page.locator(selected)).toHaveText("Web apps", { timeout: 1200 });
    await expect(page.locator("#mode-announcement")).toBeEmpty();
    expect(await page.evaluate(() => scrollY)).toBe(before);
    expect(await focus.evaluate(node => node === document.activeElement)).toBe(true);
  });

  test("X6 hover and focus suspend progress and pause/play works by keyboard", async ({ page }) => {
    await enter(page);
    const bar = page.locator(progress);
    const button = page.getByRole("button", { name: "Pause examples" });
    await page.mouse.move(200, 270);
    await expect(bar).toHaveCSS("animation-play-state", "paused");
    await page.waitForTimeout(6100);
    await expect(page.locator(selected)).toHaveText("Websites");
    await button.focus();
    await page.mouse.move(1, 1);
    await expect(bar).toHaveCSS("animation-play-state", "paused");
    await page.waitForTimeout(6100);
    await expect(page.locator(selected)).toHaveText("Websites");
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Play examples" })).toBeFocused();
    await expect(bar).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(button).toBeFocused();
    await expect(bar).toHaveCSS("animation-play-state", "paused");
    await button.blur();
    await expect(bar).toHaveCSS("animation-play-state", "running");
    await expect(page.locator(selected)).toHaveText("Web apps", { timeout: 7000 });
  });

  test("X6 manual selection holds until full exit and re-entry", async ({ page }) => {
    await enter(page);
    await page.locator("#tab-webapp").click();
    await expect(page.locator(selected)).toHaveText("Web apps");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(selected)).toHaveText("Automation");
    await page.locator(selected).blur();
    await page.mouse.move(1, 1);
    await expect(page.locator(progress)).toHaveCount(0);
    await page.waitForTimeout(6200);
    await expect(page.locator(selected)).toHaveText("Automation");
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await expect(page.locator("#showroom")).not.toBeInViewport();
    await expect(page.getByRole("button", { name: "Pause examples" })).toBeAttached();
    await enter(page);
    await expect(page.locator(progress)).toHaveCSS("animation-play-state", "running");
    await expect(page.locator(selected)).toHaveText("CRM & admin", { timeout: 7000 });
  });

  test("X6 reduced motion permits manual selection only", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await enter(page);
    await expect(page.locator(progress)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Play|Pause) examples$/ })).toHaveCount(0);
    await page.waitForTimeout(6200);
    await expect(page.locator(selected)).toHaveText("Websites");
    await page.locator("#tab-store").click();
    await expect(page.locator(selected)).toHaveText("Online store");
  });

  test("N3 jump settles in-view content within 450 ms", async ({ page }) => {
    const ms = await page.evaluate(async () => {
      const start = performance.now();
      document.querySelector("#what-we-build")!.scrollIntoView({ behavior: "instant" });
      const nodes = document.querySelectorAll("#ycnr-build-heading > div > div, .ycnr-offer");
      if (nodes.length < 7) throw new Error("Missing cards or heading");
      while (performance.now() - start < 900) {
        await new Promise(requestAnimationFrame);
        const visible = [...nodes].filter(node => node.getBoundingClientRect().top < innerHeight);
        if (visible.length && visible.every(node => {
          const css = getComputedStyle(node);
          return +css.opacity >= .99 && Math.abs(new DOMMatrix(css.transform).m42) < 1;
        })) break;
      }
      return performance.now() - start;
    });
    await test.info().attach("N3 jump", { body: JSON.stringify(ms) });
    expect(ms).toBeLessThanOrEqual(450);
  });
}
