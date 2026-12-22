import { expect, test } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const controls = ["#navbar-morphing-shell", "#navbar-right-cta"];
const calm = ["/contact", "/start", "/privacy", "/terms"];

if (isCinematicEnabled()) {
  for (const theme of ["light", "dark"] as const) {
    for (const reducedMotion of ["reduce", "no-preference"] as const) {
      for (const route of ["/", "/about", ...calm]) {
        test(`clean header at rest: ${route} ${theme} ${reducedMotion}`, async ({ page }) => {
          await page.setViewportSize({ width: 1440, height: 900 });
          await page.emulateMedia({ reducedMotion });
          await page.addInitScript(value => {
            localStorage.setItem("theme", value);
            const runs: string[] = [];
            Object.assign(window, { headerRuns: runs });
            new MutationObserver(records => {
              for (const record of records) {
                const node = record.target as Element;
                if (node.hasAttribute("data-running")) {
                  runs.push(node.closest("#navbar-morphing-shell, #navbar-right-cta")?.id ?? "");
                }
              }
            }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-running"] });
          }, theme);
          await page.goto(route);
          await expect(page.locator("html")).toHaveClass(new RegExp(theme));
          const rest = async () => {
            await page.waitForTimeout(6000);
            for (const id of controls) {
              const root = page.locator(id);
              await expect(root).toBeVisible();
              const lights = root.locator("svg[data-signal-perimeter], rect.ycn-navbar-perimeter-orbit, span[data-signal-gradient]");
              const opacities = await lights.evaluateAll(nodes => nodes.map(n => getComputedStyle(n).opacity));
              expect(opacities.every(o => o === "0")).toBe(true);
            }
          };
          await rest();
          for (const id of controls) {
            await page.locator(id).hover();
            if (route === "/about" && reducedMotion === "no-preference") {
              const dash = page.locator(id + " rect.ycn-navbar-perimeter-orbit");
              await expect.poll(() => dash.evaluate(n => Number(getComputedStyle(n).opacity))).toBeGreaterThan(0);
            }
          }
          await page.mouse.move(0, 200);
          await rest();
          const runs: string[] = await page.evaluate(() => Reflect.get(window, "headerRuns"));
          if (calm.includes(route) || reducedMotion === "reduce") expect(runs).toEqual([]);
          else expect(runs).toContain("navbar-morphing-shell");
        });
      }
    }

    test(`logo backdrop protects the headline and actions: ${theme}`, async ({ page }, info) => {
      await page.addInitScript(value => {
        localStorage.setItem("theme", value);
        const frames: { ms: number; opacity: number; overlaps: boolean }[] = [];
        Object.assign(window, { framesDuringFlight: frames });
        const observer = new MutationObserver(() => {
          const root = document.documentElement;
          if (!root?.hasAttribute("data-logo-flight")) return;
          observer.disconnect();
          const start = performance.now();
          const sample = () => {
            if (!root.hasAttribute("data-logo-flight")) return;
            const mark = document.querySelector("#navbar-logo-image")!.getBoundingClientRect();
            const field = document.querySelector(".logo-field")!;
            const content = document.querySelectorAll('#hero-title, #hero-foundation-root a[href="/contact"], #hero-foundation-root a[href="/what-we-solve"]');
            const overlaps = [...content].some(el => {
              const r = el.getBoundingClientRect();
              return mark.right > r.left && mark.left < r.right && mark.top < r.bottom && mark.bottom > r.top;
            });
            frames.push({ ms: performance.now() - start, opacity: Number(getComputedStyle(field).opacity), overlaps });
            setTimeout(sample, 50);
          };
          sample();
        });
        observer.observe(document, { attributes: true, subtree: true, attributeFilter: ["data-logo-flight"] });
      }, theme);
      for (const width of [320, 393, 768, 1280, 1440]) {
        const height = width === 1280 ? 720 : width === 393 ? 852 : width === 320 ? 812 : 900;
        await page.setViewportSize({ width, height });
        await page.goto("/?hero=4", { waitUntil: "domcontentloaded" });
        await expect(page.locator("html")).toHaveClass(new RegExp(theme));
        await expect(page.locator("html[data-logo-flight]")).toHaveCount(1);
        const paths = page.locator(".logo-field path");
        await expect(paths).toHaveCount(2);
        expect(await paths.evaluateAll(nodes => nodes.every(n => {
          const r = n.getBoundingClientRect();
          return r.left > 1 && r.right < innerWidth - 1 && r.width > 0;
        }))).toBe(true);
        await expect(page.locator("html[data-logo-flight]")).toHaveCount(0);
        const frames: { ms: number; opacity: number; overlaps: boolean }[] =
          await page.evaluate(() => Reflect.get(window, "framesDuringFlight"));
        await info.attach(`${theme}-${width}`, { body: JSON.stringify(frames), contentType: "application/json" });
        expect(frames.length).toBeGreaterThan(1);
        expect(frames.filter(frame => frame.overlaps && frame.opacity < 0.9)).toEqual([]);
      }
    });
  }
}
