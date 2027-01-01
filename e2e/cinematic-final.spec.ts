import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const url = "/";
const faq = ".ycnr-faq-mini";
const section = "#why-ycn";
const stack = ".ycnr-trust-notes";
const copyright = "body > footer [data-sheen]";

async function visit(page: Page, width: number, theme: string) {
  await page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
  await page.addInitScript(t => localStorage.setItem("theme", t), theme);
  await page.goto(url);
  await expect(page.locator("html")).toHaveClass(new RegExp(theme));
  await expect(page.locator(section)).toHaveAttribute("data-sequence", "");
  await page.mouse.wheel(0, 1);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

if (isCinematicEnabled()) {
  for (const width of [320, 393, 1440]) {
    for (const theme of [width === 393 ? "light" : "dark"]) {
      test(`${theme} ${width} FAQ gaps, contrast, keyboard and rest`, async ({ page }) => {
        await visit(page, width, theme);
        const items = page.locator(faq + " details");
        const summary = items.first().locator("summary");
        // Finish the approach before measuring gaps. Native focus from the
        // top can scroll for longer than the FAQ entrance itself.
        await summary.evaluate(n => n.scrollIntoView({ block: "center", behavior: "instant" }));
        await page.keyboard.press("Tab");
        await summary.focus();
        await expect(items.first()).toHaveCSS("outline-style", "solid");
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
          for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(open ? 10 : 12);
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
        expect(contrast.opacity).toBe(contrast.fine ? .75 : 1);
        await page.keyboard.press("Space");
        await expect(items.first()).toHaveJSProperty("open", false);
        await expect(summary).toBeFocused();
        if (width < 400) {
          const checkRail = async () => page.evaluate(() => {
            const head = document.querySelector(".thread-head")!;
            const edge = head.getBoundingClientRect().right + parseFloat(getComputedStyle(head).strokeWidth) / 2;
            const rects: number[] = [];
            for (const section of document.querySelectorAll(".ycnr > section")) {
              const tree = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
              while (tree.nextNode()) {
                const node = tree.currentNode;
                if (!node.textContent?.trim() || node.parentElement!.closest("[hidden], .sr-only, [aria-hidden=true]")) continue;
                const range = document.createRange();
                range.selectNodeContents(node);
                for (const r of range.getClientRects()) {
                  if (r.height > 6 && r.width > 3 && r.left >= 0) rects.push(r.left - edge);
                }
              }
            }
            return Math.min(...rects);
          });
          await expect(items.first()).toHaveJSProperty("open", false);
          const answers = items;
          await answers.first().evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
          await page.waitForTimeout(850);
          expect(await checkRail()).toBeGreaterThanOrEqual(8);
          for (const answer of await answers.all()) {
            await answer.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
            await page.waitForTimeout(850);
            const toggle = answer.locator("summary");
            await toggle.click();
            await expect(answer).toHaveJSProperty("open", true);
            await page.waitForTimeout(380);
            expect(await checkRail()).toBeGreaterThanOrEqual(8);
            await toggle.click();
            await expect(answer).toHaveJSProperty("open", false);
          }
        }
      });

      test(`${theme} ${width} showroom frame continuity`, async ({ page }) => {
        await visit(page, width, theme);
        const samples = await page.locator("[data-cinematic-stage]").evaluate(async stage => {
          const go = (top: number) => scrollTo({ top, behavior: "instant" });
          go(scrollY + stage.getBoundingClientRect().top - innerHeight * .68);
          await new Promise(resolve => setTimeout(resolve, 530));
          const desktop = matchMedia("(min-width: 1024px) and (pointer: fine)").matches;
          const zoom = desktop ? .2 : .1;
          const lift = desktop ? 100 : 60;
          const steps = 26;
          const results = [];
          for (const mode of ["website", "webapp", "automation"]) {
            const panel = document.getElementById("panel-" + mode)!;
            document.getElementById("tab-" + mode)!.click();
            await new Promise(requestAnimationFrame);
            if (panel.hidden) throw Error("Missing active panel " + mode);
            // From "top 85%" to "center center", the range varies with text wrapping.
            const stageHeight = stage.getBoundingClientRect().height;
            const W = panel.offsetWidth;
            const R = .35 * innerHeight + stageHeight / 2;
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
              for (let step = 0; step < steps; step++) {
                go(scrollY + dir);
                let quiet = 0;
                for (let frame = 0; frame < 50 && quiet < (step === steps - 1 ? 5 : 1); frame++) {
                  await new Promise(requestAnimationFrame);
                  const current = read();
                  const delta = current.map((value, i) => (value - previous[i]) * dir);
                  worst = Math.max(worst, ...delta.map(Math.abs));
                  reversal = Math.min(reversal, ...delta);
                  quiet = delta.every(d => Math.abs(d) < .001) ? quiet + 1 : 0;
                  previous = current;
                }
              }
              results.push({
                mode, dir, worst, reversal, stageHeight, W, R,
                travel: dir * (previous[0] - initial[0]),
                liftTravel: dir * (previous[1] - initial[1]),
                expectedTravel: zoom * W * steps / R,
                expectedLift: lift * steps / R,
              });
            }
          }
          return results;
        });
        await test.info().attach("frame samples", { body: JSON.stringify(samples) });
        for (const result of samples) {
          expect(result.travel).toBeGreaterThan(0);
          expect(result.liftTravel).toBeGreaterThan(0);
          expect(Math.abs(result.travel - result.expectedTravel)).toBeLessThanOrEqual(.15 * result.expectedTravel);
          expect(Math.abs(result.liftTravel - result.expectedLift)).toBeLessThanOrEqual(.15 * result.expectedLift);
          expect(result.reversal).toBeGreaterThanOrEqual(-.001);
          expect(result.worst).toBeLessThanOrEqual(1);
        }
      });

      if (width === 393) continue;
      test(`${theme} ${width} repeat founder three cycles`, async ({ page }) => {
        await visit(page, width, theme);
        const data = await page.locator(stack).evaluate(async notes => {
          const rows = Array.from(notes.children);
          const stage = notes.parentElement!.parentElement!;
          const spacer = stage.closest(".pin-spacer-founder");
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
            await new Promise(requestAnimationFrame);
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
        await expect(page.locator(".pin-spacer-founder")).toHaveCount(0);
        await expect(page.locator(stack + " [data-waiting]")).toHaveCount(0);
      });

    }
  }

  test(`N3 jump settles in-view content within 450 ms`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(url);
    await expect(page.locator(section)).toHaveAttribute("data-sequence", "");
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

  test("theme spread, return, interruption and reduced motion", async ({ page }, info) => {
    await visit(page, 1440, "dark");
    const root = page.locator("html");
    for (const theme of ["light", "dark"]) {
      const transition = await page.locator("#navbar-theme-toggle").evaluate(button => {
        (button as HTMLButtonElement).click();
        const html = document.documentElement;
        return { supported: "startViewTransition" in document,
          effect: html.dataset.themeTransition, time: html.style.getPropertyValue("--theme-spread-time") };
      });
      if (transition.supported) {
        expect(transition.effect).toBe("spread");
        expect(transition.time).toBe("920ms");
        await expect(root).not.toHaveAttribute("data-theme-transition", "spread");
      }
      await expect(root).toHaveClass(new RegExp(theme));
    }
    await expect(page.locator(copyright)).toHaveCount(1);
    await page.locator(copyright).evaluate(el => el.parentElement!.click());
    await expect(page.locator(copyright).locator("..")).toHaveAttribute("data-lit", "");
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
    await expect(page.locator(".pin-spacer-founder")).toHaveCount(0);
    await expect(page.locator(section)).not.toHaveAttribute("data-sequence", "");
    expect(await arrow.evaluate(el => {
      scrollTo({ top: 1600, behavior: "instant" });
      (el as HTMLButtonElement).click();
      return scrollY;
    })).toBe(0);
  });
}

// Observe the entire entrance window, including states before hydration.
async function observe(page: Page, resize = false) {
  await page.addInitScript(resize => {
    const root = document.documentElement;
    const record = { start: 0, end: 0, cls: 0 };
    Object.assign(window, { record });
    new MutationObserver(() => {
      if (document.documentElement.hasAttribute("data-logo-flight")) record.start = performance.now();
      else record.end = performance.now();
    }).observe(root || document, { attributes: true, subtree: true, attributeFilter: ["data-logo-flight"] });
    if (resize) setTimeout(() => dispatchEvent(new Event("resize")), 100);
    if (PerformanceObserver.supportedEntryTypes.includes("layout-shift")) {
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) record.cls += (entry as PerformanceEntry & { value: number }).value;
      }).observe({ type: "layout-shift", buffered: true });
    }
  }, resize);
}

