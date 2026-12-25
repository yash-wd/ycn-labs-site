import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const url = "/?hero=4&rev=21";
const section = "#why-ycn";
const group = ".ycnr-trust-notes";
const faq = ".ycnr-faq-mini";
const themeButton = "#navbar-theme-toggle";

async function visit(page: Page, theme: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(t => localStorage.setItem("theme", t), theme);
  await page.goto(url);
  await expect(page.locator("html")).toHaveClass(new RegExp(theme));
  await expect(page.locator(section)).toHaveAttribute("data-sequence", "");
  await expect(page.locator(".cinematic-thread path[d]")).toBeAttached();
  await page.mouse.move(1, 1);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(450);
}

async function switchTheme(page: Page, motion: boolean) {
  const result = await page.locator(themeButton).evaluate(async button => {
    const root = document.documentElement;
    const palette = () => [document.body, button, document.querySelector("footer")!]
      .map(el => getComputedStyle(el).backgroundColor);
    const before = palette();
    const wasDark = root.classList.contains("dark");
    let shifts = 0;
    const observer = new PerformanceObserver(list => {
      for (const item of list.getEntries()) shifts += (item as PerformanceEntry & { value: number }).value;
    });
    if (PerformanceObserver.supportedEntryTypes.includes("layout-shift")) observer.observe({ type: "layout-shift" });
    // Read in the very mutation that commits the theme, before the next paint.
    const first = await new Promise<string[]>(resolve => {
      const changes = new MutationObserver(() => {
        if (root.classList.contains("dark") === wasDark) return;
        changes.disconnect();
        resolve(palette());
      });
      changes.observe(root, { attributes: true, attributeFilter: ["class"] });
      (button as HTMLButtonElement).click();
    });
    const spreading = root.dataset.themeTransition === "spread";
    await new Promise(resolve => setTimeout(resolve, 800));
    observer.disconnect();
    return { first, final: palette(), before, shifts, spreading,
      supported: typeof document.startViewTransition === "function",
      ended: !root.hasAttribute("data-theme-transition") };
  });
  expect(result.spreading).toBe(motion && result.supported);
  expect(result.first).not.toEqual(result.before);
  expect(result.first).toEqual(result.final);
  expect(result.ended).toBe(true);
  expect(result.shifts).toBe(0);
}

