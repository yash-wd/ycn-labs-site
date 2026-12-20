import { expect, test, type Locator, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const stage = "[data-cinematic-stage]";
const selected = '#showroom [role="tab"][aria-selected="true"]';

async function hold(page: Page, target: Locator, input: "mouse" | "touch", engine: string) {
  const watch = await target.evaluateHandle(el => {
    const state = { frames: 0, drift: 0, landed: false, clicked: false, released: false, scrolled: false };
    const controls = [...document.querySelectorAll('#showroom button, #showroom input, #showroom select, #showroom a')]
      .filter(n => !n.closest("[hidden]") && n.getClientRects().length);
    const edges = () => controls.flatMap(n => {
      const r = n.getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom];
    });
    el.addEventListener("pointerdown", () => {
      const before = edges(), start = scrollY;
      const sample = () => {
        state.scrolled ||= scrollY !== start;
        state.drift = Math.max(state.drift, ...edges().map((v, i) => Math.abs(v - before[i])));
        state.frames++;
      };
      function frame() {
        if (state.released) return;
        sample();
        requestAnimationFrame(frame);
      }
      sample();
      el.addEventListener("focusin", sample, { once: true });
      requestAnimationFrame(frame);
      window.addEventListener("pointerup", event => {
        sample();
        el.removeEventListener("focusin", sample);
        state.released = true;
        state.landed = el.contains(document.elementFromPoint(event.clientX, event.clientY));
      }, { once: true, capture: true });
    }, { once: true });
    el.addEventListener("click", () => { state.clicked = true; }, { once: true });
    return state;
  });
  const box = await target.boundingBox();
  if (!box) throw new Error("Missing showroom target");
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (input === "mouse") {
    await page.mouse.move(x, y);
    const hit = await target.evaluate((el, point) => el.contains(document.elementFromPoint(point.x, point.y)), { x, y });
    expect(hit, "pointer must be over the intended control before down").toBe(true);
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.up();
  } else if (engine === "chromium") {
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await page.waitForTimeout(150);
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await session.detach();
  } else {
    // Playwright WebKit exposes atomic taps only. Check the held touch
    // pointer separately, then require a real engine tap at the original point.
    const pointer = { pointerType: "touch", isPrimary: true, clientX: x, clientY: y };
    await target.dispatchEvent("pointerdown", { ...pointer, buttons: 1 });
    await page.waitForTimeout(150);
    await target.dispatchEvent("pointerup", pointer);
    await page.touchscreen.tap(x, y);
  }
  const result = await watch.jsonValue();
  await watch.dispose();
  await test.info().attach("press", { body: JSON.stringify(result) });
  expect(result).toMatchObject({ landed: true, clicked: true, released: true, scrolled: false });
  expect(result.frames).toBeGreaterThan(1);
  expect(result.drift).toBeLessThanOrEqual(1);
}

if (isCinematicEnabled()) {
  for (const input of ["mouse", "touch"] as const) {
    test.describe("D1 " + input, () => {
      test.use({ hasTouch: input === "touch" });
      test("six selectors and pause hold their position through release", async ({ page, browserName }) => {
        await page.goto("/");
        await expect(page.locator(".cinematic-word").first()).toBeAttached();
        await page.locator("#showroom").evaluate(n => n.scrollIntoView({ behavior: "instant" }));
        const height = () => page.locator(stage).evaluate(n => (n as HTMLElement).offsetHeight);
        const initial = await height();
        expect(initial).toBeGreaterThan(0);
        const playback = page.getByRole("button", { name: "Pause examples" });
        await hold(page, playback, input, browserName);
        await expect(page.getByRole("button", { name: "Play examples" })).toBeVisible();
        for (const id of ["webapp", "automation", "crm", "store", "learning", "website"]) {
          await hold(page, page.locator("#tab-" + id), input, browserName);
          await expect(page.locator(selected)).toHaveId("tab-" + id);
          await expect(page.locator("#panel-" + id)).toBeVisible();
          await expect(page.locator("#panel-" + id)).toHaveCSS("transform", "none");
          expect(await height()).toBe(initial);
        }
      });
    });
  }

  test("D1 a quick press during showroom entry runs the example", async ({ page, browserName }) => {
    await page.goto("/");
    await expect(page.locator(".cinematic-word").first()).toBeAttached();
    await page.locator("#tab-automation").click();
    const run = page.locator('#panel-automation [data-action="auto-run"]');
    await run.evaluate(el => {
      const panel = el.closest<HTMLElement>('[role="tabpanel"]')!;
      const parent = panel.parentElement!;
      const y = parent.getBoundingClientRect().top + scrollY;
      scrollTo({ top: y + el.getBoundingClientRect().top - panel.getBoundingClientRect().top - innerHeight * .6, behavior: "instant" });
    });
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await hold(page, run, "mouse", browserName);
    await expect(page.locator('#panel-automation [data-action="auto-confirm"]')).toBeVisible();
  });
}
