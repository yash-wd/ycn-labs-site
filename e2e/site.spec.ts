import fs from "fs";
import path from "path";
import { test, expect, type Browser, type Page, type Request } from "@playwright/test";

// YCN-V3 & R2 browser regressions suite. Runs against a local production build.
// Contact form tests mock /api/contact to verify UI behavior, recovery and idempotency.

const PAGES = [
  "/",
  "/what-we-solve",
  "/what-we-build",
  "/work",
  "/work/ycn-labs-website",
  "/work/service-business-website",
  "/work/request-workspace",
  "/work/quotation-builder",
  "/how-we-work",
  "/about",
  "/engineering",
  "/contact",
  "/privacy",
  "/terms",
  "/credits",
  "/blog",
  "/gallery",
  "/updates",
];
const WA = "https://wa.me/918500098868";

async function open(
  browser: Browser,
  route: string,
  opts: { theme?: "dark" | "light"; width?: number; height?: number; reduced?: boolean; js?: boolean } = {}
) {
  const ctx = await browser.newContext({
    viewport: { width: opts.width ?? 1440, height: opts.height ?? 900 },
    reducedMotion: opts.reduced ? "reduce" : "no-preference",
    javaScriptEnabled: opts.js ?? true,
  });
  if (opts.theme) await ctx.addInitScript((t) => localStorage.setItem("theme", t), opts.theme);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const response = await page.goto(route, { waitUntil: "networkidle" });
  return { ctx, page, errors, status: response?.status() };
}

interface CspViolationRecord {
  directive: string;
  violatedDirective: string;
  disposition: string;
  blockedURI: string;
  sourceFile: string;
  lineNumber: number;
  columnNumber: number;
}

function toSanitizedSourcePath(rawSourceFile: string, origin: string): string {
  if (!rawSourceFile) return "";
  try {
    const u = new URL(rawSourceFile);
    return u.origin === origin ? u.pathname : `${u.origin}${u.pathname}`;
  } catch {
    return rawSourceFile.split("?")[0] ?? "";
  }
}

interface VerifiedBuildEvalProbe {
  sourcePath: string;
  lineNumber: number;
  columnNumber: number;
  snippetMatched: boolean;
}

const ZOD_ALLOWS_EVAL_RE =
  /[A-Za-z_$][\w$]*\.jitless\b[\s\S]{0,160}?"Cloudflare"[\s\S]{0,80}?Function\(["']["']\)/;

function resolveVerifiedZodEvalProbe(): VerifiedBuildEvalProbe {
  const chunksDir = path.join(process.cwd(), ".next", "static", "chunks");
  expect(fs.existsSync(chunksDir), `Missing built chunks directory: ${chunksDir}`).toBe(true);
  const matches: VerifiedBuildEvalProbe[] = [];

  for (const entry of fs.readdirSync(chunksDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".js")) continue;
    const content = fs.readFileSync(path.join(chunksDir, entry.name), "utf8");
    const match = ZOD_ALLOWS_EVAL_RE.exec(content);
    if (!match) continue;
    const fnOffset = match.index + match[0].lastIndexOf("Function(");
    const before = content.slice(0, fnOffset);
    const lines = before.split("\n");
    matches.push({
      sourcePath: `/_next/static/chunks/${entry.name}`,
      lineNumber: lines.length,
      columnNumber: (lines[lines.length - 1]?.length ?? 0) + 1,
      snippetMatched: true,
    });
  }

  expect(
    matches,
    "Expected exactly one compiled chunk containing Zod util.allowsEval (.jitless + Cloudflare + Function)"
  ).toHaveLength(1);
  return matches[0]!;
}

function verifyDiskSliceAtLocation(
  sourcePath: string,
  lineNumber: number,
  columnNumber: number
): boolean {
  if (!sourcePath.startsWith("/_next/")) return false;
  const rel = sourcePath.slice("/_next/".length);
  const diskPath = path.join(process.cwd(), ".next", rel);
  if (!fs.existsSync(diskPath)) return false;
  const lines = fs.readFileSync(diskPath, "utf8").split("\n");
  const targetLine = lines[lineNumber - 1] ?? "";
  const zeroCol = Math.max(0, columnNumber - 1);
  const slice = targetLine.slice(Math.max(0, zeroCol - 180), zeroCol + 120);
  return ZOD_ALLOWS_EVAL_RE.test(slice);
}

function parseFirefoxEvalConsoleDiagnostic(text: string): { fileUrl: string; line: number } | null {
  const m =
    /Report-Only policy[\s\S]*?block a JavaScript eval \(script-src\)[\s\S]*?\{file:\s*"([^"]+)"\s+line:\s*(\d+)\}/i.exec(
      text
    );
  if (!m) return null;
  return { fileUrl: m[1]!, line: Number(m[2]) };
}

async function auditCspRoutes(
  browser: Browser,
  browserName: string,
  routes: string[],
  expectReportOnly: boolean
) {
  const previewPolicy = "default-src 'self'; base-uri 'self'; frame-ancestors 'none'; frame-src 'none'; object-src 'none'; form-action 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; media-src 'none'; worker-src 'none'; manifest-src 'self';";
  const verifiedZodProbe = resolveVerifiedZodEvalProbe();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const pageErrors: string[] = [];
  let routeUpgradeDiagnostics: string[] = [];
  let routeConsoleEvalDiagnostics: Array<{ fileUrl: string; line: number; text: string }> = [];
  let routeUnexpectedConsoleErrors: string[] = [];
  const diagnostics: string[] = [];
  const perRouteTelemetry: Array<{
    route: string;
    browser: string;
    status: number | undefined;
    verifiedBuildProbe: VerifiedBuildEvalProbe;
    events: Array<{
      directive: string;
      violatedDirective: string;
      disposition: string;
      blockedURI: string;
      sourcePath: string;
      lineNumber: number;
      columnNumber: number;
      matchedVerifiedBuildProbe: boolean;
    }>;
  }> = [];

  await page.addInitScript(() => {
    const w = window as unknown as { __ycnCspEvents?: CspViolationRecord[] };
    w.__ycnCspEvents = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      w.__ycnCspEvents?.push({
        directive: e.effectiveDirective,
        violatedDirective: e.violatedDirective,
        disposition: e.disposition,
        blockedURI: e.blockedURI,
        sourceFile: e.sourceFile,
        lineNumber: e.lineNumber,
        columnNumber: e.columnNumber,
      });
    });
  });

  page.on("pageerror", (e) => pageErrors.push(e.message));
  page.on("console", (msg) => {
    const text = msg.text();
    if (msg.type() !== "error" && !/content[- ]security[- ]policy/i.test(text)) return;
    if (
      /^The Content Security Policy directive 'upgrade-insecure-requests' is ignored when delivered in a report-only policy\.$/i.test(
        text
      )
    ) {
      routeUpgradeDiagnostics.push(text);
      diagnostics.push(text);
      return;
    }
    if (browserName === "webkit" && expectReportOnly && process.env.NEXT_PUBLIC_SITE_ENV !== "production" &&
      text === `The Content Security Policy '${previewPolicy}' was delivered in report-only mode, but does not specify a 'report-to'; the policy will have no effect. Please either add a 'report-to' directive, or deliver the policy via the 'Content-Security-Policy' header.`) {
      diagnostics.push(text);
      return;
    }
    const ffEval = parseFirefoxEvalConsoleDiagnostic(text);
    if (ffEval) {
      routeConsoleEvalDiagnostics.push({
        fileUrl: ffEval.fileUrl,
        line: ffEval.line,
        text,
      });
      return;
    }
    routeUnexpectedConsoleErrors.push(text);
  });

  for (const route of routes) {
    routeUpgradeDiagnostics = [];
    routeConsoleEvalDiagnostics = [];
    routeUnexpectedConsoleErrors = [];

    const res = await page.goto(route, { waitUntil: "networkidle" });
    expect(res?.status(), route).toBe(200);
    const currentOrigin = new URL(page.url()).origin;
    const headers = res?.headers() ?? {};
    expect(headers["content-security-policy"], `${route} enforced CSP`).toBe("frame-ancestors 'none';");
    const reportOnlyHeader = headers["content-security-policy-report-only"];

    if (expectReportOnly) {
      expect(reportOnlyHeader, `${route} Report-Only CSP`).toBe(
        previewPolicy
      );
      expect(reportOnlyHeader, `${route} Report-Only CSP`).not.toContain("upgrade-insecure-requests");
    } else {
      expect(reportOnlyHeader, `${route} Report-Only CSP`).toBeUndefined();
    }
    expect(routeUpgradeDiagnostics, `${route} ignored directive warnings`).toEqual([]);
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["x-powered-by"]).toBeUndefined();

    // C01 + C02: Read document-scoped violations immediately for this route and verify against disk-bound Zod probe
    const rawEvents = await page.evaluate(
      () => (window as unknown as { __ycnCspEvents?: CspViolationRecord[] }).__ycnCspEvents ?? []
    );
    const sanitizedEvents = rawEvents.map((ev) => {
      const sourcePath = toSanitizedSourcePath(ev.sourceFile, currentOrigin);
      const isBoundZodProbe =
        ev.directive === "script-src" &&
        ev.blockedURI === "eval" &&
        ev.disposition === "report" &&
        sourcePath === verifiedZodProbe.sourcePath &&
        ev.lineNumber === verifiedZodProbe.lineNumber &&
        Math.abs(ev.columnNumber - verifiedZodProbe.columnNumber) <= 30 &&
        verifyDiskSliceAtLocation(sourcePath, ev.lineNumber, ev.columnNumber);
      return {
        directive: ev.directive,
        violatedDirective: ev.violatedDirective,
        disposition: ev.disposition,
        blockedURI: ev.blockedURI,
        sourcePath,
        lineNumber: ev.lineNumber,
        columnNumber: ev.columnNumber,
        matchedVerifiedBuildProbe: isBoundZodProbe,
      };
    });

    perRouteTelemetry.push({
      route,
      browser: browserName,
      status: res?.status(),
      verifiedBuildProbe: verifiedZodProbe,
      events: sanitizedEvents,
    });

    const unexpectedEvents = sanitizedEvents.filter((ev) => !ev.matchedVerifiedBuildProbe);
    expect(unexpectedEvents, `${route} unexpected CSP events`).toEqual([]);
    const evalProbesThisRoute = sanitizedEvents.filter((ev) => ev.matchedVerifiedBuildProbe);
    expect(evalProbesThisRoute, `${route} Zod eval probes`).toEqual([]);
    expect(routeConsoleEvalDiagnostics, `${route} console eval diagnostics`).toEqual([]);
    expect(routeUnexpectedConsoleErrors, `${route} unexpected console errors`).toEqual([]);
  }

  expect(perRouteTelemetry).toHaveLength(routes.length);
  expect(pageErrors).toEqual([]);
  return { ctx, page, perRouteTelemetry, diagnostics };
}