if (isCinematicEnabled()) {
  for (const theme of ["dark", "light"]) {
    for (const width of [320, 393, 1280, 1440]) {
      test(`rev21 ${theme} ${width} return, interruption, theme and reduced motion`, async ({ page }, info) => {
        await visit(page, theme, width);
        await switchTheme(page, true);
        const arrow = page.locator(".site-top");
        // The phone control hides over the footer. Exercise the handler from
        // the exact bottom without changing its visibility or collision rules.
        const elapsed = await arrow.evaluate(async control => {
          scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
          const frame = () => new Promise(requestAnimationFrame);
          await frame();
          await frame();
          const start = performance.now();
          (control as HTMLButtonElement).click();
          while (scrollY > 0 && performance.now() - start < 2000) await frame();
          return performance.now() - start;
        });
        await info.attach("return ms", { body: JSON.stringify(elapsed) });
        expect(elapsed).toBeGreaterThanOrEqual(700);
        expect(elapsed).toBeLessThanOrEqual(1200);
        await expect(page.locator("main")).toBeFocused();
        await expect(page.locator("#navbar-root")).not.toHaveAttribute("data-scroll-away", "");
        expect(await page.evaluate(() => scrollY)).toBe(0);
        for (const input of ["wheel", "touchstart", "pointerdown", "keydown"]) {
          const change = await arrow.evaluate(async (el, type) => {
            scrollTo({ top: 1800, behavior: "instant" });
            (el as HTMLButtonElement).click();
            await new Promise(resolve => setTimeout(resolve, 210));
            window.dispatchEvent(new Event(type));
            const interrupted = scrollY;
            await new Promise(resolve => setTimeout(resolve, 140));
            return [interrupted, scrollY];
          }, input);
          expect(change[0]).toBeGreaterThan(0);
          expect(change[0]).toBeLessThan(1800);
          expect(change[1]).toBe(change[0]);
        }
        await page.emulateMedia({ reducedMotion: "reduce" });
        await expect(page.locator(section)).not.toHaveAttribute("data-sequence", "");
        expect(await arrow.evaluate(el => {
          scrollTo({ top: 1600, behavior: "instant" });
          (el as HTMLButtonElement).click();
          return scrollY;
        })).toBe(0);
        await switchTheme(page, false);
        await expect(page.locator(group + " > div")).toHaveCount(3);
        await page.locator(faq + " summary").first().focus();
        await page.keyboard.press("Enter");
        await expect(page.locator(faq + " details").first()).toHaveJSProperty("open", true);
        expect(await page.locator(section).evaluate(el => el.getAnimations({ subtree: true })
          .filter(anim => anim.playState === "running" && Number(anim.effect?.getTiming().duration) > 1))).toHaveLength(0);
      });

      test(`rev21 ${theme} ${width} stagger, exclusive accent, FAQ keyboard and rest`, async ({ page }, info) => {
        await visit(page, theme, width);
        const result = await page.locator(section).evaluate(async root => {
          const notes = root.querySelector(".ycnr-trust-notes")!;
          const rows = Array.from(notes.children);
          const questions = Array.from(root.querySelectorAll(".ycnr-faq-mini details"));
          const times: number[] = [];
          const sequence: number[] = [];
          const delays: number[] = [];
          // The FAQ can enter during the first scroll on tall screens.
          const sampleQuestions = () => {
            questions.forEach((q, i) => {
              for (const animation of q.getAnimations()) {
                const timing = animation.effect!.getTiming();
                if (timing.duration === 360) delays[i] = timing.delay!;
              }
            });
          };
          let peak = 0;
          const frame = () => new Promise(requestAnimationFrame);
          const changes = new MutationObserver(records => {
            for (const record of records) {
              const target = record.target as HTMLElement;
              if (target.hasAttribute("data-lit-note")) {
                times.push(performance.now());
                sequence.push(rows.indexOf(target));
              }
            }
          });
          changes.observe(notes, { attributes: true, subtree: true, attributeFilter: ["data-lit-note"] });
          notes.scrollIntoView({ block: "center", behavior: "instant" });
          const start = performance.now();
          do {
            await frame();
            sampleQuestions();
            peak = Math.max(peak, rows.filter(row => +getComputedStyle(row, "::before").opacity > 0).length);
          } while (performance.now() - start < 1600);
          changes.disconnect();
          const visible = rows.every(row => {
            const css = getComputedStyle(row);
            return css.opacity === "1" && css.clipPath === "none" && row.scrollWidth <= row.clientWidth + 1;
          });
          const last = rows[2].hasAttribute("data-lit-note");
          questions[0].scrollIntoView({ block: "center", behavior: "instant" });
          const until = performance.now() + 600;
          do {
            await frame();
            sampleQuestions();
          } while (performance.now() < until);
          return { times, sequence, peak, visible, last, delays };
        });
        await info.attach("arrival timings", { body: JSON.stringify(result) });
        expect(result.sequence).toEqual([0, 1, 2]);
        expect(result.times[1] - result.times[0]).toBeGreaterThanOrEqual(250);
        expect(result.times[2] - result.times[1]).toBeGreaterThanOrEqual(250);
        expect(result.peak).toBe(1);
        expect(result.visible && result.last).toBe(true);
        expect(result.delays).toEqual([0, 80, 160, 240, 320]);
        const detail = page.locator(faq + " details").last();
        const summary = detail.locator("summary");
        await summary.focus();
        await page.keyboard.press("Enter");
        await expect(detail).toHaveJSProperty("open", true);
        await expect(detail).not.toHaveCSS("box-shadow", "none");
        await expect(detail).toHaveCSS("border-bottom-color", "rgba(0, 0, 0, 0)");
        expect(await detail.evaluate(el => getComputedStyle(el).boxShadow.includes("inset"))).toBe(false);
        await expect(detail.locator("p")).toBeVisible();
        await page.waitForTimeout(370);
        await expect(detail.locator("p span")).toHaveCount(0);
        await page.keyboard.press("Space");
        await expect(detail).toHaveJSProperty("open", false);
        await expect(summary).toBeFocused();
        await page.waitForTimeout(6000);
        expect(await page.locator(section).evaluate(el => el.getAnimations({ subtree: true })
          .filter(anim => anim.playState === "running").length)).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }

    test(`rev21 ${theme} calm routes switch instantly`, async ({ page }) => {
      await page.addInitScript(t => localStorage.setItem("theme", t), theme);
      for (const route of ["/contact", "/start", "/privacy", "/terms"]) {
        await page.goto(route + "?rev=21");
        await expect(page.locator("html")).toHaveClass(new RegExp(theme));
        await page.waitForTimeout(450);
        await switchTheme(page, false);
      }
    });
  }

  test(`rev21 N3 jump settles in-view content within 450 ms`, async ({ page }) => {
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