async function timing(page: Page) {
  return page.evaluate(() => {
    const { start, end, cls } = (window as Window & typeof globalThis & {
      record: {start: number; end: number; cls: number}
    }).record;
    const paint = performance.getEntriesByType("paint")[0]?.startTime;
    return { start, end, paint, cls };
  });
}

async function warmArtwork(page: Page) {
  const warm = await page.context().newPage();
  try {
    await warm.goto("/");
    await warm.evaluate(async () => {
      const link = document.querySelector<HTMLLinkElement>('link[rel=preload][as=image][href*="/brand/full-v1.1.0/web/logo-"]')!;
      const image = new Image();
      image.src = link.href;
      await image.decode();
    });
  } finally {
    await warm.close();
  }
}

if (isCinematicEnabled()) {
  for (const event of ["touchstart", "wheel", "keydown", "resize"]) {
    test("interrupt logo by " + event, async ({ page }) => {
      await page.setViewportSize({ width: 393, height: 852 });
      await warmArtwork(page);
      await observe(page);
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("html[data-logo-flight]", { state: "attached", timeout: 2000 });
      const started = await page.evaluate(name => {
        const start = performance.now();
        if (name !== "resize") window.dispatchEvent(new Event(name));
        return start;
      }, event);
      if (event === "resize") await page.setViewportSize({ width: 360, height: 852 });
      await expect(page.locator("html")).not.toHaveAttribute("data-logo-flight", "");
      const { start, end } = await timing(page);
      expect(start).toBeGreaterThan(0);
      expect(end).toBeGreaterThanOrEqual(started);
      if (event !== "resize") expect(end - started).toBeLessThanOrEqual(100);
      await expect(page.locator("#navbar-logo-image")).toHaveCSS("transform", "none");
      await expect(page.locator("h1")).toBeVisible();
      await expect(page.locator("h1")).toHaveCSS("opacity", "1");
    });
  }
  test("same-site document navigation skips logo flight", async ({ page }) => {
    await observe(page);
    await page.goto("/about");
    const referer = page.url();
    await page.goto("/", { referer });
    expect(await page.evaluate(() => document.referrer)).toBe(referer);
    await page.waitForTimeout(2600);
    expect((await timing(page)).start).toBe(0);
  });
}

