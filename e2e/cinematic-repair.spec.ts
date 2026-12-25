import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

// Run beside a production build with ordinary motion ON and cinematic OFF.
const baseline = process.env.CINEMATIC_BASE_URL ?? "http://127.0.0.1:3106/";
const sizes = [[1440, 900], [1024, 768], [375, 812]] as const;

async function ready(page: Page) {
  await page.goto("/");
  await expect(page.locator(".cinematic-word").first()).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
}

async function stop(page: Page, index: number) {
  await page.evaluate(i => {
    scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * i / 11, behavior: "instant" });
  }, index);
}

// Compare actual line boxes rather than container rectangles (parents include
// their own children). Use words for stable matching across SplitText wrappers.
function sample() {
  const root = document.body;
  type Box = { node: Element; id: string; x: number; y: number; right: number; bottom: number };
  const boxes: Box[] = [];
  const counts = new Map<string, number>();
  const problems: string[] = [];
  const covered = new Set<string>();
  const pinned = getComputedStyle(root.querySelector("#how-it-works")!).position === "fixed";
  function add(el: Element, text: string, r: DOMRect) {
    const label = (el.closest("section[id], #hero-foundation-root")?.id ?? "") + "/" + text;
    const id = label + "#" + (counts.get(label) ?? 0);
    counts.set(label, (counts.get(label) ?? 0) + 1);
    let x = Math.max(0, r.left), y = Math.max(0, r.top);
    let right = Math.min(innerWidth, r.right), bottom = Math.min(innerHeight, r.bottom);
    if (right <= x || bottom <= y) return;
    for (let parent: Element | null = el; parent; parent = parent.parentElement) {
      const css = getComputedStyle(parent);
      if (css.overflowX === "visible" && css.overflowY === "visible") continue;
      const box = parent.getBoundingClientRect();
      if (css.overflowX !== "visible") { x = Math.max(x, box.left); right = Math.min(right, box.right); }
      if (css.overflowY !== "visible") { y = Math.max(y, box.top); bottom = Math.min(bottom, box.bottom); }
    }
    // The phone is an opaque layer over the laptop artwork. Only treat a
    // word as covered when the browser puts the phone above all four corners.
    const device = el.closest("[data-device]");
    if (device && right > x && bottom > y) {
      const above = (px: number, py: number) => {
        const front = document.elementsFromPoint(px, py).find(node => node.matches("[data-device]"));
        return front && front !== device;
      };
      if ([x + .1, right - .1].every(px => [y + .1, bottom - .1].every(py => above(px, py)))) {
        covered.add(id);
      }
    }
    // SplitText creates a wrapper per line. Lines in one heading are
    // still one text element, just as they are on the reference page.
    el = el.closest("h1,h2,h3,p") ?? el;
    if (right > x && bottom > y) boxes.push({ node: el, id, x, y, right, bottom });
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode, el = node.parentElement!;
    if (!node.textContent?.trim() || el.closest("[hidden],script,style,svg") ||
        getComputedStyle(el).visibility !== "visible") continue;
    for (const match of node.textContent.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      for (const box of range.getClientRects()) add(el, match[0], box);
    }
  }
  for (const card of root.querySelectorAll(".ycnr-offer,.ycnr-trust-feature,.ycnr-numbergrid > li")) {
    add(card, "card", card.getBoundingClientRect());
  }
  const pairs = new Set<string>();
  for (const [i, a] of boxes.entries()) {
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      if (a.x >= b.right || b.x >= a.right || a.y >= b.bottom || b.y >= a.bottom) continue;
      if (!a.node.contains(b.node) && !b.node.contains(a.node)) pairs.add([a.id, b.id].sort().join(" + "));
    }
  }
  let checked = 0;
  for (const el of root.querySelectorAll<HTMLElement>(".ycnr *")) {
    if (el.closest("[hidden],svg,[data-device]") || (pinned && el.closest("li[data-inactive]"))) continue;
    const css = getComputedStyle(el);
    if (css.visibility !== "visible") continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || Math.min(innerHeight, r.bottom) - Math.max(0, r.top) < r.height / 2 ||
        Math.min(innerWidth, r.right) - Math.max(0, r.left) < r.width / 2) continue;
    const name = el.id || el.className || el.tagName;
    if (el.matches("a,button,input,textarea,select") ||
        Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent?.trim())) {
      let opacity = 1;
      for (let p: HTMLElement | null = el; p; p = p.parentElement) opacity *= +getComputedStyle(p).opacity;
      if (opacity < .99) problems.push(name + " opacity " + opacity);
    }
    if (!el.matches("#hero-title > span,[data-motion-hero-support],[data-cinematic-stage],[role=tabpanel],.ycnr-offer,.ycnr-understated,.ycnr-numbergrid li,.ycnr-numbergrid li > span > span,.cinematic-row,.cinematic-line,.cinematic-track,.cinematic-dot,#start > div,.ycnr-final-actions a,h2 > div > div")) continue;
    checked++;
    const m = new DOMMatrix(css.transform);
    if (Math.abs(m.m41) > 1 || Math.abs(m.m42) > 1 || Math.abs(m.m43) > 1 ||
        Math.abs(m.a - 1) > .001 || Math.abs(m.d - 1) > .001 || Math.abs(m.b) > .001 || Math.abs(m.c) > .001 ||
        css.clipPath !== "none") problems.push(name + " " + css.transform + " " + css.clipPath);
  }
  return { y: scrollY, covered: [...covered], pairs: [...pairs], problems, checked, boxes: boxes.length };
}

