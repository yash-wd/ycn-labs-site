import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const questions = [
  "Do I need a technical brief?",
  "How do we agree on the cost?",
  "Are the demonstrations real client projects?",
  "How do we agree on the timeline?",
  "What support do I get after launch?",
];
const timeline = "We agree it in writing once the scope is clear. It also depends on receiving your content, access and feedback on time.";
const support = "For 30 days after launch, we fix anything in our own work that does not match the agreed specification, free of charge. Changes, new features and content updates are quoted separately or covered by optional maintenance.";

test("the five exact questions work from the keyboard and agree with Terms §9", async ({ page }) => {
  await page.goto("/");
  if (isCinematicEnabled()) await page.locator(".cinematic-line").waitFor({ state: "attached" });
  const faq = page.locator(".ycnr-faq-mini details");
  await expect(faq.locator("summary")).toHaveText(questions);
  await expect(faq.nth(0).locator("p")).toHaveText("No. Explain what is difficult today and what you would like to improve.");
  await expect(faq.nth(1).locator("p")).toHaveText("We discuss the scope, then provide a written quote in INR before work starts.");
  await expect(faq.nth(2).locator("p")).toHaveText("No. The examples marked concept are demonstrations of possible approaches, not completed client work.");
  await expect(faq.nth(3).locator("p")).toHaveText(timeline);
  await expect(faq.nth(4).locator("p")).toHaveText(support);
  for (const item of await faq.all()) {
    const summary = item.locator("summary");
    await summary.focus();
    await summary.press("Enter");
    await expect(item.locator("p")).toBeVisible();
    await summary.press("Space");
    await expect(item.locator("p")).toBeHidden();
  }
  const answer = await faq.nth(4).innerText();
  const text = await faq.nth(4).locator("p").textContent();
  expect(answer).toContain(questions[4]);
  await page.goto("/terms");
  const section = page.locator("section").filter({ has: page.getByRole("heading", { name: "9. Fixes after launch" }) });
  if (text?.includes("30 days")) await expect(section).toContainText("For 30 days after launch");
});

const flight = "html[data-logo-flight]";
const shell = "#navbar-morphing-shell";
const menu = "#navbar-menu-capsule-button";
const ready = async (page: Page) => {
  await page.goto("/");
  await page.locator(".cinematic-line").waitFor({ state: "attached" });
};