for (const resize of [false, true]) {
  test("external mobile entrance, resize at 100ms = " + resize, async ({ browser, browserName }) => {
    const context = await browser.newContext({
      viewport: { width: 393, height: 852 }, deviceScaleFactor: 2,
      isMobile: browserName !== "firefox", hasTouch: true,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    if (isCinematicEnabled()) await warmArtwork(page);
    await observe(page, resize);
    await page.goto("/");
    await page.waitForTimeout(2700);
    const result = await timing(page);
    await test.info().attach("entrance ms", { body: JSON.stringify(result) });
    expect(errors).toEqual([]);
    expect(result.cls).toBe(0);
    if (isCinematicEnabled()) {
      expect(result.start).toBeGreaterThan(0);
      expect(result.start - result.paint).toBeLessThanOrEqual(400);
      expect(result.end - result.start).toBeGreaterThanOrEqual(2000);
      expect(result.end - result.start).toBeLessThanOrEqual(2100);
      expect(result.end - result.paint).toBeLessThanOrEqual(2500);
      const theme = await page.locator("html").evaluate(el => el.classList.contains("dark") ? "dark" : "light");
      const href = new URL("/brand/full-v1.1.0/web/logo-" + theme + "-480.webp", page.url()).href;
      await expect(page.locator('link[rel=preload][as=image][href="' + href + '"]')).toHaveCount(1);
    } else expect(result.start).toBe(0);
    await context.close();
  });
}

test("no internal, history or reduced-motion flight", async ({ page, browser }) => {
  await observe(page);
  await page.goto("/about");
  await page.locator("#navbar-logo-slot a").click();
  await page.waitForURL("/");
  const quiet = async () => {
    await page.waitForTimeout(2600);
    expect((await timing(page)).start).toBe(0);
  };
  await quiet();
  await page.goto("/work");
  await page.goBack();
  await quiet();
  await page.goBack();
  await page.goForward();
  await quiet();
  const reduced = await browser.newPage({ reducedMotion: "reduce" });
  await observe(reduced);
  await reduced.goto("/");
  await reduced.waitForTimeout(2600);
  expect((await timing(reduced)).start).toBe(0);
  await reduced.close();
});

test("no script, no entrance or hidden copy", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  await page.goto("/");
  // With page scripts disabled, schedule samples in the runner.
  const until = Date.now() + 2600;
  do {
    expect(await page.evaluate(() => {
      const logo = document.getElementById("navbar-logo-image")!;
      return !document.documentElement.hasAttribute("data-logo-flight") &&
        logo.getBoundingClientRect().width <= 120 && getComputedStyle(logo).opacity === "1";
    })).toBe(true);
    await page.waitForTimeout(12);
  } while (Date.now() < until);
  await expect(page.getByText("We speak business, not code.")).toBeVisible();
  await expect(page.locator(".ycnr-trust-notes > div")).toHaveCount(3);
  await page.close();
});

test("calm routes preserve #73 main markup except primary button classes", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  const hashes = {
    contact: process.env.NEXT_PUBLIC_SITE_ENV === "production"
      ? "7983800f3993f2e0439d53167b60216d2e0310ecaa8cf8a1d650ca7ef4f2043d"
      : "e8bd352dce4eafeb580559fee950b46484148142ba3629e155a34fea21da3e4b",
    start: "cbd0a38623a336a6baf741972e084b45c4763978ed588ddf554489c7fdeaf3b8",
    privacy: "efbbfdeb3b25e595029cf02e71f38169c164f65bed9be22bf4ed35a351127d5c",
    terms: "516df26be20de2d76549793ea22ad59bb6102295d5c36f96168de080d52967aa",
  };
  for (const [path, hash] of Object.entries(hashes)) {
    await page.goto("/" + path);
    let html = (await page.locator("main").innerHTML()).replaceAll('class="ycn-form-primary ', 'class="');
    if (path === "privacy" || path === "terms") {
      const badge = await page.getByTestId("legal-draft-status").evaluate(el => el.outerHTML);
      const fixed = badge.replace(/(In force from )\d{1,2} [A-Za-z]+ \d{4}(?=<\/p>$)/, "$1[DATE]");
      expect(fixed).not.toBe(badge);
      html = html.replace(badge, fixed);
    }
    expect(createHash("sha256").update(html).digest("hex"), path).toBe(hash);
    if (path === "start") await expect(page.locator('main a[href="/contact"]').first()).toBeVisible();
  }
  await page.close();
});

