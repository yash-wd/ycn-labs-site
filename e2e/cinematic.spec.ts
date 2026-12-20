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
        // Sample the requested second frame in-page. A second driver round
        // trip can land after the reading deadline has completed the wipe.
        return page.locator(selector).evaluate(async (el, top) => {
          scrollTo({ top, behavior: "instant" });
          await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
          const box = el.getBoundingClientRect();
          const scale = new DOMMatrix(getComputedStyle(el).transform).m11;
          return {
            progress: (scale - .8) / .2,
            centreError: Math.abs((box.top + box.height / 2) / innerHeight - .5),
          };
        }, y);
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

    test("M4 separates all three stages in both directions", async ({ page, browserName }) => {
      const spacer = await bounds(page, ".pin-spacer");
      const height = await page.locator("#how-it-works").evaluate((el: HTMLElement) => el.offsetHeight);
      const distance = spacer.height - height;
      await test.info().attach("N6 pin travel", { body: JSON.stringify({ distance, viewport: spacer.viewport }) });
      expect(distance).toBeGreaterThan(0);
      expect(distance).toBeLessThanOrEqual(spacer.viewport);
      const start = spacer.top + (height - spacer.viewport) / 2;
      for (const active of [0, 1, 2, 1, 0]) {
        await scroll(page, start + distance * (active + .5) / 3);
        await expect(page.locator("#how-it-works")).toHaveCSS("position", "fixed");
        // Measure the numeral at peak emphasis, before N2 returns it to rest.
        const number = page.locator(".ycnr-numbergrid li").nth(active).locator("> span > span").first();
        await expect(number).toHaveCSS("display", "inline-block");
        await page.waitForFunction(index => {
          const el = document.querySelectorAll(".ycnr-numbergrid li > span > span:first-child")[index];
          return Math.abs(new DOMMatrix(getComputedStyle(el).transform).m11 - 1.6) < .005;
        }, active, { timeout: 1500 });
        await expect(page.locator(".ycnr-numbergrid li").nth(active)).toHaveCSS("opacity", "1");
        // R8-1 keeps every column stationary, including the two inactive steps.
        // WebKit occasionally paints the final scale frames after 450 ms.
        // The peak, final scale, opacity and stationary-column checks stay exact.
        await page.waitForTimeout(browserName === "webkit" ? 500 : 450);
        const steps = await page.locator(".ycnr-numbergrid li").evaluateAll(items =>
          items.map(el => ({
            opacity: Number(getComputedStyle(el).opacity),
            transform: getComputedStyle(el).transform,
          }))
        );
        await test.info().attach("stage " + active, { body: JSON.stringify(steps) });
        expect(steps[active].opacity).toBe(1);
        expect(await number.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m11)).toBeCloseTo(1);
        for (const [i, step] of steps.entries()) {
          expect(step.transform).toBe("none");
          if (i === active) continue;
          expect(step.opacity).toBe(.62);
          expect(steps[active].opacity - step.opacity).toBeGreaterThanOrEqual(.35);
        }
      }
    });

    test("M6 cards stay below 20% at the 85% threshold and reverse", async ({ page }) => {
      const card = page.locator(".ycnr-offer").first();
      const box = await bounds(page, ".ycnr-offer");
      const start = box.top - box.viewport * .85;
      const progress = await card.evaluate(async (el, top) => {
        scrollTo({ top, behavior: "instant" });
        await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
        return Number(getComputedStyle(el).opacity);
      }, Math.floor(start));
      await test.info().attach("card progress", { body: String(progress) });
      expect(progress).toBeLessThan(.2);
      await scroll(page, start + 100);
      await expect(card).toHaveCSS("opacity", "1");
      await scroll(page, start - 100);
      await expect(card).toHaveCSS("opacity", "0");
      // A card still in view at rest must return to readable opacity after rewinding.
      await expect(card).toHaveCSS("opacity", "1");
    });
  });
}