for (const [width, height] of [[375, 812], [393, 852], [1440, 900]]) {
  test(`public pages emit no CSP diagnostics or page errors at ${width}x${height}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const missing = "/no-such-page";
    const routes = width === 393
      ? ["/"]
      : [...PAGES, "/start", "/blog/before-you-rebuild-your-business-website", missing];

    for (const route of routes) {
      // Each navigation gets a fresh page so a cached schema cannot hide a first-load probe.
      const page = await browser.newPage({ viewport: { width, height } });
      const errors: string[] = [];
      const expected404: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        const text = message.text();
        if (route === missing && message.type() === "error" &&
            text === "Failed to load resource: the server responded with a status of 404 (Not Found)") {
          // WebKit can report the navigation failure before page.url() commits.
          expected404.push(message.location().url);
          return;
        }
        // Chromium logs the report-only eval probe at info level.
        if (route === missing || message.type() === "error" || /content[- ]security[- ]policy/i.test(text)) {
          errors.push(text);
        }
      });
      try {
        const response = await page.goto(route, { waitUntil: "networkidle" });
        const label = `${route} at ${width}px`;
        if (route === "/") {
          // The initial load already reached networkidle. Track new requests as
          // "What we build" comes into view and Next.js prefetches /contact.
          const pending = new Set<Request>();
          let lastActivity = Date.now();
          const finished = (request: Request) => {
            pending.delete(request);
            lastActivity = Date.now();
          };
          page.on("request", request => pending.add(request));
          page.on("requestfinished", finished);
          page.on("requestfailed", finished);
          await page.evaluate(async () => {
            const bottom = document.documentElement.scrollHeight - innerHeight;
            for (let y = 0; y < bottom; y += innerHeight / 2) {
              window.scrollTo({ top: y + innerHeight / 2, behavior: "instant" });
              await new Promise(resolve => setTimeout(resolve, 100));
            }
          });
          lastActivity = Date.now();
          await expect.poll(() => pending.size === 0 && Date.now() - lastActivity >= 500).toBe(true);
          expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY), label)
            .toBeLessThanOrEqual(1);
        }
        expect(response?.status(), label).toBe(route === missing ? 404 : 200);
        expect(expected404.length, label).toBeLessThanOrEqual(1);
        for (const url of expected404) expect(url, label).toBe(page.url());
        expect(errors, label).toEqual([]);
      } finally {
        await page.close();
      }
    }
  });
}

test.describe("every route", () => {
  for (const route of PAGES) {
    test(`${route}: loads with one h1, no errors and no sideways scroll (2 themes × phone/desktop)`, async ({ browser }) => {
      for (const theme of ["dark", "light"] as const) {
        for (const [width, height] of [
          [375, 812],
          [1440, 900],
        ]) {
          const { ctx, page, errors, status } = await open(browser, route, { theme, width, height });
          expect(status, `${route} ${theme} ${width}`).toBe(200);
          await expect(page.locator("h1")).toHaveCount(1);
          expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(theme === "dark");
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
          expect(errors).toEqual([]);
          await ctx.close();
        }
      }
    });
  }

  test("an unknown path returns 404 with a link home", async ({ browser }) => {
    const { ctx, page, status } = await open(browser, "/no-such-page");
    expect(status).toBe(404);
    await expect(page.locator('main a[href="/"]').first()).toBeVisible();
    await ctx.close();
  });
});

test.describe("navigation and theme", () => {
  test("desktop menu opens, goes to Work, and Escape returns focus to the menu button", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/");
    const trigger = page.locator("#navbar-menu-capsule-button");
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
    await trigger.click();
    await page.locator('#desktop-nav-expanded a[href="/work"]').click();
    await expect(page).toHaveURL(/\/work$/);
    await ctx.close();
  });

  test("phone menu opens as a sheet and links to Start a Project", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812 });
    await page.locator("#navbar-menu-capsule-button").click();
    const sheet = page.locator("#mobile-nav-sheet");
    await expect(sheet).toBeVisible();
    await sheet.locator('a[href="/start"]').first().click();
    await expect(page).toHaveURL(/\/start$/);
    await ctx.close();
  });

  test("theme toggle switches between dark and light and remembers it", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/");
    const isDark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
    const before = await isDark();
    await page.locator("#navbar-theme-toggle").click();
    await expect.poll(isDark).toBe(!before);
    await page.reload({ waitUntil: "networkidle" });
    expect(await isDark()).toBe(!before);
    await ctx.close();
  });
});

test.describe("M06 NAV-07 Mobile Navigation Accessibility", () => {
  test("initial focus transfers reliably to first navigation link upon opening", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812 });
    const trigger = page.locator("#navbar-menu-capsule-button");
    await trigger.click();

    const sheet = page.locator("#mobile-nav-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("role", "dialog");
    await expect(sheet).toHaveAttribute("aria-modal", "true");

    const firstLink = sheet.locator('a[href="/work"]').first();
    await expect(firstLink).toBeFocused();
    await ctx.close();
  });

  test("Tab and Shift+Tab remain trapped within mobile dialog and catch escaped focus", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812 });
    await page.locator("#navbar-menu-capsule-button").click();
    const sheet = page.locator("#mobile-nav-sheet");
    await expect(sheet).toBeVisible();

    const firstLink = sheet.locator('a[href="/work"]').first();
    const closeBtn = page.locator("#mobile-nav-close-button");
    const lastEl = page.locator("#mobile-menu-cta-button");

    await expect(firstLink).toBeFocused();

    // Focus close button (first focusable in DOM) and Shift+Tab to wrap to last element (#mobile-menu-cta-button)
    await closeBtn.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(lastEl).toBeFocused();

    // Tab from last element wraps to first element (closeBtn)
    await page.keyboard.press("Tab");
    await expect(closeBtn).toBeFocused();

    // Escaped focus: simulate focus outside modal then press Tab
    await page.evaluate(() => document.body.focus());
    await page.keyboard.press("Tab");
    await expect(sheet).toBeVisible();
    const activeIsInside = await page.evaluate(() => {
      const sheetEl = document.getElementById("mobile-nav-sheet");
      return sheetEl ? sheetEl.contains(document.activeElement) : false;
    });
    expect(activeIsInside).toBe(true);

    await ctx.close();
  });

  test("background content is inert and non-interactive while mobile modal is active", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812 });
    await page.locator("#navbar-menu-capsule-button").click();
    await expect(page.locator("#mobile-nav-sheet")).toBeVisible();

    // Main and footer must have inert and aria-hidden attributes
    const mainInert = await page.locator("main").getAttribute("inert");
    const mainHidden = await page.locator("main").getAttribute("aria-hidden");
    expect(mainInert).not.toBeNull();
    expect(mainHidden).toBe("true");

    const siteFooter = page.locator("footer:not(main footer)");
    const footerInert = await siteFooter.getAttribute("inert");
    const footerHidden = await siteFooter.getAttribute("aria-hidden");
    expect(footerInert).not.toBeNull();
    expect(footerHidden).toBe("true");

    // Backdrop is visible
    const backdrop = page.locator("#mobile-nav-backdrop");
    await expect(backdrop).toBeVisible();

    // Close menu and verify inertness is cleared
    await page.keyboard.press("Escape");
    await expect(page.locator("#mobile-nav-sheet")).toBeHidden();

    const mainCleared = await page.locator("main").getAttribute("inert");
    expect(mainCleared).toBeNull();
    const siteFooterCleared = await siteFooter.getAttribute("inert");
    expect(siteFooterCleared).toBeNull();
    await ctx.close();
  });

  test("Escape key closes mobile menu and restores focus to menu capsule button", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812 });
    const trigger = page.locator("#navbar-menu-capsule-button");
    await trigger.click();
    await expect(page.locator("#mobile-nav-sheet")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.locator("#mobile-nav-sheet")).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await ctx.close();
  });

  test("in-panel close button closes mobile menu and restores focus to menu capsule button", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812 });
    const trigger = page.locator("#navbar-menu-capsule-button");
    await trigger.click();
    await expect(page.locator("#mobile-nav-sheet")).toBeVisible();

    await page.locator("#mobile-nav-close-button").click();
    await expect(page.locator("#mobile-nav-sheet")).toBeHidden();
    await expect(trigger).toBeFocused();
    await ctx.close();
  });

  test("capsule toggle button closes mobile menu and restores focus", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812 });
    const trigger = page.locator("#navbar-menu-capsule-button");
    await trigger.click();
    await expect(page.locator("#mobile-nav-sheet")).toBeVisible();

    await trigger.click();
    await expect(page.locator("#mobile-nav-sheet")).toBeHidden();
    await expect(trigger).toBeFocused();
    await ctx.close();
  });

  test("backdrop click closes mobile menu and restores focus", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812 });
    const trigger = page.locator("#navbar-menu-capsule-button");
    await trigger.click();
    await expect(page.locator("#mobile-nav-sheet")).toBeVisible();

    await page.locator("#mobile-nav-backdrop").click({ position: { x: 20, y: 20 } });
    await expect(page.locator("#mobile-nav-sheet")).toBeHidden();
    await expect(trigger).toBeFocused();
    await ctx.close();
  });

  test("route navigation closes mobile menu, clears inertness, and restores logical focus destination", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812 });
    await page.locator("#navbar-menu-capsule-button").click();
    await expect(page.locator("#mobile-nav-sheet")).toBeVisible();

    await page.locator('#mobile-nav-sheet a[href="/work"]').click();
    await expect(page).toHaveURL(/\/work$/);
    await expect(page.locator("#mobile-nav-sheet")).toBeHidden();

    // Logical focus destination on new page is main-content
    await expect(page.locator("#main-content")).toBeFocused();

    // Inertness removed from main and actual site footer
    await expect(page.locator("main")).not.toHaveAttribute("inert");
    await expect(page.locator("footer:not(main footer)")).not.toHaveAttribute("inert");
    await expect(page.locator("footer:not(main footer)")).not.toHaveAttribute("aria-hidden");
    await ctx.close();
  });

  test("viewport resize from mobile to desktop closes menu safely and clears inertness", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 768, height: 1024 });
    const trigger = page.locator("#navbar-menu-capsule-button");
    await trigger.click();
    await expect(page.locator("#mobile-nav-sheet")).toBeVisible();
    await expect(page.locator("footer:not(main footer)")).toHaveAttribute("inert");
    await expect(page.locator("footer:not(main footer)")).toHaveAttribute("aria-hidden", "true");

    // Resize across 1024px desktop breakpoint
    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(page.locator("#mobile-nav-sheet")).toBeHidden();
    await expect(trigger).toBeFocused();

    await expect(page.locator("main")).not.toHaveAttribute("inert");
    await expect(page.locator("footer:not(main footer)")).not.toHaveAttribute("inert");
    await expect(page.locator("footer:not(main footer)")).not.toHaveAttribute("aria-hidden");
    await ctx.close();
  });

  test("reduced motion operation: opens and closes cleanly without delay", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812, reduced: true });
    const trigger = page.locator("#navbar-menu-capsule-button");
    await trigger.click();
    await expect(page.locator("#mobile-nav-sheet")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.locator("#mobile-nav-sheet")).toBeHidden();
    await expect(trigger).toBeFocused();
    await ctx.close();
  });

  test("background clicks and pointer interactions are blocked while mobile modal is active", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812 });
    const trigger = page.locator("#navbar-menu-capsule-button");
    const sheet = page.locator("#mobile-nav-sheet");

    // Open mobile menu
    await trigger.click();
    await expect(sheet).toBeVisible();

    // Verify background containers have inert and aria-hidden
    await expect(page.locator("main")).toHaveAttribute("inert");
    await expect(page.locator("main")).toHaveAttribute("aria-hidden", "true");
    await expect(page.locator("#navbar-theme-toggle-wrapper")).toHaveAttribute("inert");
    await expect(page.locator("#navbar-theme-toggle-wrapper")).toHaveAttribute("aria-hidden", "true");

    // Record initial page state
    const initialUrl = page.url();
    const initialHtmlClass = await page.locator("html").getAttribute("class");

    // 1. Observable action: Attempting to click inert background theme toggle does NOT activate it
    const themeToggle = page.locator("#navbar-theme-toggle");
    const themeBox = await themeToggle.boundingBox();
    expect(themeBox).not.toBeNull();
    if (themeBox) {
      await page.mouse.click(themeBox.x + themeBox.width / 2, themeBox.y + themeBox.height / 2);
    }

    // Verify theme toggle action did NOT execute (theme class on <html> is unchanged)
    const afterThemeClickHtmlClass = await page.locator("html").getAttribute("class");
    const stable = (value: string | null) => (value ?? "")
      .split(/\s+/).filter(name => name !== "ycn-motion-ready").join(" ");
    expect(stable(afterThemeClickHtmlClass)).toBe(stable(initialHtmlClass));
    // Menu remains open (inert button click did not trigger action or dismiss sheet)
    await expect(sheet).toBeVisible();

    // 2. Observable action: Clicking on background content outside the menu sheet hits #mobile-nav-backdrop
    const sheetBox = await sheet.boundingBox();
    expect(sheetBox).not.toBeNull();
    if (sheetBox) {
      // Backdrop at z-30 intercepts pointer event below the menu sheet
      await page.mouse.click(sheetBox.x + sheetBox.width / 2, sheetBox.y + sheetBox.height + 40);
    }

    // Modal dismisses via backdrop interaction
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();

    // Observable outcome: No unwanted navigation occurred (remains on initial URL)
    await expect(page).toHaveURL(initialUrl);

    // Verify inertness is removed once modal is dismissed
    await expect(page.locator("main")).not.toHaveAttribute("inert");
    await expect(page.locator("#navbar-theme-toggle-wrapper")).not.toHaveAttribute("inert");

    // 3. Observable verification: Now that modal is closed and inertness cleared,
    // verify normal Playwright pointer click on theme toggle works as intended.
    await themeToggle.click();
    const isDark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
    const initialDark = initialHtmlClass?.includes("dark") ?? false;
    await expect.poll(isDark).toBe(!initialDark);

    await ctx.close();
  });

  test("rapid reopen during exit animation cleanly recovers state, focus, and clears inertness", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { width: 375, height: 812 });
    const trigger = page.locator("#navbar-menu-capsule-button");
    const sheet = page.locator("#mobile-nav-sheet");

    // 1. Standard open
    await trigger.click();
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('a[href="/work"]').first()).toBeFocused();

    // 2. Trigger close: exit animation begins (duration: 420ms)
    await trigger.click();
    // Capsule button flips state immediately
    await expect(trigger).toHaveAttribute("aria-expanded", "false");

    // 3. Immediately trigger reopen while the exit animation is in-flight
    // (without waiting for sheet to finish closing or become hidden)
    await trigger.click();

    // Sheet re-opens cleanly, aborting exit animation
    await expect(sheet).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(sheet).not.toHaveAttribute("inert");
    await expect(sheet).not.toHaveAttribute("aria-hidden");
    await expect(sheet.locator('a[href="/work"]').first()).toBeFocused();

    // Background remains inert while menu is active
    await expect(page.locator("main")).toHaveAttribute("inert");
    await expect(page.locator("main")).toHaveAttribute("aria-hidden", "true");

    // 4. Close via Escape key and verify full recovery
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();

    // Confirm all background elements have inertness removed completely
    await expect(page.locator("main")).not.toHaveAttribute("inert");
    await expect(page.locator("main")).not.toHaveAttribute("aria-hidden");
    await expect(page.locator("footer:not(main footer)")).not.toHaveAttribute("inert");
    await expect(page.locator("footer:not(main footer)")).not.toHaveAttribute("aria-hidden");
    await expect(page.locator("#navbar-theme-toggle-wrapper")).not.toHaveAttribute("inert");

    await ctx.close();
  });

  test("multi-viewport desktop and tablet regression across light and dark themes", async ({ browser }) => {
    for (const theme of ["dark", "light"] as const) {
      for (const width of [1024, 1440]) {
        const { ctx, page } = await open(browser, "/", { theme, width, height: 900 });
        const trigger = page.locator("#navbar-menu-capsule-button");
        await trigger.click();
        await expect(page.locator("#desktop-nav-expanded")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(trigger).toBeFocused();
        await ctx.close();
      }
    }
  });
});

test.describe("Integrated Homepage Hero & Six-Mode Showroom", () => {
  test("integrated homepage structure: exactly one H1, main landmark, hero CTAs, and showroom anchor", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/");
    const h1 = page.locator("h1");
    await expect(h1).toHaveCount(1);
    await expect(h1).toContainText("Websites that earn trust.");
    await expect(h1).toContainText("Software that saves time.");

    const main = page.locator("main");
    await expect(main).toHaveCount(1);

    await expect(page.locator('a[href="/contact"]').first()).toBeVisible();
    await expect(page.locator('a[href="/what-we-solve"]').first()).toBeVisible();
    await expect(page.locator('a[href="#showroom"]').first()).toBeVisible();
    await expect(page.locator("#showroom")).toBeVisible();
    await expect(page.locator("#showroom-title")).toHaveText("Explore what we can build");

    await ctx.close();
  });

  test("showroom switching: all six demonstration tabs switch cleanly and inactive panels are hidden", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/");
    await expect(page.locator("#panel-website")).toBeVisible();

    const modes = ["webapp", "automation", "crm", "store", "learning", "website"];
    for (const mode of modes) {
      const tab = page.locator(`#tab-${mode}`);
      await expect(tab).toBeVisible();
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      await expect(page.locator(`#panel-${mode}`)).toBeVisible();

      // Inactive panels must be hidden
      for (const other of modes) {
        if (other !== mode) {
          await expect(page.locator(`#panel-${other}`)).toBeHidden();
        }
      }
    }

    await ctx.close();
  });

  test("CRM demo on homepage: search, filtering, and 10px status badges", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/");
    await page.locator("#tab-crm").click();
    await expect(page.locator("#panel-crm")).toBeVisible();

    const searchInput = page.locator('#panel-crm input[placeholder*="Search by customer"]');
    await expect(searchInput).toBeVisible();
    await searchInput.fill("Anita");
    await expect(page.locator('#panel-crm td:has-text("Tap repair")')).toBeVisible();

    // Reset filter
    await page.locator('#panel-crm button:has-text("Reset sample records")').click();
    await expect(page.locator('#panel-crm td:has-text("Wiring check")')).toBeVisible();

    // Verify status badge text size is at least 10px
    const badge = page.locator('#panel-crm [class*="pChip"]').first();
    const fontSize = await badge.evaluate((el) => window.getComputedStyle(el).fontSize);
    expect(parseFloat(fontSize)).toBeGreaterThanOrEqual(10);

    await ctx.close();
  });

  test("Automation demo on homepage: complete flow through human gates, failure toggle, and retry", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/");
    await page.locator("#tab-automation").click();
    await expect(page.locator("#panel-automation")).toBeVisible();

    // 1. Run example -> progresses to Human Gate 1 (Confirm visit)
    const runBtn = page.locator('#panel-automation button[data-action="auto-run"]');
    await expect(runBtn).toBeVisible();
    await runBtn.click();

    // Human Gate 1: Waiting for owner to confirm the visit
    const confirmBtn = page.locator('#panel-automation button[data-action="auto-confirm"]');
    await expect(confirmBtn).toBeVisible({ timeout: 5000 });
    await expect(confirmBtn).toHaveText("Confirm visit");
    await confirmBtn.click();

    // Human Gate 2: Waiting for technician to mark job done
    const completeBtn = page.locator('#panel-automation button[data-action="auto-complete"]');
    await expect(completeBtn).toBeVisible({ timeout: 5000 });
    await expect(completeBtn).toHaveText("Mark job done");
    await completeBtn.click();

    // Finishes flow
    await expect(page.locator("#panel-automation #auto-status")).toHaveText(
      "Example finished. No message was sent.",
      { timeout: 5000 }
    );

    // Reset flow
    const resetBtn = page.locator('#panel-automation button[data-action="auto-reset"]');
    await resetBtn.click();
    await expect(page.locator("#panel-automation #auto-status")).toHaveText("Ready. Press Run example.");

    // Failure toggle & retry flow
    const failToggle = page.locator('#panel-automation button[data-action="auto-fail"]');
    await failToggle.click();
    await expect(failToggle).toHaveAttribute("aria-pressed", "true");

    await runBtn.click();
    const retryBtn = page.locator('#panel-automation button[data-action="auto-retry"]');
    await expect(retryBtn).toBeVisible({ timeout: 5000 });
    await expect(retryBtn).toHaveText("Try that step again");

    await ctx.close();
  });

  test("Store demo on homepage: all four category controls, cart drawer, and cross-mode state preservation", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/");
    await page.locator("#tab-store").click();
    await expect(page.locator("#panel-store")).toBeVisible();

    const panel = page.locator("#panel-store");

    // 1. Test all four category filters scoped to category group
    const categoryGroup = panel.getByRole("group", { name: "Shop category" });
    const filterAll = categoryGroup.getByRole("button", { name: "All", exact: true });
    const filterPlumbing = categoryGroup.getByRole("button", { name: "Plumbing", exact: true });
    const filterElectrical = categoryGroup.getByRole("button", { name: "Electrical", exact: true });
    const filterTools = categoryGroup.getByRole("button", { name: "Tools and paint", exact: true });

    // Plumbing: Basin tap, Pipe tape pack (2 items)
    await filterPlumbing.click();
    await expect(filterPlumbing).toHaveAttribute("aria-pressed", "true");
    await expect(panel.locator("article")).toHaveCount(2);
    await expect(panel.locator('article:has-text("Basin tap")')).toBeVisible();

    // Electrical: LED bulb pack, Extension board (2 items)
    await filterElectrical.click();
    await expect(filterElectrical).toHaveAttribute("aria-pressed", "true");
    await expect(panel.locator("article")).toHaveCount(2);
    await expect(panel.locator('article:has-text("LED bulb pack")')).toBeVisible();

    // Tools and paint: Tool kit, Paint brush set (2 items)
    await filterTools.click();
    await expect(filterTools).toHaveAttribute("aria-pressed", "true");
    await expect(panel.locator("article")).toHaveCount(2);
    await expect(panel.locator('article:has-text("Tool kit")')).toBeVisible();

    // All: 6 items
    await filterAll.click();
    await expect(filterAll).toHaveAttribute("aria-pressed", "true");
    await expect(panel.locator("article")).toHaveCount(6);

    // 2. Add to cart & open cart drawer
    const addTapBtn = panel.locator('button[data-action="store-add"][data-id="tap"]');
    await addTapBtn.click();

    const drawer = panel.locator('aside[role="dialog"]');
    await expect(drawer).toBeVisible();
    await expect(drawer.locator("#cart-title")).toHaveText("Your cart");
    await expect(panel.locator('button[data-action="store-cart"]')).toContainText("Cart (1)");

    // Close drawer via Escape key
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    // 3. Cross-mode state preservation: switch away to CRM, then back to Store
    await page.locator("#tab-crm").click();
    await expect(page.locator("#panel-crm")).toBeVisible();
    await expect(panel).toBeHidden();

    // Return to Store: cart retains item
    await page.locator("#tab-store").click();
    await expect(panel).toBeVisible();
    await expect(panel.locator('button[data-action="store-cart"]')).toContainText("Cart (1)");

    await ctx.close();
  });

  test("Websites, Web apps, and Learning platform demonstrations interact correctly", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/");

    // 1. Websites interaction: select service and request visit
    await page.locator("#tab-website").click();
    const websitePanel = page.locator("#panel-website");
    await expect(websitePanel).toBeVisible();

    const electricalService = websitePanel.locator('button:has-text("Electrical")').first();
    await electricalService.click();
    await expect(websitePanel.locator('text=Selected: Electrical')).toBeVisible();

    const submitVisitBtn = websitePanel.locator('button:has-text("Request a visit")').last();
    await submitVisitBtn.click();
    await expect(websitePanel.locator('[role="status"]')).toContainText("Demo only. Nothing was submitted.");

    // 2. Web apps interaction: 3-step booking flow
    await page.locator("#tab-webapp").click();
    const webappPanel = page.locator("#panel-webapp");
    await expect(webappPanel).toBeVisible();

    // Step 1: select service
    await webappPanel.locator('button:has-text("Tap repair")').click();
    await webappPanel.locator('button:has-text("Continue")').click();

    // Step 2: select day & time
    await webappPanel.locator('button:has-text("Saturday")').click();
    await webappPanel.locator('button:has-text("Morning")').click();
    await webappPanel.locator('button:has-text("Continue")').click();

    // Step 3: review request and send
    await expect(webappPanel.locator("h2")).toHaveText("Check your request");
    await webappPanel.locator('button:has-text("Send request (demo)")').click();

    // Step 4: confirmation screen
    await expect(webappPanel.locator("h2")).toHaveText("Demo result");
    await expect(webappPanel.locator("text=EXAMPLE-001")).toBeVisible();

    // Reset webapp
    await webappPanel.locator('button:has-text("Start again")').click();
    await expect(webappPanel.locator("h2")).toHaveText("What do you need?");

    // 3. Learning platform interaction: lesson selection, quiz answer, and view toggle
    await page.locator("#tab-learning").click();
    const learningPanel = page.locator("#panel-learning");
    await expect(learningPanel).toBeVisible();

    // Select second lesson
    await learningPanel.locator('button[data-action="learn-lesson"][data-index="1"]').click();
    await expect(learningPanel.locator("h3:has-text('Using a keyboard and mouse')")).toBeVisible();

    // Quiz radio selection
    const spaceBarRadio = learningPanel.locator('input[type="radio"][value="Space bar"]');
    await spaceBarRadio.check();
    await learningPanel.locator('button:has-text("Check answer")').click();
    await expect(learningPanel.locator('#learn-quiz-result')).toHaveText("Correct.");

    // Toggle view to Progress
    await learningPanel.locator('button[data-action="learn-view"][data-view="Progress"]').first().click();
    await expect(learningPanel.locator("text=answered correctly.")).toBeVisible();

    await ctx.close();
  });

  test("Hero CTA button contrast and focus indicators across light and dark themes", async ({ browser }) => {
    for (const theme of ["light", "dark"] as const) {
      const { ctx, page } = await open(browser, "/", { theme });
      const primaryCta = page.locator('#hero-foundation-root a[href="/start"]');
      const secondaryCta = page.locator('#hero-foundation-root a[href="/what-we-solve"]');

      await expect(primaryCta).toBeVisible();
      await expect(secondaryCta).toBeVisible();

      // Check computed styles
      const primaryStyles = await primaryCta.evaluate((el) => {
        const cs = window.getComputedStyle(el);
        return { color: cs.color, backgroundColor: cs.backgroundColor };
      });

      if (theme === "light") {
        // Light theme primary CTA: white text (rgb(255, 255, 255)) on blue background (rgb(4, 112, 180))
        expect(primaryStyles.color).toBe("rgb(255, 255, 255)");
        expect(primaryStyles.backgroundColor).toBe("rgb(4, 112, 180)");
      } else {
        // Dark theme primary CTA: dark text (rgb(7, 16, 24)) on bright cyan background (rgb(2, 193, 247))
        expect(primaryStyles.color).toBe("rgb(7, 16, 24)");
        expect(primaryStyles.backgroundColor).toBe("rgb(2, 193, 247)");
      }

      // Check focus visibility
      await primaryCta.focus();
      await expect(primaryCta).toBeFocused();
      const outline = await primaryCta.evaluate((el) => window.getComputedStyle(el).outlineStyle);
      expect(outline).toBe("solid");

      await ctx.close();
    }
  });

  test("narrow mobile reflow (320px): all key routes render without horizontal overflow", async ({ browser }) => {
    for (const route of ["/", "/work", "/what-we-solve", "/how-we-work", "/about", "/engineering", "/contact"]) {
      const { ctx, page, errors } = await open(browser, route, { width: 320, height: 568 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(errors).toEqual([]);
      await ctx.close();
    }
  });

  test("founder card mark stays clear of the text without horizontal overflow", async ({ browser }) => {
    for (const theme of ["light", "dark"] as const) {
      const { ctx, page } = await open(browser, "/", { theme, reduced: true });
      try {
        await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
        await page.evaluate(() => document.fonts.ready);
        const card = page.locator("#why-ycn .ycnr-trust-feature");
        const mark = card.locator(".ycnr-trust-glyph");
        await expect(mark).toHaveAttribute("aria-hidden", "true");
        for (const width of [320, 360, 375, 414, 768, 1024, 1440]) {
          await page.setViewportSize({ width, height: 900 });
          const label = `${theme} at ${width}px`;
          const { overlaps, overflow } = await card.evaluate((el) => {
            const glyph = el.querySelector(".ycnr-trust-glyph")!.getBoundingClientRect();
            const overlaps = [".ycnr-trust-overline", "h3", "p", "a"].filter((selector) => {
              const text = el.querySelector(selector)!.getBoundingClientRect();
              return glyph.left < text.right && glyph.right > text.left &&
                glyph.top < text.bottom && glyph.bottom > text.top;
            });
            return { overlaps, overflow: document.documentElement.scrollWidth > window.innerWidth };
          });
          await expect(mark, label).toBeVisible();
          expect(overlaps, label).toEqual([]);
          expect(overflow, label).toBe(false);
        }
        await expect(mark).toHaveText("YCN");
      } finally {
        await ctx.close();
      }
    }
  });

  test("Keyboard navigation and reduced motion compliance on integrated homepage", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/", { reduced: true });
    const tabWebsite = page.locator("#tab-website");
    await tabWebsite.focus();
    await expect(tabWebsite).toBeFocused();

    // Arrow navigation across tabs
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#tab-webapp")).toBeFocused();
    await expect(page.locator("#panel-webapp")).toBeVisible();

    // Reduced motion maintains full visibility and zero horizontal overflow
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await ctx.close();
  });

  test("M09-B visual regressions: hero clears fixed navbar across all target widths and desktop Menu capsule stays visible during Tab navigation", async ({ browser }) => {
    for (const theme of ["light", "dark"] as const) {
      for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
        const { ctx, page } = await open(browser, "/", { width, height: 900, theme });
        const geometry = await page.evaluate(() => {
          const hdr = document.querySelector("header")?.getBoundingClientRect();
          const h1 = document.getElementById("hero-title")?.getBoundingClientRect();
          const trigger = document.getElementById("navbar-menu-capsule-button");
          const labelSpan = trigger?.querySelector("span");
          const shellBox = trigger?.parentElement?.getBoundingClientRect();
          const labelBox = labelSpan?.getBoundingClientRect();
          return {
            headerBottom: hdr ? hdr.bottom : 0,
            h1Top: h1 ? h1.top : 0,
            overflow: document.documentElement.scrollWidth > window.innerWidth,
            labelInsideCapsule: Boolean(
              shellBox &&
                labelBox &&
                labelBox.width > 0 &&
                labelBox.left >= shellBox.left &&
                labelBox.right <= shellBox.right
            ),
          };
        });
        expect(geometry.h1Top, `${theme} ${width} hero h1 top >= header bottom`).toBeGreaterThanOrEqual(
          geometry.headerBottom
        );
        expect(geometry.overflow, `${theme} ${width} horizontal overflow`).toBe(false);
        expect(geometry.labelInsideCapsule, `${theme} ${width} capsule label visible`).toBe(true);
        await ctx.close();
      }
    }

    // Desktop Tab navigation skips collapsed #desktop-nav-expanded and preserves capsule scrollLeft = 0
    for (const reduced of [false, true]) {
      const { ctx, page } = await open(browser, "/", { width: 1440, height: 900, reduced });
      const rail = page.locator("#desktop-nav-expanded");
      await expect(rail).toHaveAttribute("inert", "");
      await expect(rail).toHaveAttribute("aria-hidden", "true");

      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("Tab");
        const inCollapsedRail = await page.evaluate(() => {
          const r = document.getElementById("desktop-nav-expanded");
          return Boolean(r && r.contains(document.activeElement));
        });
        expect(inCollapsedRail).toBe(false);
      }

      const afterTab = await page.evaluate(() => {
        const trigger = document.getElementById("navbar-menu-capsule-button");
        const shellBox = trigger?.parentElement?.getBoundingClientRect();
        const labelBox = trigger?.querySelector("span")?.getBoundingClientRect();
        return {
          scrollLeft: trigger?.parentElement?.scrollLeft ?? -1,
          labelInside: Boolean(
            shellBox && labelBox && labelBox.left >= shellBox.left && labelBox.right <= shellBox.right
          ),
        };
      });
      expect(afterTab.scrollLeft).toBe(0);
      expect(afterTab.labelInside).toBe(true);
      await ctx.close();
    }
  });

  test("M09-C regressions: D-01 process cards, D-02 opaque theme toggle contrast, and D-03 automation/CRM contrast", async ({ browser }) => {
    for (const theme of ["dark", "light"] as const) {
      const { ctx, page } = await open(browser, "/", { theme, width: 1440, height: 900 });

      // D-01: .ycnr-numbergrid > li receives padding, surface background, and horizontal divider
      const n2 = await page.evaluate(() => {
        const items = Array.from(document.querySelectorAll(".ycnr-numbergrid > li"));
        if (items.length < 2) return null;
        const cs0 = getComputedStyle(items[0]);
        const cs1 = getComputedStyle(items[1]);
        return {
          count: items.length,
          padTop: parseFloat(cs0.paddingTop),
          padLeft: parseFloat(cs0.paddingLeft),
          bg: cs0.backgroundColor,
          secondBorderLeft: parseFloat(cs1.borderLeftWidth),
        };
      });
      expect(n2).not.toBeNull();
      expect(n2!.count).toBe(3);
      expect(n2!.padTop).toBeGreaterThanOrEqual(20);
      expect(n2!.padLeft).toBeGreaterThanOrEqual(20);
      expect(n2!.bg).not.toBe("rgba(0, 0, 0, 0)");
      expect(n2!.secondBorderLeft).toBeGreaterThanOrEqual(1);

      // D-02: #navbar-theme-toggle uses opaque control background and >= 3:1 icon contrast over white surfaces
      const toggleContrast = await page.evaluate(() => {
        const btn = document.getElementById("navbar-theme-toggle");
        if (!btn) return null;
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const c = canvas.getContext("2d", { willReadFrequently: true })!;
        const toRgba = (css: string) => {
          c.fillStyle = "#000000";
          c.fillRect(0, 0, 1, 1);
          c.fillStyle = css;
          c.fillRect(0, 0, 1, 1);
          const ob = c.getImageData(0, 0, 1, 1).data;
          c.fillStyle = "#ffffff";
          c.fillRect(0, 0, 1, 1);
          c.fillStyle = css;
          c.fillRect(0, 0, 1, 1);
          const ow = c.getImageData(0, 0, 1, 1).data;
          const a = Math.max(0, Math.min(1, (1 - (ow[0] - ob[0]) / 255 + 1 - (ow[1] - ob[1]) / 255 + 1 - (ow[2] - ob[2]) / 255) / 3));
          return a <= 0.005 ? [0, 0, 0, 0] : [Math.round(ob[0] / a), Math.round(ob[1] / a), Math.round(ob[2] / a), a];
        };
        const lum = ([r, g, b]: number[]) => {
          const f = (x: number) => {
            const s = x / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const cs = getComputedStyle(btn);
        const bg = toRgba(cs.backgroundColor);
        const fg = toRgba(cs.color);
        const l1 = lum(fg);
        const l2 = lum(bg);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        return { alpha: Number(bg[3].toFixed(2)), ratio: Number(ratio.toFixed(2)) };
      });
      expect(toggleContrast).not.toBeNull();
      expect(toggleContrast!.alpha).toBeGreaterThanOrEqual(0.99);
      expect(toggleContrast!.ratio).toBeGreaterThanOrEqual(3.0);

      // D-03: Automation & CRM muted labels clear 4.5:1 contrast
      const minRatioFor = async (selector: string) =>
        page.evaluate((sel) => {
          const canvas = document.createElement("canvas");
          canvas.width = 1;
          canvas.height = 1;
          const c = canvas.getContext("2d", { willReadFrequently: true })!;
          const toRgba = (css: string) => {
            c.fillStyle = "#000000";
            c.fillRect(0, 0, 1, 1);
            c.fillStyle = css;
            c.fillRect(0, 0, 1, 1);
            const ob = c.getImageData(0, 0, 1, 1).data;
            c.fillStyle = "#ffffff";
            c.fillRect(0, 0, 1, 1);
            c.fillStyle = css;
            c.fillRect(0, 0, 1, 1);
            const ow = c.getImageData(0, 0, 1, 1).data;
            const a = Math.max(0, Math.min(1, (1 - (ow[0] - ob[0]) / 255 + 1 - (ow[1] - ob[1]) / 255 + 1 - (ow[2] - ob[2]) / 255) / 3));
            return a <= 0.005 ? [0, 0, 0, 0] : [ob[0] / a, ob[1] / a, ob[2] / a, a];
          };
          const blend = (fg: number[], bg: number[]) => [
            fg[0] * fg[3] + bg[0] * (1 - fg[3]),
            fg[1] * fg[3] + bg[1] * (1 - fg[3]),
            fg[2] * fg[3] + bg[2] * (1 - fg[3]),
            1,
          ];
          const lum = ([r, g, b]: number[]) => {
            const f = (x: number) => {
              const s = x / 255;
              return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
            };
            return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
          };
          const els = Array.from(document.querySelectorAll(sel));
          if (!els.length) return 0;
          let min = Infinity;
          for (const el of els) {
            const chain: Element[] = [];
            let cur: Element | null = el;
            while (cur) {
              chain.unshift(cur);
              cur = cur.parentElement;
            }
            let bg = document.documentElement.classList.contains("dark") ? [10, 14, 23, 1] : [255, 255, 255, 1];
            for (const n of chain) {
              const r = toRgba(getComputedStyle(n).backgroundColor);
              if (r[3] > 0.01) bg = blend(r, bg);
            }
            const fg = blend(toRgba(getComputedStyle(el).color), bg);
            const l1 = lum(fg);
            const l2 = lum(bg);
            min = Math.min(min, (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
          }
          return Number(min.toFixed(2));
        }, selector);

      await page.locator("#tab-automation").click();
      expect(await minRatioFor("#panel-automation [class*='autoNode'] small")).toBeGreaterThanOrEqual(4.5);
      expect(await minRatioFor("#panel-automation [class*='lockempty']")).toBeGreaterThanOrEqual(4.5);

      await page.locator("#tab-crm").click();
      expect(await minRatioFor("#panel-crm [class*='crmTop'] small")).toBeGreaterThanOrEqual(4.5);
      expect(await minRatioFor("#panel-crm [class*='crmDetail'] dt")).toBeGreaterThanOrEqual(4.5);

      await ctx.close();
    }
  });

  test("M10-A #what-we-build six service cards: exact copy, /contact links, equal widths, and 3/2/1 responsive grid", async ({ browser }) => {
    const expectedCards = [
      {
        num: "01 / BUSINESS WEBSITES",
        headline: "Make a strong first impression.",
        body: "A clear, fast website: what you offer, where you are, how to reach you.",
      },
      {
        num: "02 / WEB APPLICATIONS",
        headline: "Bring the work together.",
        body: "Orders, bookings and requests on one screen, with a name against each.",
      },
      {
        num: "03 / AUTOMATION",
        headline: "Less copying. More doing.",
        body: "When a form comes in, the sheet updates and the right person is told.",
      },
      {
        num: "04 / CRM & ADMIN",
        headline: "Know where each customer stands.",
        body: "Every enquiry in one list, with its status and who is handling it.",
      },
      {
        num: "05 / ONLINE STORES",
        headline: "Let customers order on their own.",
        body: "Customers browse products, fill a cart and place an order.",
      },
      {
        num: "06 / LEARNING PLATFORMS",
        headline: "See who has finished what.",
        body: "Students follow lessons at their own pace and see their progress.",
      },
    ];

    for (const [width, expectedCols] of [
      [1440, 3],
      [768, 2],
      [375, 1],
    ] as const) {
      const { ctx, page } = await open(browser, "/", { width, height: 900 });
      const section = page.locator("#what-we-build");
      const links = section.locator("a.ycnr-offer");
      await expect(links).toHaveCount(6);

      const layout = await page.evaluate(() => {
        const sec = document.getElementById("what-we-build");
        if (!sec) return null;
        const offers = Array.from(sec.querySelectorAll<HTMLAnchorElement>("a.ycnr-offer"));
        const rects = offers.map((el) => {
          const r = el.getBoundingClientRect();
          const num = el.querySelector(".ycnr-offer-num")?.getBoundingClientRect();
          const icon = el.querySelector(".ycnr-offer-icon")?.getBoundingClientRect();
          const overlap = Boolean(
            num && icon && num.right > icon.left && num.bottom > icon.top && num.left < icon.right && num.top < icon.bottom
          );
          return {
            href: el.getAttribute("href"),
            numText: el.querySelector(".ycnr-offer-num")?.textContent?.trim() ?? "",
            h3Text: el.querySelector("h3")?.textContent?.trim() ?? "",
            pText: el.querySelector("p")?.textContent?.trim() ?? "",
            width: Math.round(r.width),
            top: Math.round(r.top),
            overlap,
          };
        });
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth,
          rects,
        };
      });

      expect(layout).not.toBeNull();
      expect(layout!.overflow).toBe(false);
      expect(layout!.rects).toHaveLength(6);

      const widths = layout!.rects.map((r) => r.width);
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(2);

      // Verify row count matches 3 / 2 / 1 columns
      const uniqueRows = new Set(layout!.rects.map((r) => Math.round(r.top / 10)));
      expect(uniqueRows.size).toBe(6 / expectedCols);

      layout!.rects.forEach((card, idx) => {
        expect(card.href).toBe("/contact");
        expect(card.numText).toBe(expectedCards[idx].num);
        expect(card.h3Text).toBe(expectedCards[idx].headline);
        expect(card.pText).toBe(expectedCards[idx].body);
        expect(card.overlap).toBe(false);
      });

      await ctx.close();
    }
  });
});

test.describe("Work portfolio and case studies", () => {
  test("/work displays all four case studies and invitation card with truthful badges", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/work");
    await expect(page.locator("h1")).toHaveText("We show our work honestly.");

    // Check all 4 study links
    await expect(page.locator('a[href="/work/ycn-labs-website"]')).toBeVisible();
    await expect(page.locator('a[href="/work/service-business-website"]')).toBeVisible();
    await expect(page.locator('a[href="/work/request-workspace"]')).toBeVisible();
    await expect(page.locator('a[href="/work/quotation-builder"]')).toBeVisible();

    // Check truthful classification badges
    await expect(page.getByText("Internal build · In development")).toBeVisible();
    await expect(page.getByText("Studio concept")).toHaveCount(3);
    await expect(page.getByText("Have a project like this?")).toBeVisible();
    await ctx.close();
  });

  test("/work/request-workspace: interactive requests table with terminal Replied state", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/work/request-workspace");
    await expect(page.locator("h1")).toContainText("Every request needs an owner");

    const firstActionBtn = page.locator("table button").first();
    await expect(firstActionBtn).toContainText("Next");

    // Advance to Assigned
    await firstActionBtn.click();
    await expect(firstActionBtn).toContainText("Next");

    // Advance to Replied (terminal)
    await firstActionBtn.click();
    await expect(firstActionBtn).toContainText("Done");
    await expect(firstActionBtn).toBeDisabled();

    // Reset button restores table
    await page.locator("button", { hasText: "Reset example" }).click();
    await expect(firstActionBtn).toContainText("Next");
    await expect(firstActionBtn).toBeEnabled();
    await ctx.close();
  });

  test("/work/quotation-builder: dynamic recalculation in INR", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/work/quotation-builder");
    await expect(page.locator("h1")).toContainText("Less copying. A clearer quote.");

    const qtyInput = page.locator('input[type="number"]').first();
    const rateInput = page.locator('input[type="number"]').nth(1);

    await qtyInput.fill("5");
    await rateInput.fill("2000");

    // Total should display ₹10,000
    await expect(page.locator("strong[aria-live='polite']")).toContainText("10,000");
    await ctx.close();
  });
});

