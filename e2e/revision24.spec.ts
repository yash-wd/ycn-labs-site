import { expect, test, type Locator, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const url = "/?hero=4&rev=24";
const footer = "body > footer";
const bottom = footer + " > div > div:last-child";
const line = "Your domain and accounts stay in your name.";
const brand = "YCN Labs — a founder-led software and web studio in Hyderabad, India.";
const founder = "“If YCN Labs builds it, I answer for it.”";
const lead = "We build websites, web apps and automation for small and growing businesses in India, to help you miss fewer enquiries and do less work by hand.";

async function visit(page: Page, width: number, theme: string) {
  await page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
  await page.addInitScript(t => localStorage.setItem("theme", t), theme);
  await page.goto(url);
  await expect(page.locator("html")).toHaveClass(new RegExp(theme));
  await expect(page.locator(".ycnr-trust-feature h3")).toHaveText(founder);
  await page.evaluate(() => document.fonts.ready);
}

async function readable(node: Locator, text: string) {
  await expect(node).toHaveText(text);
  await expect(node).toBeVisible();
  const clipped = await node.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = Array.from(range.getClientRects()).filter(r => r.width > 0);
    if (!lines.length || lines.some(r => r.left < -1 || r.right > innerWidth + 1)) return "viewport";
    for (let parent: Element | null = el; parent; parent = parent.parentElement) {
      const css = getComputedStyle(parent);
      const rect = parent.getBoundingClientRect();
      if (css.overflowX !== "visible" && lines.some(r => r.left < rect.left - 1 || r.right > rect.right + 1)) return "x";
      if (css.overflowY !== "visible" && lines.some(r => r.top < rect.top - 1 || r.bottom > rect.bottom + 1)) return "y";
    }
    return null;
  });
  expect(clipped, text).toBeNull();
}

async function checkFooter(page: Page) {
  await readable(page.locator(footer + " p").first(), brand);
  await readable(page.locator(bottom + " p").last(), line);
  await expect(page.locator(footer)).not.toContainText("Built with Next.js");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

async function inspectInk(name: Locator) {
  return name.evaluate(el => {
    const ink = getComputedStyle(el);
    const sheen = getComputedStyle(el.firstElementChild!, "::before");
    const background = getComputedStyle(el.closest("footer")!).backgroundColor;
    const luminance = (color: string) => {
      const [r, g, b] = color.match(/[\d.]+/g)!.map(n => Number(n) / 255)
        .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
      return r * .2126 + g * .7152 + b * .0722;
    };
    const bg = luminance(background);
    const ratios = [ink.color, sheen.color].map(luminance)
      .map(c => (Math.max(bg, c) + .05) / (Math.min(bg, c) + .05));
    return {
      ratios, animation: sheen.animationName, clip: sheen.clipPath,
      surfaces: [ink, sheen].map(s => [s.backgroundColor, s.backgroundImage, s.boxShadow]),
      shadow: ink.textShadow, color: ink.color,
    };
  });
}

for (const width of [320, 393, 1280, 1440]) {
  for (const theme of ["light", "dark"]) {
    test(`rev24 ${theme} ${width} exact copy and line bounds`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await visit(page, width, theme);
      await readable(page.locator("#hero-title + p"), lead);
      await readable(page.locator(".ycnr-trust-feature h3"), founder);
      await readable(page.locator(".ycnr-trust-feature p"),
        "Yash, the founder, leads every project and is the one you talk to, from first conversation to handover.");
      await expect(page.locator("#how-it-works .ycnr-understated")).toHaveCount(0);
      await expect(page.locator("#how-it-works")).not.toContainText("Concept demonstrations");
      await readable(page.locator(".ycnr-trust-notes > div:last-child h3"), "Own what you pay for.");
      await readable(page.locator(".ycnr-trust-notes > div:last-child p"),
        "Your domain and accounts stay in your name. Custom code is yours once paid in full.");
      const faq = page.locator(".ycnr-faq-mini details").filter({ hasText: "Are the demonstrations real client projects?" });
      await faq.locator("summary").focus();
      await page.keyboard.press("Enter");
      await readable(faq.locator("p"),
        "No. Anything marked example, demo or concept is a demonstration of what we can build, not completed client work.");
      await expect(page.locator("#start h2 + p")).toHaveText("Tell us what is happening today. We'll suggest a first step.");
      await checkFooter(page);
    });

    test(`rev24 ${theme} ${width} letter sheen and calm footer`, async ({ page }) => {
      await visit(page, width, theme);
      if (isCinematicEnabled()) {
        await expect(page.locator("#why-ycn")).toHaveAttribute("data-sequence", "");
        await page.mouse.wheel(0, 1);
      }
      const name = page.locator(bottom + " p:first-child > span");
      await name.evaluate(el => el.scrollIntoView({ behavior: "instant", block: "center" }));
      await expect(name).toHaveText("YCN Labs");
      expect(await name.evaluate(n => n.tabIndex)).toBe(-1);
      const rest = await inspectInk(name);
      await name.hover();
      await expect(name).toHaveCSS("color", theme === "dark" ? "rgb(125, 211, 252)" : "rgb(3, 91, 148)");
      const lit = await inspectInk(name);
      expect(lit.color).not.toBe(rest.color);
      expect(Math.min(...lit.ratios)).toBeGreaterThanOrEqual(4.5);
      await test.info().attach("contrast", { body: JSON.stringify(lit.ratios) });
      for (const surface of lit.surfaces) expect(surface).toEqual(["rgba(0, 0, 0, 0)", "none", "none"]);
      expect(lit.animation).not.toBe("none");
      expect(lit.clip).toContain("polygon");
      const lengths = lit.shadow.match(/[\d.]+px/g)!.map(n => parseFloat(n));
      expect(lengths.slice(0, 2)).toEqual([0, 0]);
      expect(lengths[2]).toBeLessThanOrEqual(6);
      await name.click();
      await page.mouse.move(1, 1);
      await expect(name).toHaveCSS("color", lit.color);
      await expect(name).toHaveCSS("color", rest.color, { timeout: 2500 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await name.hover();
      // The global reduced-motion rule still gives colour a 0.01ms transition.
      // Wait for the browser to paint the hover frame before sampling its ink.
      await expect(name).toHaveCSS("color", lit.color);
      const reduced = await inspectInk(name);
      expect(reduced.color).toBe(lit.color);
      expect(reduced.animation).toBe("none");
      expect(reduced.shadow).toBe("none");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto("/terms?rev=24");
      await checkFooter(page);
      await expect(name).toHaveCount(0);
      await expect(page.locator(bottom)).toContainText("YCN Labs. All rights reserved.");
    });
  }
}

test("rev24 leaves the plain URL and rev23 copy intact", async ({ page }) => {
  for (const path of ["/", "/?hero=4&rev=23"]) {
    await page.goto(path);
    const heading = path === "/" ? "Talk directly with the person building your project." : "Your contact is the founder, start to finish.";
    await expect(page.locator(".ycnr-trust-feature h3")).toHaveText(heading);
    await expect(page.locator(bottom)).toContainText("Built with Next.js & TypeScript");
    await expect(page.locator("#how-it-works .ycnr-understated")).toContainText("Concept demonstrations");
    await expect(page.locator("#hero-title + p")).toContainText("We turn business problems");
  }
});