if (isCinematicEnabled()) {
  for (const [width, height] of sizes) {
    test.describe("revision 7 " + width, () => {
      test.use({ viewport: { width, height }, hasTouch: width === 375 });

      test("N1/N2 collisions and rest at twelve stops", async ({ page, context }) => {
        const reference = await context.newPage();
        await Promise.all([ready(page), reference.goto(baseline)]);
        await expect(reference.locator("html")).not.toHaveClass(/cinematic/);
        await expect(reference.locator("#hero-title")).toBeVisible();
        await page.bringToFront();
        const samples = [];
        for (let i = 0; i < 12; i++) {
          await Promise.all([stop(reference, i), stop(page, i)]);
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 900))));
          const [base, actual] = await Promise.all([reference.evaluate(sample), page.evaluate(sample)]);
          const newPairs = actual.pairs.filter(pair => !base.pairs.includes(pair) &&
            !pair.split(" + ").some(id => actual.covered.includes(id) && base.covered.includes(id)));
          samples.push({ ...actual, baseY: base.y, newPairs });
          expect.soft(actual.boxes, "stop " + i).toBeGreaterThan(0);
          expect.soft(newPairs, "stop " + i).toEqual([]);
          expect.soft(actual.problems, "stop " + i).toEqual([]);
        }
        await test.info().attach("N1-N2", { body: JSON.stringify(samples) });
      });

      test("N3 slow scroll keeps headings readable and cards clear", async ({ page }) => {
        await ready(page);
        const result = await page.evaluate(async () => {
          const low = new Map<Element, number>();
          let worst = 0, closest = Infinity, frames = 0, dimmestDuration = 0;
          const dim = new Map<HTMLElement, number>();
          const controls = document.querySelectorAll<HTMLElement>(".ycnr :is(a,button,h1,h2,h3,p,li,[data-motion-hero-support],.cinematic-row)");
          const headings = document.querySelectorAll<HTMLElement>(".ycnr :is(h1,h2,h3)");
          const cards = document.querySelectorAll(".ycnr-offer");
          const title = document.querySelector("#ycnr-build-heading")!;
          const note = document.querySelector("#what-we-build .ycnr-understated")!;
          function measure() {
            frames++;
            const now = performance.now();
            for (const h of headings) {
              const rect = h.getBoundingClientRect();
              const mid = (rect.top + rect.bottom) / 2;
              let unreadable = false;
              if (mid >= innerHeight * .2 && mid <= innerHeight * .8 && !h.closest("[hidden]")) {
                for (let el: HTMLElement | null = h; el; el = el.parentElement) {
                  const css = getComputedStyle(el);
                  if (+css.opacity < .2 || css.visibility === "hidden" || css.clipPath !== "none") unreadable = true;
                }
                for (const line of h.querySelectorAll("div,span")) {
                  const parent = line.parentElement!;
                  const r = line.getBoundingClientRect(), mask = parent.getBoundingClientRect();
                  if (+getComputedStyle(line).opacity < .2 ||
                      (getComputedStyle(parent).overflowY !== "visible" &&
                      (r.bottom > mask.bottom + 1 || r.top < mask.top - 1))) unreadable = true;
                }
              }
              if (!unreadable) low.delete(h);
              else {
                if (!low.has(h)) low.set(h, now);
                worst = Math.max(worst, now - low.get(h)!);
              }
            }
            for (const el of controls) {
              const r = el.getBoundingClientRect();
              if (!r.height || !r.width || el.closest("[hidden],li[data-inactive]") ||
                  Math.min(innerHeight, r.bottom) - Math.max(0, r.top) < r.height / 2) {
                dim.delete(el);
                continue;
              }
              let opacity = 1;
              for (let n: HTMLElement | null = el; n; n = n.parentElement) opacity *= +getComputedStyle(n).opacity;
              if (opacity >= .6) dim.delete(el);
              else {
                if (!dim.has(el)) dim.set(el, now);
                dimmestDuration = Math.max(dimmestDuration, now - dim.get(el)!);
              }
            }
            for (const card of cards) {
              const r = card.getBoundingClientRect();
              closest = Math.min(closest, r.top - title.getBoundingClientRect().bottom, note.getBoundingClientRect().top - r.bottom);
            }
          }
          const max = document.documentElement.scrollHeight - innerHeight;
          for (let y = 0; y < max + 80; y += 80) {
            scrollTo({ top: y, behavior: "instant" });
            await new Promise(resolve => setTimeout(resolve, 50));
            measure();
          }
          return { worst, closest, frames, dimmestDuration };
        });
        await test.info().attach("N3", { body: JSON.stringify(result) });
        expect(result.worst).toBeLessThanOrEqual(650);
        expect(result.dimmestDuration).toBeLessThanOrEqual(650);
        expect(result.closest).toBeGreaterThanOrEqual(0);
      });

      if (width !== 1024) test("N4 hero at first paint and 1500ms after load", async ({ page }) => {
        await page.addInitScript(() => {
          const read = () => {
            const nodes = document.querySelectorAll<HTMLElement>("#hero-title,#hero-title + p,#hero-foundation-root [data-motion-hero-support] a,#hero-title ~ p:nth-of-type(2)");
            return [...nodes].map(el => {
              const r = el.getBoundingClientRect();
              let opacity = 1;
              for (let n: HTMLElement | null = el; n; n = n.parentElement) opacity *= +getComputedStyle(n).opacity;
              return { x: r.left, y: r.top, bottom: r.bottom, right: r.right, width: r.width, opacity };
            });
          };
          const frames: ReturnType<typeof read>[] = [];
          const first = () => {
            const frame = read();
            if (frame.length >= 6 && frame[0].width) frames.push(frame);
            else requestAnimationFrame(first);
          };
          requestAnimationFrame(first);
          addEventListener("load", () => setTimeout(() => frames.push(read()), 1500), { once: true });
          Object.assign(window, { heroFrames: frames });
        });
        await page.goto("/");
        await page.waitForFunction(() => Reflect.get(window, "heroFrames").length === 2);
        const frames = await page.evaluate(() => Reflect.get(window, "heroFrames"));
        await test.info().attach("N4", { body: JSON.stringify(frames) });
        for (const frame of frames) {
          expect(frame).toHaveLength(6);
          for (const [i, box] of frame.entries()) {
            expect(box.opacity).toBeGreaterThanOrEqual(.6);
            expect(box.width).toBeGreaterThan(0);
            expect(Math.min(box.x, box.y)).toBeGreaterThanOrEqual(0);
            expect(box.bottom).toBeLessThanOrEqual(height);
            expect(box.right).toBeLessThanOrEqual(width);
            expect(Math.abs(box.y - frames[1][i].y)).toBeLessThanOrEqual(1);
            expect(Math.abs(box.x - frames[1][i].x)).toBeLessThanOrEqual(1);
          }
        }
      });
    });
  }
}