test.describe("inner pages integrity & accessibility", () => {
  test("single main landmark and canonical CTA on all inner pages", async ({ browser }) => {
    const innerPages = ["/what-we-solve", "/how-we-work", "/about", "/engineering", "/contact"];
    for (const route of innerPages) {
      const { ctx, page } = await open(browser, route);
      await expect(page.locator("main")).toHaveCount(1);
      await expect(page.locator("#main-content")).toBeVisible();
      if (route !== "/contact") {
        await expect(page.locator('a[href="/start"]:has-text("Start a Project")').first()).toBeVisible();
      }
      await ctx.close();
    }
  });

  test("SituationExplorer: eight situations, metadata, accessible names, keyboard and selection toggle", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/what-we-solve");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      "Pick the business problem that sounds familiar. We build websites, web apps, automation, admin systems, online stores and learning platforms."
    );

    const region = page.getByRole("region", { name: "Eight common business situations" });
    await expect(region).toBeVisible();
    await expect(region.locator("article")).toHaveCount(8);
    await expect(region).toContainText("We check what a first-time visitor sees and how many steps an enquiry takes.");
    await expect(region).not.toContainText("We check what a first-time visitor sees and how many steps an enquiry takes. A rebuild is the last option, not the first.");
    await expect(region).toContainText("07 / ONLINE STORE");
    await expect(region).toContainText("Customers order on WhatsApp, and we copy every order by hand.");
    await expect(region).toContainText("08 / LEARNING PLATFORM");
    await expect(region).toContainText("We share lessons on WhatsApp and lose track of who has finished what.");

    const firstToggle = region.getByRole("button", { name: /Select situation 01:/ });
    const seventhToggle = region.getByRole("button", { name: /Select situation 07:/ });
    await expect(firstToggle).toBeVisible();
    await expect(firstToggle).toHaveAttribute("aria-pressed", "false");
    await expect(firstToggle).toContainText("Select");

    // Keyboard activation with Enter selects card 01 and updates accessible name
    await firstToggle.focus();
    await page.keyboard.press("Enter");
    const firstSelected = region.getByRole("button", { name: /Selected situation 01:/ });
    await expect(firstSelected).toHaveAttribute("aria-pressed", "true");
    await expect(firstSelected).toContainText("Selected");

    // Selecting card 07 switches active selection off card 01
    await seventhToggle.focus();
    await page.keyboard.press("Space");
    const seventhSelected = region.getByRole("button", { name: /Selected situation 07:/ });
    await expect(seventhSelected).toHaveAttribute("aria-pressed", "true");
    await expect(region.getByRole("button", { name: /Select situation 01:/ })).toHaveAttribute("aria-pressed", "false");

    // Toggle card 07 off with Space
    await page.keyboard.press("Space");
    await expect(seventhToggle).toHaveAttribute("aria-pressed", "false");
    await expect(seventhToggle).toContainText("Select");

    // M10-B discovery link sits inside Situation 05 only, outside any button, >=44px tall, independent navigation
    const guideLinks = region.locator('a[href="/blog/before-you-rebuild-your-business-website"]');
    await expect(guideLinks).toHaveCount(1);
    await expect(guideLinks).toHaveText("Read: Before you rebuild your website");
    const linkMetrics = await guideLinks.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return {
        height: rect.height,
        insideButton: Boolean(el.closest("button")),
        cardNum: el.closest("article")?.textContent?.slice(0, 2) ?? "",
      };
    });
    expect(linkMetrics.insideButton).toBe(false);
    expect(linkMetrics.height).toBeGreaterThanOrEqual(44);
    expect(linkMetrics.cardNum).toBe("05");

    // Keyboard Enter navigation works without toggling selection
    await guideLinks.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/blog\/before-you-rebuild-your-business-website$/);
    await ctx.close();
  });

  test("M10-B discovery link works across phone (375px) & desktop (1440px) in dark and light themes without card selection", async ({ browser }) => {
    for (const theme of ["dark", "light"] as const) {
      for (const width of [375, 1440]) {
        const { ctx, page } = await open(browser, "/what-we-solve", { theme, width, height: 900 });
        const region = page.getByRole("region", { name: "Eight common business situations" });
        const card05Btn = region.getByRole("button", { name: /Select situation 05:/ });
        const guideLink = region.getByRole("link", { name: "Read: Before you rebuild your website" });
        await expect(card05Btn).toHaveAttribute("aria-pressed", "false");
        await expect(guideLink).toBeVisible();
        await Promise.all([
          page.waitForURL(/\/blog\/before-you-rebuild-your-business-website$/),
          guideLink.click(),
        ]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await ctx.close();
      }
    }
  });

  test("EngineeringSimulator: interactive failure mode simulations and example notice", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/engineering");
    await expect(page.getByText("Example only. This shows how the form is designed to behave.")).toBeVisible();

    // Default normal state
    await expect(page.locator('div[role="status"]')).toContainText("Receipt displayed to visitor.");

    // Switch to Email provider outage
    await page.locator('button:has-text("Email provider fails")').click();
    await expect(page.locator('div[role="status"]')).toContainText("The enquiry stays saved. The email can be re-sent.");

    // Switch to Database down
    await page.locator('button:has-text("Database down")').click();
    await expect(page.locator('div[role="status"]')).toContainText("No enquiry is saved, and the visitor is told so. No false thank-you.");
    await ctx.close();
  });

  test("M09-C inner regressions: /how-we-work heading hierarchy (D-04) and 44px situation buttons (D-05)", async ({ browser }) => {
    for (const width of [375, 1440]) {
      const hww = await open(browser, "/how-we-work", { width, height: 900 });
      const levels = await hww.page.evaluate(() =>
        Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6")).map((el) =>
          Number(el.tagName.slice(1))
        )
      );
      expect(levels[0]).toBe(1);
      for (let i = 1; i < levels.length; i++) {
        expect(levels[i], `heading level jump ${levels[i - 1]} -> ${levels[i]}`).toBeLessThanOrEqual(levels[i - 1] + 1);
      }
      await hww.ctx.close();

      const wws = await open(browser, "/what-we-solve", { width, height: 900 });
      const btnMetrics = await wws.page.evaluate(() => {
        const reg = document.querySelector('[role="region"][aria-label="Eight common business situations"]');
        if (!reg) return [];
        return Array.from(reg.querySelectorAll("button")).map((el) => {
          const btn = el.getBoundingClientRect();
          const num = el.parentElement?.querySelector("span")?.getBoundingClientRect();
          const overlap = Boolean(
            num && num.right > btn.left && num.bottom > btn.top && num.left < btn.right && num.top < btn.bottom
          );
          return { height: btn.height, ariaLabel: el.getAttribute("aria-label") ?? "", overlap };
        });
      });
      expect(btnMetrics).toHaveLength(8);
      for (const m of btnMetrics) {
        expect(m.height).toBeGreaterThanOrEqual(44);
        expect(m.ariaLabel.startsWith("Select situation ")).toBe(true);
        expect(m.overlap).toBe(false);
      }
      expect(await wws.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await wws.ctx.close();
    }
  });
});

