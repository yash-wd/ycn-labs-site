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
          const scrolled = new Promise(resolve =>
            document.addEventListener("scroll", resolve, { once: true }));
          scrollTo({ top: y, behavior: "instant" });
          await scrolled;
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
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
        await expect(page.locator(".chat-invite")).toBeHidden();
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

  test("late inner scroll clears the focused Websites Menu only during the focus window", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("[data-chat-launch]")).toBeVisible({ timeout: 12000 });
    await page.evaluate(() => document.fonts.ready);
    const menu = page.locator("#panel-website").getByRole("button", { name: "Menu", exact: true });
    await expect(menu).toBeVisible();
    await page.evaluate(monitorStack);
    const originalY = await menu.evaluate(button => {
      const launcher = document.querySelector("[data-chat-launch]")!.getBoundingClientRect();
      scrollBy({ top: button.getBoundingClientRect().top - launcher.top, behavior: "instant" });
      return scrollY;
    });
    await expect(page.locator("button.site-top")).toBeVisible();
    await page.keyboard.press("Shift");
    const setup = await menu.evaluate(async button => {
      const screen = button.closest("article")!.parentElement!;
      const launcher = document.querySelector("[data-chat-launch]")!.getBoundingClientRect();
      const r = button.getBoundingClientRect();
      const covered = r.right > launcher.left && r.left < launcher.right &&
        r.top < launcher.bottom && r.bottom > launcher.top;
      screen.scrollTop = screen.scrollHeight;
      await new Promise(requestAnimationFrame);
      const clipped = button.getBoundingClientRect().bottom <= screen.getBoundingClientRect().top;
      button.focus({ preventScroll: true });
      await new Promise(requestAnimationFrame);
      const stillClipped = button.getBoundingClientRect().bottom <= screen.getBoundingClientRect().top;
      screen.scrollTop = 0;
      return { covered, clipped, stillClipped, keyboard: button.matches(":focus-visible") };
    });
    expect(setup).toEqual({ covered: true, clipped: true, stillClipped: true, keyboard: true });
    const clear = () => menu.evaluate(button => window.stackProbe!.clear(button as HTMLElement));
    await expect.poll(clear).toBe(true);
    await expect(menu).toBeFocused();

    // After the 500 ms focus window, intentional scrolling must stay put.
    const after = await page.evaluate(async y => {
      await new Promise(resolve => setTimeout(resolve, 600));
      scrollTo({ top: y, behavior: "instant" });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      return scrollY;
    }, originalY);
    expect(after).toBe(originalY);
    await expect(menu).toBeFocused();
    expect(await clear()).toBe(false);
    expect(await page.evaluate(() => window.stackProbe!.finish().faults)).toEqual([]);
  });

  test("first page scroll dismisses only the invitation for the rest of the visit", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    for (const width of [393, 1440]) {
      await page.setViewportSize({ width, height: width === 393 ? 852 : 900 });
      await page.goto("/");
      const invite = page.locator(".chat-invite");
      const launch = page.locator("[data-chat-launch]");
      await expect(invite).toBeVisible({ timeout: 12000 });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(monitorStack);
      await invite.locator("button").first().focus();
      await page.evaluate(() => scrollTo({ top: 1, behavior: "instant" }));
      await expect(invite).toBeHidden();
      await expect(launch).toBeFocused();
      await expect(launch).toBeVisible();
      await expect(page.locator(".guided-chat")).toHaveAttribute("data-pulse", "");
      await expect(page.locator("button.site-top")).toBeVisible();
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await expect(page.locator("button.site-top")).toBeHidden();
      await expect(invite).toBeHidden();
      await expect(launch).toBeVisible();
      expect(await page.evaluate(() => window.stackProbe!.finish().faults)).toEqual([]);
    }
  });

  test("scrolling before chat is ready prevents even a brief invitation", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    for (const backToTop of [false, true]) {
      await page.goto("/", { waitUntil: "domcontentloaded" });
      const observed = await page.evaluateHandle(() => {
        const state = { appeared: false };
        new MutationObserver(() => { state.appeared = true; }).observe(document, {
          subtree: true, attributes: true, attributeFilter: ["data-invite"],
        });
        scrollTo({ top: 90, behavior: "instant" });
        return state;
      });
      await page.waitForSelector("#navbar-root[data-scrolled]", { state: "attached" });
      if (backToTop) {
        await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
        await page.waitForSelector("#navbar-root[data-scrolled]", { state: "detached" });
      }
      const launch = page.locator("[data-chat-launch]");
      await expect(launch).toHaveCount(0);
      await expect(launch).toBeVisible({ timeout: 12000 });
      expect(await page.evaluate(() => scrollY)).toBe(backToTop ? 0 : 90);
      await expect(page.locator(".chat-invite")).toBeHidden();
      expect(await observed.evaluate(state => state.appeared)).toBe(false);
    }
  });
}
