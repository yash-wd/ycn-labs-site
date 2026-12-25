import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const url = "/?hero=4&rev=23";
const section = "#why-ycn";
const stack = ".ycnr-trust-notes";
const copyright = "body > footer .ycn-copyright-name";

async function visit(page: Page, width: number, theme: string) {
  await page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
  await page.addInitScript(t => localStorage.setItem("theme", t), theme);
  await page.goto(url);
  await expect(page.locator("html")).toHaveClass(new RegExp(theme));
  await expect(page.locator(".ycnr")).toHaveAttribute("data-revision", "23");
  await expect(page.locator(section)).toHaveAttribute("data-sequence", "");
  await page.mouse.wheel(0, 1);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

if (isCinematicEnabled()) {
  for (const width of [320, 393, 1280, 1440]) {
    for (const theme of ["dark", "light"]) {
      test(`rev23 ${theme} ${width} showroom frame continuity`, async ({ page }) => {
        await visit(page, width, theme);
        const samples = await page.locator("[data-cinematic-stage]").evaluate(async stage => {
          const go = (top: number) => scrollTo({ top, behavior: "instant" });
          go(scrollY + stage.getBoundingClientRect().top - innerHeight * .68);
          await new Promise(resolve => setTimeout(resolve, 530));
          const results = [];
          for (const mode of ["website", "webapp", "automation"]) {
            const panel = document.getElementById("panel-" + mode)!;
            document.getElementById("tab-" + mode)!.click();
            await new Promise(requestAnimationFrame);
            if (panel.hidden) throw Error("Missing active panel " + mode);
            const read = () => {
              const m = new DOMMatrix(getComputedStyle(panel).transform);
              const r = panel.getBoundingClientRect(), base = stage.getBoundingClientRect();
              // Remove page translation. A 40px input changes scrollY by 40px
              // even when the example itself has not moved within its frame.
              return [m.a * panel.offsetWidth, -m.f, r.width, r.height, base.top - r.top, base.left - r.left];
            };
            for (const dir of [1, -1]) {
              const initial = read();
              let previous = initial;
              let worst = 0, reversal = 0;
              for (const amount of [10, 20, 40]) {
                go(scrollY + dir * amount);
                let quiet = 0;
                for (let frame = 0; frame < 50 && quiet < 5; frame++) {
                  await new Promise(requestAnimationFrame);
                  const current = read();
                  const delta = current.map((value, i) => (value - previous[i]) * dir);
                  worst = Math.max(worst, ...delta.map(Math.abs));
                  reversal = Math.min(reversal, ...delta);
                  quiet = delta.every(d => Math.abs(d) < .001) ? quiet + 1 : 0;
                  previous = current;
                }
              }
              results.push({ mode, dir, worst, reversal, travel: dir * (previous[0] - initial[0]) });
            }
          }
          return results;
        });
        await test.info().attach("frame samples", { body: JSON.stringify(samples) });
        for (const result of samples) {
          expect(result.travel).toBeGreaterThan(1);
          expect(result.reversal).toBeGreaterThanOrEqual(-.001);
          expect(result.worst).toBeLessThanOrEqual(1);
        }
      });

      test(`rev23 ${theme} ${width} repeat founder three cycles`, async ({ page }) => {
        await visit(page, width, theme);
        const data = await page.locator(stack).evaluate(async notes => {
          const rows = Array.from(notes.children);
          const stage = notes.parentElement!.parentElement!;
          const spacer = stage.closest(".pin-spacer-founder-review");
          const pin = stage.getBoundingClientRect().top + scrollY - Math.min(
            (innerHeight - stage.offsetHeight) / 2 + 24, innerHeight - stage.offsetHeight - 12);
          const stops = spacer
            ? [-.08, .16, .5, .83, 1.1].map(v => pin + v * (spacer.clientHeight - stage.offsetHeight))
            : [...rows.map(row => scrollY + row.getBoundingClientRect().top - innerHeight - 24),
              scrollY + rows[2].getBoundingClientRect().top - innerHeight + 40,
              scrollY + notes.getBoundingClientRect().bottom + 8];
          let peak = 0;
          const states: string[] = [];
          const visit = async (index: number, jump = false) => {
            scrollTo({ top: stops[index], behavior: "instant" });
            const end = performance.now() + (jump ? 120 : 840);
            do {
              await new Promise(requestAnimationFrame);
              peak = Math.max(peak, rows.filter(r => +getComputedStyle(r, "::before").opacity > 0).length);
            } while (performance.now() < end);
            states.push(rows.map(el => {
              const c = getComputedStyle(el);
              if (c.opacity !== "1" || c.transform !== "none") return "?";
              if (c.clipPath !== "none") return "-";
              return el.hasAttribute("data-lit-note") ? "*" : "+";
            }).join(""));
          };
          await visit(0, true);
          for (let cycle = 0; cycle < 3; cycle++) {
            for (const i of [1, 2, 3, 4, 3, 2, 1, 0]) await visit(i);
          }
          await visit(4, true);
          await visit(0, true);
          return { states, peak, held: !!spacer };
        });
        expect(data.held).toBe(width >= 1024);
        expect(data.peak).toBe(1);
        const cycle = ["*--", "+*-", "++*", "++*", "++*", "+*-", "*--", "---"];
        expect(data.states).toEqual(["---", ...cycle, ...cycle, ...cycle, "++*", "---"]);
        const last = page.locator(stack + " > div").last();
        await last.focus();
        await expect(last).toHaveCSS("clip-path", "none");
        await page.keyboard.press("Tab");
        await expect(page.locator(".ycnr-faq-mini summary").first()).toBeFocused();
        await page.emulateMedia({ reducedMotion: "reduce" });
        await expect(page.locator(".pin-spacer-founder-review")).toHaveCount(0);
        await expect(page.locator(stack + " [data-waiting]")).toHaveCount(0);
      });

      test(`rev23 ${theme} ${width} footer glow and calm route`, async ({ page }) => {
        await visit(page, width, theme);
        const name = page.locator(copyright);
        await name.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
        expect(await name.evaluate(n => n.tabIndex)).toBe(-1);
        await name.hover();
        await expect(name).not.toHaveCSS("text-shadow", "none");
        await page.mouse.move(1, 1);
        await expect(name).toHaveCSS("text-shadow", "none");
        await name.evaluate(n => (n as HTMLElement).click());
        await expect(name).not.toHaveCSS("text-shadow", "none");
        await page.waitForTimeout(3000);
        await expect(name).toHaveCSS("text-shadow", "none");
        await page.emulateMedia({ reducedMotion: "reduce" });
        await name.click();
        await expect(name).toHaveCSS("text-shadow", "none");
        await page.goto("/terms?rev=23");
        await expect(page.locator("body > footer")).toContainText("YCN Labs. All rights reserved.");
        await expect(name).toHaveCount(0);
      });
    }
  }

  test(`rev23 N3 jump settles in-view content within 450 ms`, async ({ page }) => {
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
