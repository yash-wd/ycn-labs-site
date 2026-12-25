import { expect, test, type Locator, type Page } from "@playwright/test";

// Packet fixtures are independent of the preview component.
const features = [
  [
    "Where to start",
    "Losing enquiries? Doing it all by hand?",
    "Tell our founder where the work gets stuck. He will help you decide what is worth fixing first.",
  ],
  [
    "What you get",
    "Built to bring enquiries in, not just look good.",
    "Every page we make has one job: help a customer understand you, trust you and get in touch.",
  ],
  [
    "How to begin",
    "Come with a problem, not a plan.",
    "You do not need a brief or the right words. Explain it the way you would to a friend.",
  ],
  [
    "Close to you",
    "A studio in Hyderabad you can actually reach.",
    "Message the founder on WhatsApp or send a note. You get a reply from a person, in plain language.",
  ],
  [
    "Who you work with",
    "We speak business, not code.",
    "You describe the problem in your own words. We handle the technical side and explain each choice simply.",
  ],
];
const footers = [
  "Have a problem to solve? Let's talk.",
  "Tell us what you'd like to make easier.",
  "No brief needed. Just start the conversation.",
  "Made in Hyderabad for businesses like yours.",
  "Small business? You are who we build for.",
];

const card = ".ycnr-trust-feature";
const line = "body > footer > div > div:last-child p:last-child";

async function checkPage(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('aside[aria-label="Copy preview"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

async function readable(element: Locator, text: string) {
  await expect(element).toHaveText(text);
  await expect(element).toBeVisible();
  const clipped = await element.evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const fragments = Array.from(range.getClientRects()).filter(r => r.width > 0);
    if (!fragments.length || fragments.some(r => r.left < -1 || r.right > innerWidth + 1)) return "viewport";
    for (let el: Element | null = node; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (style.overflowX !== "visible" && fragments.some(r => r.left < box.left - 1 || r.right > box.right + 1)) return "width";
      if (style.overflowY !== "visible" && fragments.some(r => r.top < box.top - 1 || r.bottom > box.bottom + 1)) return "height";
    }
    return null;
  });
  expect(clipped, text).toBeNull();
}

for (const theme of ["light", "dark"]) {
  for (const width of [320, 393, 1440]) {
    test.describe(`REV25 ${theme} ${width}`, () => {
      test.use({ viewport: { width, height: width === 320 ? 640 : 900 }, reducedMotion: "reduce" });
      test.beforeEach(async ({ page }) => {
        await page.addInitScript(t => localStorage.setItem("theme", t), theme);
      });
      for (const [index, [label, heading, description]] of features.entries()) {
        // Pair different numbers so accidentally reading the other key fails.
        const foot = (index + 1) % footers.length;
        test(`feature ${index + 1}, footer ${foot + 1} without viewer`, async ({ page }) => {
          await page.goto(`/?hero=4&rev=24&copy=${index + 1}&foot=${foot + 1}`);
          await expect(page.locator("html")).toHaveClass(new RegExp(theme));
          // Option 5 shares its label with the pre-hydration fallback.
          await expect(page.locator(card + " h3")).toHaveText(heading);
          await page.evaluate(() => document.fonts.ready);
          await readable(page.locator(card + " .ycnr-trust-overline"), label);
          await readable(page.locator(card + " h3"), heading);
          await readable(page.locator(card + " p"), description);
          await expect(page.locator(card + " a")).toHaveText("Meet the founder");
          await expect(page.locator(card + " a")).toHaveAttribute("href", "/about");
          await readable(page.locator(line), footers[foot]);
          await expect(page.locator(line + " a")).toHaveCount(0);
          await checkPage(page);
        });
      }
    });
  }
}

test("unflagged defaults, independent keys, invalid values and inner page", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of ["/", "/?copy=0&foot=6", "/?copy=3", "/?foot=2", "/about?foot=4"]) {
    await page.goto(path);
    if (!path.startsWith("/about")) {
      await expect(page.locator(card + " h3")).toHaveText(
        path === "/?copy=3" ? features[2][1] : "Talk directly with the person building your project."
      );
    }
    await expect(page.locator(line)).toHaveText(
      path === "/?foot=2" ? footers[1] : path === "/about?foot=4" ? footers[3] : "Built with Next.js & TypeScript"
    );
    await checkPage(page);
  }
});
