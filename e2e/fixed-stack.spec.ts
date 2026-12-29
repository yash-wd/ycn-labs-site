import { expect, test } from "@playwright/test";
import { expectFixedStack, monitorStack } from "./fixed-stack";

if (process.env.CHAT_ENABLED === "1") {
  test.use({ hasTouch: true });
  for (const width of [360, 393, 1440]) {
    test("fixed stack and keyboard clearance " + width, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 360 ? 800 : width === 393 ? 852 : 900 });
      await page.goto("/");
      const launch = page.locator("[data-chat-launch]");
      const arrow = page.locator("button.site-top");
      await expect(launch).toBeVisible({ timeout: 12000 });
      await expect(arrow).toBeHidden();
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(monitorStack);
      await page.evaluate(async () => {
        for (let y = document.documentElement.scrollHeight - innerHeight; y > 0; y -= 120) {
          scrollTo({ top: y, behavior: "instant" });
          await new Promise(resolve => setTimeout(resolve, 60));
          window.stackProbe!.sample();
        }
      });
      await expectFixedStack(page);
    });

    test("fixed stack suppresses and restores together " + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 852 });
      await page.goto("/");
      const launch = page.locator("[data-chat-launch]");
      const arrow = page.locator("button.site-top");
      await expect(launch).toBeVisible({ timeout: 12000 });
      const shown = async (visible: boolean) => {
        for (const el of [launch, arrow]) await expect(el).toBeVisible({ visible });
      };
      await page.evaluate(() => scrollTo({ top: 1, behavior: "instant" }));
      await shown(true);
      await page.locator("#navbar-menu-capsule-button").click();
      await shown(false);
      await page.keyboard.press("Escape");
      await shown(true);
      await launch.click();
      await expect(page.locator(".chat-panel[open]")).toBeVisible();
      await shown(false);
      await page.keyboard.press("Escape");
      await page.locator(".chat-confirm button").last().press("Enter");
      await shown(true);
      await expect(launch).toBeFocused();
      await page.locator("#tab-crm").evaluate(el => {
        el.scrollIntoView({ block: "center", behavior: "instant" });
        (el as HTMLButtonElement).click();
      });
      const field = page.locator('#panel-crm select[aria-label="Filter status"]');
      await expect(field).toBeVisible();
      await field.focus();
      await expect(field).toBeFocused();
      await shown(false);
      await field.blur();
      await shown(true);
      await arrow.click();
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await expect(arrow).toBeHidden();
      await expect(launch).toBeVisible();
    });
  }

  test("Tab clears a covered FAQ switch without moving the stack", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("[data-chat-launch]")).toBeVisible({ timeout: 12000 });
    const faq = page.locator(".ycnr-faq-mini summary");
    await faq.first().focus();
    await page.evaluate(monitorStack);
    await faq.nth(1).evaluate(el => {
      const arrow = document.querySelector(".site-top")!;
      scrollBy({ top: el.getBoundingClientRect().top - arrow.getBoundingClientRect().top, behavior: "instant" });
    });
    const clear = () => faq.nth(1).evaluate(el => window.stackProbe!.clear(el as HTMLElement));
    await expect.poll(clear).toBe(false);
    await page.keyboard.press("Tab");
    await expect(faq.nth(1)).toBeFocused();
    await expect.poll(clear).toBe(true);
    expect(await page.evaluate(() => window.stackProbe!.finish().faults)).toEqual([]);
  });

  for (const theme of ["dark", "light"]) {
    test("footer clear with invitation " + theme, async ({ page }) => {
      await page.addInitScript(t => localStorage.setItem("theme", t), theme);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto("/");
      await expect(page.locator(".chat-invite")).toBeVisible({ timeout: 12000 });
      for (const width of [320, 360, 375, 393, 640, 768, 800, 801, 1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
        await expect(page.locator(".chat-invite")).toBeVisible();
        await expect(page.locator("button.site-top")).toBeVisible();
        await page.evaluate(monitorStack);
        const blocked = await page.evaluate(() => {
          const probe = window.stackProbe!;
          probe.finish();
          return [...document.querySelectorAll<HTMLElement>("footer:not(main footer) :is(a,button)")]
            .filter(el => !probe.clear(el)).map(el => el.outerHTML);
        });
        expect(blocked, String(width)).toEqual([]);
      }
    });
  }
}
