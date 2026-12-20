import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const baseline = process.env.CINEMATIC_BASE_URL ?? "http://127.0.0.1:3106/";
const link = "[data-journey]";
const phone = '[data-device="phone"]';
const laptop = '[data-device="laptop"]';

async function ready(page: Page) {
  await page.goto("/");
  await page.mouse.move(1, 1);
  await expect(page.locator(link)).toHaveAttribute("data-journey", "ready");
  await page.evaluate(() => document.fonts.ready);
}

async function clock(page: Page) {
  return page.locator(link).evaluate(el => {
    const loop = el.getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations === Infinity);
    return {
      count: loop.length,
      running: loop.filter(a => a.playState === "running").length,
      time: Number(loop[0]?.currentTime),
    };
  });
}

async function frozen(page: Page) {
  await expect.poll(async () => (await clock(page)).running).toBe(0);
  await page.waitForTimeout(80);
  const before = await clock(page);
  expect(before.count).toBeGreaterThan(0);
  await page.waitForTimeout(350);
  expect((await clock(page)).time).toBe(before.time);
}

if (isCinematicEnabled()) {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("X7 server HTML has only the initial compositions, visible without JavaScript", async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
    try {
      await page.goto("/");
      const hero = page.locator(link);
      await expect(hero).toHaveAttribute("href", "#showroom");
      await expect(hero).toHaveAttribute("data-journey", "initial");
      await expect(hero.locator(phone)).toContainText("What do you need?");
      await expect(hero.locator(laptop)).toContainText("Schedule");
      await expect(hero).not.toContainText("Demo result");
      await expect(hero).not.toContainText("Request details");
      await expect(hero.locator('[inert][aria-hidden="true"][data-device]')).toHaveCount(2);
      await expect(hero.locator("button,input,form")).toHaveCount(0);
      for (const selector of [phone, laptop, "#hero-title", "#hero-title + p", '[href="/contact"]', '[href="/what-we-solve"]']) {
        await expect(page.locator("#hero-foundation-root " + selector)).toBeVisible();
      }
    } finally {
      await page.close();
    }
  });

  test("X7 preview matches the ordinary build with no layout shift across the loop", async ({ page }) => {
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
    for (const caption of ["Check your request", "Demo result", "Request details", "What do you need?"]) {
      await expect.poll(() => page.locator(link).getByText(caption, { exact: true })
        .evaluate(el => Number(getComputedStyle(el.parentElement!).opacity)), { timeout: 4200 }).toBe(1);
    }
    await expect(page.locator("html")).not.toHaveAttribute("data-shifted", "yes");
  });

  test("X7 hover, focus, hidden tab and leaving the viewport suspend all animation clocks", async ({ page }) => {
    await ready(page);
    const hero = page.locator(link);
    await expect.poll(async () => (await clock(page)).running).toBeGreaterThan(0);
    await hero.hover();
    await frozen(page);
    await page.mouse.move(1, 1);
    await expect.poll(async () => (await clock(page)).running).toBeGreaterThan(0);
    await hero.focus();
    await frozen(page);
    await page.keyboard.press("Tab");
    await expect.poll(async () => (await clock(page)).running).toBeGreaterThan(0);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await frozen(page);
    await page.evaluate(() => {
      Reflect.deleteProperty(document, "hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(async () => (await clock(page)).running).toBeGreaterThan(0);
    await page.evaluate(() => scrollTo({ top: innerHeight * 2, behavior: "instant" }));
    await frozen(page);
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await expect.poll(async () => (await clock(page)).running).toBeGreaterThan(0);
  });

  test("X7 explicit pause and play work by keyboard and preserve focus", async ({ page }) => {
    await ready(page);
    const button = page.getByRole("button", { name: /demonstration$/ });
    await button.focus();
    await page.keyboard.press("Space");
    await expect(button).toHaveAccessibleName("Play demonstration");
    await frozen(page);
    await page.keyboard.press("Enter");
    await expect(button).toHaveAccessibleName("Pause demonstration");
    await expect(button).toBeFocused();
    await expect.poll(async () => (await clock(page)).running).toBeGreaterThan(0);
  });

  test("X7 screen transitions never superimpose two sets of words", async ({ page }) => {
    await ready(page);
    const overlaps = await page.locator(link).evaluate(el => {
      const loops = el.getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations === Infinity);
      const labels = Array.from(el.querySelectorAll("text"));
      const groups = [
        ["What do you need?", "Check your request", "Demo result"],
        ["Schedule", "Requests"],
        ["Meena · Wall painting", "Request details"],
      ].map(group => group.map(word => [...labels].reverse().find(node => node.textContent === word)!));
      loops.forEach(a => a.pause());
      const hits: number[] = [];
      for (let ms = 0; ms < 11200; ms += 50) {
        loops.forEach(a => { a.currentTime = ms; });
        for (const group of groups) {
          const visible = group.filter(node => {
            for (let n: Element | null = node; n && n !== el; n = n.parentElement) {
              if (getComputedStyle(n).opacity === "0") return false;
            }
            return true;
          });
          if (visible.length > 1) hits.push(ms);
        }
      }
      return hits;
    });
    expect(overlaps).toEqual([]);
  });

  test("X7 reduced motion stays on the completed request without a signal or loop", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await ready(page);
    await expect(page.getByRole("button", { name: /demonstration$/ })).toHaveCount(0);
    await expect(page.locator(link + " > div > svg")).toBeHidden();
    for (const caption of ["Demo result", "Request details"]) {
      await expect(page.locator(link).getByText(caption, { exact: true }).locator("..")).toHaveCSS("opacity", "1");
    }
    expect((await clock(page)).count).toBe(0);
  });
}
