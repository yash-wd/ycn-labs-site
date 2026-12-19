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

if (isCinematicEnabled()) {
  test.describe("revision 4 desktop acceptance", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test.beforeEach(async ({ page }) => {
      await expect(page.locator(".pin-spacer")).toHaveCount(1);
      await page.evaluate(() => document.fonts.ready);
    });

    async function scroll(page: Page, top: number) {
      await page.evaluate(async y => {
        scrollTo({ top: y, behavior: "instant" });
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      }, top);
    }

    // Use the untransformed layout box, not the moving edge of the artwork.
    async function bounds(page: Page, selector: string) {
      return page.locator(selector).first().evaluate((el: HTMLElement) => {
        let top = 0;
        for (let p: HTMLElement | null = el; p; p = p.offsetParent as HTMLElement | null) {
          top += p.offsetTop + (p.offsetParent?.clientTop ?? 0);
        }
        return { top, height: el.offsetHeight, viewport: innerHeight };
      });
    }

    test("M5 preserves the statement line break and accessible name", async ({ page }) => {
      for (const width of [1440, 375]) {
        await page.setViewportSize({ width, height: 900 });
        const heading = page.locator("#ycnr-trust-heading");
        await expect(heading).toHaveAccessibleName("Founder-led. Fully accountable.");
        await expect(heading.locator(".cinematic-word")).toHaveCount(3);
        const rows = await heading.locator(".cinematic-word").evaluateAll(words =>
          words.map(word => word.getBoundingClientRect().top)
        );
        expect(rows[1]).toBeGreaterThan(rows[0]);
      }
    });

    test("M2 separates devices by at least 110px at 60%", async ({ page }) => {
      const hero = await bounds(page, "#hero-foundation-root");
      await scroll(page, hero.top + .6 * hero.height);
      const travel = await page.locator("#hero-foundation-root [data-device]").evaluateAll(devices =>
        devices.map(el => new DOMMatrix(getComputedStyle(el).transform).m42)
      );
      expect(travel).toHaveLength(2);
      const displacement = Math.abs(travel[0] - travel[1]);
      await test.info().attach("device travel", { body: JSON.stringify({ travel, displacement }) });
      expect(displacement).toBeGreaterThanOrEqual(110);
    });

    test("M3 completes only near the viewport centre", async ({ page }) => {
      const selector = '#showroom [role="tabpanel"]:not([hidden])';
      const frame = await bounds(page, selector);
      const start = frame.top - .85 * frame.viewport;
      const centre = frame.top + (frame.height - frame.viewport) / 2;
      const sample = async (y: number) => {
        await scroll(page, y);
        return page.locator(selector).evaluate(el => {
          const box = el.getBoundingClientRect();
          const scale = new DOMMatrix(getComputedStyle(el).transform).m11;
          return {
            progress: (scale - .8) / .2,
            centreError: Math.abs((box.top + box.height / 2) / innerHeight - .5),
          };
        });
      };
      const first = await sample(start);
      const before = await sample(centre - .12 * frame.viewport);
      const last = await sample(centre + 2);
      await test.info().attach("showroom progress", { body: JSON.stringify({ first, before, last }) });
      expect(first.progress).toBeLessThan(.15);
      expect(before.progress).toBeLessThan(.999);
      expect(last.progress).toBeCloseTo(1, 2);
      expect(last.centreError).toBeLessThanOrEqual(.1);
    });

    test("M4 separates all three stages in both directions", async ({ page }) => {
      const spacer = await bounds(page, ".pin-spacer");
      const height = await page.locator("#how-it-works").evaluate((el: HTMLElement) => el.offsetHeight);
      const distance = spacer.height - height;
      expect(distance).toBeLessThanOrEqual(2 * spacer.viewport);
      const start = spacer.top + (height - spacer.viewport) / 2;
      for (const active of [0, 1, 2, 1, 0]) {
        await scroll(page, start + distance * (active + .5) / 3);
        await expect(page.locator("#how-it-works")).toHaveCSS("position", "fixed");
        const steps = await page.locator(".ycnr-numbergrid li").evaluateAll(items =>
          items.map(el => ({
            opacity: Number(getComputedStyle(el).opacity),
            x: new DOMMatrix(getComputedStyle(el).transform).m41,
          }))
        );
        await test.info().attach("stage " + active, { body: JSON.stringify(steps) });
        expect(steps[active].opacity).toBe(1);
        const number = page.locator(".ycnr-numbergrid li").nth(active).locator("> span > span").first();
        await expect(number).toHaveCSS("display", "inline-block");
        expect(await number.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m11)).toBeCloseTo(1.35);
        for (const [i, step] of steps.entries()) {
          if (i === active) continue;
          expect(steps[active].opacity - step.opacity).toBeGreaterThanOrEqual(.7);
          expect(Math.abs(step.x - steps[active].x)).toBeGreaterThanOrEqual(32);
        }
      }
    });

    test("M6 cards stay below 20% at the 82% threshold and reverse", async ({ page }) => {
      const card = page.locator(".ycnr-offer").first();
      const box = await bounds(page, ".ycnr-offer");
      const start = box.top - box.viewport * .82;
      await scroll(page, Math.floor(start));
      const progress = await card.evaluate(el => Number(getComputedStyle(el).opacity));
      await test.info().attach("card progress", { body: String(progress) });
      expect(progress).toBeLessThan(.2);
      await scroll(page, start + 100);
      await expect(card).toHaveCSS("opacity", "1");
      await scroll(page, start - 100);
      await expect(card).toHaveCSS("opacity", "0");
    });
  });
}
