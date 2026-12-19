import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const content = "#hero-title, #showroom-title, .ycnr section[aria-labelledby^=ycnr] h2, #hero-foundation-root a, .ycnr-offer, .ycnr-numbergrid li, .ycnr-final-actions a";

async function visible(page: Page) {
  const elements = page.locator(content);
  expect(await elements.count()).toBeGreaterThanOrEqual(20);
  for (const el of await elements.all()) {
    await expect(el).toBeVisible();
    expect(await el.evaluate(node => {
      for (let n: Element | null = node; n; n = n.parentElement) {
        if (+getComputedStyle(n).opacity === 0) return false;
      }
      return true;
    })).toBe(true);
  }
}

if (isCinematicEnabled()) {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/cinematic/);
  });

  test("reduced motion leaves all headings and actions visible without pinning", async ({ page }) => {
    await page.locator(".cinematic-line").waitFor({ state: "attached" });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".pin-spacer, .cinematic-line, .cinematic-word")).toHaveCount(0);
    await visible(page);
  });

  for (const width of [375, 1440]) {
    test("complete scroll at " + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.locator(".cinematic-line").waitFor({ state: "attached" });
      await expect(page.locator(".pin-spacer")).toHaveCount(width === 1440 ? 1 : 0);
      await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await visible(page);
      await expect(page.locator(".cinematic-word > span").last()).toHaveCSS("opacity", "1");
    });
  }

  test("Tab reaches three steps and both final actions", async ({ page }) => {
    await expect(page.locator('.ycnr-numbergrid li[tabindex="0"]')).toHaveCount(3);
    await expect(page.locator(".ycnr-final-actions a")).toHaveCount(2);
    await page.locator(".ycnr-offer").last().focus();
    for (const el of await page.locator(".ycnr-numbergrid li, .ycnr-final-actions a").all()) {
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press("Tab");
        if (await el.evaluate(node => node === document.activeElement)) break;
      }
      await expect(el).toBeFocused();
      await expect(el).toBeInViewport();
    }
  });

  test("homepage has no console or page errors", async ({ page }) => {
    const errors: string[] = [];
    // Match the report-only diagnostic contract in e2e/site.spec.ts.
    const diagnostic = "The Content Security Policy directive 'upgrade-insecure-requests' is ignored when delivered in a report-only policy.";
    let diagnosticCount = 0;
    page.on("console", message => {
      if (message.type() !== "error") return;
      if (message.text() === diagnostic) diagnosticCount++;
      else errors.push(message.text());
    });
    page.on("pageerror", error => errors.push(error.message));
    const response = await page.reload();
    await page.locator(".cinematic-word").first().waitFor();
    expect(errors).toEqual([]);
    expect(diagnosticCount).toBeLessThanOrEqual(1);
    if (diagnosticCount) {
      expect(response?.headers()["content-security-policy-report-only"]).toContain("upgrade-insecure-requests");
    }
  });
}