if (isCinematicEnabled()) {
  test.describe("revision 5 homepage interactions", () => {
    test.beforeEach(async ({ page }) => {
      await expect(page.locator(".cinematic-line")).toHaveCount(1);
    });

    async function go(page: Page, top: number) {
      await page.evaluate(y => window.scrollTo({ top: y, behavior: "instant" }), top);
    }

    for (const width of [375, 1440]) {
      test("reading pauses at five positions, " + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 850 });
        await expect(page.locator(".pin-spacer")).toHaveCount(width === 1440 ? 1 : 0);
        const samples = [];
        for (const [selector, fraction] of [
          ["#hero-foundation-root", -.15],
          [".ycnr-offers", .80],
          [".ycnr-numbergrid", width === 1440 ? -.2 : .75],
          ["#why-ycn .ycnr-split-head", .76],
          ["#start", .69],
        ] as const) {
          const top = await page.locator(selector).evaluate((node, offset) =>
            node.getBoundingClientRect().top + scrollY - offset * innerHeight, fraction);
          await go(page, top);
          await page.waitForTimeout(800);
          const sample = await page.evaluate(() => {
            const walker = document.createTreeWalker(document.querySelector(".ycnr")!, NodeFilter.SHOW_TEXT);
            let count = 0;
            let minimum = 1;
            const dim: string[] = [];
            while (walker.nextNode()) {
              const node = walker.currentNode;
              const el = node.parentElement;
              if (!node.textContent?.trim() || !el || el.closest("[hidden], script, style, svg")) continue;
              if (el.closest("li[data-inactive]") && getComputedStyle(document.querySelector("#how-it-works")!).position === "fixed") continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              const box = range.getBoundingClientRect();
              if (!box.width || !box.height || box.bottom <= 0 || box.top >= innerHeight ||
                  box.right <= 0 || box.left >= innerWidth || getComputedStyle(el).visibility !== "visible") continue;
              let opacity = 1;
              for (let n: HTMLElement | null = el; n; n = n.parentElement) {
                opacity *= Number(getComputedStyle(n).opacity);
              }
              count++;
              minimum = Math.min(minimum, opacity);
              if (opacity < .99) dim.push(node.textContent.trim().slice(0, 45) + " " + opacity);
            }
            return { count, minimum, dim };
          });
          expect(sample.count).toBeGreaterThan(0);
          expect(sample.dim, selector).toEqual([]);
          expect(sample.minimum).toBeGreaterThanOrEqual(.99);
          samples.push({ selector, ...sample });
        }
        await test.info().attach("visible text at rest", { body: JSON.stringify(samples) });
      });

      test("direction, focus, menu and reduced-motion header " + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 850 });
        const header = page.locator("#navbar-root");
        const menu = page.locator("#navbar-menu-capsule-button");
        const y = () => header.evaluate(el => el.getBoundingClientRect().top);
        await go(page, 600);
        await expect.poll(y).toBeLessThan(-64);
        await go(page, 560);
        await expect.poll(y).toBe(0);
        await go(page, 700);
        await expect.poll(y).toBeLessThan(-64);
        await menu.focus();
        await expect.poll(y).toBe(0);
        await menu.press("Enter");
        await expect(menu).toHaveAttribute("aria-expanded", "true");
        await go(page, 900);
        await expect.poll(y).toBe(0);
        await page.keyboard.press("Escape");
        await expect(menu).toHaveAttribute("aria-expanded", "false");
        await page.emulateMedia({ reducedMotion: "reduce" });
        await expect(page.locator(".cinematic-line")).toHaveCount(0);
        await menu.blur();
        await go(page, 0);
        await go(page, 600);
        await page.waitForTimeout(350);
        expect(await y()).toBe(0);
      });
    }

    for (const action of ["click", "Enter", "Space", "tap"] as const) {
      test.describe(action, () => {
        const mobile = action === "tap";
        test.use({ hasTouch: mobile, viewport: { width: mobile ? 375 : 1440, height: 850 } });
        test("N5 demo four and arrow keys keep scroll position", async ({ page }) => {
          const tabs = page.locator("#showroom [role=tab]");
          const fourth = tabs.nth(3);
          const panel = page.locator("#panel-crm");
          const stage = page.locator("[data-cinematic-stage]");
          const height = await stage.evaluate(el => el.clientHeight);
          await fourth.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
          const before = await page.evaluate(() => scrollY);
          if (action === "click") await fourth.click();
          else if (action === "tap") await fourth.tap();
          else {
            await fourth.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
            await page.keyboard.press(action);
          }
          await expect(fourth).toHaveAttribute("aria-selected", "true");
          await expect(stage).not.toHaveAttribute("data-phase", /in|out/);
          await expect(panel).toBeVisible();
          await expect(fourth).toBeFocused();
          expect(await stage.evaluate(el => el.clientHeight)).toBe(height);
          const y = await page.evaluate(() => scrollY);
          await test.info().attach("N5 scroll delta", { body: String(y - before) });
          expect(Math.abs(y - before)).toBeLessThanOrEqual(2);
          for (const [key, index] of [["ArrowRight", 4], ["Home", 0], ["End", 5]] as const) {
            await page.keyboard.press(key);
            await expect(tabs.nth(index)).toBeFocused();
            await expect(tabs.nth(index)).toHaveAttribute("aria-selected", "true");
            await page.waitForTimeout(150);
            expect(await page.evaluate(() => scrollY)).toBe(y);
          }
        });
      });
    }
  });
}

if (isCinematicEnabled()) {
  test("reduced motion keeps position without an animated swap", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".cinematic-line")).toHaveCount(0);
    const tab = page.locator("#tab-crm");
    const before = await page.evaluate(() => scrollY);
    await tab.evaluate((el: HTMLElement) => el.click());
    await expect(tab).toBeFocused();
    await expect(page.locator("#panel-crm")).toBeVisible();
    const stage = page.locator("[data-cinematic-stage]");
    await expect(stage).not.toHaveAttribute("data-phase", /in|out/);
    expect(await page.evaluate(() => scrollY)).toBe(before);
  });
}

