import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { isCinematicEnabled } from "../lib/motion/config";

const base = "/brand/full-v1.1.0/";
const article = "/blog/before-you-rebuild-your-business-website";
const routes = ["/", "/about", "/what-we-solve", "/how-we-work", "/engineering", "/work",
  "/work/ycn-labs-website", "/work/service-business-website", "/work/request-workspace", "/work/quotation-builder",
  "/blog", article, "/credits", "/missing", "/privacy", "/terms", "/contact", "/start"];
const screens = [[320, 480], [360, 640], [393, 852], [768, 1024], [1024, 768], [1280, 720], [1440, 900]];
const bar = 116;
const cinematic = isCinematicEnabled();

function record(data: object) {
  process.stdout.write("BRAND " + JSON.stringify(data) + "\n");
}

async function jump(page: Page, top: number) {
  await page.evaluate(y => window.scrollTo({ top: y, behavior: "instant" }), top);
  await page.waitForTimeout(500);
}

for (const theme of ["light", "dark"]) {
  test.describe(theme + " logo", () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(t => localStorage.setItem("theme", t), theme);
    });

    for (const route of routes.filter(r => r === "/" || r.startsWith("/work"))) {
      test("continuous background behind the header on " + route, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto(route);
        for (const width of [393, 1440]) {
          await page.setViewportSize({ width, height: width === 393 ? 852 : 900 });
          await page.evaluate(() => document.fonts.ready);
          const png = await page.screenshot({ clip: { x: 0, y: 0, width, height: 131 }, scale: "css" });
          const edges = await page.evaluate(async data => {
            const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
            const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
            const canvas = document.createElement("canvas");
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext("2d")!;
            ctx.drawImage(image, 0, 0);
            image.close();
            // Sample outside the logo and menu. Check both sharp and blurred seams.
            return [5, canvas.width - 5].map(x => {
              const pixels = ctx.getImageData(x, 0, 1, canvas.height).data;
              const delta = (a: number, b: number) => Math.max(...[0, 1, 2].map(c =>
                Math.abs(pixels[4 * a + c] - pixels[4 * b + c])));
              let step = 0;
              for (let y = 1; y < canvas.height; y++) step = Math.max(step, delta(y, y - 1));
              return { x, step, band: delta(26, 90) };
            });
          }, png.toString("base64"));
          for (const { x, step, band } of edges) {
            expect.soft(step, width + " adjacent rows at x=" + x).toBeLessThanOrEqual(2);
            expect.soft(band, width + " y26 vs y90 at x=" + x).toBeLessThanOrEqual(2);
          }
        }
      });
    }

    for (const route of routes) {
      test("first content clears the fixed header on " + route, async ({ page }) => {
        const response = await page.goto(route);
        expect(response?.status(), route).toBe(route === "/missing" ? 404 : 200);
        await page.keyboard.press("Escape");
        await page.evaluate(() => document.fonts.ready);
        const gaps = [];
        for (const [width, height] of screens) {
          await page.setViewportSize({ width, height });
          const gap = await page.evaluate(async () => {
            await new Promise(requestAnimationFrame);
            const main = document.querySelector("main")!;
            const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
            const boxes: DOMRect[] = [];
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              if (!n.textContent?.trim() || n.parentElement?.closest("script, style, .sr-only, [hidden]")) continue;
              const range = document.createRange();
              range.selectNodeContents(n);
              boxes.push(...range.getClientRects());
            }
            for (const control of main.querySelectorAll("a,button,input,select,textarea,summary")) {
              if (!control.closest(".sr-only, [hidden]")) boxes.push(...control.getClientRects());
            }
            const first = Math.min(...boxes.filter(b => b.height && b.width).map(b => b.top));
            return { first, y: scrollY, bottom: document.getElementById("navbar-root")!.getBoundingClientRect().bottom };
          });
          const label = route + " " + width;
          expect(gap.y, label).toBe(0);
          expect(gap.bottom, label).toBe(bar);
          expect(Number.isFinite(gap.first), label).toBe(true);
          expect.soft(gap.first - gap.bottom, label).toBeGreaterThanOrEqual(8);
          gaps.push(gap.first - gap.bottom);
        }
        record({ theme, route, gaps });
      });
    }

    for (const [width, height] of screens) {
      test("clearance, artwork and navigation at " + width, async ({ page }) => {
        const requested: string[] = [];
        let loaded = false;
        const early: string[] = [];
        page.on("request", req => {
          const path = new URL(req.url()).pathname;
          if (!path.includes("logo-")) return;
          requested.push(path);
          if (!loaded) early.push(path);
        });
        page.once("load", () => { loaded = true; });
        await page.setViewportSize({ width, height });
        await page.goto("/");
        const asset = base + "web/logo-" + theme + (width <= 639 ? "-480.webp" : "-720.webp");
        const image = page.locator("#navbar-logo-image img:visible");
        await expect(image).toHaveCount(1);
        expect(await image.evaluate(async node => {
          const img = node as HTMLImageElement;
          await img.decode();
          return new URL(img.currentSrc).pathname;
        })).toBe(asset);
        if (cinematic) {
          await expect(page.locator('link[rel=preload][as=image]')).toHaveAttribute("href", new URL(asset, page.url()).href);
        }
        expect(early.filter(p => p !== asset)).toEqual([]);
        expect(requested).toContain(asset);
        await page.keyboard.press("Escape");
        await page.evaluate(() => document.fonts.ready);
        const header = page.locator("#navbar-root");
        await jump(page, 600);
        await jump(page, 500);
        await expect(header).not.toHaveAttribute("data-scroll-away", "");
        await expect(header).toHaveCSS("transform", "none");
        const geometry = await page.evaluate(() => {
          const el = (name: string) => document.getElementById("navbar-" + name)!;
          const rect = (name: string) => el(name).getBoundingClientRect();
          const r = rect("root"), back = rect("backdrop"), logo = rect("logo-target");
          const gap = Math.min(logo.left - r.left, r.right - logo.right, logo.top - r.top,
            r.bottom - logo.bottom, rect("center-cluster").left - logo.right);
          const css = getComputedStyle(el("backdrop"));
          return { y: scrollY, gap, bottom: r.bottom, back: back.bottom, height: back.height,
            color: css.backgroundColor, opacity: css.opacity, size: [logo.width, logo.height],
            pocket: getComputedStyle(el("logo-slot"), "::before").content };
        });
        record({ theme, width, geometry });
        expect(geometry).toMatchObject({ y: 500, bottom: bar, back: bar, height: bar,
          opacity: "1", size: [120, 94], pocket: "none" });
        expect(geometry.color).toMatch(/(?:\/|,)\s*0?\.94\)$/);
        expect(geometry.gap).toBeGreaterThanOrEqual(9.9);
        await expect(page.locator("#navbar-logo-slot a")).toHaveAccessibleName("YCN Labs — home");
        if (width < 1024) {
          await page.locator("#navbar-menu-capsule-button").click();
          const sheet = page.locator("#mobile-nav-sheet");
          await expect(sheet).toBeVisible();
          await expect.poll(async () => (await sheet.boundingBox())?.y).toBe(bar + 8);
          const links = sheet.locator("a");
          expect(await links.count()).toBeGreaterThan(0);
          for (const a of await links.all()) {
            await a.scrollIntoViewIfNeeded();
            await expect(a).toBeInViewport({ ratio: 1 });
            await a.click({ trial: true });
          }
          const menu = await sheet.evaluate(s => [s.clientHeight, s.scrollHeight, s.scrollTop]);
          record({ theme, width, menu });
          if (height === 480) {
            expect(menu[1]).toBeGreaterThan(menu[0]);
            expect(menu[2]).toBeGreaterThan(0);
          }
          await page.keyboard.press("Escape");
        }
        await page.getByRole("link", { name: /Explore interactive examples/ }).click();
        await expect(page).toHaveURL(/#showroom$/);
        await page.waitForTimeout(1100);
        const title = await page.locator("#showroom-title").boundingBox();
        expect(title!.y).toBeGreaterThanOrEqual(bar);
        expect(title!.y + title!.height).toBeLessThanOrEqual(height);
        const footer = page.locator("body > footer img:visible");
        await footer.scrollIntoViewIfNeeded();
        await expect(footer).toHaveAccessibleName("YCN Labs");
        expect(await footer.boundingBox()).toMatchObject({ width: 144, height: 113 });
        expect(await footer.evaluate(async n => {
          const img = n as HTMLImageElement;
          await img.decode();
          return new URL(img.currentSrc).pathname;
        })).toBe(asset);
        expect(requested.filter(p => p.endsWith(".svg"))).toEqual([]);
        await page.goto("/start");
        await page.locator('label[for="businessType-shop_retail"]').click();
        await page.getByTestId("brief-next-button").click();
        const heading = page.getByTestId("brief-step-heading");
        await expect(heading).toContainText("Step 2 of 5");
        await expect(heading).toBeFocused();
        const top = (await heading.boundingBox())!.y;
        record({ theme, width, step: top, showroom: title!.y });
        expect(top).toBeGreaterThanOrEqual(bar + 8);
      });
    }

    if (cinematic) {
      for (const [width, height] of [[393, 852], [1440, 900]]) {
        test("flight lands on the resting mark at " + width, async ({ page }) => {
          await page.setViewportSize({ width, height });
          // Warm the real artwork in this tab so a cold-load deadline skip
          // doesn't prevent measurement. Navigation above checks cold URLs.
          await page.goto("/");
          await page.locator("#navbar-logo-image img:visible").evaluate(n => (n as HTMLImageElement).decode());
          await page.addInitScript(() => {
            const observer = new MutationObserver(() => {
              if (!document.documentElement.hasAttribute("data-logo-flight")) return;
              observer.disconnect();
              const mark = document.getElementById("navbar-logo-image")!;
              const flight = mark.getAnimations()[0];
              // Sample the actual animation at the landing frame. Under load
              // a renderer can skip every paint between 1900 and 2050 ms.
              flight.pause();
              flight.currentTime = 1900;
              const r = mark.getBoundingClientRect();
              mark.dataset.landing = JSON.stringify([r.x, r.y, r.width, r.height]);
              flight.play();
            });
            observer.observe(document, { subtree: true, attributes: true, attributeFilter: ["data-logo-flight"] });
          });
          await page.reload();
          const mark = page.locator("#navbar-logo-image");
          await expect(mark).toHaveAttribute("data-landing", /\[/);
          await expect(page.locator("html")).not.toHaveAttribute("data-logo-flight", "");
          const end: number[] = JSON.parse((await mark.getAttribute("data-landing"))!);
          const r = (await mark.boundingBox())!;
          const error = Math.max(...[r.x, r.y, r.width, r.height].map((n, i) => Math.abs(n - end[i])));
          record({ theme, width, error });
          expect(error).toBeLessThanOrEqual(1);
        });
      }
    }
  });
}

