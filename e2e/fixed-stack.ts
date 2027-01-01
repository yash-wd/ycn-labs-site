import { expect, type Page } from "@playwright/test";

declare global {
  interface Window {
    stackProbe?: {
      sample(): void;
      finish(): { frames: number; faults: string[]; count: number };
      action(index: number): HTMLElement;
      clear(node: HTMLElement): boolean;
    };
  }
}

// Observe the real 120px walk, including frames between settled samples.
// Keep references so duplicate labels in different sections are tested separately.
export function monitorStack() {
  const launch = document.querySelector<HTMLElement>("[data-chat-launch]")!;
  const arrow = document.querySelector<HTMLElement>("button.site-top")!;
  const invite = document.querySelector<HTMLElement>(".chat-invite")!;
  const rect = (el: HTMLElement) => el.getBoundingClientRect();
  const visible = (el: HTMLElement) => !el.hidden && !el.inert &&
    getComputedStyle(el).visibility === "visible" && rect(el).height > 0;
  const geometry = () => [launch, arrow].map(el => rect(el).toJSON());
  const start = JSON.stringify(geometry());
  const faults = new Set<string>();
  const covered = new Map<HTMLElement, number>();
  let frames = 0;
  let raf = 0;
  function check() {
    frames++;
    const a = rect(arrow), b = rect(launch);
    if (start !== JSON.stringify(geometry())) faults.add("moved");
    if (b.top - a.bottom !== 14 || Math.abs(a.left + a.width / 2 - b.left - b.width / 2) > .1)
      faults.add("misaligned");
    if (!visible(launch) || b.bottom > innerHeight || b.right > innerWidth) faults.add("launcher missing");
    raf = requestAnimationFrame(check);
  }
  check();
  function clear(node: HTMLElement) {
    const r = rect(node);
    return [launch, arrow, invite].filter(visible).every(el => {
      const b = rect(el);
      return r.left >= b.right || r.right <= b.left || r.top >= b.bottom || r.bottom <= b.top;
    });
  }
  window.stackProbe = {
    clear,
    sample() {
      if (visible(arrow) !== (scrollY > 0)) faults.add("arrow visibility");
      const selector = "a[href],button,input,textarea,select,summary,iframe,label,[contenteditable=true]," +
        "[role=button],[role=link],[role=tab]";
      for (const node of document.querySelectorAll<HTMLElement>(selector)) {
        if (node === arrow || node.closest(".guided-chat,[inert],[hidden]") ||
            node.matches(":disabled") || !visible(node) || clear(node)) continue;
        const action = node instanceof HTMLLabelElement ? node.control : node;
        if (action && !covered.has(action)) covered.set(action, scrollY);
      }
    },
    finish() {
      cancelAnimationFrame(raf);
      return { frames, faults: [...faults], count: covered.size };
    },
    action(index) {
      const [node, top] = [...covered][index];
      const panel = node.closest('[role="tabpanel"]');
      if (panel) document.getElementById(panel.getAttribute("aria-labelledby")!)?.click();
      scrollTo({ top, behavior: "instant" });
      return node;
    },
  };
}

export async function expectFixedStack(page: Page) {
  const result = await page.evaluate(() => window.stackProbe!.finish());
  expect(result.frames).toBeGreaterThan(0);
  expect(result.faults).toEqual([]);
  expect(result.count).toBeGreaterThan(0);
  for (let i = 0; i < result.count; i++) {
    const target = await page.evaluateHandle(index => window.stackProbe!.action(index), i);
    // Use keyboard modality at the original overlap, before any manual centering.
    await page.keyboard.press("Shift");
    await target.evaluate(node => node.focus());
    await expect.poll(() => target.evaluate(node =>
      document.activeElement === node && window.stackProbe!.clear(node)
    ), { message: await target.evaluate(node => node.outerHTML.slice(0, 120)) }).toBe(true);
    await target.evaluate(node => {
      node.blur();
      node.scrollIntoView({ block: "center", behavior: "instant" });
      // The linked hero illustration is taller than half a phone viewport.
      const limit = document.querySelector(".site-top")!.getBoundingClientRect().top - 12;
      const shift = node.getBoundingClientRect().bottom - limit;
      if (shift > 0) scrollBy({ top: Math.ceil(shift), behavior: "instant" });
    });
    await expect.poll(() => target.evaluate(node => window.stackProbe!.clear(node))).toBe(true);
    // Verify a real touch on the action without navigating or submitting.
    await target.evaluate(node => {
      window.addEventListener("touchstart", event => {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.isTrusted && node.contains(event.target as Node)) node.dataset.touchHit = "yes";
      }, { once: true, capture: true, passive: false });
    });
    // Avoid ElementHandle.tap's automatic scrolling on the tall hero link.
    // Wait for the scroll and any entrance transition before the single tap.
    await expect.poll(() => target.evaluate(async node => {
      const centre = () => {
        const r = node.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      };
      const before = centre();
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const { x, y } = centre();
      return Math.abs(x - before.x) < .5 && Math.abs(y - before.y) < .5 &&
        window.stackProbe!.clear(node) && node.contains(document.elementFromPoint(x, y));
    })).toBe(true);
    const point = await target.evaluate(node => {
      const r = node.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await page.touchscreen.tap(point.x, point.y);
    const outcome = await target.evaluate(node => {
      const hit = node.dataset.touchHit;
      delete node.dataset.touchHit;
      return { hit: hit === "yes", clear: window.stackProbe!.clear(node), label: node.outerHTML.slice(0, 110) };
    });
    expect(outcome.hit, outcome.label).toBe(true);
    expect(outcome.clear, outcome.label).toBe(true);
    await target.dispose();
  }
}
