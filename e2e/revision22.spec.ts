import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const url = "/?hero=4&rev=22";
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
    const start = performance.now();
    const duration = parseFloat(root.style.getPropertyValue("--theme-spread-time"));
    while (root.hasAttribute("data-theme-transition") && performance.now() - start < 1500) {
      await new Promise(requestAnimationFrame);
    }
    const elapsed = performance.now() - start;
    observer.disconnect();
    return { elapsed, duration, first, final: palette(), before, shifts, spreading,
      supported: typeof document.startViewTransition === "function",
      ended: !root.hasAttribute("data-theme-transition") };
  });
  if (motion) await test.info().attach("theme ms", { body: JSON.stringify(result) });
  expect(result.spreading).toBe(motion && result.supported);
  if (result.spreading) {
    expect(result.duration).toBeGreaterThanOrEqual(850);
    expect(result.duration).toBeLessThanOrEqual(1000);
    expect(result.elapsed).toBeGreaterThanOrEqual(850);
    // The browser can release its snapshot a few frames after the animation.
    expect(result.elapsed).toBeLessThan(1150);
  }
  expect(result.first).not.toEqual(result.before);
  expect(result.first).toEqual(result.final);
  expect(result.ended).toBe(true);
  expect(result.shifts).toBe(0);
}

