import { test, expect } from "@playwright/test";

const MOTION_ROUTES = ["/", "/what-we-solve", "/about", "/contact"];
const ALLOWED_STORAGE_KEYS = new Set([
  "ycn-theme",
  "theme",
  "ycn_v2_entrance_seen",
  "ycn_motion_paused",
]);

test.describe("YCN-FULL-V1-M14-MOTION-01 Spec T1-T7", () => {
  test("T1: reducedMotion reduce shows all content at opacity 1 on first paint", async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    for (const route of MOTION_ROUTES) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      const hidden = await page.evaluate(() => {
        const els = Array.from(
          document.querySelectorAll("[data-motion-section], [data-motion-card], [data-motion-hero-support], [data-motion-word]")
        );
        return els.filter((el) => parseFloat(getComputedStyle(el).opacity) < 1).length;
      });
      expect(hidden, `Hidden elements on ${route} under reduced motion`).toBe(0);
    }
    await ctx.close();
  });

  test("T2 & T5: scrolling to bottom leaves zero elements stuck below opacity 1 and zero 375px overflow", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const page = await ctx.newPage();
    for (const route of MOTION_ROUTES) {
      await page.goto(route, { waitUntil: "networkidle" });
      await page.evaluate(async () => {
        for (let y = 0; y <= document.body.scrollHeight; y += 400) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 80));
        }
        window.scrollTo(0, document.body.scrollHeight);
      });
      await page.waitForTimeout(900);
      const result = await page.evaluate(() => {
        const els = Array.from(
          document.querySelectorAll("[data-motion-section], [data-motion-card], [data-motion-hero-support]")
        );
        const stuck = els.filter((el) => parseFloat(getComputedStyle(el).opacity) < 0.99).length;
        const overflow = document.documentElement.scrollWidth > window.innerWidth;
        return { stuck, overflow };
      });
      expect(result.stuck, `Stuck opacity on ${route}`).toBe(0);
      expect(result.overflow, `Horizontal overflow on ${route} at 375px`).toBe(false);
    }
    await ctx.close();
  });

  test("T3: zero new cookies or unexpected storage keys after visiting all pages", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    for (const route of MOTION_ROUTES) {
      await page.goto(route, { waitUntil: "networkidle" });
    }
    const storage = await page.evaluate(() => ({
      localKeys: Object.keys(localStorage),
      sessionKeys: Object.keys(sessionStorage),
      cookies: document.cookie,
    }));
    expect(storage.cookies).toBe("");
    for (const k of [...storage.localKeys, ...storage.sessionKeys]) {
      expect(ALLOWED_STORAGE_KEYS.has(k), `Unexpected storage key: ${k}`).toBe(true);
    }
    await ctx.close();
  });

  test("T4: CLS remains <= 0.001 on desktop across motion pages", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    for (const route of MOTION_ROUTES) {
      await page.addInitScript(() => {
        (window as unknown as { __cls: number }).__cls = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
            if (!entry.hadRecentInput) {
              (window as unknown as { __cls: number }).__cls += entry.value ?? 0;
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.goto(route, { waitUntil: "networkidle" });
      await page.waitForTimeout(900);
      const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
      expect(cls, `CLS on ${route}`).toBeLessThanOrEqual(0.001);
    }
    await ctx.close();
  });

  test("T6: keyboard focus into an unrevealed section reveals it immediately", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto("/what-we-solve", { waitUntil: "networkidle" });
    await page.evaluate(() => {
      const cta = document.querySelector('[data-motion-section] a[href="/start"]') as HTMLElement | null;
      if (!cta) throw Error("Missing project link");
      cta.focus();
    });
    const opacity = await page.evaluate(() => {
      const sec = document.querySelector('[data-motion-section] a[href="/start"]')?.closest("[data-motion-section]") as HTMLElement | null;
      return sec ? parseFloat(getComputedStyle(sec).opacity) : 1;
    });
    expect(opacity).toBe(1);
    await ctx.close();
  });
});