test.describe("contact page (API mocked)", () => {
  test("direct channels point to the approved number and address", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/contact");
    await expect(page.locator('a[href="tel:+918500098868"]')).toBeVisible();
    await expect(page.locator(`a[href="${WA}"]`).first()).toBeVisible();
    await expect(page.locator('a[href="mailto:hello@ycnlabs.com"]')).toBeVisible();
    await expect(page.getByText("Your information is never sold or used for marketing lists.")).toHaveCount(0);
    await expect(page.getByText("We respect your privacy. No data is shared or sold.")).toHaveCount(0);
    await ctx.close();
  });

  test("@preview in staging mode, /blog and approved first guide remain reviewable with noindex while drafts return 404", async ({ browser }) => {
    const blog = await open(browser, "/blog");
    expect(blog.status).toBe(200);
    await expect(blog.page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await blog.ctx.close();

    const guide = await open(browser, "/blog/before-you-rebuild-your-business-website");
    expect(guide.status).toBe(200);
    await expect(guide.page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await guide.ctx.close();

    for (const draftSlug of [
      "from-whatsapp-enquiries-to-a-clear-workflow",
      "does-your-business-need-a-website-or-web-app",
      "questions-before-hiring-a-website-developer",
    ]) {
      const draft = await open(browser, `/blog/${draftSlug}`);
      expect(draft.status, draftSlug).toBe(404);
      await draft.ctx.close();
    }
  });

  test("@preview in non-production preview mode, displays preview notice and disables submit button", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/contact");
    await expect(page.getByText("Preview only. Enquiries are switched off here, so nothing will be sent.")).toBeVisible();
    const submitBtn = page.locator('form button[type="submit"]');
    await expect(submitBtn).toBeDisabled();
    await expect(submitBtn).toHaveText(/Send my enquiry/);
    await ctx.close();
  });

  test("@preview synthetic direct POST to /api/contact receives HTTP 503 refusal in preview mode", async ({ request }) => {
    const res = await request.post("/api/contact", {
      data: {
        name: "Preview Visitor",
        email: "visitor@example.com",
        message: "This enquiry should be refused by the preview boundary.",
      },
    });
    expect(res.status()).toBe(503);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(json.error.message).toBe("Preview only. Enquiries are switched off here, so nothing will be sent.");
    expect(json).not.toHaveProperty("data");
    expect(json).not.toHaveProperty("leadId");
  });

  test("@preview no-JavaScript safety: disabled button and Enter press cause no submission or navigation", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/contact", { js: false });
    await expect(page.getByText("Preview only. Enquiries are switched off here, so nothing will be sent.")).toBeVisible();

    const requests: { method: string; url: string }[] = [];
    page.on("request", (req) => {
      requests.push({ method: req.method(), url: req.url() });
    });

    const submitBtn = page.getByTestId("form-preload-button");
    await expect(submitBtn).toHaveAttribute("aria-disabled", "true");
    await expect(submitBtn).toHaveAttribute("type", "button");

    // Verify form method is post
    const form = page.locator("form");
    await expect(form).toHaveAttribute("method", "post");

    // Attempt interaction with disabled button (force click)
    await submitBtn.click({ force: true }).catch(() => {});

    // Attempting to press Enter in text field does not leak data into query string or submit
    const nameInput = page.locator("#name");
    await nameInput.fill("Sensitive Visitor");
    await nameInput.press("Enter");

    // Assert zero contact or submission requests were dispatched
    const contactRequests = requests.filter(
      (r) => r.url.includes("/api/contact") || (r.method === "POST" && r.url.includes("/contact"))
    );
    expect(contactRequests).toHaveLength(0);

    // Assert URL remains /contact without navigation away or query parameter data leakage
    expect(page.url()).not.toContain("?");
    expect(page.url()).not.toContain("Sensitive");
    expect(page.url()).toMatch(/\/contact$/);
    await ctx.close();
  });

  test("@preview emits enforced framing CSP and Report-Only candidate without functional or CSP asset blocks", async ({ browser, browserName }, testInfo) => {
    const { ctx, page, perRouteTelemetry, diagnostics } = await auditCspRoutes(
      browser,
      browserName,
      ["/", "/contact"],
      true
    );
    await expect(page.locator('form button[type="submit"]')).toBeDisabled();
    await testInfo.attach("staging-csp-per-route-telemetry", {
      body: JSON.stringify({ perRouteTelemetry, diagnostics }, null, 2),
      contentType: "application/json",
    });
    await ctx.close();
  });

  test("in production with FORM_NOTICE_V2, /contact renders active form and preserves direct channels", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/contact");
    await expect(page.locator("form")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Send my enquiry" })).toBeVisible();
    await expect(page.getByTestId("contact-form-notice").locator('a[href="/privacy"]')).toBeVisible();
    await expect(page.locator('a[href="tel:+918500098868"]')).toBeVisible();
    await expect(page.locator(`a[href="${WA}"]`).first()).toBeVisible();
    await expect(page.locator('a[href="mailto:hello@ycnlabs.com"]')).toBeVisible();
    await ctx.close();
  });

  test("in production without configured Upstash/DB/IP, direct POST to /api/contact refuses fail-closed with HTTP 503", async ({ request }) => {
    const res = await request.post("/api/contact", {
      data: {
        kind: "contact",
        topic: "business_software",
        message: "Centralize incoming requests in one workflow.",
        name: "Production Visitor",
        email: "visitor@example.invalid",
        privacyNoticeVersion: "ycn-enquiry-notice-v2",
        idempotencyKey: "11111111-1111-4111-8111-111111111111",
      },
    });
    expect(res.status()).toBe(503);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(json.error.message).toBe(
      "We couldn't confirm your request. Please press “Send my enquiry” again (it won't create a duplicate), or contact us by email or WhatsApp."
    );
    expect(json).not.toHaveProperty("leadId");
  });

  test("in production, submitting /contact when /api/contact returns 503 shows the unavailable message and never a retry loop", async ({ browser }) => {
    const { ctx, page } = await open(browser, "/contact");
    await page.locator('label[for="topic-business_software"]').click();
    await page.locator("#message").fill("Centralize incoming requests in one workflow.");
    await page.locator("#name").fill("Production Visitor");
    await page.locator("#email").fill("visitor@example.invalid");

    const responsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/contact") && res.request().method() === "POST"
    );
    await page.getByRole("button", { name: "Send my enquiry" }).click();
    const apiRes = await responsePromise;
    expect(apiRes.status()).toBe(503);

    const alert = page.locator("form [role='alert']");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(
      "Our enquiry form isn't available right now. Please contact us directly by email at hello@ycnlabs.com or on WhatsApp, and we'll reply as soon as we can."
    );
    await expect(alert).not.toContainText("press “Send my enquiry” again");
    await ctx.close();
  });

  test("in production, submitting /start when /api/contact returns 503 shows Form not available + Copy my answers", async ({
    browser,
  }) => {
    const { ctx, page } = await open(browser, "/start");
    await page.locator('label[for="businessType-shop_retail"]').click();
    await page.getByTestId("brief-next-button").click();
    await page.locator('label[for="service-new_website"]').click();
    await page.getByTestId("brief-next-button").click();
    await page.locator('label[for="pages-two_to_five"]').click();
    await page.locator('label[for="contentReadiness-partly_ready"]').click();
    await page.getByTestId("brief-next-button").click();
    await page.locator('label[for="budgetRange-15k_30k"]').click();
    await page.locator('label[for="timeline-within_month"]').click();
    await page.getByTestId("brief-next-button").click();
    await page.locator("#brief-name").fill("Production Brief Visitor");
    await page.locator("#brief-email").fill("visitor@example.invalid");

    const responsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/contact") && res.request().method() === "POST"
    );
    await page.getByRole("button", { name: "Send my enquiry" }).click();
    const apiRes = await responsePromise;
    expect(apiRes.status()).toBe(503);

    await expect(page.getByTestId("brief-submit-error")).toContainText("Form not available");
    await expect(page.getByTestId("brief-copy-answers")).toBeVisible();
    await ctx.close();
  });
});