function devices() {
  const rect = (selector: string) => {
    const { x, y, width, height } = document.querySelector("#hero-foundation-root " + selector)!.getBoundingClientRect();
    return { x, y, width, height };
  };
  const phone = rect('[data-device="phone"]');
  const laptop = rect('[data-device="laptop"]');
  const caption = rect('[data-device="phone"] ~ p');
  return { phone, laptop, caption, gap: caption.y - phone.y - phone.height };
}

if (isCinematicEnabled()) {
  for (const [width, height] of [[1440, 900], [1024, 768]]) {
    test("N7 step text stays inside the track every 40px at " + width, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await ready(page);
      const samples = await page.evaluate(async () => {
        const grid = document.querySelector(".ycnr-numbergrid")!;
        const spacer = document.querySelector(".pin-spacer")!.getBoundingClientRect();
        const height = document.querySelector("#how-it-works")!.getBoundingClientRect().height;
        const start = Math.round(spacer.top + scrollY + (height - innerHeight) / 2);
        const length = Math.round(spacer.height - height);
        const results = [];
        for (let offset = 0; offset < length + 40; offset += 40) {
          scrollTo({ top: start + Math.min(offset, length), behavior: "instant" });
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const track = grid.getBoundingClientRect();
          const steps = [...grid.children].map(step => {
            const walker = document.createTreeWalker(step, NodeFilter.SHOW_TEXT);
            const range = document.createRange();
            let minGap = Infinity, count = 0;
            for (let text = walker.nextNode(); text; text = walker.nextNode()) {
              if (!text.textContent?.trim()) continue;
              range.selectNodeContents(text);
              for (const box of range.getClientRects()) {
                count++;
                minGap = Math.min(minGap, box.left - Math.max(0, track.left),
                  Math.min(innerWidth, track.right) - box.right, box.top - Math.max(0, track.top),
                  Math.min(innerHeight, track.bottom) - box.bottom);
              }
            }
            return { count, minGap, clip: getComputedStyle(step).clipPath };
          });
          results.push({ y: scrollY, steps });
        }
        return results;
      });
      await test.info().attach("N7 " + width, { body: JSON.stringify(samples) });
      expect(samples).toHaveLength(Math.ceil(height / 40) + 1);
      for (const { steps } of samples) {
        expect(steps).toHaveLength(3);
        for (const step of steps) {
          expect(step.count).toBeGreaterThanOrEqual(3);
          expect(step.minGap).toBeGreaterThan(0);
          expect(step.clip).toBe("none");
        }
      }
    });
  }

  for (const [width, height] of [[1440, 900], [1280, 800]]) {
    test("N8 hero caption and neutral device positions at " + width, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto(baseline);
      await expect(page.locator("html")).not.toHaveClass(/cinematic/);
      await page.evaluate(() => document.fonts.ready);
      const reference = await page.evaluate(devices);
      expect(reference.gap).toBeGreaterThan(0);
      await page.addInitScript(() => {
        const frames: DOMRect[][] = [];
        function capture() {
          const boxes = [...document.querySelectorAll('#hero-foundation-root :is([data-device], [data-device="phone"] ~ p)')]
            .map(el => el.getBoundingClientRect());
          if (boxes.length !== 3 || !boxes.every(box => box.width && box.height)) return requestAnimationFrame(capture);
          frames.push(boxes);
        }
        requestAnimationFrame(capture);
        addEventListener("load", () => setTimeout(capture, 1500), { once: true });
        Object.assign(window, { deviceFrames: frames });
      });
      await ready(page);
      await page.waitForFunction(() => Reflect.get(window, "deviceFrames").length === 2);
      const frames = await page.evaluate(() => {
        const frames: DOMRect[][] = Reflect.get(window, "deviceFrames");
        return frames.map(row => row.map(({ x, y, width, height }) => ({ x, y, width, height })));
      });
      const corners = [];
      for (const [x, y] of [[0, 0], [width - 1, 0], [width - 1, height - 1], [0, height - 1]]) {
        await page.mouse.move(width / 2, height * .7);
        await page.mouse.move(x, y, { steps: 8 });
        await page.waitForTimeout(650);
        corners.push(await page.evaluate(devices));
      }
      await test.info().attach("N8 " + width, { body: JSON.stringify({ reference, frames, corners }) });
      for (const [laptop, phone, caption] of frames) {
        expect(phone.y + phone.height).toBeLessThan(caption.y);
        expect(laptop).toEqual(reference.laptop);
        expect(phone).toEqual(reference.phone);
      }
      for (const corner of corners) expect(corner.gap).toBeGreaterThan(0);
    });
  }
}

