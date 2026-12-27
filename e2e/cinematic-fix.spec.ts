import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

function report(...values: unknown[]) {
  process.stdout.write(values.map(v => typeof v === "string" ? v : JSON.stringify(v)).join(" ") + "\n");
}

const notes = ".ycnr-trust-notes";
const spacer = ".pin-spacer-founder";

async function ready(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  await page.goto("/");
  await page.keyboard.press("Escape");
  await expect(page.locator("#why-ycn")).toHaveAttribute("data-sequence", "");
  await page.evaluate(() => document.fonts.ready);
}

async function jump(page: Page, y: number) {
  await page.evaluate(top => scrollTo({ top, behavior: "instant" }), y);
  await page.waitForTimeout(800);
}

async function state(page: Page) {
  return page.locator(notes + " > div").evaluateAll(cards =>
    cards.map(c => getComputedStyle(c).clipPath === "none" ? "1" : "0").join(""));
}

if (isCinematicEnabled()) {
  for (const [width, height, section] of [
    [393, 852, "what-we-build"], [393, 852, "why-ycn"],
    [1440, 900, "why-ycn"], [1280, 860, "showroom"],
  ] as const) {
    test(`late cinematic mount ${section} ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      // Locate the dynamic chunk without relying on a build-specific hash.
      const dir = ".next/static/chunks";
      const chunk = fs.readdirSync(dir).find(name => name.endsWith(".js") &&
        fs.readFileSync(dir + "/" + name, "utf8").includes("cinematic-process"));
      expect(chunk).toBeDefined();
      let delayed = false;
      await page.route("**/" + chunk, async route => {
        delayed = true;
        await new Promise(resolve => setTimeout(resolve, 2000));
        await route.continue();
      });
      await page.goto("/", { waitUntil: "domcontentloaded" });
      const result = await page.evaluate(async id => {
        const section = document.getElementById(id)!;
        await new Promise(resolve => setTimeout(resolve, 500));
        section.scrollIntoView({ behavior: "instant", block: "start" });
        await new Promise(requestAnimationFrame);
        const started = performance.now();
        const mounted = () => !!document.querySelector("[data-layout-ready]");
        const early = mounted();
        const nodes = Array.from(section.querySelectorAll<HTMLElement>(
          "h2,h3,p,summary,details,li,button,a,.ycnr-offer,.ycnr-trust-notes > div,[role=tabpanel]"
        )).filter(el => {
          const r = el.getBoundingClientRect();
          return r.top < innerHeight && r.bottom > 0 && r.height && !el.closest("[hidden]") &&
            el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
            getComputedStyle(el).opacity === "1";
        });
        const boxes = nodes.map(el => el.getBoundingClientRect());
        const next = document.querySelector("#start")!;
        const initialTop = next.getBoundingClientRect().top;
        let drift = 0, frames = 0, min = 1, below = 0;
        const clipped = new Set<string>();
        let worst = "";
        do {
          await new Promise(requestAnimationFrame);
          frames++;
          below = Math.max(below, Math.abs(next.getBoundingClientRect().top - initialTop));
          nodes.forEach((el, i) => {
            const r = el.getBoundingClientRect(), b = boxes[i];
            const change = Math.max(Math.abs(r.x - b.x), Math.abs(r.y - b.y),
              Math.abs(r.width - b.width), Math.abs(r.height - b.height));
            if (change > drift) {
              worst = el.tagName + " " + el.innerText.slice(0, 36);
              drift = change;
            }
            let alpha = 1;
            for (let n: HTMLElement | null = el; n && n !== section; n = n.parentElement) {
              const css = getComputedStyle(n);
              alpha *= Number(css.opacity);
              if (css.clipPath !== "none") clipped.add(n.className);
            }
            min = Math.min(min, alpha);
          });
        } while (performance.now() - started < 4000);
        return { early, mounted: mounted(), frames, count: nodes.length, min, drift, worst, below, clipped: [...clipped] };
      }, section);
      report("late", width, section, JSON.stringify(result));
      expect(delayed).toBe(true);
      expect(result.early).toBe(false);
      expect(result.mounted).toBe(true);
      expect(result.count).toBeGreaterThan(0);
      expect(result.min).toBeGreaterThanOrEqual(.99);
      expect(result.clipped).toEqual([]);
      expect(result.drift).toBeLessThanOrEqual(1);
      expect(result.below).toBeLessThanOrEqual(1);
    });
  }

  for (const [width, height] of [[1280, 600], [1366, 650], [1280, 720], [1440, 900], [1920, 1080]]) {
    test(`founder fits ${width}x${height}`, async ({ page }) => {
      await ready(page, width, height);
      const box = await page.locator(notes).evaluate(group => {
        const stage = group.parentElement!.parentElement!;
        const r = stage.getBoundingClientRect();
        const cards = [...group.children].map(el => el.getBoundingClientRect().top + scrollY);
        return { top: r.top + scrollY, height: r.height, cards };
      });
      const held = await page.locator(spacer).count() === 1;
      report("fit", width, height, held ? "held yes" : "held no", JSON.stringify(box));
      const bar = await page.locator("#navbar-root").evaluate(el => el.getBoundingClientRect().height);
      expect(held).toBe(Math.ceil(box.height) + bar + 24 <= height);
      if (held) {
        await jump(page, box.top - Math.max(bar + 12, (height - box.height) / 2 + 24) + height * .425);
        const mid = await page.locator(spacer + " > div").boundingBox();
        report("mid", width, height, mid);
        expect(mid!.y).toBeGreaterThanOrEqual(bar + 12);
        expect(mid!.y + mid!.height).toBeLessThanOrEqual(height - 12);
      } else {
        await expect(page.locator(spacer)).toHaveCount(0);
        for (const [index, top] of box.cards.entries()) {
          await jump(page, top - height + 24);
          expect(await state(page)).toBe(["100", "110", "111"][index]);
        }
        await jump(page, box.cards[0] - height - 24);
        expect(await state(page)).toBe("000");
      }
      if (height === 600) {
        const process = page.locator(".pin-spacer-cinematic-process");
        await jump(page, await process.evaluate(el => el.getBoundingClientRect().top + scrollY + (el.clientHeight - innerHeight) / 2));
        const bounds = await page.locator("#how-it-works").evaluate(el => {
          const tree = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          const boxes: DOMRect[] = [];
          while (tree.nextNode()) {
            if (!tree.currentNode.textContent?.trim()) continue;
            const range = new Range();
            range.selectNodeContents(tree.currentNode);
            boxes.push(...range.getClientRects());
          }
          return [Math.min(...boxes.map(r => r.top)), Math.max(...boxes.map(r => r.bottom))];
        });
        report("steps", bounds);
        expect(bounds[0]).toBeGreaterThanOrEqual(bar);
        expect(bounds[1]).toBeLessThanOrEqual(height);
        await page.setViewportSize({ width, height: 900 });
        await expect(page.locator(spacer)).toHaveCount(1);
        await page.setViewportSize({ width, height });
        await expect(page.locator(spacer)).toHaveCount(0);
      }
    });
  }

  for (const focus of ["none", "pointer", "keyboard"]) {
    test("reverse founder with " + focus, async ({ page }) => {
      await ready(page, 1440, 900);
      const pin = await page.locator(spacer).evaluate(el => {
        const h = el.firstElementChild!.getBoundingClientRect().height;
        return el.getBoundingClientRect().top + scrollY - ((innerHeight - h) / 2 + 24);
      });
      const travel = 900 * .85;
      const states = [];
      for (const fraction of [-.08, .16, .5, .83, 1.1, .83, .5, .16, -.08]) {
        await jump(page, pin + fraction * travel);
        if (states.length === 3) {
          const cards = page.locator(notes + " > div");
          if (focus === "pointer") await cards.first().click();
          if (focus === "keyboard") {
            await cards.nth(1).focus();
            await page.keyboard.press("Tab");
            await expect(cards.last()).toBeFocused();
          }
        }
        states.push(await state(page));
      }
      report("reverse", focus, states.join(" "));
      expect(states.slice(0, 4)).toEqual(["000", "100", "110", "111"]);
      expect(states.slice(4)).toEqual(focus === "keyboard"
        ? ["111", "111", "111", "111", "111"] : ["111", "111", "110", "100", "000"]);
    });
  }
}