if (cinematic) {
  for (const [width, height] of [[1280, 600], [1366, 650], [1280, 720], [1440, 780], [1440, 900], [1920, 1080]]) {
    test("brand clearance during holds " + width + "x" + height, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await page.keyboard.press("Escape");
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator("#why-ycn")).toHaveAttribute("data-sequence", "");
      if (height <= 650) {
        const steps = page.locator(".pin-spacer-cinematic-process");
        await jump(page, await steps.evaluate(el => el.getBoundingClientRect().top + scrollY + (el.clientHeight - innerHeight) / 2));
        const bounds = await page.locator("#how-it-works").evaluate(el => {
          const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          const boxes: DOMRect[] = [];
          while (text.nextNode()) {
            if (!text.currentNode.textContent?.trim()) continue;
            const range = new Range();
            range.selectNodeContents(text.currentNode);
            boxes.push(...range.getClientRects());
          }
          return [Math.min(...boxes.map(r => r.top)), Math.max(...boxes.map(r => r.bottom))];
        });
        record({ width, height, steps: bounds });
        expect(bounds[0]).toBeGreaterThanOrEqual(bar);
        expect(bounds[1]).toBeLessThanOrEqual(height);
      }
      const stage = page.locator(".ycnr-trust-notes").locator("xpath=../..");
      const box = (await stage.boundingBox())!;
      const held = await page.locator(".pin-spacer-founder").count() === 1;
      expect(held).toBe(Math.ceil(box.height) + bar + 24 <= height);
      if (!held) {
        record({ width, height, held });
        return;
      }
      const pin = await page.locator(".pin-spacer-founder").evaluate(el => el.getBoundingClientRect().top + scrollY);
      await jump(page, pin - bar - 12 + height * .35);
      const r = (await stage.boundingBox())!;
      record({ width, height, held, top: r.y, bottom: r.y + r.height });
      expect(r.y).toBeGreaterThanOrEqual(bar + 12);
      expect(r.y + r.height).toBeLessThanOrEqual(height - 12);
    });
  }
}

