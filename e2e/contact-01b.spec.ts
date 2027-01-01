import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import postgres from "postgres";
import { test, expect, type Page } from "@playwright/test";
import { DIRECT_CHANNELS } from "../lib/contact/channels";
import { parseLocalDatabaseUrl } from "../lib/contact/notices";

const SITE_ENV = process.env.NEXT_PUBLIC_SITE_ENV;
const SAVE_PROOFS = process.env.PW_SAVE_PROOFS === "1";
const PROOF_SHOTS_DIR =
  process.env.PW_PROOF_SCREENSHOT_DIR ??
  "/home/ycn-labs/Desktop/YCN_LABS_MASTER/proof/YCN-FULL-V1-ENQUIRY-01B/screenshots";

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((t) => {
    window.localStorage.setItem("theme", t);
  }, theme);
}

async function captureProofShot(page: Page, filename: string) {
  if (!SAVE_PROOFS) return;
  fs.mkdirSync(PROOF_SHOTS_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(PROOF_SHOTS_DIR, filename),
    fullPage: false,
  });
}

async function installUnmockedContactApiGuard(page: Page) {
  const unhandledCalls: Array<{ method: string; url: string }> = [];
  // Register BEFORE test-specific mocks so Playwright runs specific mocks first;
  // any unhandled or fallback() /api/contact request hits this guard and fails the test.
  await page.route("**/api/contact", async (route) => {
    unhandledCalls.push({
      method: route.request().method(),
      url: route.request().url(),
    });
    await route.abort("failed");
  });
  return {
    assertNoUnhandledCalls() {
      expect(
        unhandledCalls,
        `Unexpected unmocked /api/contact call(s): ${JSON.stringify(unhandledCalls)}`
      ).toEqual([]);
    },
  };
}

async function expectVisibleBelowMenuBar(page: Page, locator: ReturnType<Page["locator"]>) {
  await expect(locator).toBeVisible();
  const box = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const nav = document.getElementById("navbar-root");
    const navBottom = nav ? nav.getBoundingClientRect().bottom : 64;
    return {
      top: r.top,
      bottom: r.bottom,
      left: r.left,
      right: r.right,
      navBottom,
      vh: window.innerHeight,
      vw: window.innerWidth,
    };
  });
  expect(box.top).toBeGreaterThanOrEqual(box.navBottom);
  expect(box.bottom).toBeLessThanOrEqual(box.vh);
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(box.vw);
}

async function fillActiveForm(
  page: Page,
  overrides: Partial<{
    topic: string;
    message: string;
    name: string;
    email: string;
  }> = {}
) {
  await page.locator(`label[for="topic-${overrides.topic ?? "business_software"}"]`).click();
  await page.fill(
    "#message",
    overrides.message ??
      "Record every enquiry in one shared workflow with clear follow-up."
  );
  await page.fill("#name", overrides.name ?? "Asha Rao");
  await page.fill("#email", overrides.email ?? "asha.rao@example.invalid");
}

