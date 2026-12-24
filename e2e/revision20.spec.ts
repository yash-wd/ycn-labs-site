import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const url = "/?hero=4&founder=3";
const section = "#why-ycn";
const feature = ".ycnr-trust-feature";
const mark = ".ycnr-trust-glyph";
const cards = ".ycnr-trust-notes > div";

async function openPreview(page: Page, theme: string) {
  await page.addInitScript(value => localStorage.setItem("theme", value), theme);
  await page.goto(url);
  await expect(page.locator("html")).toHaveClass(new RegExp(theme));
  await expect(page.locator(section)).toHaveAttribute("data-founder", "3");
  await expect(page.locator(".cinematic-thread path[d]")).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.locator(feature).evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
}

async function checkCards(page: Page) {
  const result = await page.locator(cards).evaluateAll(async rows => {
    const start = rows[0].getBoundingClientRect().top + scrollY - innerHeight;
    const order = new Set<number>();
    let peak = 0;
    let borders = 0;
    const sample = () => {
      let active = 0;
      rows.forEach((row, i) => {
        const bar = getComputedStyle(row, "::before");
        const css = getComputedStyle(row);
        if (Number(bar.opacity) > 0 && bar.content !== "none") {
          active++;
          order.add(i);
        }
        const accent = bar.backgroundColor;
        if (css.borderLeftColor === accent || css.borderBottomColor === accent ||
          (css.boxShadow.includes("inset") && css.boxShadow.includes(accent))) borders++;
      });
      peak = Math.max(peak, active);
    };
    for (let i = 0; i <= 32; i++) {
      scrollTo({ top: start + 45 * i, behavior: "instant" });
      await new Promise(requestAnimationFrame);
      sample();
      if (rows.some(row => row.hasAttribute("data-lit-note"))) {
        const until = performance.now() + 160;
        while (performance.now() < until) {
          await new Promise(requestAnimationFrame);
          sample();
        }
      }
    }
    return { peak, borders, order: [...order] };
  });
  expect(result).toEqual({ peak: 1, borders: 0, order: [0, 1, 2] });
}

if (isCinematicEnabled()) {
  for (const theme of ["dark", "light"] as const) {
    for (const width of [320, 393, 1280, 1440]) {
      const viewport = { width, height: 900 };
      test(`founder 3 ${theme} ${width} single accent, rest, hover and keyboard`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.mouse.move(1, 1);
        await openPreview(page, theme);
        const root = page.locator(section);
        const glyph = page.locator(mark);
        await expect(glyph.locator("svg")).toHaveCount(0);
        await expect(glyph).toHaveCSS("outline-style", "none");
        await expect(glyph).toHaveCSS("border-top-width", "0px");
        expect(await glyph.evaluate(el => (el as HTMLElement).tabIndex)).toBe(-1);
        await page.waitForTimeout(6000);
        expect(await root.evaluate(el => el.getAnimations({ subtree: true })
          .filter(a => a.playState === "running").length)).toBe(0);
        await expect(glyph).toHaveCSS("text-shadow", "none");
        const card = page.locator(feature);
        await card.hover({ position: { x: 12, y: 40 } });
        await expect(glyph).not.toHaveCSS("text-shadow", "none");
        const angle = await glyph.evaluate(el => parseFloat((el as HTMLElement).style.rotate.split(" ").at(-1)!));
        expect(angle).toBeGreaterThan(0);
        expect(angle).toBeLessThanOrEqual(6);
        await page.mouse.move(1, 1);
        await expect(glyph).toHaveCSS("text-shadow", "none");
        // Centering the feature for hover can light the middle note on desktop.
        // Begin the forward scroll above the group after that bar has faded.
        await page.locator(".ycnr-trust-notes").evaluate(el => {
          scrollBy({ top: el.getBoundingClientRect().top - innerHeight - 40, behavior: "instant" });
        });
        await expect.poll(() => page.locator(cards).evaluateAll(rows =>
          rows.every(row => !row.hasAttribute("data-lit-note") && getComputedStyle(row, "::before").opacity === "0")
        )).toBe(true);
        await checkCards(page);
        await card.locator("a").focus();
        await page.keyboard.press("Tab");
        await page.keyboard.press("Shift+Tab");
        await expect(glyph).not.toHaveCSS("text-shadow", "none");
        for (const note of await page.locator(cards).all()) {
          await page.keyboard.press("Tab");
          await expect(note).toBeFocused();
          await expect(note).toHaveCSS("translate", "0px -3px");
          await expect(note).toHaveCSS("outline-style", "solid");
        }
        await expect(glyph).toHaveCSS("text-shadow", "none");
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await expect(root).not.toHaveAttribute("data-founder", "3");
        await expect(glyph).toHaveCSS("text-shadow", "none");
        await expect(page.locator(cards).last()).toHaveCSS("translate", "none");
        expect(await root.evaluate(el => el.getAnimations({ subtree: true })
          .filter(a => a.playState === "running").length)).toBe(0);
      });

      test(`founder 3 ${theme} ${width} tap fades and HTML fallback`, async ({ browser, baseURL }) => {
        const touch = await browser.newPage({ baseURL, viewport, hasTouch: true });
        try {
          await openPreview(touch, theme);
          const glyph = touch.locator(mark);
          await touch.waitForTimeout(1100);
          await expect(glyph).toHaveCSS("text-shadow", "none");
          await touch.locator(feature).tap({ position: { x: 25, y: 65 } });
          await touch.waitForTimeout(220);
          expect(await glyph.evaluate(el => getComputedStyle(el).textShadow)).not.toBe("none");
          await touch.waitForTimeout(2780);
          expect(await glyph.evaluate(el => getComputedStyle(el).textShadow)).toBe("none");
        } finally {
          await touch.close();
        }
        const plain = await browser.newPage({ baseURL, viewport, javaScriptEnabled: false, colorScheme: theme });
        try {
          await plain.goto(url);
          await expect(plain.locator(mark)).toHaveText("YCN");
          await expect(plain.locator(feature + " a")).toBeVisible();
          await expect(plain.locator(cards)).toHaveCount(3);
          for (const card of await plain.locator(cards).all()) {
            await expect(card).toBeVisible();
            await expect(card).toHaveCSS("opacity", "1");
          }
        } finally {
          await plain.close();
        }
      });
    }
  }

  test(`founder 3 N3 jump settles in-view content within 450 ms`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(url);
    // The opt-in heading replaces the plain URL's split words.
    await expect(page.locator(section)).toHaveAttribute("data-founder", "3");
    await page.mouse.move(1, 1);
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
