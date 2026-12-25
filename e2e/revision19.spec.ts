import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const section = "#why-ycn";
const mark = ".ycnr-trust-glyph";
const notes = ".ycnr-trust-notes";
const cards = notes + " > div";

async function readable(page: Page) {
  await expect(page.locator(cards)).toHaveCount(3);
  await expect(page.locator(mark)).toHaveText("YCN");
  await expect(page.locator(section + ' a[href="/about"]')).toBeVisible();
  const report = await page.locator(section).evaluate(el => {
    const all = (s: string) => [...el.querySelectorAll(s)];
    const rows = all(".ycnr-trust-notes > div");
    const overlaps = (nodes: Element[]) => nodes.some((a, i) => {
      const x = a.getBoundingClientRect();
      return nodes.slice(i + 1).some(b => {
        const y = b.getBoundingClientRect();
        return x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom;
      });
    });
    // Chromium gives collapsed FAQ answers no box. Check them expanded.
    const closed = [...el.querySelectorAll<HTMLDetailsElement>("details:not([open])")];
    for (const answer of closed) answer.open = true;
    const visible = all("h2, h3, p, a, .ycnr-trust-feature, .ycnr-trust-notes > div").every(node => {
      for (let n: Element | null = node; n && n !== el; n = n.parentElement) {
        const css = getComputedStyle(n);
        if (Number(css.opacity) !== 1 || css.visibility !== "visible") return false;
      }
      return node.getBoundingClientRect().width > 0 && node.scrollWidth <= node.clientWidth + 1;
    });
    for (const answer of closed) answer.open = false;
    return {
      visible, overflow: document.documentElement.scrollWidth > innerWidth,
      collided: overlaps([...rows, ...all(".ycnr-trust-feature")]) ||
        overlaps(all(".ycnr-trust-feature > *")) ||
        rows.some(row => overlaps([...row.children]) || overlaps([...row.querySelectorAll("h3, p")])),
    };
  });
  expect(report).toEqual({ visible: true, overflow: false, collided: false });
}

async function enter(page: Page, selector: string) {
  await page.locator(selector).evaluate(el => {
    scrollBy({ top: el.getBoundingClientRect().top - innerHeight - 40, behavior: "instant" });
  });
  await page.waitForTimeout(350);
  await page.evaluate(() => scrollBy({ top: 155, behavior: "instant" }));
}