test.describe("M08 preview and unpublished editorial route isolation", () => {
  test("/m08-preview returns HTTP 404 in production environment", async ({ browser }) => {
    const { ctx, page, status } = await open(browser, "/m08-preview");
    expect(status).toBe(404);
    await expect(page.locator("h1")).toContainText("This path does not go anywhere.");
    await expect(page.getByText("404 Not Found")).toBeVisible();
    await ctx.close();
  });

  test("M10-B approved /blog index and first guide metadata, JSON-LD, byline, lists, and draft isolation", async ({ browser }) => {
    // 1. /blog index lists only the single approved guide and is indexable in explicit production
    const index = await open(browser, "/blog");
    expect(index.status).toBe(200);
    await expect(index.page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow");
    await expect(index.page.locator("main article, main a[href^='/blog/']")).toHaveCount(1);
    await expect(index.page.getByText("Before you rebuild your website, check these six things")).toBeVisible();
    await expect(index.page.getByText("When customer requests live in WhatsApp")).toHaveCount(0);
    await expect(index.page.getByText("Do you need a website, a web app, or both?")).toHaveCount(0);
    await expect(index.page.getByText("Seven questions to ask before hiring someone")).toHaveCount(0);
    await expect(index.page.locator("main").getByText("Prefer to watch an explanation?")).toHaveCount(0);
    await expect(index.page.locator("main").getByText(/verified YouTube or Instagram/i)).toHaveCount(0);
    await expect(index.page.locator("main").getByText("Visit the learning gallery")).toHaveCount(0);
    await expect(index.page.locator('main a[href="/gallery"]')).toHaveCount(0);
    const sitemapRes = await index.page.request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).not.toContain("/gallery");
    await index.ctx.close();

    const gallery = await open(browser, "/gallery");
    expect(gallery.status).toBe(200);
    await expect(gallery.page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
    await expect(gallery.page.locator("h1")).toHaveText("Learning gallery");
    await expect(gallery.page.locator("main")).toContainText(
      "Short videos that explain websites and business software in plain language. We're preparing the first lessons and walkthroughs. They will appear here when they're ready. Until then, start with our guide:"
    );
    await expect(
      gallery.page.locator('main a[href="/blog/before-you-rebuild-your-business-website"]')
    ).toHaveText("Before you rebuild your website →");
    await expect(gallery.page.locator("main")).not.toContainText(/verified/i);
    await gallery.ctx.close();

    // 2. Approved first guide article page
    const guide = await open(browser, "/blog/before-you-rebuild-your-business-website");
    expect(guide.status).toBe(200);
    await expect(guide.page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow");
    await expect(guide.page.locator("h1")).toHaveCount(1);
    await expect(guide.page.locator("h1")).toHaveText("Before you rebuild your website, check these six things");
    await expect(guide.page).toHaveTitle("Before you rebuild your website: 6 things to check | YCN Labs");
    await expect(guide.page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      "A new website is not always the fix. Check what visitors see, how they enquire and what actually needs changing before you pay for a rebuild."
    );
    await expect(guide.page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://ycnlabs.com/blog/before-you-rebuild-your-business-website"
    );
    await expect(guide.page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
    await expect(guide.page.locator('meta[property="og:title"]')).toHaveAttribute(
      "content",
      "Before you rebuild your website: 6 things to check"
    );
    await expect(guide.page.locator('meta[name="twitter:title"]')).toHaveAttribute(
      "content",
      "Before you rebuild your website: 6 things to check"
    );
    await expect(guide.page.getByText("Yaseen · YCN Labs")).toBeVisible();
    await expect(guide.page.getByText("Clear advice, no sales guarantee")).toHaveCount(0);
    await expect(guide.page.getByText("Unpublished editorial draft")).toHaveCount(0);
    await expect(guide.page.locator("time")).toHaveCount(0);

    // 6 decimal ordered checklist items and later unordered list
    await expect(guide.page.locator("article ol li")).toHaveCount(6);
    await expect(guide.page.locator("article ul li")).toHaveCount(5);

    // Exactly one Article JSON-LD object with truthful fields and no invented dates
    const ldScripts = await guide.page.locator('script[type="application/ld+json"]').allTextContents();
    const parsedLd = ldScripts.map((raw) => JSON.parse(raw));
    const articleSchemas = parsedLd.filter((obj) => obj["@type"] === "Article");
    expect(articleSchemas).toHaveLength(1);
    expect(articleSchemas[0]).toMatchObject({
      "@context": "https://schema.org",
      "@type": "Article",
      headline: "Before you rebuild your website, check these six things",
      url: "https://ycnlabs.com/blog/before-you-rebuild-your-business-website",
      mainEntityOfPage: "https://ycnlabs.com/blog/before-you-rebuild-your-business-website",
      author: { "@type": "Person", name: "Yaseen" },
      publisher: { "@type": "Organization", name: "YCN Labs", url: "https://ycnlabs.com" },
    });
    expect(articleSchemas[0]).not.toHaveProperty("datePublished");
    expect(articleSchemas[0]).not.toHaveProperty("dateModified");

    await expect(guide.page.locator('main a[href="/contact"]')).toBeVisible();
    await expect(guide.page.getByRole("link", { name: "← More practical guides" })).toBeVisible();
    await guide.ctx.close();

    // 3. Remaining three draft slugs still return HTTP 404 in production
    for (const draftSlug of [
      "from-whatsapp-enquiries-to-a-clear-workflow",
      "does-your-business-need-a-website-or-web-app",
      "questions-before-hiring-a-website-developer",
    ]) {
      const { ctx, status } = await open(browser, `/blog/${draftSlug}`);
      expect(status, draftSlug).toBe(404);
      await ctx.close();
    }
  });
});

test.describe("M13-CSP-HEADERS-02A Report-Only headers and CSP-R01 theme persistence", () => {
  test("omits Report-Only and keeps enforced frame-ancestors 'none' across key production routes with zero asset violations", async ({ browser, browserName }, testInfo) => {
    const { ctx, perRouteTelemetry, diagnostics } = await auditCspRoutes(
      browser,
      browserName,
      [
        "/",
        "/work/request-workspace",
        "/engineering",
        "/blog/before-you-rebuild-your-business-website",
        "/contact",
      ],
      false
    );
    await testInfo.attach("production-csp-per-route-telemetry", {
      body: JSON.stringify({ perRouteTelemetry, diagnostics }, null, 2),
      contentType: "application/json",
    });
    await ctx.close();
  });

  test("CSP-R01: theme switches dark -> light -> dark with computed color change and persistence across reload and navigation", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

    const lightBtn = page.getByRole("button", { name: "Switch to light theme" });
    await expect(lightBtn).toBeVisible();
    await lightBtn.click();

    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    await expect(page.locator("html")).toHaveClass(/\blight\b/);
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
      .not.toBe(darkBg);
    const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(lightBg).not.toBe(darkBg);

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveClass(/\blight\b/);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(lightBg);

    await page.goto("/work", { waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveClass(/\blight\b/);
    await expect(page.getByRole("button", { name: "Switch to dark theme" })).toBeVisible();

    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor))
      .toBe(darkBg);

    expect(errors).toEqual([]);
    await ctx.close();
  });
});
