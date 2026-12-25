import { expect, test } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

if (isCinematicEnabled()) {
  for (const theme of ["dark", "light"]) {
    test("header lights travel above the visible hero in " + theme, async ({ page }, info) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.addInitScript(value => localStorage.setItem("theme", value), theme);
      await page.goto("/");
      await expect(page.locator("html")).toHaveClass(new RegExp(theme));
      const controls = ["#navbar-morphing-shell", "#navbar-right-cta"];
      const sample = async (id: string, event: string) => {
        const head = page.locator(id + " [data-running] .ycn-navbar-perimeter-orbit");
        await expect(head).toBeAttached();
        const samples = await head.evaluate(async node => {
          const frames = [];
          for (let i = 0; i < 6; i++) {
            const css = getComputedStyle(node);
            frames.push({
              opacity: Number(css.opacity) * Number(getComputedStyle(node.closest("svg")!).opacity),
              offset: parseFloat(css.strokeDashoffset), ink: css.stroke,
            });
            await new Promise(resolve => setTimeout(resolve, 100));
          }
          return frames;
        });
        await info.attach(id + " " + event, { body: JSON.stringify(samples) });
        const bright = samples.filter(frame => frame.opacity >= .8);
        expect(new Set(bright.map(frame => frame.offset)).size).toBeGreaterThan(1);
      };
      await Promise.all(controls.map(id => sample(id, "arrival")));
      await expect(page.locator("#navbar-root [data-running]")).toHaveCount(0);
      for (const id of controls) {
        await page.locator(id).hover();
        await sample(id, "hover");
      }
      if (theme === "dark") {
        for (const selector of ["#navbar-cta-button", ".ycnr-cta-primary"]) {
          const button = page.locator(selector).first();
          await expect(button).toHaveCSS("background-color", "rgb(2, 193, 247)");
          await expect(button).toHaveCSS("color", "rgb(7, 16, 24)");
        }
      }
    });
  }

  test("a late mark never starts an entrance", async ({ page }) => {
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => { Reflect.set(window, "played", true); });
      observer.observe(document, { attributes: true, subtree: true, attributeFilter: ["data-logo-flight"] });
    });
    await page.route("**/brand/ycn-logo-*-transparent-448.png", async route => {
      await new Promise(resolve => setTimeout(resolve, 800));
      await route.continue();
    });
    await page.goto("/?hero=4");
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => Reflect.get(window, "played"))).toBeUndefined();
    await expect(page.locator("#hero-title")).toBeVisible();
  });

  test("phone logo, footer target and keyboard access to all founder cards", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expect(page.locator(".cinematic-word").first()).toBeAttached();
    expect((await page.locator("#navbar-logo-slot a").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await page.locator('footer a[href="/work"]').boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await page.locator(".ycnr-trust-feature a").focus();
    const notes = page.locator(".ycnr-trust-notes > div");
    await expect(notes).toHaveCount(3);
    for (const note of await notes.all()) {
      await page.keyboard.press("Tab");
      await expect(note).toBeFocused();
      await expect(note).toHaveCSS("opacity", "1");
      await expect(note).toHaveCSS("translate", "0px -3px");
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(notes.last()).toHaveCSS("translate", "none");
    await expect(notes.last()).toHaveCSS("opacity", "1");
  });
}
