import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

async function glimpse(page: Page, fraction = .35) {
  await page.locator("#showroom").evaluate((node, portion) => {
    window.scrollBy({ top: Math.ceil(node.getBoundingClientRect().top - innerHeight * (1 - portion)), behavior: "instant" });
  }, fraction);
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

  test("X6 four-second advance keeps focus, scroll and live region quiet", async ({ page }) => {
    // At 1440 the first viewport already contains part of the showroom.
    // Start at rest to measure a whole cycle instead of the remainder of one.
    const bar = page.locator(progress);
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await expect(bar).toHaveCount(0);
    await expect(page.locator(selected)).toHaveText("Websites");
    await glimpse(page);
    await expect(bar).toHaveCSS("animation-play-state", "running");
    await expect(bar).toHaveCSS("animation-duration", "4s");
    const before = await page.evaluate(() => scrollY);
    const focus = await page.evaluateHandle(() => document.activeElement);
    await page.waitForTimeout(3400);
    await expect(page.locator(selected)).toHaveText("Websites");
    await expect(page.locator(selected)).toHaveText("Web apps", { timeout: 1200 });
    await expect(page.locator("#mode-announcement")).toBeEmpty();
    expect(await page.evaluate(() => scrollY)).toBe(before);
    expect(await focus.evaluate(node => node === document.activeElement)).toBe(true);
  });

  test("X6 crosses 40% without freezing on hover, keyboard focus pauses", async ({ page }) => {
    await expect(page.getByRole("button", { name: "Pause examples" })).toBeVisible();
    await glimpse(page, .39);
    const bar = page.locator(progress);
    await expect(bar).toHaveCount(1);
    await glimpse(page, .41);
    await expect(bar).toHaveCount(1);
    await glimpse(page, .9);
    await page.locator("#tab-webapp").hover();
    await expect(page.locator(selected)).toHaveText("Web apps", { timeout: 5000 });
    await page.keyboard.press("Tab");
    await page.locator(selected).evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
    await expect(bar).toHaveCount(0);
    await page.waitForTimeout(4200);
    await expect(page.locator(selected)).toHaveText("Web apps");
    await page.locator(selected).blur();
    await expect(page.locator(selected)).toHaveText("Automation", { timeout: 5000 });
  });

  test("B3 keyboard pause persists until play or full exit", async ({ page }) => {
    await glimpse(page, .65);
    const button = page.getByRole("button", { name: "Pause examples" });
    await expect(button).toHaveText("");
    const box = await button.boundingBox();
    expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
    await button.focus();
    await page.keyboard.press("Space");
    const play = page.getByRole("button", { name: "Play examples" });
    await expect(play).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator(selected)).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(play).toBeFocused();
    await play.blur();
    await page.waitForTimeout(8500);
    await expect(page.locator(selected)).toHaveText("Websites");
    await expect(page.locator(progress)).toHaveCount(0);
    await play.focus();
    await page.keyboard.press("Enter");
    await expect(button).toBeFocused();
    await expect(page.locator(progress)).toHaveCount(0);
    await button.blur();
    await expect(page.locator(progress)).toHaveCount(1);
    await button.click();
    await expect(play).toBeVisible();
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await expect(page.locator("#showroom")).not.toBeInViewport();
    await expect(button).toHaveCount(1);
    await glimpse(page);
    await expect(page.locator(selected)).toHaveText("Web apps", { timeout: 5200 });
  });

  test("X6 phone rotates all examples in order, including full view and exit edge", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.waitForTimeout(800);
    await glimpse(page);
    for (const label of ["Web apps", "Automation", "CRM & admin", "Online store", "Learning platform", "Websites"]) {
      await expect(page.locator(selected)).toHaveText(label, { timeout: 5100 });
    }
    await page.locator("#showroom").evaluate(node => node.scrollIntoView({behavior: "instant"}));
    await expect(page.locator(progress)).toHaveCount(1);
    await expect(page.locator(selected)).toHaveText("Web apps", { timeout: 5100 });
    await page.locator("#showroom").evaluate(node => scrollBy({
      top: node.getBoundingClientRect().bottom - innerHeight * .35, behavior: "instant",
    }));
    await expect(page.locator(selected)).toHaveText("Automation", { timeout: 5000 });
  });

  test("X6 manual selection holds while engaged and resumes after idle", async ({ page }) => {
    await glimpse(page);
    await page.locator("#tab-webapp").click();
    await expect(page.locator(selected)).toHaveText("Web apps");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(selected)).toHaveText("Automation");
    await page.locator(selected).blur();
    await page.locator("#tab-automation").hover();
    await page.waitForTimeout(8200);
    await expect(page.locator(progress)).toHaveCount(0);
    await expect(page.locator(selected)).toHaveText("Automation");
    await page.mouse.move(1, 1);
    await expect(page.locator(progress)).toHaveCSS("animation-play-state", "running");
    await expect(page.locator(selected)).toHaveText("CRM & admin", { timeout: 5200 });
  });

  test("a demo action gets eight seconds after disengagement before restarting the clock", async ({ page }) => {
    await page.locator("#tab-automation").click();
    await page.waitForTimeout(1200);
    await page.locator('#panel-automation [data-action="auto-run"]').click();
    await page.mouse.move(1, 1);
    await page.waitForTimeout(7200);
    await expect(page.locator(progress)).toHaveCount(0);
    await expect(page.locator(selected)).toHaveText("Automation");
    await expect(page.locator(progress)).toHaveCount(1, { timeout: 2000 });
    await expect(page.locator(selected)).toHaveText("CRM & admin", { timeout: 5200 });
  });

  test("a clicked tab can retain pointer focus after leaving and returning", async ({ page }) => {
    await glimpse(page, .8);
    await page.locator("#tab-webapp").click();
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await expect(page.locator("#showroom")).not.toBeInViewport();
    await page.waitForTimeout(120);
    await glimpse(page);
    await expect(page.locator(selected)).toHaveText("Automation", { timeout: 5200 });
    await expect(page.locator(selected)).toHaveText("CRM & admin", { timeout: 5200 });
  });

  test("X6 reduced motion permits manual selection only", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await glimpse(page);
    await expect(page.locator(progress)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Play|Pause) examples$/ })).toHaveCount(0);
    await page.waitForTimeout(8200);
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
