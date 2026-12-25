import { expect, test } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

if (isCinematicEnabled()) {
  test("A3 closing actions have equal boxes and a single gap", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 375, 414, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const [a, b] = await page.locator(".ycnr-final-actions a").evaluateAll(links =>
        links.map(el => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height, padding: getComputedStyle(el).padding };
        }));
      expect(a.h).toBeGreaterThanOrEqual(44);
      expect(a.h).toBe(b.h);
      expect(a.padding).toBe(b.padding);
      expect(Math.abs(a.w - b.w)).toBeLessThan(1);
      expect(width < 600 ? b.x - a.x : b.y - a.y).toBeCloseTo(0);
      expect(width < 600 ? b.y - a.y - a.h : b.x - a.x - a.w).toBeCloseTo(16, 0);
    }
  });

  test("A4 founder content settles, link is reachable and mark stays clear", async ({ page }) => {
    await page.goto("/");
    const card = page.locator(".ycnr-trust-feature");
    await expect(page.locator(".cinematic-word").first()).toBeAttached();
    await card.evaluate(node => node.scrollIntoView({ behavior: "instant", block: "center" }));
    await card.locator("a").focus();
    await expect(card).toHaveCSS("opacity", "1");
    await expect(card.locator("a")).toBeFocused();
    await expect(card.locator(".ycnr-trust-glyph")).toHaveAttribute("aria-hidden", "true");
    const shift = await card.locator(".ycnr-trust-glyph").evaluate(el =>
      new DOMMatrix(getComputedStyle(el).transform).m42);
    expect(Math.abs(shift)).toBeLessThanOrEqual(12);
    for (const note of await page.locator(".ycnr-trust-notes > div").all()) {
      await note.scrollIntoViewIfNeeded();
      await expect(note).toHaveCSS("opacity", "1");
    }
  });

  test("A5 native FAQ opens, reverses and closes without losing focus", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".cinematic-word").first()).toBeAttached();
    const item = page.locator(".ycnr-faq-mini details").first();
    const summary = item.locator("summary");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(item).toHaveJSProperty("open", true);
    await page.keyboard.press("Space");
    await expect(item).toHaveJSProperty("open", false);
    await expect(summary).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(item.locator("p")).toHaveCSS("opacity", "1");
    expect(await summary.evaluate(el => getComputedStyle(el, "::after").content)).toBe('""');
    await expect.poll(() => summary.evaluate(el =>
      new DOMMatrix(getComputedStyle(el, "::after").transform).a)).toBeCloseTo(-Math.SQRT1_2, 2);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".cinematic-word")).toHaveCount(0);
    await page.keyboard.press("Space");
    expect(await item.evaluate(el => [(el as HTMLDetailsElement).open, el.getAnimations({ subtree: true }).length])).toEqual([false, 0]);
  });

  test("B3 each entrance preserves the shop and thread and honours reduced motion", async ({ page }) => {
    for (const id of ["1", "2", "3"]) {
      await page.goto("/?hero=" + id);
      await expect(page.locator("html")).toHaveAttribute("data-hero-preview", id);
      await expect(page.locator("#hero-title")).toBeVisible();
      await expect(page.locator('#hero-foundation-root [data-device]')).toHaveCount(2);
      await expect(page.locator(".cinematic-thread")).toHaveCount(1);
      await expect(page.locator(".hero-bridge")).toHaveCount(0);
      await expect(page.locator("#hero-title span").first()).toHaveCSS("animation-name", "none");
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await expect(page.locator(".hero-bridge, .cinematic-thread")).toHaveCount(0);
    await expect(page.locator("#hero-title")).toBeVisible();
  });
}
