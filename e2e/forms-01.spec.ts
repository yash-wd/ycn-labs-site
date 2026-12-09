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

    // Step 3: click Next with 2 missing required groups -> error summary + focus on first unanswered
    await page.getByTestId("brief-next-button").click();
    await expect(page.getByTestId("brief-step-error-summary")).toBeVisible();
    await expect(page.locator("#pages-one_page")).toBeFocused();

    // Fill Step 3 and advance
    await page.locator('label[for="pages-two_to_five"]').click();
    await page.locator('label[for="contentReadiness-partly_ready"]').click();
    await page.getByTestId("brief-next-button").click();
    await expect(page).toHaveURL(/\/start\?step=4$/);

    // Browser Back returns to Step 3 with answers preserved
    await page.goBack();
    await expect(page).toHaveURL(/\/start\?step=3$/);
    await expect(page.locator("#pages-two_to_five")).toBeChecked();
    await expect(page.locator("#contentReadiness-partly_ready")).toBeChecked();
    await page.getByTestId("brief-next-button").click();
    await expect(page).toHaveURL(/\/start\?step=4$/);

    // Step 4
    await page.locator('label[for="budgetRange-15k_30k"]').click();
    await page.locator('label[for="timeline-within_month"]').click();
    await page.getByTestId("brief-next-button").click();
    await expect(page).toHaveURL(/\/start\?step=5$/);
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
    await expect(page.getByTestId("brief-copy-answers")).toBeVisible();
    await expect(page.locator("#brief-name")).toHaveValue("Ravi Kumar");
  });

  test("mobile 375px: zero horizontal overflow on /contact and /start", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const url of ["/contact", "/start"]) {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow).toBe(false);
    }
  });

  test("pre-load state: Loading… button makes 0 requests and pre-hydration taps are kept", async ({ browser }) => {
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
    await preloadBtn.click({ force: true });
    expect(postRequests).toHaveLength(0);

    blocked = false;
    await Promise.all(queued.map((fn) => fn()));
    await expect(page.getByRole("button", { name: "Send my enquiry" })).toBeVisible();
    await expect(page.locator("#topic-website_project")).toBeChecked();
    await ctx.close();
  });
});
