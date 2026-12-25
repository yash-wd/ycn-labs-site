import { expect, test } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const forms = ["/contact", "/start"];
const calm = [...forms, "/privacy", "/terms"];
const routes = [
  "/", "/about", "/credits", "/engineering", "/how-we-work", "/what-we-solve", "/what-we-build",
  "/work", "/work/ycn-labs-website", "/work/service-business-website", "/work/request-workspace",
  "/work/quotation-builder", "/blog", "/blog/before-you-rebuild-your-business-website",
  "/gallery", "/updates", ...calm, "/not-a-real-path",
];

if (isCinematicEnabled()) {
  test("B2 form and legal routes stay still while the header remains available", async ({ page }) => {
    await page.addInitScript(() => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        if (this.closest("main")) document.documentElement.dataset.animated = this.tagName;
        return animate.apply(this, args);
      };
    });
    for (const route of ["/work", ...calm]) {
      await page.goto(route);
      await expect(page.locator("#navbar-root")).toHaveAttribute("data-auto-hide", "");
      if (route === "/work") {
        await expect(page.locator("html")).toHaveAttribute("data-animated", /.+/);
        continue;
      }
      if (forms.includes(route)) await expect(page.locator(".site-top")).toHaveCount(0);
      await page.evaluate(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) {
          scrollTo({ top: y, behavior: "instant" });
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
        }
      });
      await expect(page.locator("html"), route).not.toHaveAttribute("data-animated", /.+/);
    }
  });

  test("B1 blog arrow stays stable at the edge of a paragraph", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/blog/before-you-rebuild-your-business-website");
    await expect(page.locator("#navbar-root")).toHaveAttribute("data-auto-hide", "");
    await page.evaluate(() => document.fonts.ready);
    // Both edges of the clear gap on the right at the raised offset.
    for (const top of [2446, 2430]) {
      await page.evaluate(async y => {
        scrollTo({ top: y + 100, behavior: "instant" });
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        scrollTo({ top: y, behavior: "instant" });
      }, top);
      const arrow = page.locator(".site-top");
      await expect(arrow).toBeVisible();
      const samples = await arrow.evaluate(async node => {
        const positions = new Set<string>();
        const end = performance.now() + 1050;
        do {
          const r = node.getBoundingClientRect();
          positions.add([r.x, r.y, node.contains(document.elementFromPoint(r.x + 23, r.y + 23))].join(","));
          await new Promise(requestAnimationFrame);
        } while (performance.now() < end);
        return [...positions];
      });
      expect(samples).toEqual(["317,686,true"]);
      await expect(arrow).toBeHidden({ timeout: 1500 });
    }
  });

  test("C1 scrolling down during the idle fade keeps the arrow hidden", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/blog/before-you-rebuild-your-business-website");
    await expect(page.locator("#navbar-root")).toHaveAttribute("data-auto-hide", "");
    await page.evaluate(() => document.fonts.ready);
    const state = await page.locator(".site-top").evaluate(async node => {
      if (!(node instanceof HTMLButtonElement)) throw new Error("Expected the back-to-top button");
      const frame = () => new Promise(requestAnimationFrame);
      scrollTo({ top: 2546, behavior: "instant" });
      await frame();
      await frame();
      scrollTo({ top: 2446, behavior: "instant" });
      const end = performance.now() + 2500;
      while (!node.inert && performance.now() < end) await frame();
      const fading = node.inert && !node.hidden;
      scrollBy({ top: 1, behavior: "instant" });
      await frame();
      await frame();
      return { fading, hidden: node.hidden };
    });
    expect(state).toEqual({ fading: true, hidden: true });
  });

  for (const [width, height] of [[320, 666], [375, 812], [414, 896], [768, 1024], [1024, 768]]) {
    test(`C1 arrow avoids controls across all routes at ${width}px`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width, height });
      for (const route of routes) {
        const response = await page.goto(route);
        expect(response?.status(), route).toBe(route === "/not-a-real-path" ? 404 : 200);
        await expect(page.locator("#navbar-root")).toHaveAttribute("data-auto-hide", "");
        if (route === "/") await expect(page.locator(".cinematic-line")).toHaveCount(1);
        const result = await page.evaluate(async requireVisible => {
          await document.fonts.ready;
          const arrow = document.querySelector<HTMLElement>(".site-top");
          const hits: string[] = [];
          let visible = 0;
          const end = document.documentElement.scrollHeight - innerHeight;
          const footer = document.querySelector("footer:not(main footer)")!;
          async function sample(top: number, up: boolean) {
            scrollTo({ top, behavior: "instant" });
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            if (!arrow) return;
            const css = getComputedStyle(arrow);
            const box = arrow.getBoundingClientRect();
            const tappable = arrow.contains(document.elementFromPoint(box.x + 23, box.y + 23));
            if (arrow.hidden || css.visibility !== "visible" || css.pointerEvents === "none") {
              if (tappable) hits.push("hidden hit target");
              return;
            }
            if (!up || !tappable || arrow.inert) hits.push("unexpected arrow at " + scrollY);
            if (box.left < innerWidth / 2 || box.bottom > innerHeight - 80) hits.push("badge clearance");
            if (box.bottom > footer.getBoundingClientRect().top) hits.push("footer");
            visible++;
            for (const element of document.querySelectorAll("p, h1, h2, h3, h4, h5, h6, a[href], button, input, textarea, select, label, summary, [role=button], [role=link]")) {
              if (element === arrow) continue;
              const r = element.getBoundingClientRect();
              if (r.width && r.height && r.left < box.right && r.right > box.left &&
                  r.top < box.bottom && r.bottom > box.top) hits.push(element.tagName + " at " + scrollY);
            }
          }
          for (let i = 0; i < 20; i++) await sample(end * i / 19, false);
          for (let i = 19; i >= 0; i--) await sample(end * i / 19, true);
          const visibleInSweep = visible;
          // Even spacing can miss a narrow gap. Require a real tap target
          // between samples too, so a permanently hidden button cannot pass.
          if (requireVisible && !visible) {
            const limit = footer.getBoundingClientRect().top - innerHeight;
            await sample(end, false);
            for (let y = Math.floor(limit); y > 96 && !visible; y -= 8) await sample(y, true);
          }
          return { exists: !!arrow, visible, visibleInSweep, hits };
        }, ["/", "/work", "/privacy", "/terms", "/blog/before-you-rebuild-your-business-website"].includes(route));
        await test.info().attach(route, { body: JSON.stringify(result) });
        expect(result.exists, route).toBe(!forms.includes(route));
        expect(result.hits, route).toEqual([]);
        if (["/", "/work", "/privacy", "/terms", "/blog/before-you-rebuild-your-business-website"].includes(route)) {
          expect(result.visible, route).toBeGreaterThan(0);
        }
      }
    });
  }
}
