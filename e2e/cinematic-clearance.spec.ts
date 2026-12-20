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
    for (const top of [2382, 2562]) {
      await page.evaluate(y => scrollTo({ top: y, behavior: "instant" }), top);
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
      expect(samples).toEqual(["12,750,true"]);
    }
  });

  for (const [width, height] of [[320, 666], [375, 812], [414, 896]]) {
    test(`B1 arrow avoids controls across all routes at ${width}px`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.setViewportSize({ width, height });
      for (const route of routes) {
        const response = await page.goto(route);
        expect(response?.status(), route).toBe(route === "/not-a-real-path" ? 404 : 200);
        await expect(page.locator("#navbar-root")).toHaveAttribute("data-auto-hide", "");
        if (route === "/") await expect(page.locator(".cinematic-line")).toHaveCount(1);
        const result = await page.evaluate(async () => {
          await document.fonts.ready;
          const arrow = document.querySelector<HTMLElement>(".site-top");
          const hits: string[] = [];
          let visible = 0;
          const end = document.documentElement.scrollHeight - innerHeight;
          for (let i = 0; i < 20; ++i) {
            scrollTo({ top: end * i / 19, behavior: "instant" });
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            if (!arrow || arrow.hidden) continue;
            const box = arrow.getBoundingClientRect();
            if (box.right > innerWidth / 2) hits.push("badge corner");
            visible++;
            for (const element of document.querySelectorAll("p, h1, h2, h3, h4, h5, h6, a[href], button, input, textarea, select, label, summary, [role=button], [role=link]")) {
              if (element === arrow) continue;
              const r = element.getBoundingClientRect();
              if (r.width && r.height && r.left < box.right && r.right > box.left &&
                  r.top < box.bottom && r.bottom > box.top) hits.push(element.tagName + " at " + scrollY);
            }
          }
          return { exists: !!arrow, visible, hits };
        });
        expect(result.exists, route).toBe(!forms.includes(route));
        expect(result.hits, route).toEqual([]);
        if (["/", "/work", "/blog/before-you-rebuild-your-business-website"].includes(route)) {
          expect(result.visible, route).toBeGreaterThan(0);
        }
      }
    });
  }
}
