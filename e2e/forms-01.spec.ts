import { test, expect } from "@playwright/test";

test.describe("YCN-FULL-V1-M14-FORMS-01: Two Forms E2E (@forms01)", () => {
  test("navigation: Header Start a Project -> /start, and /contact card links to /start", async ({ page }) => {
    await page.goto("/contact", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#navbar-cta-button")).toHaveAttribute("href", "/start");
    const toStart = page.getByTestId("contact-to-start-link");
    await expect(toStart).toBeVisible();
    await expect(toStart).toHaveAttribute("href", "/start");
    await toStart.click();
    await expect(page).toHaveURL(/\/start$/);
    await expect(page.getByRole("heading", { level: 1, name: "Start a project" })).toBeVisible();
  });

  test("keyboard-only /contact completion, zero storage/cookies, and exact Policy §2 payload", async ({ page }) => {
    const captured: { body: Record<string, unknown> | null } = { body: null };
    await page.route("**/api/contact", async (route) => {
      captured.body = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { accepted: true, leadId: "lead_forms01_contact", message: "We received your enquiry." },
        }),
      });
    });

    await page.goto("/contact", { waitUntil: "domcontentloaded" });
    await page.locator("#topic-website_project").focus();
    await page.keyboard.press("ArrowDown"); // selects business_software
    await expect(page.locator("#topic-business_software")).toBeChecked();
    await page.fill("#message", "Need a workflow tool for daily bookings.");
    await page.fill("#name", "Asha Rao");
    await page.fill("#email", "asha@example.invalid");

    // Verify zero storage/cookies used by form
    const storageCheck = await page.evaluate(() => ({
      localKeys: Object.keys(localStorage).filter((k) => k !== "theme"),
      sessionKeys: Object.keys(sessionStorage).filter(
        (k) => !["ycn-intro-played", "ycn-motion-paused"].includes(k)
      ),
      cookies: document.cookie,
    }));
    expect(storageCheck.localKeys).toEqual([]);
    expect(storageCheck.sessionKeys).toEqual([]);
    expect(storageCheck.cookies).toBe("");

    await page.getByRole("button", { name: "Send my enquiry" }).click();
    await expect(page.getByRole("heading", { name: "We received your enquiry." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "We received your enquiry." })).toBeFocused();

    expect(captured.body).not.toBeNull();
    expect(captured.body?.kind).toBe("contact");
    expect(captured.body?.topic).toBe("business_software");
    expect(captured.body?.privacyNoticeVersion).toBeTruthy();
    expect(captured.body).not.toHaveProperty("company");
    expect(captured.body).not.toHaveProperty("preferredContactMethod");
  });

  test("/start 5-step brief: ?step=N history, Back preserves answers, Change/Back to review, validation, and 503 Copy my answers", async ({
    page,
  }) => {
    await page.route("**/api/contact", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          error: { code: "SERVICE_UNAVAILABLE", message: "Unavailable" },
        }),
      });
    });

    // Direct ?step=3 with no answers starts at Step 1
    await page.goto("/start?step=3", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("brief-step-heading")).toContainText("Step 1 of 5: Your business");

    // Step 1
    await page.locator('label[for="businessType-shop_retail"]').click();
    await page.getByTestId("brief-next-button").click();
    await expect(page).toHaveURL(/\/start\?step=2$/);
    await expect(page.getByTestId("brief-step-heading")).toContainText("Step 2 of 5: What you need");
    await expect(page.getByTestId("brief-step-heading")).toBeFocused();

    // Step 2
    await page.locator('label[for="service-new_website"]').click();
    await page.locator('label[for="goals-more_enquiries"]').click();
    await page.getByTestId("brief-next-button").click();
    await expect(page).toHaveURL(/\/start\?step=3$/);
    await expect(page.getByTestId("brief-step-heading")).toBeFocused();

    // Step 3: click Next with 2 missing required groups -> error summary + focus on first unanswered
    await page.getByTestId("brief-next-button").click();
    await expect(page.getByTestId("brief-step-error-summary")).toBeVisible();
    await expect(page.locator("#pages-one_page")).toBeFocused();

    // Fill Step 3 and advance
    await page.locator('label[for="pages-two_to_five"]').click();
    await page.locator('label[for="contentReadiness-partly_ready"]').click();
    await page.getByTestId("brief-next-button").click();
    await expect(page).toHaveURL(/\/start\?step=4$/);
    await expect(page.getByTestId("brief-step-heading")).toBeFocused();

    // Browser Back returns to Step 3 with answers preserved
    await page.goBack();
    await expect(page).toHaveURL(/\/start\?step=3$/);
    await expect(page.locator("#pages-two_to_five")).toBeChecked();
    await expect(page.locator("#contentReadiness-partly_ready")).toBeChecked();
    await page.getByTestId("brief-next-button").click();
    await expect(page).toHaveURL(/\/start\?step=4$/);
    await expect(page.getByTestId("brief-step-heading")).toBeFocused();

    // Step 4
    await page.locator('label[for="budgetRange-15k_30k"]').click();
    await page.locator('label[for="timeline-within_month"]').click();
    await page.getByTestId("brief-next-button").click();
    await expect(page).toHaveURL(/\/start\?step=5$/);
    await expect(page.getByTestId("brief-step-heading")).toBeFocused();
    await expect(page.getByTestId("brief-review-section")).toBeVisible();

    // Change budget & timing -> Back to review
    await page.getByRole("button", { name: "Change budget and timing" }).click();
    await expect(page).toHaveURL(/\/start\?step=4$/);
    await page.locator('label[for="budgetRange-30k_60k"]').click();
    await page.getByRole("button", { name: "Back to review" }).click();
    await expect(page).toHaveURL(/\/start\?step=5$/);
    await expect(page.getByTestId("brief-review-section")).toContainText("₹30,000–₹60,000");

    // Step 5 details + 503 preserves answers & shows Copy my answers
    await page.fill("#brief-name", "Ravi Kumar");
    await page.fill("#brief-email", "ravi@example.invalid");
    await page.fill("#brief-note", "Need bilingual menu.");
    await page.getByRole("button", { name: "Send my enquiry" }).click();

    await expect(page.getByTestId("brief-submit-error")).toBeVisible();
    if (process.env.NEXT_PUBLIC_SITE_ENV === "production") {
      await expect(page.getByTestId("brief-submit-error")).toContainText("Form not available");
      await expect(page.getByTestId("brief-copy-answers")).toBeVisible();
    } else {
      await expect(page.getByTestId("brief-submit-error")).toContainText("Not confirmed yet");
    }
    await expect(page.locator("#brief-name")).toHaveValue("Ravi Kumar");
  });

  test("F2: /start real 200 brief submission sends exact Policy §2 payload keys (no noticeVersion/Idempotency-Key header)", async ({
    page,
  }) => {
    const captured: { body: Record<string, unknown> | null; headers: Record<string, string> | null } = {
      body: null,
      headers: null,
    };
    await page.route("**/api/contact", async (route) => {
      captured.body = route.request().postDataJSON() as Record<string, unknown>;
      captured.headers = route.request().headers();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { accepted: true, leadId: "lead_forms01_brief_200", message: "We received your enquiry." },
        }),
      });
    });

    await page.goto("/start", { waitUntil: "domcontentloaded" });
    await page.locator('label[for="businessType-shop_retail"]').click();
    await page.getByTestId("brief-next-button").click();
    expect(await page.evaluate(() => window.location.search)).toBe("?step=2");
    await page.locator('label[for="service-new_website"]').click();
    await page.locator('label[for="goals-more_enquiries"]').click();
    await page.getByTestId("brief-next-button").click();
    expect(await page.evaluate(() => window.location.search)).toBe("?step=3");
    await page.locator('label[for="pages-two_to_five"]').click();
    await page.locator('label[for="contentReadiness-partly_ready"]').click();
    await page.getByTestId("brief-next-button").click();
    expect(await page.evaluate(() => window.location.search)).toBe("?step=4");
    await page.locator('label[for="budgetRange-15k_30k"]').click();
    await page.locator('label[for="timeline-within_month"]').click();
    await page.getByTestId("brief-next-button").click();
    expect(await page.evaluate(() => window.location.search)).toBe("?step=5");

    await page.fill("#brief-name", "Asha Rao");
    await page.fill("#brief-email", "asha@example.invalid");
    await page.fill("#brief-note", "Prefer morning call.");
    await page.getByRole("button", { name: "Send my enquiry" }).click();

    await expect(page.getByRole("heading", { name: "We received your enquiry." })).toBeVisible();
    expect(captured.body).not.toBeNull();
    expect(captured.headers?.["idempotency-key"]).toBeUndefined();
    expect(captured.body).not.toHaveProperty("noticeVersion");
    expect(captured.body).not.toHaveProperty("company");
    expect(captured.body).not.toHaveProperty("preferredContactMethod");
    expect(Object.keys(captured.body!).sort()).toEqual([
      "budgetRange",
      "businessType",
      "contentReadiness",
      "email",
      "features",
      "goals",
      "honeypot",
      "idempotencyKey",
      "kind",
      "name",
      "note",
      "pages",
      "privacyNoticeVersion",
      "service",
      "timeline",
    ]);
  });

  test("B4 + E4: mobile 375px zero horizontal overflow (including /start Step 5 review) and >= 44px controls", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const assertMin44 = async () => {
      const tooSmall = await page.evaluate(() => {
        const els = Array.from(
          document.querySelectorAll(
            "form input:not([tabindex='-1']):not(.sr-only), form textarea, form button, form fieldset label"
          )
        );
        return els
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { tag: el.tagName, text: (el.textContent || "").trim().slice(0, 30), h: r.height };
          })
          .filter((item) => item.h > 0 && item.h < 44);
      });
      expect(tooSmall).toEqual([]);
    };

    await page.goto("/contact", { waitUntil: "domcontentloaded" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await assertMin44();

    await page.goto("/start", { waitUntil: "domcontentloaded" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await assertMin44();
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
    await expect(page.getByTestId("brief-review-section")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await assertMin44();
  });

  test("E7 + pre-load: Loading… button & Enter before load make 0 requests on /contact and /start", async ({
    browser,
  }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    let blocked = true;
    const queued: Array<() => Promise<void>> = [];
    const postRequests: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST") postRequests.push(req.url());
    });
    await page.route("**/_next/static/**/*.js", async (route) => {
      if (blocked) {
        queued.push(() => route.continue());
      } else {
        await route.continue();
      }
    });

    await page.goto("/contact", { waitUntil: "commit" });
    const preloadBtn = page.getByTestId("form-preload-button");
    await expect(preloadBtn).toBeVisible();
    await expect(preloadBtn).toHaveAttribute("aria-disabled", "true");
    await expect(preloadBtn).toContainText("Loading…");
    await page.locator('label[for="topic-website_project"]').click();
    await page.locator("#name").press("Enter");
    await preloadBtn.click({ force: true });
    expect(postRequests).toHaveLength(0);

    blocked = false;
    await Promise.all(queued.map((fn) => fn()));
    await expect(page.getByRole("button", { name: "Send my enquiry" })).toBeVisible();
    await expect(page.locator("#topic-website_project")).toBeChecked();

    // Also verify /start pre-load Loading… state + Enter makes 0 requests
    blocked = true;
    queued.length = 0;
    await page.goto("/start", { waitUntil: "commit" });
    const startPreload = page.getByTestId("form-preload-button");
    await expect(startPreload).toBeVisible();
    await page.locator('label[for="businessType-shop_retail"]').click();
    await startPreload.press("Enter");
    await startPreload.click({ force: true });
    expect(postRequests).toHaveLength(0);
    blocked = false;
    await Promise.all(queued.map((fn) => fn()));
    await expect(page.getByTestId("brief-next-button")).toBeVisible();
    await ctx.close();
  });

  test("B5 + C3: /contact 503 shows Form not available (never raw API message) and >= 24px group spacing on /contact & /start", async ({
    page,
  }) => {
    await page.route("**/api/contact", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          error: { code: "SERVICE_UNAVAILABLE", message: "Unavailable" },
        }),
      });
    });

    await page.goto("/contact", { waitUntil: "domcontentloaded" });
    const contactGap = await page.evaluate(() => {
      const form = document.querySelector("form");
      const children = form ? Array.from(form.children) : [];
      // children[0] is honeypot, children[1] may be preview notice or topic fieldset
      const topic = document.querySelector("fieldset");
      const messageWrap = document.querySelector("#message")?.parentElement;
      if (!topic || !messageWrap) return -1;
      const tRect = topic.getBoundingClientRect();
      const mRect = messageWrap.getBoundingClientRect();
      return Math.round(mRect.top - tRect.bottom);
    });
    expect(contactGap).toBeGreaterThanOrEqual(24);

    await page.locator('label[for="topic-business_software"]').click();
    await page.locator("#message").fill("Centralize incoming requests in one workflow.");
    await page.locator("#name").fill("B5 Visitor");
    await page.locator("#email").fill("b5@example.invalid");
    await page.getByRole("button", { name: "Send my enquiry" }).click();

    const alert = page.locator("form [role='alert']");
    await expect(alert).toBeVisible();
    if (process.env.NEXT_PUBLIC_SITE_ENV === "production") {
      await expect(alert).toContainText("Form not available");
      await expect(alert).toContainText("Our enquiry form isn't available right now.");
      await expect(alert).not.toContainText("Unavailable");
    } else {
      await expect(alert).toContainText("Not confirmed yet");
    }

    // C3: /start Step 2 group spacing >= 24px
    await page.goto("/start", { waitUntil: "domcontentloaded" });
    await page.locator('label[for="businessType-shop_retail"]').click();
    await page.getByTestId("brief-next-button").click();
    await expect(page).toHaveURL(/\/start\?step=2$/);
    const startGap = await page.evaluate(() => {
      const fieldsets = Array.from(document.querySelectorAll("fieldset"));
      if (fieldsets.length < 2) return -1;
      return Math.round(
        fieldsets[1].getBoundingClientRect().top - fieldsets[0].getBoundingClientRect().bottom
      );
    });
    expect(startGap).toBeGreaterThanOrEqual(24);
  });
});