test("navigation, project destinations, quiet routes and dark primaries", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  for (const path of ["/", "/about", "/what-we-solve", "/how-we-work", "/engineering", "/work",
    "/work/ycn-labs-website", "/work/service-business-website", "/work/request-workspace", "/work/quotation-builder",
    "/blog", "/blog/before-you-rebuild-your-business-website", "/credits", "/missing", "/privacy", "/terms", "/contact", "/start"]) {
    await page.goto(path);
    const footer = page.locator("body > footer");
    await expect(footer.locator("ul").first().locator("a")).toHaveText([
      "Work", "What We Solve", "How We Work", "About", "Engineering", "Start a Project",
    ]);
    await expect(footer.getByText("Have a problem to solve? Let's talk.")).toHaveAttribute("href", "/start");
    const links = await page.locator("a").filter({ hasText: /start a project/i }).evaluateAll(nodes => nodes.map(a => a.getAttribute("href")));
    expect(links.length, path).toBeGreaterThanOrEqual(2);
    expect(new Set(links), path).toEqual(new Set(["/start"]));
    expect(await footer.locator("a").evaluateAll(nodes => Math.min(...nodes.map(n => n.getBoundingClientRect().height))), path).toBeGreaterThanOrEqual(44);
    const calm = ["/contact", "/start", "/privacy", "/terms"].includes(path);
    if (calm || !isCinematicEnabled()) await expect(page.locator("#navbar-root")).toHaveAttribute("data-still", "");
    if (path === "/contact" || path === "/start") {
      const button = page.locator("main .ycn-form-primary").first();
      await expect(button).toHaveCSS("min-height", "48px");
      await expect(button).toHaveCSS("border-radius", "10px");
      await expect(button).toHaveCSS("transition-duration", "0s");
    }
    for (const button of await page.locator('#navbar-cta-button, main .ycn-form-primary, main a[href="/start"]:is(.ycn-v2-cta,[class*=primaryAction],[class*=ctaButton])').all()) {
      await expect(button).toHaveCSS("background-color", "rgb(2, 193, 247)");
      await expect(button).toHaveCSS("color", "rgb(7, 16, 24)");
    }
    if (calm) {
      await page.locator("#navbar-theme-toggle").click();
      await expect(page.locator("html")).toHaveClass(/light/);
      await expect(page.locator("html")).not.toHaveAttribute("data-theme-transition", "spread");
    }
  }
});