test("official logo, icons, card and manifest match approved sources", async ({ page, request }) => {
  const hashes: Record<string, string> = {
    "app192.png": "979e5ed28589ab3ada215017f9130e2248aad659d5aa959d70c077874feba5b4",
    "app512.png": "628feedc08bd0ec37a784c624736228bdceecc5bdfa4086a47bf89c147dfeeec",
    "favicon.ico": "f13049f50f7fc549ed097e9184ee5ca224343c094ca815a78128b54352dddbc8",
    "logo-light.png": "1e877721114e7cb99196550f7e09ceb9bae64ece904282d4533ced5b24675616",
    "share.png": "68f7dd76aad405796d3ee575a999e45e9331d34e8efe0d7f8ce4325ec3b707ec",
    "tab.png": "2f569587f22402d5d6f40e5352561b502b4714a41333d4a6bed87a544bc15a1b",
    "touch.png": "d31af083af2a527906e79edf104476cba25ff474c764083cb16e0b458d5e85c0",
    "web/logo-dark-480.webp": "bab46ef0b5676af1bd7102581b391787c5577a5fcd75ef1f2f5989e0ff23a192",
    "web/logo-dark-720.webp": "13584d12bb98ebde5f957ae46fe22c26e6566cb83a800945c2541f16bdfa591f",
    "web/logo-light-480.webp": "83f6c9b0639697c68f56d1d3f5cfe57a24a8bf09649ba59080d5f36f3b16309d",
    "web/logo-light-720.webp": "b8fb15fe473eebae1276cbbdb49a9030a56a5659fd3ef9957d8530d464b12a95",
  };
  expect(Object.keys(hashes)).toHaveLength(11);
  for (const [name, hash] of Object.entries(hashes)) {
    const res = await request.get(base + name);
    expect(res.status(), name).toBe(200);
    expect(res.headers()["content-type"], name).toMatch(name.endsWith(".ico")
      ? /^image\/(x-icon|vnd.microsoft.icon)\b/ : name.endsWith(".webp") ? /^image\/webp\b/ : /^image\/png\b/);
    expect(createHash("sha256").update(await res.body()).digest("hex"), name).toBe(hash);
  }
  for (const route of ["/", article]) {
    await page.goto(route);
    for (const meta of ['[property="og:image"]', '[name="twitter:image"]']) {
      await expect(page.locator("meta" + meta)).toHaveAttribute("content", "https://ycnlabs.com" + base + "share.png");
    }
    for (const [rel, href] of [["icon", "/brand/favicon.ico"], ["icon", "/brand/ycn-favicon-32.png"], ["apple-touch-icon", base + "touch.png"]]) {
      await expect(page.locator('link[rel="' + rel + '"][href="' + href + '"]')).toHaveCount(1);
    }
    const org = await page.locator('script[type="application/ld+json"]').evaluateAll(nodes =>
      nodes.map(n => JSON.parse(n.textContent!)).find(data => data["@type"] === "ProfessionalService"));
    expect(org.logo).toBe("https://ycnlabs.com" + base + "logo-light.png");
  }
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  expect(manifest.headers()["content-type"]).toMatch(/^application\/manifest\+json/);
  expect((await manifest.json()).icons).toEqual([192, 512].map(n => ({
    src: base + "app" + n + ".png", sizes: n + "x" + n, type: "image/png",
  })));
});