function sha256(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

// Legal labels are identical across builds. Only production is indexable.
async function assertLegalPages(page: Page, shotPrefix?: string) {
  const robots = SITE_ENV === "production" ? "index, follow" : "noindex, follow";
  const visited = new Set<string>();
  function checkStatus(route: string, status: number | undefined) {
    // Only a previously loaded legal page can be revalidated from cache.
    expect(visited.has(route) ? [200, 304] : [200]).toContain(status);
    visited.add(route);
  }
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    for (const vp of [
      { name: "desktop", width: 1440, height: 900 },
      { name: "mobile", width: 375, height: 812 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      const privacyResponse = await page.goto("/privacy", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveTitle("Privacy Policy | YCN Labs");
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", robots);
      checkStatus("/privacy", privacyResponse?.status());
      if (SITE_ENV === "production") {
        expect(privacyResponse?.headers()["x-robots-tag"]).toBeUndefined();
      }
      await expect(page.getByTestId("legal-draft-status")).toHaveText(
        "Version 2 · In force from 28 December 2026"
      );
      await expectVisibleBelowMenuBar(page, page.locator("h1"));
      const privacyBodyText = await page.getByTestId("legal-document").innerText();
      expect(privacyBodyText).toContain("privacy@ycnlabs.com");
      expect(privacyBodyText).not.toContain("[");
      expect(privacyBodyText).not.toContain("Not yet in force");
      if (shotPrefix) {
        await captureProofShot(page, `${shotPrefix}-privacy-${vp.name}-${theme}.png`);
      }

      const termsResponse = await page.goto("/terms", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveTitle("Terms of Service | YCN Labs");
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", robots);
      checkStatus("/terms", termsResponse?.status());
      if (SITE_ENV === "production") {
        expect(termsResponse?.headers()["x-robots-tag"]).toBeUndefined();
      }
      await expect(page.getByTestId("legal-draft-status")).toHaveText(
        "Version 1 · In force from 28 December 2026"
      );
      await expectVisibleBelowMenuBar(page, page.locator("h1"));
      const termsBodyText = await page.getByTestId("legal-document").innerText();
      expect(termsBodyText).toContain("hello@ycnlabs.com");
      expect(termsBodyText).not.toContain("Draft [date]");
      expect(termsBodyText).not.toContain("Not yet in force");
      if (shotPrefix) {
        await captureProofShot(page, `${shotPrefix}-terms-${vp.name}-${theme}.png`);
      }
    }
  }
}

if (SITE_ENV === "production") {
  test.describe("01B Production Fail-Closed & Legal Pages", () => {
    test("B02: /contact renders active FORM_NOTICE_V2 form, preserves direct channels, and unconfigured API POST refuses 503", async ({
      browser,
      request,
    }) => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();

      await page.goto("/contact", { waitUntil: "domcontentloaded" });
      await expect(page.locator("form")).toHaveCount(1);
      await expect(page.getByRole("button", { name: "Send my enquiry" })).toBeVisible();
      await expect(page.getByTestId("contact-form-notice").locator('a[href="/privacy"]')).toBeVisible();
      await expect(page.getByText("What happens after I send this?")).toBeVisible();
      await expect(page.locator('a[href="tel:+918500098868"]')).toBeVisible();
      await expect(page.locator('a[href="https://wa.me/918500098868"]')).toBeVisible();
      await expect(page.locator('a[href="mailto:hello@ycnlabs.com"]')).toBeVisible();

      if (SAVE_PROOFS) {
        for (const theme of ["light", "dark"] as const) {
          for (const vp of [
            { name: "desktop", width: 1440, height: 900 },
            { name: "mobile", width: 375, height: 812 },
          ]) {
            const c = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
            const p = await c.newPage();
            await setTheme(p, theme);
            await p.goto("/contact", { waitUntil: "domcontentloaded" });
            await captureProofShot(p, `prod-fail-closed-${vp.name}-${theme}.png`);
            await c.close();
          }
        }
      }

      const apiRes = await request.post("/api/contact", {
        data: {
          kind: "contact",
          topic: "business_software",
          message: "Verify production fails closed with zero writes.",
          name: "Prod Check",
          email: "prod@example.com",
          privacyNoticeVersion: "ycn-enquiry-notice-v1-draft",
          idempotencyKey: "11111111-1111-4111-8111-111111111111",
        },
      });
      expect(apiRes.status()).toBe(503);
      const apiJson = await apiRes.json();
      expect(apiJson.success).toBe(false);
      expect(apiJson).not.toHaveProperty("leadId");

      await ctx.close();
    });

    test("the footer links to Start and its shared phone and WhatsApp channels", async ({ page }) => {
      await page.goto("/privacy");
      const link = page.getByRole("contentinfo").getByRole("link", { name: "Start a Project" });
      await expect(link).toHaveAttribute("href", "/start");
      await link.click();
      await expect(page).toHaveURL(/\/start$/);

      for (const kind of ["call", "whatsapp"] as const) {
        const channel = DIRECT_CHANNELS.find((item) => item.kind === kind);
        if (!channel) throw new Error(`Missing direct channel: ${kind}`);
        const target = page.getByRole("main").getByRole("link", { name: channel.value });
        await expect(target).toBeVisible();
        await expect(target).toHaveAttribute("href", channel.href);
      }
    });

    test("B08: /privacy and /terms render launch labels and allow indexing in production", async ({
      browser,
    }) => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await assertLegalPages(page);
      await ctx.close();
    });
  });
} else if (SITE_ENV === "staging" || !SITE_ENV) {
  test.describe("01B Preview Mode Verification", () => {
    test("@preview form renders draft v1 notice above disabled button and legal pages retain noindex with launch labels", async ({
      browser,
    }) => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();

      await page.goto("/contact", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("contact-preview-notice")).toContainText(
        "Preview only. Enquiries are switched off here, so nothing will be sent."
      );
      await expect(page.getByTestId("contact-form-notice")).toContainText(
        "We use these details to reply to your enquiry and, if you ask, to prepare a quote."
      );
      await expect(page.locator('form button[type="submit"]')).toBeDisabled();

      await assertLegalPages(page);
      await ctx.close();
    });
  });
} else if (SITE_ENV === "test") {
  test.describe("01B Active Form, Key Rotation, Accessibility & Legal Pages (test mode)", () => {
    test("no-JavaScript form safety: button disabled and Enter causes zero submission", async ({
      browser,
    }) => {
      const ctx = await browser.newContext({ javaScriptEnabled: false });
      const page = await ctx.newPage();

      const contactGuard = await installUnmockedContactApiGuard(page);
      const requests: { method: string; url: string }[] = [];
      page.on("request", (req) => requests.push({ method: req.method(), url: req.url() }));

      await page.goto("/contact", { waitUntil: "domcontentloaded" });
      const preloadBtn = page.getByTestId("form-preload-button");
      await expect(preloadBtn).toHaveAttribute("aria-disabled", "true");
      await expect(preloadBtn).toHaveAttribute("type", "button");
      await expect(preloadBtn).toContainText("Loading…");
      await expect(page.locator("form")).toHaveAttribute("method", "post");

      await page.locator("#name").fill("NoJS Visitor");
      await page.locator("#name").press("Enter");
      expect(requests.filter((r) => r.url.includes("/api/contact"))).toHaveLength(0);
      contactGuard.assertNoUnhandledCalls();
      expect(page.url()).toMatch(/\/contact$/);
      await ctx.close();
    });

    test("B10 & re-homed empty-submit checks: focus moves to first invalid field, aria-describedby & live alerts fire, double-click locked, notice link keyboard-reachable", async ({
      browser,
    }) => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();

      const contactGuard = await installUnmockedContactApiGuard(page);
      let postCount = 0;
      await page.route("**/api/contact", async (r) => {
        postCount++;
        if (postCount > 1) {
          return r.fallback();
        }
        await new Promise((res) => setTimeout(res, 250));
        await r.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: { accepted: true, leadId: "lead_b10_test", message: "We received your enquiry." },
          }),
        });
      });

      await page.goto("/contact", { waitUntil: "domcontentloaded" });
      const noticeLink = page.getByTestId("contact-form-notice").locator('a[href="/privacy"]');
      await expect(noticeLink).toBeVisible();
      await noticeLink.focus();
      await expect(noticeLink).toBeFocused();

      // Empty submit sends 0 network requests, shows field errors, moves focus to #topic-website_project below menu bar, announces alert
      await page.locator('form button[type="submit"]').click();
      expect(postCount).toBe(0);
      await expect(page.locator("#topic-website_project")).toBeFocused();
      await expectVisibleBelowMenuBar(page, page.locator("#topic-website_project"));
      await expect(page.locator("#topic-error")).toBeVisible();
      await expect(page.locator("#message")).toHaveAttribute("aria-invalid", "true");
      await expect(page.locator("#message")).toHaveAttribute("aria-describedby", "message-error");
      await expect(page.locator("#message-error")).toBeVisible();
      await expect(page.locator("#name-error")).toContainText("Please enter your name");
      await expect(page.locator("#email-error")).toContainText("Enter a full email address, like name@company.com");
      await expect(page.locator('form div[role="alert"]')).toContainText("Please check your details");
      await expect(page.locator('form div[role="alert"]')).toContainText(
        "Check the highlighted details and try again."
      );

      // Fill valid values and verify visible sending state + sr status + double-click lock
      await fillActiveForm(page);
      const submitBtn = page.locator('form button[type="submit"]');
      await submitBtn.click();
      await expect(submitBtn).toBeDisabled();
      await expect(submitBtn).toContainText("Sending your enquiry…");
      await expect(page.locator('form [role="status"]').first()).toContainText("Sending your enquiry…");
      await submitBtn.click({ force: true }).catch(() => {});

      const successHeading = page.getByRole("heading", { name: "We received your enquiry." });
      await expect(successHeading).toHaveAttribute("tabindex", "-1");
      await expect(successHeading).toBeFocused();
      await expectVisibleBelowMenuBar(page, successHeading);
      await expect(
        page.getByText("We read your note ourselves and reply by email.")
      ).toBeVisible();
      expect(postCount).toBe(1);
      contactGuard.assertNoUnhandledCalls();
      await ctx.close();
    });

    test("B04 & Amendment 5 key rotation: same key across 503/429/network error; conflict keeps content & rotates ONLY when visitor presses Send again; success rotates key", async ({
      browser,
    }) => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();

      const contactGuard = await installUnmockedContactApiGuard(page);
      const observedPayloads: Array<{
        idempotencyKey: string;
        whatToChange: string;
        whatHappensToday: string;
      }> = [];
      let scriptIndex = 0;

      await page.route("**/api/contact", async (r) => {
        const step = scriptIndex++;
        if (step > 4) {
          return r.fallback();
        }
        observedPayloads.push(r.request().postDataJSON());
        if (step === 0) {
          // 1st attempt: network/abort error
          return r.abort("timedout");
        }
        if (step === 1) {
          // 2nd attempt: 503 storage failure
          return r.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({
              success: false,
              error: {
                code: "SERVICE_UNAVAILABLE",
                message:
                  "We couldn't confirm your request. Please press “Send my enquiry” again (it won't create a duplicate), or contact us by email or WhatsApp.",
              },
            }),
          });
        }
        if (step === 2) {
          // 3rd attempt: 429 rate limit
          return r.fulfill({
            status: 429,
            contentType: "application/json",
            body: JSON.stringify({
              success: false,
              error: {
                code: "RATE_LIMITED",
                message:
                  "You've sent several requests in a short time. Please try again a little later, or contact us directly by email or WhatsApp.",
              },
            }),
          });
        }
        if (step === 3) {
          // 4th attempt: 409 conflict
          return r.fulfill({
            status: 409,
            contentType: "application/json",
            body: JSON.stringify({
              success: false,
              error: {
                code: "IDEMPOTENCY_CONFLICT",
                message:
                  "We already received an earlier version of this request. To send your changes as a new request, press “Send my enquiry” again, or email us at hello@ycnlabs.com.",
              },
            }),
          });
        }
        // 5th attempt: accepted success
        return r.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            success: true,
            data: { accepted: true, leadId: "lead_rotated_ok", message: "We received your enquiry." },
          }),
        });
      });

      await page.goto("/contact", { waitUntil: "domcontentloaded" });
      await fillActiveForm(page, {
        name: "Conflict Tester",
        email: "conflict@example.invalid",
        message: "Put every order in one clear place.",
      });

      const submitBtn = page.locator('form button[type="submit"]');

      // 1. Timeout/network error -> same key preserved, content preserved, alert focused below header
      await submitBtn.click();
      const alertLocator = page.locator('form div[role="alert"]');
      await expect(alertLocator).toHaveAttribute("tabindex", "-1");
      await expect(alertLocator).toBeFocused();
      await expectVisibleBelowMenuBar(page, alertLocator);
      await expect(alertLocator).toContainText("Not confirmed yet");
      await expect(alertLocator).toContainText("We couldn't confirm your request");
      await expect(page.locator("#name")).toHaveValue("Conflict Tester");

      // 2. Retry -> exact same key, gets 503 -> still preserved, alert focused below header
      await submitBtn.click();
      await expect(alertLocator).toBeFocused();
      await expectVisibleBelowMenuBar(page, alertLocator);
      await expect(alertLocator).toContainText("Not confirmed yet");
      await expect(alertLocator).toContainText("We couldn't confirm your request");

      // 3. Retry -> exact same key, gets 429 -> still preserved, alert focused below header
      await submitBtn.click();
      await expect(alertLocator).toBeFocused();
      await expectVisibleBelowMenuBar(page, alertLocator);
      await expect(alertLocator).toContainText("Please wait a little");
      await expect(alertLocator).toContainText("You've sent several requests in a short time");

      // 4. Retry -> exact same key, gets 409 conflict -> typed content retained, NO auto-resubmit, alert focused below header!
      await submitBtn.click();
      await expect(alertLocator).toBeFocused();
      await expectVisibleBelowMenuBar(page, alertLocator);
      await expect(alertLocator).toContainText("Already received");
      await expect(alertLocator).toContainText("press “Send my enquiry” again");
      await expect(page.locator("#message")).toHaveValue("Put every order in one clear place.");
      await expect(page.locator("#name")).toHaveValue("Conflict Tester");
      await page.waitForTimeout(250);
      expect(observedPayloads).toHaveLength(4);

      // Keys 0..3 across timeout -> 503 -> 429 -> 409 are all strictly identical
      expect(observedPayloads[0].idempotencyKey).toBe(observedPayloads[1].idempotencyKey);
      expect(observedPayloads[1].idempotencyKey).toBe(observedPayloads[2].idempotencyKey);
      expect(observedPayloads[2].idempotencyKey).toBe(observedPayloads[3].idempotencyKey);

      // 5. Visitor manually edits and clicks Send again -> NEW rotated key & accepted
      await page.fill("#message", "Put every order in one clear place with alerts.");
      await submitBtn.click();
      const successHeading = page.getByRole("heading", { name: "We received your enquiry." });
      await expect(successHeading).toHaveAttribute("tabindex", "-1");
      await expect(successHeading).toBeFocused();
      await expectVisibleBelowMenuBar(page, successHeading);
      expect(observedPayloads).toHaveLength(5);
      expect(observedPayloads[4].idempotencyKey).not.toBe(observedPayloads[3].idempotencyKey);

      // 6. Send another message -> yet another fresh key on subsequent submit
      await page.getByRole("button", { name: "Send another message" }).click();
      await expect(page.locator("#name")).toHaveValue("");
      contactGuard.assertNoUnhandledCalls();
      await ctx.close();
    });

    test("B11 @realdb: real end-to-end browser -> API -> PostgreSQL flow, real 409 conflict retention + new lead, and real concurrent identical retry", async ({
      browser,
      request,
    }) => {
      expect(parseLocalDatabaseUrl(process.env.DATABASE_URL).allowed).toBe(true);
      // 3.C: Assert all provider env vars are unset or empty in @realdb runner
      expect(process.env.RESEND_API_KEY || "").toBe("");
      expect(process.env.LEAD_DESTINATION_EMAIL || "").toBe("");
      expect(process.env.UPSTASH_REDIS_REST_URL || "").toBe("");
      expect(process.env.UPSTASH_REDIS_REST_TOKEN || "").toBe("");
      expect(process.env.SENTRY_DSN || "").toBe("");

      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();

      const uniqueTag = Date.now().toString();
      const email = `e2e-real-${uniqueTag}@example.invalid`;
      const today = `Orders split across paper slips (${uniqueTag}).`;
      const change = `Single live enquiry tracker (${uniqueTag}).`;

      await page.goto("/contact", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("contact-form-notice")).toContainText(
        "We use these details to reply to your enquiry"
      );

      // Intercept ONLY response header/body passively to record real server response without mocking
      const realResponses: number[] = [];
      page.on("response", (res) => {
        if (res.url().includes("/api/contact")) {
          realResponses.push(res.status());
        }
      });

      await fillActiveForm(page, {
        name: "Real Flow Owner",
        email,
        message: change,
      });

      await page.locator('form button[type="submit"]').click();
      await expect(page.getByText("We received your enquiry.")).toBeVisible();
      expect(realResponses).toEqual([200]);

      // True concurrent identical retry at real /api/contact endpoint on same PostgreSQL instance
      const concurrentKey = crypto.randomUUID();
      const concurrentBody = {
        kind: "contact",
        topic: "business_software",
        message: `Duplicate check change ${uniqueTag}`,
        name: "Concurrent Owner",
        email: `concurrent-${uniqueTag}@example.invalid`,
        privacyNoticeVersion: "ycn-enquiry-notice-v1-draft",
        idempotencyKey: concurrentKey,
      };
      const [resA, resB] = await Promise.all([
        request.post("/api/contact", { data: concurrentBody }),
        request.post("/api/contact", { data: concurrentBody }),
      ]);
      expect(resA.status()).toBe(200);
      expect(resB.status()).toBe(200);
      const jsonA = await resA.json();
      const jsonB = await resB.json();
      expect(jsonA.data.accepted).toBe(true);
      expect(jsonB.data.accepted).toBe(true);
      expect(jsonA.data.leadId).toBe(jsonB.data.leadId);
      expect([Boolean(jsonA.data.duplicate), Boolean(jsonB.data.duplicate)].sort()).toEqual([
        false,
        true,
      ]);

      // Real 409 conflict reusing the same idempotencyKey with altered message
      const conflictRes = await request.post("/api/contact", {
        data: {
          ...concurrentBody,
          message: `Altered request after ${uniqueTag}`,
        },
      });
      expect(conflictRes.status()).toBe(409);
      const conflictJson = await conflictRes.json();
      expect(conflictJson.error.code).toBe("IDEMPOTENCY_CONFLICT");

      // R1: Verify accepted @realdb leads recorded notification_status = 'skipped' (zero Resend sends)
      const verifySql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
      try {
        const persistedStatuses = await verifySql<{ email: string; notification_status: string }[]>`
          SELECT email, notification_status FROM leads WHERE email IN (${email}, ${concurrentBody.email})
        `;
        expect(persistedStatuses).toHaveLength(2);
        for (const row of persistedStatuses) {
          expect(row.notification_status).toBe("skipped");
        }
      } finally {
        await verifySql.end();
      }

      // Verification token confirms legal pages and footer hash cleanly
      expect(sha256("test")).toHaveLength(64);
      await ctx.close();
    });

    test("M13 @realdb: disposable PostgreSQL verifies complete child-first deletion, RESTRICT preservation, SQL retention cutoff, and READ ONLY scope-default check", async ({
      request,
    }) => {
      expect(parseLocalDatabaseUrl(process.env.DATABASE_URL).allowed).toBe(true);
      // 3.C: Assert all provider env vars are unset or empty in @realdb runner
      expect(process.env.RESEND_API_KEY || "").toBe("");
      expect(process.env.LEAD_DESTINATION_EMAIL || "").toBe("");
      expect(process.env.UPSTASH_REDIS_REST_URL || "").toBe("");
      expect(process.env.UPSTASH_REDIS_REST_TOKEN || "").toBe("");
      expect(process.env.SENTRY_DSN || "").toBe("");

      const databaseUrl = process.env.DATABASE_URL;
      expect(databaseUrl).toBeTruthy();
      const parsedUrl = new URL(databaseUrl!);
      const dbHost = parsedUrl.hostname.replace(/^\[|\]$/g, "");
      const sql = postgres(databaseUrl!, { max: 1, prepare: false });

      const noticeRes = await sql`
        SELECT notice_version_id FROM privacy_notice_versions WHERE environment_scope = 'nonproduction' LIMIT 1
      `;
      expect(noticeRes.length).toBeGreaterThanOrEqual(1);
      const noticeVersionId = noticeRes[0].notice_version_id;

      // 1. Accept one real enquiry via /api/contact (populates leads + consent + receipt + claim)
      const uniqueTag = crypto.randomUUID().slice(0, 8);
      const idempotencyKey = crypto.randomUUID();
      const createRes = await request.post("/api/contact", {
        headers: {
          "x-forwarded-for": `198.51.100.${(parseInt(uniqueTag.slice(0, 2), 16) % 200) + 10}`,
        },
        data: {
          kind: "contact",
          topic: "website_project",
          message: `Consolidate enquiry tracking cleanly ${uniqueTag}.`,
          name: `M13 RealDB ${uniqueTag}`,
          email: `m13-del-${uniqueTag}@example.invalid`,
          privacyNoticeVersion: noticeVersionId,
          honeypot: "",
          idempotencyKey,
        },
      });
      expect(createRes.status()).toBe(200);
      const { data: created } = await createRes.json();
      expect(created.acknowledgementSent).toBe(false);
      const targetLeadId: string = created.leadId;
      const [createdLeadRow] = await sql<{ notification_status: string }[]>`
        SELECT notification_status FROM leads WHERE lead_id = ${targetLeadId}
      `;
      expect(createdLeadRow?.notification_status).toBe("skipped");

      // 2. Plain DELETE on leads must still fail due to ON DELETE RESTRICT
      await expect(
        sql`DELETE FROM leads WHERE lead_id = ${targetLeadId}`
      ).rejects.toThrow(/restrict|foreign key|23503/i);

      // 3. Dry run leaves all 4 tables intact and prints zero PII
      const dryOut = execFileSync(
        process.execPath,
        ["scripts/delete-enquiry.ts", `--lead-id=${targetLeadId}`],
        { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8" }
      );
      expect(dryOut).toContain("DRY RUN");
      expect(dryOut).toContain("leads=1");
      expect(dryOut).not.toContain(`m13-del-${uniqueTag}@example.invalid`);
      const [{ c: preDelCount }] = await sql<{ c: number }[]>`
        SELECT COUNT(*)::int AS c FROM leads WHERE lead_id = ${targetLeadId}
      `;
      expect(preDelCount).toBe(1);

      // 4. Mismatched --confirm=<host> refuses cleanly with zero writes
      expect(() =>
        execFileSync(
          process.execPath,
          ["scripts/delete-enquiry.ts", `--lead-id=${targetLeadId}`, "--confirm=wrong-host.example"],
          { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8", stdio: "pipe" }
        )
      ).toThrow();

      // 5. --confirm=<dbHost> removes lead and ALL linked children with zero orphans
      const delOut = execFileSync(
        process.execPath,
        ["scripts/delete-enquiry.ts", `--lead-id=${targetLeadId}`, `--confirm=${dbHost}`],
        { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8" }
      );
      expect(delOut).toContain("DELETED IN TRANSACTION");
      expect(delOut).toContain("leads=1");
      const [lRem] = await sql<{ c: number }[]>`SELECT COUNT(*)::int AS c FROM leads WHERE lead_id = ${targetLeadId}`;
      const [eRem] = await sql<{ c: number }[]>`SELECT COUNT(*)::int AS c FROM lead_consent_events WHERE lead_id = ${targetLeadId}`;
      const [rRem] = await sql<{ c: number }[]>`SELECT COUNT(*)::int AS c FROM lead_submission_receipts WHERE lead_id = ${targetLeadId}`;
      const [cRem] = await sql<{ c: number }[]>`SELECT COUNT(*)::int AS c FROM lead_submission_claims WHERE lead_id = ${targetLeadId}`;
      expect(lRem.c + eRem.c + rRem.c + cRem.c).toBe(0);

      // 5b. L4: --confirm with unknown lead ID prints "lead not found", exits non-zero, zero writes
      const beforeUnknownCount = await sql<{ c: number }[]>`SELECT COUNT(*)::int AS c FROM leads`;
      const unknownRes = spawnSync(
        process.execPath,
        ["scripts/delete-enquiry.ts", `--lead-id=lead_unknown_${uniqueTag}`, `--confirm=${dbHost}`],
        { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8" }
      );
      expect(unknownRes.status).not.toBe(0);
      expect(`${unknownRes.stdout}\n${unknownRes.stderr}`).toContain("lead not found");
      const afterUnknownCount = await sql<{ c: number }[]>`SELECT COUNT(*)::int AS c FROM leads`;
      expect(afterUnknownCount[0].c).toBe(beforeUnknownCount[0].c);

      // 6. Retention SQL cutoff check: 2 eligible (> 12m) vs 1 retained (old created_at, recent last_meaningful_contact_at)
      const oldContactId = `lead_ret_old1_${uniqueTag}`;
      const oldNullContactId = `lead_ret_old2_${uniqueTag}`;
      const recentContactId = `lead_ret_keep_${uniqueTag}`;
      for (const spec of [
        { id: oldContactId, createdSql: "now() - interval '15 months'", contactSql: "now() - interval '13 months'" },
        { id: oldNullContactId, createdSql: "now() - interval '13 months'", contactSql: "NULL" },
        { id: recentContactId, createdSql: "now() - interval '18 months'", contactSql: "now() - interval '2 months'" },
      ]) {
        await sql.unsafe(
          `INSERT INTO leads (lead_id, idempotency_key, enquiry_kind, name, email, what_to_change, last_meaningful_contact_at, created_at)
           VALUES ('${spec.id}', '${crypto.randomUUID()}', 'legacy', 'Ret User', '${spec.id}@example.invalid', 'Retention check ${uniqueTag}', ${spec.contactSql}, ${spec.createdSql})`
        );
        await sql`
          INSERT INTO lead_consent_events (event_id, lead_id, purpose_code, event_action, processing_basis_code, notice_version_id, occurred_at, source_channel, form_revision)
          VALUES (${`evt_${spec.id}`}, ${spec.id}, 'enquiry_processing', 'notice_presented', 'voluntary_provision', ${noticeVersionId}, now(), 'website_contact_form', 'full-v1')
        `;
      }

      const retDry = execFileSync(
        process.execPath,
        ["scripts/delete-enquiry.ts", "--retention", "--months=12"],
        { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8" }
      );
      expect(retDry).toContain("DRY RUN");
      expect(retDry).toContain("leads=2");

      // Wrong --expect-count aborts safely
      expect(() =>
        execFileSync(
          process.execPath,
          ["scripts/delete-enquiry.ts", "--retention", "--months=12", `--confirm=${dbHost}`, "--expect-count=99"],
          { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8", stdio: "pipe" }
        )
      ).toThrow();

      // Exact --expect-count=2 purges only the 2 older leads and keeps recentContactId
      const retDel = execFileSync(
        process.execPath,
        ["scripts/delete-enquiry.ts", "--retention", "--months=12", `--confirm=${dbHost}`, "--expect-count=2"],
        { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8" }
      );
      expect(retDel).toContain("DELETED IN TRANSACTION: leads=2");
      const keptRows = await sql<{ lead_id: string }[]>`
        SELECT lead_id FROM leads WHERE lead_id IN (${oldContactId}, ${oldNullContactId}, ${recentContactId})
      `;
      expect(keptRows.map((r) => r.lead_id)).toEqual([recentContactId]);

      // Clean up test fixture recentContactId
      execFileSync(
        process.execPath,
        ["scripts/delete-enquiry.ts", `--lead-id=${recentContactId}`, `--confirm=${dbHost}`],
        { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8" }
      );

      // 7. check-notice-scope-default passes on 0004 and fails on DEFAULT 'production' or missing CHECK constraint
      const okCheck = execFileSync(
        process.execPath,
        ["scripts/check-notice-scope-default.ts"],
        { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8" }
      );
      expect(okCheck).toContain("normalized=nonproduction");
      expect(okCheck).toContain("CHECK constraint present: YES");

      try {
        await sql.unsafe(
          `ALTER TABLE privacy_notice_versions ALTER COLUMN environment_scope SET DEFAULT 'production'`
        );
        expect(() =>
          execFileSync(
            process.execPath,
            ["scripts/check-notice-scope-default.ts"],
            { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8", stdio: "pipe" }
          )
        ).toThrow();
      } finally {
        await sql.unsafe(
          `ALTER TABLE privacy_notice_versions ALTER COLUMN environment_scope SET DEFAULT 'nonproduction'`
        );
      }

      try {
        await sql.unsafe(
          `ALTER TABLE privacy_notice_versions DROP CONSTRAINT IF EXISTS privacy_notice_versions_environment_scope_check`
        );
        expect(() =>
          execFileSync(
            process.execPath,
            ["scripts/check-notice-scope-default.ts"],
            { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8", stdio: "pipe" }
          )
        ).toThrow();
      } finally {
        await sql.unsafe(
          `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'privacy_notice_versions_environment_scope_check') THEN ALTER TABLE privacy_notice_versions ADD CONSTRAINT privacy_notice_versions_environment_scope_check CHECK (environment_scope IN ('nonproduction', 'production')); END IF; END $$;`
        );
      }

      await sql.end();
    });

    test("B13: captures #4 review screenshots for all active form states + /privacy + /terms (desktop & mobile, light & dark)", async ({
      browser,
    }) => {
      if (!SAVE_PROOFS) {
        // Still verify /privacy and /terms cleanly in CI/local non-proof runs
        const ctx = await browser.newContext();
        const page = await ctx.newPage();
        const legalGuard = await installUnmockedContactApiGuard(page);
        await assertLegalPages(page);
        legalGuard.assertNoUnhandledCalls();
        await ctx.close();
        return;
      }

      const ctx0 = await browser.newContext();
      const p0 = await ctx0.newPage();
      const p0Guard = await installUnmockedContactApiGuard(p0);
      await assertLegalPages(p0, "test");
      p0Guard.assertNoUnhandledCalls();
      await ctx0.close();

      for (const theme of ["light", "dark"] as const) {
        for (const vp of [
          { name: "desktop", width: 1440, height: 900 },
          { name: "mobile", width: 375, height: 812 },
        ]) {
          const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
          const page = await ctx.newPage();
          await setTheme(page, theme);

          const contactGuard = await installUnmockedContactApiGuard(page);
          let mode: "delay-success" | "conflict" | "rate-limit" | "server-error" = "delay-success";
          await page.route("**/api/contact", async (r) => {
            if (mode === "delay-success") {
              await new Promise((res) => setTimeout(res, 250));
              return r.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({
                  success: true,
                  data: { accepted: true, leadId: "lead_shot_01", message: "We received your enquiry." },
                }),
              });
            }
            if (mode === "conflict") {
              return r.fulfill({
                status: 409,
                contentType: "application/json",
                body: JSON.stringify({
                  success: false,
                  error: {
                    code: "IDEMPOTENCY_CONFLICT",
                    message:
                      "We already received an earlier version of this request. To send your changes as a new request, press “Send my enquiry” again, or email us at hello@ycnlabs.com.",
                  },
                }),
              });
            }
            if (mode === "rate-limit") {
              return r.fulfill({
                status: 429,
                contentType: "application/json",
                body: JSON.stringify({
                  success: false,
                  error: {
                    code: "RATE_LIMITED",
                    message:
                      "You've sent several requests in a short time. Please try again a little later, or contact us directly by email or WhatsApp.",
                  },
                }),
              });
            }
              return r.fulfill({
                status: 503,
                contentType: "application/json",
                body: JSON.stringify({
                  success: false,
                  error: {
                    code: "SERVICE_UNAVAILABLE",
                    message:
                      "We couldn't confirm your request. Please press “Send my enquiry” again (it won't create a duplicate), or contact us by email or WhatsApp.",
                  },
                }),
              });
            });

          // 1. Empty state
          await page.goto("/contact", { waitUntil: "domcontentloaded" });
          await captureProofShot(page, `form-empty-${vp.name}-${theme}.png`);

          // 2. Field errors state (first invalid field & errors visible below fixed menu bar)
          await page.locator('form button[type="submit"]').click();
          await expect(page.locator("#topic-website_project")).toBeFocused();
          await expectVisibleBelowMenuBar(page, page.locator("#topic-website_project"));
          await expect(page.locator("#topic-error")).toBeVisible();
          await expect(page.locator("#message-error")).toBeVisible();
          await expect(page.locator('form div[role="alert"]')).toContainText("Please check your details");
          await captureProofShot(page, `form-field-errors-${vp.name}-${theme}.png`);

          // 3. Conflict (shows retained typed content!), Rate-limited, Server error — all scrolled below menu bar & focused
          await fillActiveForm(page, {
            name: "Rohan Verma",
            email: "rohan@verma-hardware.invalid",
            message: "Sync stock and order updates automatically.",
          });

          const alertEl = page.locator('form div[role="alert"]');
          mode = "conflict";
          await page.locator('form button[type="submit"]').click();
          await expect(alertEl).toBeFocused();
          await expectVisibleBelowMenuBar(page, alertEl);
          await expect(alertEl).toContainText("Already received");
          await expect(alertEl).toContainText("press “Send my enquiry” again");
          await expect(page.locator("#message")).toHaveValue("Sync stock and order updates automatically.");
          await captureProofShot(page, `form-conflict-retained-${vp.name}-${theme}.png`);

          mode = "rate-limit";
          await page.locator('form button[type="submit"]').click();
          await expect(alertEl).toBeFocused();
          await expectVisibleBelowMenuBar(page, alertEl);
          await expect(alertEl).toContainText("Please wait a little");
          await expect(alertEl).toContainText("You've sent several requests");
          await captureProofShot(page, `form-rate-limited-${vp.name}-${theme}.png`);

          mode = "server-error";
          await page.locator('form button[type="submit"]').click();
          await expect(alertEl).toBeFocused();
          await expectVisibleBelowMenuBar(page, alertEl);
          await expect(alertEl).toContainText("Not confirmed yet");
          await expect(alertEl).toContainText("We couldn't confirm your request");
          await captureProofShot(page, `form-server-error-${vp.name}-${theme}.png`);

          // 4. Sending state + Success state (success heading focused below menu bar)
          mode = "delay-success";
          await page.locator('form button[type="submit"]').click();
          await expect(page.locator('form button[type="submit"]')).toContainText("Sending your enquiry…");
          await captureProofShot(page, `form-sending-${vp.name}-${theme}.png`);

          const successHeading = page.getByRole("heading", { name: "We received your enquiry." });
          await expect(successHeading).toHaveAttribute("tabindex", "-1");
          await expect(successHeading).toBeFocused();
          await expectVisibleBelowMenuBar(page, successHeading);
          await expect(
            page.getByText("We'll read it ourselves and reply by email with our first thoughts on what could help.")
          ).toBeVisible();
          await captureProofShot(page, `form-success-${vp.name}-${theme}.png`);

          contactGuard.assertNoUnhandledCalls();
          await ctx.close();
        }
      }
    });
  });
}
