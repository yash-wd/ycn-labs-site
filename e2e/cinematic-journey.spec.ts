import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const baseline = process.env.CINEMATIC_BASE_URL ?? "http://127.0.0.1:3106/";
const link = '#hero-foundation-root a:has([data-device])';
const phone = '[data-device="phone"]';
const laptop = '[data-device="laptop"]';

async function ready(page: Page) {
  await page.goto("/");
  await page.mouse.move(1, 1);
  await expect(page.locator(".cinematic-line")).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
}

if (isCinematicEnabled()) {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Shop hero server HTML is visible without JavaScript", async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
    try {
      await page.goto("/");
      const hero = page.locator(link);
      await expect(hero).toHaveAttribute("href", "#showroom");
      await expect(hero).toContainText("Example shop. Not a real business or client.");
      await expect(hero.locator(phone)).toContainText("Showcase your products.");
      await expect(hero.locator(laptop)).toContainText("Shop now");
      await expect(hero).not.toContainText("Demo result");
      await expect(hero).not.toContainText("Request details");
      await expect(hero.locator('[aria-hidden="true"][data-device]')).toHaveCount(2);
      await expect(hero.locator("button,input,form")).toHaveCount(0);
      for (const selector of [phone, laptop, "#hero-title", "#hero-title + p", '[href="/contact"]', '[href="/what-we-solve"]']) {
        await expect(page.locator("#hero-foundation-root " + selector)).toBeVisible();
      }
    } finally {
      await page.close();
    }
  });

  test("Shop preview matches the ordinary build with no layout shift", async ({ page }) => {
    await page.addInitScript(() => {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if (!Reflect.get(entry, "hadRecentInput")) document.documentElement.dataset.shifted = "yes";
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    for (const [width, height] of [[375, 812], [768, 1024], [1024, 768], [1280, 800], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.goto(baseline);
      await page.evaluate(() => document.fonts.ready);
      const box = await page.locator('#hero-foundation-root a:has([data-device])').boundingBox();
      expect(box).not.toBeNull();
      await ready(page);
      await expect.poll(() => page.locator(link).boundingBox()).toEqual(box);
      await expect(page.locator("html")).not.toHaveAttribute("data-shifted", "yes");
    }
    await expect(page.locator("[data-journey]")).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-shifted", "yes");
  });

  test("shop hero is a single link into the showroom, without playback buttons", async ({ page }) => {
    await ready(page);
    await expect(page.locator("#hero-foundation-root button")).toHaveCount(0);
    await expect(page.locator(link)).toHaveAccessibleName(/Example shop on a laptop and a phone/);
    await page.locator(link).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#showroom$/);
    await expect(page.locator("#showroom")).toBeInViewport();
  });

  test("return navigation restores one homepage animation layer without refreshing", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await ready(page);
    for (let i = 0; i < 3; i++) {
      await page.locator('#hero-foundation-root a[href="/what-we-solve"]').click();
      await page.waitForURL("**/what-we-solve");
      await expect(page.locator(".cinematic-thread")).toHaveCount(0);
      await expect(page.locator("main h1")).toBeVisible();
      await page.goBack();
      await expect(page.locator(".cinematic-line")).toHaveCount(1);
      await expect(page.locator(".cinematic-thread")).toHaveCount(1);
      await expect(page.locator(link)).toContainText("Example shop.");
    }
    expect(errors).toEqual([]);
  });

  test("shared motion reaches inner pages and 404 and releases header on reduced motion", async ({ page }) => {
    for (const route of ["/work", "/privacy", "/contact", "/start", "/unknown-route"]) {
      await page.goto(route);
      await expect(page.locator("#navbar-root")).toHaveAttribute("data-auto-hide", "");
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator(".site-top")).toBeHidden();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect(page.locator("#navbar-root")).not.toHaveAttribute("data-auto-hide", "");
      await expect(page.locator("main h1")).toHaveCSS("opacity", "1");
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }
  });

  test("return to top is keyboard operable and moves focus in both motion settings", async ({ page }) => {
    for (const reducedMotion of ["reduce", "no-preference"] as const) {
      await page.emulateMedia({ reducedMotion });
      await page.goto("/privacy");
      await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
      const top = page.getByRole("button", { name: "Back to top" });
      await expect(top).toBeVisible();
      await top.focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await expect(page.locator("#main-content")).toBeFocused();
      await expect(top).toBeHidden();
    }
  });
}