if (isCinematicEnabled()) {
  for (const theme of ["dark", "light"]) {
    for (const width of [320, 393, 1280, 1440]) {
      test(`rev22 ${theme} ${width} return, interruption, theme and reduced motion`, async ({ page }, info) => {
        await visit(page, theme, width);
        await page.mouse.wheel(0, 1);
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
        expect(elapsed).toBeGreaterThanOrEqual(1500);
        expect(elapsed).toBeLessThanOrEqual(1800);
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
        await expect(page.locator(".pin-spacer-founder-review")).toHaveCount(0);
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

      test(`rev22 ${theme} ${width} founder sequence and release`, async ({ page }) => {
        await visit(page, theme, width);
        const result = await page.locator(group).evaluate(async notes => {
          const cards = Array.from(notes.children);
          const spacer = notes.closest(".pin-spacer-founder-review");
          const stage = notes.parentElement!.parentElement!;
          const extra = spacer ? spacer.clientHeight - stage.offsetHeight : 0;
          const start = stage.getBoundingClientRect().top + scrollY -
            Math.min((innerHeight - stage.offsetHeight) / 2 + 24, innerHeight - stage.offsetHeight - 12);
          const frame = () => new Promise(requestAnimationFrame);
          const states = [];
          let peak = 0;
          for (const part of (spacer ? [.08, .43, .8, 1.08, .2] : [0, 1, 2])) {
            const top = spacer ? start + part * extra :
              scrollY + cards[part].getBoundingClientRect().top - innerHeight + 36;
            scrollTo({ top, behavior: "instant" });
            const end = performance.now() + 1000;
            do {
              await frame();
              peak = Math.max(peak, cards.filter(c => +getComputedStyle(c, "::before").opacity > 0).length);
            } while (performance.now() < end);
            states.push({
              y: stage.getBoundingClientRect().top,
              lit: cards.findIndex(c => c.hasAttribute("data-lit-note")),
              visible: cards.filter(c => {
                const style = getComputedStyle(c);
                return style.clipPath === "none" && style.opacity === "1" && style.transform === "none";
              }).length,
            });
          }
          return { states, extra, peak };
        });
        expect(result.peak).toBe(1);
        expect(result.states.map(s => s.lit)).toEqual(width >= 1024 ? [0, 1, 2, 2, 2] : [0, 1, 2]);
        expect(result.states.map(s => s.visible)).toEqual(width >= 1024 ? [1, 2, 3, 3, 3] : [1, 2, 3]);
        if (width >= 1024) {
          expect(result.extra).toBeGreaterThan(0);
          expect(result.extra).toBeLessThanOrEqual(900);
          expect(Math.abs(result.states[0].y - result.states[2].y)).toBeLessThan(2);
          expect(result.states[3].y).toBeLessThan(result.states[2].y);
        } else expect(result.extra).toBe(0);
        await page.locator("#start").evaluate(n => n.scrollIntoView({ behavior: "instant" }));
        await expect(page.locator("#start .ycnr-cta-primary")).toHaveAttribute("data-thread-arrived", "");
      });

      test(`rev22 ${theme} ${width} exact founder and About wording`, async ({ page }) => {
        await visit(page, theme, width);
        const intro = "The founder leads every project. When a project needs more hands, we will bring in others to help, and you will be told who is doing what before work starts.";
        await expect(page.locator(".ycnr-trust-feature h3")).toHaveText("Your contact is the founder, start to finish.");
        await expect(page.locator(".ycnr-trust-feature p")).toHaveText("Questions, changes and decisions go to one person. He answers for the work, whoever helps build it.");
        await expect(page.locator(section + " .ycnr-section-lead")).toHaveText(intro);
        await page.locator(group + " > div").last().focus();
        await expect(page.locator(group + " [data-waiting]")).toHaveCount(0);
        await page.keyboard.press("Tab");
        await expect(page.locator(faq + " summary").first()).toBeFocused();
        await page.goto("/about?rev=22");
        await expect(page.getByText("YCN Labs is a founder-led studio. " + intro + " Whoever helps, the founder stays accountable for the work.", { exact: true })).toBeAttached();
        await expect(page.getByText("You communicate directly with the person responsible for the delivery. There are no account managers in the middle.", { exact: true })).toBeAttached();
      });

      test(`rev22 ${theme} ${width} FAQ gaps, contrast, keyboard and rest`, async ({ page }) => {
        await visit(page, theme, width);
        const items = page.locator(faq + " details");
        const summary = items.first().locator("summary");
        // Finish the approach before measuring gaps. Native focus from the
        // top can scroll for longer than the FAQ entrance itself.
        await summary.evaluate(n => n.scrollIntoView({ block: "center", behavior: "instant" }));
        await summary.focus();
        await page.waitForTimeout(800);
        const geometry = async () => items.evaluateAll(rows => {
          const dot = document.querySelector(".thread-head")!.getBoundingClientRect();
          const boxes = rows.map(row => row.getBoundingClientRect());
          return {
            gaps: boxes.slice(1).map((b, i) => b.top - boxes[i].bottom),
            space: Math.min(...rows.map(row => row.querySelector("summary")!.getBoundingClientRect().left - dot.right)),
          };
        });
        for (const open of [false, true]) {
          if (open) {
            await page.keyboard.press("Enter");
            await expect(items.first()).toHaveJSProperty("open", true);
            await page.waitForTimeout(380);
          }
          const { gaps, space } = await geometry();
          for (const gap of gaps) expect(gap).toBeCloseTo(12, 0);
          if (width < 400) expect(space).toBeGreaterThanOrEqual(8);
        }
        const contrast = await items.nth(1).evaluate(el => {
          const rgb = (s: string) => s.match(/[0-9.]+/g)!.slice(0, 3).map(Number);
          const luminance = (v: number[]) => v.reduce((sum, n, i) => {
            const c = n / 255;
            return sum + [.2126, .7152, .0722][i] * (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
          }, 0);
          const css = getComputedStyle(el);
          const opacity = Number(css.opacity);
          const bg = rgb(css.backgroundColor);
          const floor = Math.min(...["summary", "p"].map(selector => {
            const fg = rgb(getComputedStyle(el.querySelector(selector)!).color);
            const a = luminance(fg.map((c, i) => c * opacity + bg[i] * (1 - opacity)));
            const b = luminance(bg);
            return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
          }));
          return { floor, opacity, fine: matchMedia("(hover:hover) and (pointer:fine)").matches };
        });
        expect(contrast.floor).toBeGreaterThanOrEqual(4.5);
        expect(contrast.opacity).toBe(contrast.fine ? .9 : 1);
        await page.keyboard.press("Space");
        await expect(items.first()).toHaveJSProperty("open", false);
        await expect(summary).toBeFocused();
        await page.waitForTimeout(6000);
        expect(await page.locator(section).evaluate(el => el.getAnimations({ subtree: true })
          .filter(anim => anim.playState === "running").length)).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }

    test(`rev22 ${theme} calm routes switch instantly`, async ({ page }) => {
      await page.addInitScript(t => localStorage.setItem("theme", t), theme);
      for (const route of ["/contact", "/start", "/privacy", "/terms"]) {
        await page.goto(route + "?rev=22");
        await expect(page.locator("html")).toHaveClass(new RegExp(theme));
        await page.waitForTimeout(450);
        await switchTheme(page, false);
      }
    });
  }

  test(`rev22 N3 jump settles in-view content within 450 ms`, async ({ page }) => {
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
