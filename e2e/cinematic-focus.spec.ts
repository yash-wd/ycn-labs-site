import { test, expect } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

if (isCinematicEnabled()) {
  for (const width of [393, 1440]) {
    test.describe("Pointer and keyboard at " + width, () => {
      const mobile = width === 393;
      test.use({ viewport: { width, height: 852 }, hasTouch: mobile });
      test("theme and menu clicks release the navbar without a refresh", async ({ page }) => {
        await page.goto("/");
        const header = page.locator("#navbar-root");
        const trigger = page.locator("#navbar-menu-capsule-button");
        const top = () => header.evaluate(node => node.getBoundingClientRect().top);
        const scroll = (y: number) => page.evaluate(top => scrollTo({ top, behavior: "instant" }), y);
        const press = async (selector: string) => {
          const button = page.locator(selector);
          if (mobile) await button.tap();
          else await button.click();
        };
        await expect(header).toHaveAttribute("data-auto-hide", "");
        await scroll(600);
        await expect.poll(top).toBeLessThan(-64);
        await scroll(400);
        await expect.poll(top).toBe(0);
        await press("#navbar-theme-toggle-wrapper button");
        await page.waitForTimeout(850);
        await scroll(850);
        await expect.poll(top).toBeLessThan(-64);
        await scroll(400);
        await expect.poll(top).toBe(0);
        await press("#navbar-menu-capsule-button");
        await expect(trigger).toHaveAttribute("aria-expanded", "true");
        await expect.poll(top).toBe(0);
        await press(mobile ? '[role=dialog] [aria-label="Close navigation menu"]' : "#navbar-close-button");
        await expect(trigger).toHaveAttribute("aria-expanded", "false");
        await page.waitForTimeout(850);
        await scroll(900);
        await expect.poll(top).toBeLessThan(-64);
        await scroll(600);
        await expect.poll(top).toBe(0);
        await page.keyboard.press("Tab");
        await page.keyboard.press("Shift+Tab");
        await expect(trigger).toBeFocused();
        await scroll(920);
        await page.waitForTimeout(400);
        await expect.poll(top).toBe(0);
      });
    });
  }

  test("clicking a pinned step releases the highlight to scroll", async ({ page }) => {
    await page.setViewportSize({width: 1440, height: 900});
    await page.goto("/");
    await expect(page.locator(".pin-spacer")).toHaveCount(1);
    const start = await page.evaluate(() =>
      document.querySelector(".pin-spacer")!.getBoundingClientRect().top + scrollY +
        ((document.querySelector("#how-it-works") as HTMLElement).offsetHeight - innerHeight) / 2
    );
    const move = (fraction: number) => page.evaluate(top => scrollTo({top, behavior: "instant"}), start + 900 * fraction);
    const steps = page.locator(".ycnr-numbergrid li");
    await move(.15);
    await steps.first().click();
    for (const i of [2, 1, 0]) {
      await move((i + .5) / 3);
      await expect(steps.nth(i)).toHaveCSS("opacity", "1");
      await expect(steps.nth((i + 1) % 3)).toHaveCSS("opacity", "0.62");
    }
  });
}