if (isCinematicEnabled()) {
  for (const variant of ["1", "2"]) {
    const url = "/?hero=4&founder=" + variant;
    for (const theme of ["light", "dark"] as const) {
      for (const width of [320, 393, 1280, 1440]) {
        test(`founder ${variant} ${theme} ${width} entrance, rest and fallbacks`, async ({ page, browser, baseURL }) => {
          const viewport = { width, height: 900 };
          await page.setViewportSize(viewport);
          await page.addInitScript(value => localStorage.setItem("theme", value), theme);
          await page.mouse.move(0, 0);
          await page.goto(url);
          await page.keyboard.press("Escape");
          await expect(page.locator("html")).toHaveClass(new RegExp(theme));
          const root = page.locator(section);
          await expect(root).toHaveAttribute("data-founder", variant);
          await expect(page.locator(".cinematic-thread path[d]")).toBeAttached();
          // Allow the initial desktop pin refresh to complete before positioning.
          await page.evaluate(async () => {
            await document.fonts.ready;
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
          });
          await page.waitForTimeout(400);
          await enter(page, section + " .ycnr-split-head");
          await expect(root.locator(".ycnr-split-head")).toHaveAttribute("data-arriving", "");
          await enter(page, notes);
          await expect(page.locator(notes)).toHaveAttribute("data-arriving", "");
          await expect(root.locator(".ycnr-trust-feature")).toHaveAttribute("data-trace", "");
          await page.waitForTimeout(6000);
          expect(await root.evaluate(el => el.getAnimations({ subtree: true })
            .filter(a => a.playState === "running").length)).toBe(0);
          await readable(page);
          if (width < 400) {
            const clearance = await page.evaluate(() => {
              const dot = document.querySelector(".thread-head")!;
              const right = dot.getBoundingClientRect().right + parseFloat(getComputedStyle(dot).strokeWidth) / 2;
              return Math.min(...[...document.querySelectorAll(".ycnr-faq-mini summary")].map(q => {
                const text = document.createRange();
                text.selectNodeContents(q);
                return text.getBoundingClientRect().left - right;
              }));
            });
            expect(clearance).toBeGreaterThanOrEqual(8);
          }
          await page.emulateMedia({ reducedMotion: "reduce" });
          await expect(root).not.toHaveAttribute("data-founder", variant);
          await expect(page.locator(mark + " svg")).toHaveCount(0);
          await page.locator(cards).first().focus();
          expect(await root.evaluate(el => el.getAnimations({ subtree: true })
            .filter(a => a.playState === "running").length)).toBe(0);
          await readable(page);
          await expect(page.locator(cards).first()).toHaveCSS("translate", "none");

          const plain = await browser.newPage({ javaScriptEnabled: false, viewport, baseURL, colorScheme: theme });
          try {
            await plain.goto(url);
            await readable(plain);
            await expect(plain.locator(mark + " svg")).toHaveCount(0);
          } finally {
            await plain.close();
          }
        });
      }
    }

    test(`founder ${variant} scroll sequence, focus, pointer and jump`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/?founder=" + variant);
      await expect(page.locator(section)).toHaveAttribute("data-founder", variant);
      await expect(page.locator(".cinematic-thread path[d]")).toBeAttached();
      await page.locator(notes).evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await readable(page);
      const feature = page.locator(".ycnr-trust-feature");
      await feature.hover({ position: { x: 20, y: 20 } });
      if (variant === "2") {
        await expect.poll(() => page.locator(mark).evaluate(el => parseFloat((el as HTMLElement).style.rotate.split(" ").at(-1)!))).toBeGreaterThan(0);
        expect(await page.locator(mark).evaluate(el => parseFloat((el as HTMLElement).style.rotate.split(" ").at(-1)!))).toBeLessThanOrEqual(6);
      }
      await page.mouse.move(1, 1);
      const sequence = await page.evaluate(async () => {
        const group = document.querySelector(".ycnr-trust-notes")!;
        const rows = [...group.children];
        const start = group.getBoundingClientRect().top + scrollY - innerHeight;
        const seen = new Set<number>();
        for (let i = 0; i <= 30; i++) {
          scrollTo({ top: start + i * 50, behavior: "instant" });
          await new Promise(requestAnimationFrame);
          const current = rows.findIndex(row => row.hasAttribute("data-lit-note"));
          if (current >= 0) seen.add(current);
        }
        return [...seen];
      });
      expect(sequence).toEqual(variant === "2" ? [0, 1, 2] : []);
      await feature.locator("a").focus();
      for (const row of await page.locator(cards).all()) {
        await page.keyboard.press("Tab");
        await expect(row).toBeFocused();
        await expect(row).toHaveCSS("translate", "0px -4px");
      }
      await readable(page);
    });

    test(`founder ${variant} N3 jump settles in-view content within 450 ms`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/?founder=" + variant);
      // The opt-in heading replaces the plain URL's split words.
      await expect(page.locator(section)).toHaveAttribute("data-founder", variant);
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

  test("plain URL retains the earlier founder and keeps the slash gap at peak scale", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.locator(".cinematic-word").first()).toBeAttached();
    await expect(page.locator("[data-founder], .ycnr-trust-glyph svg")).toHaveCount(0);
    const label = page.locator(".ycnr-numbergrid li").nth(1).locator("> span");
    const gap = () => label.evaluate(el => {
      const number = el.firstElementChild!.getBoundingClientRect();
      const slash = el.children[1].getBoundingClientRect();
      return slash.left - number.right;
    });
    const original = await gap();
    expect(original).toBeGreaterThan(0);
    await page.evaluate(() => {
      const s = document.querySelector(".pin-spacer")!.getBoundingClientRect();
      scrollTo({ top: s.top + (s.height - innerHeight) / 2, behavior: "instant" });
    });
    await page.waitForFunction(() => {
      const n = document.querySelectorAll(".ycnr-numbergrid li > span > span:first-child")[1];
      return new DOMMatrix(getComputedStyle(n).transform).a > 1.5;
    });
    expect(await gap()).toBeCloseTo(original, 0);
  });
}