test("both menus, reopening, backing and phone diagram", async ({ page }) => {
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto("/work/ycn-labs-website");
    const menu = page.locator("#navbar-menu-capsule-button");
    await menu.click();
    const controls = page.locator(width === 375 ? '#mobile-nav-sheet a[href="/engineering"]' : "#desktop-nav-expanded a, #navbar-close-button");
    await expect(controls.first()).toBeVisible();
    await expect.poll(() => controls.evaluateAll(nodes => Math.min(...nodes.map(el => el.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(44);
    if (width === 375) {
      await expect(page.locator("#mobile-menu-cta-button")).toHaveAttribute("href", "/start");
      await page.keyboard.press("Escape");
      const chain = page.locator('[class*="diagramChain"]').first();
      await expect(chain).toHaveCSS("flex-direction", "column");
      await expect(chain.locator("svg")).toHaveCount(3);
      expect(await chain.evaluate(el => [...el.children].map(n => n.tagName.toLowerCase()).join(" "))).toBe("span svg span svg span svg span");
      expect(await chain.locator("svg").first().evaluate(el => new DOMMatrix(getComputedStyle(el).transform).b)).toBe(1);
    } else {
      await page.locator("#navbar-close-button").click();
      await menu.evaluate(node => (node as HTMLElement).click());
      await page.waitForTimeout(900);
      await expect(controls.first()).toBeVisible();
      await page.keyboard.press("Escape");
    }
    await page.evaluate(() => scrollTo({ top: 500, behavior: "instant" }));
    await expect(page.locator("#navbar-root")).toHaveAttribute("data-scrolled", "");
    await expect(page.locator("#navbar-backdrop")).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
});

test("complete headings and final copy without preview settings", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("Websites that earn trust. Software that saves time.");
  const hero = (await page.locator("[data-motion-hero-support]").first().textContent())!.trim();
  for (const attr of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
    await expect(page.locator("meta[" + attr + "]")).toHaveAttribute("content", hero);
  }
  await expect(page.locator("#why-ycn")).toContainText("We speak business, not code.");
  await expect(page.locator("#why-ycn")).toContainText("Own your custom work.");
  await expect(page.locator(faq)).toContainText("a written quote in rupees before work starts.");
  await expect(page.locator(faq + " summary")).toHaveCount(6);
  const reply = page.locator(faq + " details").nth(5);
  await expect(reply.locator("summary")).toHaveText("How soon will I hear back?");
  await expect(reply.locator("p")).toHaveText(
    "On WhatsApp, within one business day. By email or through the forms on this site, within two business days. If your question needs some research first, it can take up to three business days. Business days are Monday to Friday."
  );
  await expect(page.locator("#how-it-works")).not.toContainText("Concept demonstrations");
  await expect(page.locator("footer").last()).toContainText("Hyderabad, India.");
  for (const path of ["/about", "/what-we-solve"]) {
    await page.goto(path);
    const heading = page.locator("h1");
    await expect(heading).toHaveAccessibleName((await heading.textContent())!.trim());
  }
});

if (isCinematicEnabled()) {
  test("a mark that misses its deadline cannot start late", async ({ page }) => {
    await observe(page);
    let intercepted = false;
    await page.route(url => {
      return /^\/brand\/full-v1\.1\.0\/web\/logo-(light|dark)-(480|720)\.webp$/.test(url.pathname);
    }, async route => {
      intercepted = true;
      await new Promise(resolve => setTimeout(resolve, 1000));
      await route.continue();
    });
    await page.goto("/");
    await page.waitForTimeout(1200);
    expect(intercepted).toBe(true);
    expect((await timing(page)).start).toBe(0);
  });

  test("showroom targets stay put for three seconds and accept the first click", async ({ page }) => {
    await visit(page, 1280, "dark");
    const pause = page.getByRole("button", { name: "Pause examples" });
    await pause.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await pause.click();
    await expect(page.getByRole("button", { name: "Play examples" })).toBeVisible();
    const target = page.locator("#showroom [role=tabpanel]:not([hidden]) button:visible").first();
    // Sample the idle viewport before activating Home, which intentionally
    // scrolls the inner example to its own heading.
    await target.evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }));
    const delta = await page.locator("#showroom").evaluate(async el => {
      scrollBy({ top: -35, behavior: "instant" });
      await new Promise(requestAnimationFrame);
      const targets = [...el.querySelectorAll("button,input,a,select,textarea")].filter(node => node.getClientRects().length);
      const boxes = targets.map(node => node.getBoundingClientRect());
      const start = performance.now();
      let max = 0;
      while (performance.now() - start < 3000) {
        await new Promise(requestAnimationFrame);
        targets.forEach((node, i) => {
          const r = node.getBoundingClientRect();
          max = Math.max(max, Math.abs(r.x - boxes[i].x), Math.abs(r.y - boxes[i].y));
        });
      }
      return max;
    });
    expect(delta).toBe(0);
    const coords = await target.evaluate(async node => {
      node.scrollIntoView({ block: "center", behavior: "instant" });
      await new Promise(requestAnimationFrame);
      const box = node.getBoundingClientRect();
      node.addEventListener("click", () => node.setAttribute("data-hit", "yes"), { once: true });
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await page.mouse.click(coords.x, coords.y);
    await expect(page.locator('[data-hit="yes"]')).toHaveCount(1);

  });
}

if (isCinematicEnabled()) {
  test("two desktop holds, finite header light and a working pause control", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const running = page.locator("#navbar-root [data-signal-perimeter][data-running]:visible");
    await expect(running).toHaveCount(2);
    await expect(page.locator(".pin-spacer")).toHaveCount(2);
    await expect(running).toHaveCount(0, { timeout: 9000 });
    await page.evaluate(() => document.getElementById("showroom-title")!.scrollIntoView({ behavior: "instant" }));
    await page.mouse.move(1, 1);
    const current = page.locator('#showroom [aria-selected="true"]').first();
    const first = await current.getAttribute("aria-controls");
    await expect(current).not.toHaveAttribute("aria-controls", first!, { timeout: 8000 });
    await page.getByRole("button", { name: "Pause examples" }).click();
    const held = await current.getAttribute("aria-controls");
    await page.waitForTimeout(4300);
    await expect(current).toHaveAttribute("aria-controls", held!);
    await page.getByRole("button", { name: "Play examples" }).click();
  });
}