if (isCinematicEnabled()) {
  for (const [width, height] of [[375, 812], [1440, 900]]) {
    test.describe("revision 6 at " + width, () => {
      test.use({ viewport: { width, height }, hasTouch: width === 375 });

      for (const motion of ["no-preference", "reduce"] as const) {
        test("all six options stay visible without moving the page, " + motion, async ({ page }) => {
          await expect(page.locator(".cinematic-line")).toHaveCount(1);
          if (motion === "reduce") {
            await page.emulateMedia({ reducedMotion: motion });
            await expect(page.locator(".cinematic-thread")).toHaveCount(0);
          }
          const options = page.locator("#showroom [role=tab]");
          await expect(options).toHaveCount(6);
          await page.locator("#showroom [role=tablist]").evaluate(el =>
            el.scrollIntoView({ block: "center", behavior: "instant" }));
          const before = await page.evaluate(() => scrollY);
          const samples = [];
          for (const index of [1, 2, 3, 4, 5, 0]) {
            const tab = options.nth(index);
            if (width === 375) await tab.tap();
            else await tab.click();
            await expect(tab).toBeFocused();
            await expect(tab).toHaveAttribute("aria-selected", "true");
            await expect(page.locator("[data-cinematic-stage]")).not.toHaveAttribute("data-phase", /in|out/);
            const panel = page.locator("#" + await tab.getAttribute("aria-controls"));
            await expect(panel).toBeVisible();
            const geometry = await panel.evaluate(el => {
              const box = el.getBoundingClientRect();
              const options = document.querySelector("#showroom [role=tablist]")!.getBoundingClientRect();
              const header = document.querySelector("#navbar-root")!.getBoundingClientRect();
              const visible = Math.min(innerHeight, box.bottom) - Math.max(0, options.bottom, box.top);
              return {
                minTap: Math.min(...Array.from(document.querySelectorAll("#showroom [role=tab]"), tab => tab.getBoundingClientRect().height)),
                id: el.id, top: options.top, bottom: options.bottom, header: header.bottom,
                left: options.left, right: options.right, fraction: visible / box.height,
              };
            });
            samples.push(geometry);
            expect(geometry.minTap).toBeGreaterThanOrEqual(44);
            expect(geometry.top).toBeGreaterThanOrEqual(Math.max(0, geometry.header));
            expect(geometry.bottom).toBeLessThanOrEqual(height);
            expect(geometry.left).toBeGreaterThanOrEqual(0);
            expect(geometry.right).toBeLessThanOrEqual(width);
            expect(Math.abs(await page.evaluate(() => scrollY) - before)).toBeLessThanOrEqual(2);
            await expect(page.locator("#showroom [role=tablist]")).not.toHaveCSS("position", "sticky");
          }
          await test.info().attach("options and demo " + width + " " + motion, { body: JSON.stringify(samples) });
        });
      }

      test("signal runs from the phone to Start, rewinds and honours reduced motion", async ({ page }) => {
        const thread = page.locator(".cinematic-thread");
        await expect(thread).toHaveAttribute("aria-hidden", "true");
        await expect(thread).toHaveCSS("pointer-events", "none");
        const path = thread.locator("path");
        await expect(path).toHaveAttribute("d", /^M/);
        const progress = () => path.evaluate((el: SVGPathElement) =>
          1 - parseFloat(getComputedStyle(el).strokeDashoffset) / el.getTotalLength());
        await expect.poll(progress).toBeCloseTo(0, 4);
        await expect(thread.locator("circle:not(.thread-head)")).toHaveCount(5);
        const move = (fraction: number) => page.evaluate(f =>
          scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * f, behavior: "instant" }), fraction);
        await move(.45);
        await expect.poll(progress).toBeGreaterThan(0);
        expect(await progress()).toBeLessThan(1);
        await move(1);
        await expect.poll(progress).toBeCloseTo(1, 4);
        const button = page.locator("#start .ycnr-cta-primary");
        await expect(button).toHaveAttribute("data-thread-arrived", "");
        const gap = await path.evaluate((el: SVGPathElement) => {
          const tip = el.getPointAtLength(el.getTotalLength()).matrixTransform(el.getScreenCTM()!);
          const r = document.querySelector("#start .ycnr-cta-primary")!.getBoundingClientRect();
          return Math.hypot(Math.max(r.left - tip.x, tip.x - r.right, 0), Math.max(r.top - tip.y, tip.y - r.bottom, 0));
        });
        await test.info().attach("thread gap " + width, { body: String(gap) });
        expect(gap).toBeLessThanOrEqual(24);
        await move(0);
        await expect.poll(progress).toBeCloseTo(0, 4);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await expect(thread).toHaveCount(0);
        await expect(button).not.toHaveAttribute("data-thread-arrived", "");
      });
    });
  }
}
