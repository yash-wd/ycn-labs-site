import { expectFixedStack, monitorStack } from "./fixed-stack";
import { expect, test } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

for (const route of ["/", "/contact", "/start", "/privacy", "/terms", "/about"]) {
  test("root scroll behavior on " + route, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(route);
    const smooth = route === "/" || route === "/about";
    await expect(page.locator("html")).toHaveCSS("scroll-behavior", smooth ? "smooth" : "auto");
    if (route === "/contact" || route === "/start") await expect(page.locator(".site-top")).toHaveCount(0);
  });
}

test("Next settles below the header within two frames", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/start");
  await page.locator('label[for="businessType-shop_retail"]').click();
  // Start sampling at submit, before the form schedules focus on the new step.
  await page.evaluate(() => {
    const frames: number[][] = [];
    Object.assign(window, { stepFrames: frames });
    document.addEventListener("submit", () => {
      function sample() {
        const heading = document.querySelector('[data-testid="brief-step-heading"]')!;
        const header = document.querySelector("#navbar-root")!;
        frames.push([scrollY, heading.getBoundingClientRect().top, header.getBoundingClientRect().bottom]);
        if (frames.length < 10) requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    }, { capture: true, once: true });
  });
  await page.getByTestId("brief-next-button").click();
  await expect(page).toHaveURL(/\/start\?step=2$/);
  await expect(page.getByTestId("brief-step-heading")).toBeFocused();
  const samples = () => page.evaluate(() => (window as Window & { stepFrames?: number[][] }).stepFrames!);
  await expect.poll(samples).toHaveLength(10);
  const frames = await samples();
  for (const [y, top, bottom] of frames.slice(1)) {
    expect(y).toBe(frames[9][0]);
    expect(top).toBeGreaterThanOrEqual(bottom);
    expect(top).toBeLessThan(812);
  }
});

if (isCinematicEnabled()) {
  for (const [width, height] of [[393, 852], [360, 800]]) {
    for (const reducedMotion of ["no-preference", "reduce"] as const) {
      test.describe(`phone arrow ${width} ${reducedMotion}`, () => {
        test.describe.configure({ mode: "parallel" });
        test.use({
          viewport: { width, height }, hasTouch: true, deviceScaleFactor: 2, reducedMotion,
          isMobile: async ({ browserName }, use) => { await use(browserName !== "firefox"); },
        });
        for (const route of ["/", "/about", "/blog/before-you-rebuild-your-business-website"]) {
          test(route, async ({ page }, info) => {
            await page.goto(route);
            await expect(page.locator("button.site-top")).toBeAttached();
            await page.evaluate(() => document.fonts.ready);
            await page.waitForTimeout(2500);
            const chatOn = process.env.CHAT_ENABLED === "1";
            if (route === "/" && chatOn)
              await expect(page.locator("[data-chat-launch]"))
                .toBeVisible({ timeout: 12000 });
            const chat = route === "/" && chatOn;
            if (chat) await page.evaluate(monitorStack);
            const steps = await page.evaluate(async () => {
              const button = document.querySelector<HTMLButtonElement>("button.site-top")!;
              const footer = document.querySelector("footer:not(main footer)")!;
              const wait = () => new Promise(resolve => setTimeout(resolve, 300));
              const samples = [];
              scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
              await wait();
              while (scrollY > 0 && samples.length < 250) {
                scrollBy({ top: -120, behavior: "instant" });
                await wait();
                const box = button.getBoundingClientRect();
                const css = getComputedStyle(button);
                const visible = !button.hidden && !button.inert && css.visibility === "visible" &&
                  Number(css.opacity) > 0 && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight;
                const eligible = scrollY > 96 && footer.getBoundingClientRect().top >= innerHeight;
                const collisions: string[] = [];
                if (visible) {
                  const controls = document.querySelectorAll(
                    "a[href],button,input,textarea,select,label,summary,iframe,[contenteditable=true]," +
                    "[role=button],[role=link],[role=tab],[tabindex]:not([tabindex='-1'])"
                  );
                  for (const el of controls) {
                    if (el.contains(button)) continue;
                    const r = el.getBoundingClientRect();
                    if (r.width && r.height && r.right > box.left - 8 && r.left < box.right + 8 &&
                      r.bottom > box.top - 12 && r.top < box.bottom + 12) collisions.push(el.outerHTML.slice(0, 120));
                  }
                }
                window.stackProbe?.sample();
                samples.push({ y: scrollY, visible, eligible, collisions });
              }
              return samples;
            });
            await info.attach("arrow samples", { body: JSON.stringify(steps), contentType: "application/json" });
            const eligible = steps.filter(step => step.eligible);
            const positions = steps.filter(step => step.visible).map(step => step.y);
            process.stdout.write("arrow " + JSON.stringify({ engine: info.project.name, width, height,
              route, reducedMotion, total: steps.length, eligible: eligible.length, visible: positions.length, positions }) + "\n");
            expect(steps.at(-1)?.y).toBe(0);
            if (chat) {
              expect(steps.filter(step => step.visible !== (step.y > 0))).toEqual([]);
              expect(eligible.filter(step => step.visible)).toHaveLength(eligible.length);
              expect(eligible.length).toBeGreaterThanOrEqual(50);
              await expectFixedStack(page);
            } else {
              expect(steps.filter(step => step.visible && !step.eligible)).toEqual([]);
              expect(steps.filter(step => step.collisions.length)).toEqual([]);
            }
            expect(eligible.length).toBeGreaterThan(0);
            expect(positions.length * 2).toBeGreaterThanOrEqual(eligible.length);
          });
        }
      });
    }
  }
}