if (isCinematicEnabled()) {
  test("logo arrives on the real mark, does not intercept the heading or either action", async ({ page }) => {
    await page.addInitScript(() => {
      const samples: number[] = [];
      Object.assign(window, { flightTimes: samples });
      new MutationObserver(entries => {
        for (const entry of entries) if (entry.attributeName === "data-logo-flight") samples.push(performance.now());
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-logo-flight"] });
    });
    await page.goto("/about");
    for (const theme of ["dark", "light"]) {
      await page.evaluate(value => localStorage.setItem("theme", value), theme);
      for (const width of [320, 393, 768, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/?hero=4", { waitUntil: "domcontentloaded" });
        await expect(page.locator(flight)).toHaveCount(1);
        await expect(page.locator("html")).toHaveClass(new RegExp(theme));
        await expect(page.locator(flight)).toHaveCount(0);
        const result = await page.evaluate(() => {
          const mark = document.querySelector("#navbar-logo-image")!.getBoundingClientRect();
          const slot = document.querySelector("#navbar-logo-target")!.getBoundingClientRect();
          const target = document.querySelectorAll<HTMLElement>('#hero-title, #hero-foundation-root a[href="/contact"], #hero-foundation-root a[href="/what-we-solve"]');
          const hits = [...target].map(node => {
            const r = node.getBoundingClientRect();
            return node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          });
          const start = performance.getEntriesByName("first-paint")[0]?.startTime ?? 0;
          return { hits, dx: mark.x - slot.x, dy: mark.y - slot.y, time: Reflect.get(window, "flightTimes")[1] - start };
        });
        expect(result.hits).toEqual([true, true, true]);
        expect(Math.max(Math.abs(result.dx), Math.abs(result.dy))).toBeLessThanOrEqual(1);
        expect(result.time).toBeLessThanOrEqual(2500);
      }
    }
  });

  test("first input cancels the field synchronously and remains usable", async ({ page }) => {
    for (const name of ["wheel", "touchstart", "pointerdown", "keydown"]) {
      await page.goto("/?hero=4", { waitUntil: "domcontentloaded" });
      await expect(page.locator(flight)).toHaveCount(1);
      const result = await page.evaluate(type => {
        const start = performance.now();
        const allowed = window.dispatchEvent(new Event(type, { cancelable: true }));
        return { allowed, visible: !!document.querySelector("[data-logo-flight]"), elapsed: performance.now() - start };
      }, name);
      expect(result.allowed).toBe(true);
      expect(result.visible).toBe(false);
      expect(result.elapsed).toBeLessThan(150);
    }
  });

  test("logo stays off for reduced motion, internal entry, history and no JS", async ({ page, browser, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/?hero=4");
    await expect(page.locator(".logo-field")).toBeHidden();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/?hero=4", { referer: baseURL + "/about" });
    await expect(page.locator(".logo-field")).toBeHidden();
    await page.goto("/?hero=4&history");
    await page.goto("/about");
    await page.goBack();
    await expect(page.locator(".logo-field")).toBeHidden();
    const plain = await browser.newPage({ baseURL, javaScriptEnabled: false });
    await plain.goto("/?hero=4");
    await expect(plain.locator(".logo-field")).toBeHidden();
    await expect(plain.locator("#hero-title")).toBeVisible();
    await plain.close();
  });

  test("both header signals finish on load and on hover", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/about");
    const targets = [shell, "#navbar-right-cta"];
    const offsets = () => page.locator(targets.map(id => id + " rect.ycn-navbar-perimeter-orbit").join(",")).evaluateAll(
      nodes => nodes.map(node => parseFloat(getComputedStyle(node).strokeDashoffset)));
    const still = async () => {
      await page.waitForTimeout(6000);
      expect(await offsets()).toEqual([0, 0]);
      await page.waitForTimeout(560);
      expect(await offsets()).toEqual([0, 0]);
    };
    await expect.poll(async () => (await offsets()).filter(value => value !== 0)).toHaveLength(2);
    await still();
    for (const [i, target] of targets.entries()) {
      await page.locator(target).hover();
      await expect.poll(async () => (await offsets())[i]).toBeLessThan(0);
    }
    await page.mouse.move(0, 200);
    await still();
  });

  test("interrupted desktop menu and desktop/mobile hit sizes", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await ready(page);
    await page.locator(menu).click();
    const width = () => page.locator(shell).evaluate(el => el.getBoundingClientRect().width);
    await expect.poll(width).toBeGreaterThan(450);
    for (const control of await page.locator("#desktop-nav-expanded :is(a,button)").all()) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await control.evaluate(node => {
        const box = node.getBoundingClientRect();
        return Array.from({ length: 44 }, (_, y) =>
          node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + y + .5))
        ).every(Boolean);
      })).toBe(true);
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    const start = await width();
    expect(start).toBeGreaterThan(200);
    await page.locator(menu).press("Enter");
    const low = await page.locator(shell).evaluate(async el => {
      const widths = [];
      for (let i = 0; i < 10; i++) {
        await new Promise(requestAnimationFrame);
        widths.push(el.getBoundingClientRect().width);
      }
      return Math.min(...widths);
    });
    expect(low).toBeGreaterThan(104);
    await expect.poll(width).toBeGreaterThan(450);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 393, height: 852 });
    await page.locator(menu).click();
    const engineering = page.locator('#mobile-nav-sheet a[href="/engineering"]');
    await expect.poll(async () => (await engineering.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  });

  test("playback and return controls expose the approved names", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await ready(page);
    const pause = page.getByRole("button", { name: "Pause examples", exact: true });
    await pause.scrollIntoViewIfNeeded();
    await pause.click();
    await expect(page.getByRole("button", { name: "Play examples", exact: true })).toBeVisible();
    await page.evaluate(() => scrollTo({ top: 800, behavior: "instant" }));
    await expect(page.getByRole("button", { name: "Back to top", exact: true })).toBeVisible();
  });
}
