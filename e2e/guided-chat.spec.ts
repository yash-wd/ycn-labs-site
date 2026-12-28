import { test, expect, type Page } from "@playwright/test";
import { chatCopy as c, chatControls } from "../lib/chat/copy";

const token = "a".repeat(64);
const snapshot = (page: Page) => page.evaluate(() => ({
  local: { ...localStorage }, session: { ...sessionStorage }, cookie: document.cookie,
}));
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const input = (page: Page) => page.locator(".chat-writer input");
async function answer(page: Page, text: string) {
  await input(page).fill(text);
  await input(page).press("Enter");
}
async function open(page: Page, width: number, theme: string, motion = false, traffic?: string[]) {
  await page.setViewportSize({ width, height: width === 360 ? 740 : 852 });
  await page.addInitScript(t => localStorage.setItem("theme", t), theme);
  await page.emulateMedia({ reducedMotion: motion ? "no-preference" : "reduce" });
  await page.goto("/");
  const launch = page.locator("[data-chat-launch]");
  await expect(launch).toBeAttached({ timeout: 12000 });
  // Some phone hero illustrations are links. Move past the protected area.
  for (let y = 0; y < 2000; y += 100) {
    await page.evaluate(top => scrollTo({ top, behavior: "instant" }), y);
    await page.waitForTimeout(80);
    if (await launch.isVisible()) break;
  }
  await expect(launch).toBeVisible();
  await page.waitForLoadState("networkidle");
  if (traffic) page.on("request", req => traffic.push(new URL(req.url()).pathname));
  await launch.focus();
  await launch.press("Enter");
  await expect(button(page, c.start)).toBeFocused();
  await expect(page.locator("#chat-subtitle")).toHaveText(c.header);
  await expect(page.locator(".chat-welcome a")).toHaveAttribute("target", "_blank");
  await button(page, c.start).click();
}
async function mockChat(page: Page, outcomes: number[] = []) {
  const posts: string[] = [];
  await page.route("**/api/chat/**", async route => {
    const req = route.request();
    const create = req.url().endsWith("/create");
    expect(req.method()).toBe("POST");
    expect(req.headers()["x-chat-update"]).toBe(create ? undefined : token);
    expect(req.headers()["cookie"]).toBeUndefined();
    const body = req.postDataJSON();
    posts.push(req.postData()!);
    const code = outcomes.shift();
    if (code === 0) return route.abort();
    if (code) return route.fulfill({ status: code, json: { accepted: code === 200 } });
    if (create) {
      expect(body.mobile).toBe("9876543210");
      expect(body.contactAgreement).toBe(true);
      return route.fulfill({ status: 201, json: { accepted: true, updateToken: token, revision: 0, next: "business" } });
    }
    const next = body.step === "business" ? "method" : body.step === "more" ? "complete" :
      body.method === "email" ? "email" : "more";
    await route.fulfill({ json: { accepted: true, revision: body.expectedRevision + 1, next } });
  });
  return posts;
}
async function throughName(page: Page) {
  await button(page, c.choices[0]).click();
  await answer(page, "Demo");
  await expect(page.locator("#chat-agreement")).toContainText(c.consent);
  await expect(page.locator("#chat-agreement")).toContainText(c.saving);
}