if (isCinematicEnabled()) {
  for (const [width, height] of [[375, 812], [1440, 900]]) {
    test(`C3 full glyphs fit the rising line masks at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await ready(page);
      const result = await page.evaluate(async () => {
        await document.fonts.ready;
        const heading = document.querySelector("#ycnr-process-heading")!;
        const lines = [...heading.querySelectorAll<HTMLElement>(".cinematic-heading")];
        const context = document.createElement("canvas").getContext("2d")!;
        const metrics = lines.map(line => {
          const style = getComputedStyle(line);
          context.font = [style.fontWeight, style.fontSize, style.fontFamily].join(" ");
          const ink = context.measureText(line.innerText);
          // A zero-height inline block sits exactly on the text baseline.
          const marker = document.createElement("span");
          marker.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
          line.appendChild(marker);
          const baseline = marker.getBoundingClientRect().top - line.getBoundingClientRect().top;
          marker.remove();
          return { line, baseline, ink };
        });
        let minClearance = Infinity;
        let moving = false;
        let atRest = false;
        const start = performance.now();
        scrollBy({ top: heading.getBoundingClientRect().top - innerHeight * .72, behavior: "instant" });
        do {
          await new Promise(requestAnimationFrame);
          for (const { line, baseline, ink } of metrics) {
            const rect = line.getBoundingClientRect();
            const mask = line.parentElement!.getBoundingClientRect();
            const position = rect.top + baseline;
            minClearance = Math.min(minClearance, position - ink.actualBoundingBoxAscent - mask.top,
              mask.bottom - position - ink.actualBoundingBoxDescent);
            if (line.innerText.includes("day one.")) {
              if (rect.top > mask.top + 1) moving = true;
              atRest = Math.abs(rect.top - mask.top) < .5 && +getComputedStyle(line).opacity === 1;
            }
          }
        } while (performance.now() - start < 1150);
        return { count: lines.length, minClearance, moving, atRest };
      });
      await test.info().attach("Glyph clearance", { body: JSON.stringify(result) });
      expect(result.count).toBeGreaterThan(0);
      expect(result.moving).toBe(true);
      expect(result.atRest).toBe(true);
      expect(result.minClearance).toBeGreaterThanOrEqual(0);
    });
  }
}