const enabled = process.env.NEXT_PUBLIC_SITE_ENV === "test" && process.env.CHAT_ENABLED === "1";
// Normal production suites discover this file too. An explicit chat run must
// fail at collection if its test environment is missing.
if (!enabled && (process.env.GITHUB_JOB === "guided-chat-chromium" ||
    process.argv.some(arg => arg.endsWith("guided-chat.spec.ts")))) {
  throw new Error("Guided chat requires NEXT_PUBLIC_SITE_ENV=test and CHAT_ENABLED=1");
}
if (enabled) {
  for (const width of [360, 393, 1440]) for (const theme of ["light", "dark"]) {
    test("guided chat " + width + " " + theme, async ({ page, context }) => {
      const posts = await mockChat(page);
      const errors: string[] = [];
      page.on("pageerror", e => errors.push(e.name));
      const mobile = width !== 1440;
      const method = width === 360 ? "phone" : width === 393 ? "whatsapp" : "email";
      const requests: string[] = [];
      await open(page, width, theme, false, requests);
      const before = await snapshot(page);
      const cookies = await context.cookies();
      await expect(page.locator(".chat-wait")).toHaveCount(0);
      await expect(page.locator(".chat-panel [aria-live]")).toHaveCount(1);
      await expect(input(page)).toHaveAccessibleName(c.need);
      await expect(input(page)).toHaveAttribute("maxlength", "1000");
      await input(page).press("Enter");
      await expect(page.locator(".chat-error")).toHaveText(c.errors.empty);
      await throughName(page);
      await expect(input(page)).toHaveAccessibleName(c.mobile);
      expect(await input(page).getAttribute("maxlength")).toBeNull();
      await answer(page, "98765432101");
      await expect(page.locator(".chat-error")).toHaveText(c.errors.mobile);
      await answer(page, "123");
      await expect(page.locator(".chat-error")).toHaveText(c.errors.mobile);
      await page.keyboard.press("Escape");
      await expect(page.locator("#chat-close-title")).toHaveText(c.closeBefore);
      await expect(button(page, chatControls.stay)).toBeFocused();
      await button(page, chatControls.stay).click();
      expect(posts).toEqual([]);
      expect(requests).toEqual([]);
      await answer(page, "+91 98765-43210");
      await expect(page.locator(".chat-words")).toHaveText(c.business);
      await answer(page, "Shop");
      await button(page, c.methods[method === "whatsapp" ? 0 : method === "phone" ? 1 : 2]).click();
      if (!mobile) {
        await expect(page.locator("#chat-agreement")).toHaveText(c.emailConsent);
        await answer(page, "bad");
        await expect(page.locator(".chat-error")).toHaveText(c.errors.email);
        await answer(page, "demo@example.invalid");
      }
      await expect(page.locator(".chat-words")).toHaveText(c.more);
      await page.keyboard.press("Escape");
      await expect(page.locator("#chat-close-title")).toHaveText(c.closeAfter);
      await page.keyboard.press("Escape");
      if (method === "phone") await answer(page, "A note");
      else await button(page, c.skip).click();
      await expect(page.locator(".chat-history")).toContainText(c.thanks[method].replace("<name>", "Demo"));
      expect(posts).toHaveLength(mobile ? 4 : 5);
      await page.locator(".chat-finish").click();
      await expect(page.locator("[data-chat-launch]")).toBeFocused();
      expect(await snapshot(page)).toEqual(before);
      expect(await context.cookies()).toEqual(cookies);
      expect(errors).toEqual([]);
      await expect(page.locator("[data-pulse],.chat-panel")).toHaveCount(0);
    });
  }

  test("lost response, uncertain close, limited retry and confirmed Q3 without token", async ({ page }) => {
    const posts = await mockChat(page, [0, 429, 200]);
    await open(page, 393, "dark");
    await throughName(page);
    await answer(page, "09876543210");
    await expect(page.locator(".chat-error")).toHaveText(c.errors.notSent);
    await page.keyboard.press("Escape");
    await expect(page.locator("#chat-close-title")).toHaveText(chatControls.uncertain);
    await button(page, chatControls.stay).click();
    await button(page, c.send).click();
    await expect(page.locator(".chat-error")).toHaveText(c.errors.limited);
    await button(page, c.send).click();
    await expect(page.locator(".chat-history")).toContainText(c.errors.acceptedWithoutToken.replace("<name>", "Demo"));
    expect(posts).toEqual([posts[0], posts[0], posts[0]]);
  });

  test("refused update closes honestly after a saved number", async ({ page }) => {
    const posts = await mockChat(page);
    await open(page, 360, "light");
    await throughName(page);
    await answer(page, "9876543210");
    await expect(page.locator(".chat-words")).toHaveText(c.business);
    await page.route("**/api/chat/update", route => route.fulfill({ status: 401, json: {} }));
    await answer(page, "Shop");
    await expect(page.locator(".chat-history")).toContainText(c.errors.later);
    expect(posts).toHaveLength(1);
    await expect(page.locator(".chat-finish")).toBeFocused();
  });

  test("V2 loading is decorative and the live region announces only the settled question", async ({ page }) => {
    await open(page, 1440, "dark", true);
    await expect(page.locator(".chat-wait")).toHaveAttribute("aria-hidden", "true");
    await expect(page.locator(".chat-words")).toHaveAttribute("aria-hidden", "true");
    await expect(page.locator(".chat-panel [aria-live]")).toHaveText(c.need);
    await page.keyboard.press("Escape");
    await expect(button(page, chatControls.stay)).toBeFocused();
    await page.keyboard.press("Tab");
    await page.locator(".chat-confirm button").last().press("Enter");
    await expect(page.locator("[data-chat-launch]")).toBeFocused();
    await expect(page.locator("[data-pulse]")).toHaveCount(0);
  });
}
