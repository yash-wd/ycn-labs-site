import crypto from "crypto";
import fs from "fs";
import path from "path";
import React from "react";
import { renderToString } from "react-dom/server";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const {
  mockSendEmail,
  mockTransaction,
  mockUpdateSet,
  mockUpdateWhere,
  mockSelectLimit,
  mockUpstashLimit,
} = vi.hoisted(() => ({
  mockSendEmail: vi.fn(),
  mockTransaction: vi.fn(),
  mockUpdateSet: vi.fn(),
  mockUpdateWhere: vi.fn(),
  mockSelectLimit: vi.fn(),
  mockUpstashLimit: vi.fn(),
}));

vi.mock("@upstash/redis", () => ({
  Redis: class MockRedis {
    url: string;
    token: string;
    constructor(opts: { url: string; token: string }) {
      this.url = opts.url;
      this.token = opts.token;
    }
  },
}));

vi.mock("@upstash/ratelimit", () => {
  class MockRatelimit {
    static slidingWindow = vi.fn(() => "sliding-window-stub");
    limit = (...args: unknown[]) => mockUpstashLimit(...args);
  }
  return { Ratelimit: MockRatelimit };
});

vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: (...args: unknown[]) => mockSendEmail(...args),
    };
  },
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
}));

vi.mock("@/lib/db/db", () => ({
  db: {
    transaction: (...args: unknown[]) => mockTransaction(...args),
    update: () => ({ set: mockUpdateSet }),
    select: () => ({
      from: () => ({
        where: () => ({ limit: mockSelectLimit }),
      }),
    }),
  },
}));

import { POST } from "@/app/api/contact/route";
import ContactPage from "@/app/contact/page";
import PrivacyPage, { metadata as privacyMetadata } from "@/app/privacy/page";
import TermsPage, { metadata as termsMetadata } from "@/app/terms/page";
import { Footer } from "@/components/Footer";
import { IMPROVEMENT_GOALS } from "@/components/ContactForm";
import {
  computeNoticeContentSha256,
  verifyImmutableNoticeRecord,
} from "@/lib/contact/acceptance";
import * as noticeRegistry from "@/lib/contact/notices";
import {
  FORM_NOTICE_V1,
  FORM_NOTICE_V1_TEXT,
  FORM_NOTICE_V1_VERSION_ID,
  NONPRODUCTION_NOTICE_ALLOWLIST,
  PREVIEW_ONLY_FORM_MESSAGE,
  PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
  getActiveEnquiryNotice,
  isAllowedNoticeEnvironmentScope,
  parseLocalDatabaseUrl,
  resolveContactFormMode,
} from "@/lib/contact/notices";
import {
  formatOperatorLeadNotification,
  VISITOR_ACK_EMAIL,
} from "@/lib/contact/notification";
import {
  checkRateLimit,
  getRateLimitSecret,
  hashClientIp,
  resetInMemoryRateLimitForTests,
} from "@/lib/security/ratelimit";
import { retryLeadNotification } from "@/lib/db/recovery";
import { enquirySubmissionSchema } from "@/lib/validation/contact";
import { assertTestSeedAllowed } from "@/scripts/seed-test-notice";
import {
  leads,
  privacyNoticeVersions,
  leadConsentEvents,
  leadSubmissionReceipts,
  leadSubmissionClaims,
} from "@/lib/db/schema";

const APPENDIX_A_EXPECTED_TEXT = `Privacy Policy
Version 1 · Draft · Not yet in force

1. Who we are
YCN Labs is the trading name of Yaseen Sayyad, a sole proprietor based in Hyderabad, India. This policy explains how we handle personal information you share with us through this website or when you contact us directly.
Questions about your information: privacy@ycnlabs.com.

2. What we collect
When you send an enquiry through our form, we collect:
- your name and email address;
- your business name, if you give it;
- what happens in your business today, and what you would like to change;
- the type of project and, if you choose to give them, an approximate budget and timeline.
With each enquiry we also record a reference number, its status, whether our notification email was sent, when it was received and updated, and which version of this policy was shown to you.
If you contact us directly by email, WhatsApp or phone, we receive what you send through that service.
Like most websites, our hosting provider automatically records basic technical details of each visit, such as IP address, browser type and time, to run and secure the site.
Our own code sets no cookies. Your browser stores your light or dark theme choice on your device.
We do not ask for passwords, payment details or other sensitive information. Please don't include them.

3. Why we use it
We use your enquiry only to:
- read and reply to it;
- prepare a quote or proposal if you ask for one;
- protect the form from spam and abuse;
- keep a record of what you sent and which notice you saw, so we can show how we handled your information.
We do not sell or rent your information. We do not send you marketing messages because you sent an enquiry. If we ever offer updates, we will ask you separately, and saying no will not affect your enquiry.

4. Protecting the form from abuse
To limit repeated submissions, we turn your IP address into a one-way code using a secret key, and send only that code to our rate-limiting provider, which uses it to count submissions over one hour. We do not store your IP address with your enquiry.
We also keep a one-way fingerprint of each submission so that an accidental repeat does not create a second enquiry. It is kept with your enquiry and deleted with it.

5. Who receives it
We use these service providers. Each receives only what it needs:
- Neon: our database, which stores your enquiry.
- Resend: sends us a notification of your enquiry and tries to send you a short confirmation. If that email fails, your enquiry is still saved.
- Zoho: our business mailbox, where notifications and your direct emails arrive.
- Upstash: rate limiting. It receives only one-way codes, never the content of your enquiry.
- Netlify: hosts this website and keeps standard request logs.
- WhatsApp (Meta): only if you choose to contact us on WhatsApp.
Some of these providers may store data outside India. We do not share your information with anyone else unless the law requires it.

6. How long we keep it
- Enquiries that do not become projects: we review stored enquiries every month and delete those with no meaningful contact for 12 months.
- If you become a client, the records needed for the project, the agreement and tax are kept separately, for as long as the law requires.
- The record of which policy version you saw, and the technical records that link your submission to your enquiry, are kept with your enquiry and deleted with it, unless the law requires us to keep them longer.
- Security and access logs are kept for the period the law requires.
- Your theme choice stays in your browser until you clear it.

7. How we protect it
Only YCN Labs and the service providers listed above can access enquiries. Information sent through this website travels over an encrypted connection (HTTPS). If a security breach affects your information, we will tell you and the authorities as the law requires.

8. Your rights
You can ask us to:
- tell you what information we hold about you and who we shared it with;
- correct, complete or update it;
- delete it, unless the law requires us to keep it;
- stop using it. You can withdraw your agreement as easily as you gave it, by email.
You can also name someone to act for you if you die or cannot act yourself.
Email privacy@ycnlabs.com from the address you used in your enquiry. We may ask you to confirm the request from that address. We reply within the time limits set by law.

9. Grievance Officer and complaints
Grievance Officer: Yaseen Sayyad, privacy@ycnlabs.com. We resolve complaints about how we handle your information within the time limits set by law.
If you are not satisfied with our response, you can complain to the Data Protection Board of India once the Digital Personal Data Protection Act, 2023 gives it that role (from 13 May 2027).

10. Children
YCN Labs works with businesses. Our services are not directed at people under 18. If you are under 18, please do not send us an enquiry.

11. The law and changes to this policy
We handle personal information under India's Information Technology Act, 2000 and its rules and, as its provisions come into force, the Digital Personal Data Protection Act, 2023 and its rules. When this policy changes, we publish a new version with a new number and date, and keep a copy of earlier versions.`;

const APPENDIX_B_NORMALIZED_EXPECTED_TEXT = `Terms of Service
Version 1 · Draft · Not yet in force

1. Who we are
YCN Labs is the trading name of Yaseen Sayyad, a sole proprietor based in Hyderabad, India. Email: hello@ycnlabs.com.

2. This website
This website explains what we do. Interactive examples and the sample businesses shown in them are fictional demonstrations, not real clients. Nothing on this website is an offer or a contract. We try to keep it accurate, but it may contain errors and may change without notice.

3. Guides and articles
Our guides share general information to help you think through decisions. They are not professional, legal or financial advice for your situation.

4. Links to other sites
Links to other websites, including our social media pages, are for convenience. We are not responsible for the content or practices of sites we do not control.

5. Projects
Every project runs under a separate written agreement. It sets out the scope, price, payment milestones, timeline and support. If the agreement and this page differ, the agreement applies.

6. Your part
You provide the content, brand assets and access to your accounts and services that the project needs, and give feedback within the agreed times. You confirm that you have the right to give us that material. Changes to the agreed scope are quoted before we start them.

7. Who owns the finished work
Unless your agreement says otherwise:
- Once you have paid in full, you own the custom code and designs we create for your project.
- Accounts and domains registered for your business stay in your name and under your control.
- We keep ownership of our own reusable tools, components and know-how. Where your project uses them, you receive a licence to use them as part of the delivered work.
- Third-party software, fonts, images and services stay under their own licences.

8. Showing your project
We show your project in our portfolio only with your written permission.

9. Fixes after launch
For 30 days after launch, we fix, free of charge, defects in our own work that do not match the agreed specification. New features, changes, content updates, and problems caused by third-party services or by changes made by others are quoted separately or covered by an optional maintenance plan.

10. Liability
Unless your agreement says otherwise, and to the extent the law allows:
- Our total liability for any claim about a project is limited to the fees you paid us for that project.
- We are not liable for indirect or consequential losses, such as lost profits, revenue, business or data.
- Nothing in these terms limits any liability that the law does not allow to be limited.

11. Law, disputes and notices
These terms and every project agreement are governed by the laws of India. If a dispute arises, we will first try to settle it by discussion. If that fails, the courts at Hyderabad, Telangana have exclusive jurisdiction, subject to applicable law.
Legal notices: email hello@ycnlabs.com, or send them to the postal address given in your project agreement.

12. Changes to these terms
When these terms change, we publish a new version with a new number and date. Signed agreements are not changed by updates to this page.`;

function extractLinesFromRenderedLegalHtml(html: string): string[] {
  const decoded = html
    .replace(/<h1[^>]*>/g, "\n")
    .replace(/<h2[^>]*>/g, "\n")
    .replace(/<p[^>]*>/g, "\n")
    .replace(/<li[^>]*>/g, "\n")
    .replace(/<\/(?:h1|h2|p|li|section|ul|div|article)>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

  return decoded
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

describe("YCN-FULL-V1-ENQUIRY-01B Verification Suite", () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimitForTests();
    process.env.NEXT_PUBLIC_SITE_ENV = "test";
    process.env.DATABASE_URL = "postgres://127.0.0.1:5432/ycn_test";
    process.env.RATE_LIMIT_HASH_SECRET = "synthetic-test-secret-at-least-32-chars";
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.LEAD_DESTINATION_EMAIL = "hello@ycnlabs.com";
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    mockUpdateSet.mockReturnValue({ where: mockUpdateWhere });
    mockUpdateWhere.mockResolvedValue({ rowCount: 1 });
    mockSelectLimit.mockResolvedValue([]);
    mockSendEmail.mockResolvedValue({ data: { id: "email_ok" }, error: null });
    mockUpstashLimit.mockResolvedValue({
      success: true,
      limit: 5,
      remaining: 4,
      reset: Date.now() + 3600_000,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv)) delete process.env[k];
    }
    Object.assign(process.env, savedEnv);
  });

  it("B02: notice registry immutability, strict allowlist = ['test'], zero v1 rows in SQL migrations/bootstrap", () => {
    expect(NONPRODUCTION_NOTICE_ALLOWLIST).toEqual(["test"]);
    expect(FORM_NOTICE_V1.scope).toBe("nonproduction");
    expect(computeNoticeContentSha256(FORM_NOTICE_V1_TEXT)).toBe(FORM_NOTICE_V1.sha256);

    // Exact matrix
    expect(getActiveEnquiryNotice("test")?.versionId).toBe(FORM_NOTICE_V1_VERSION_ID);
    for (const refusedEnv of [
      undefined,
      "",
      " ",
      "production",
      "staging",
      "development",
      "preview",
      "Test",
      "TEST",
      "prod",
      "production ",
      "test ",
      "stg",
    ]) {
      expect(getActiveEnquiryNotice(refusedEnv), String(refusedEnv)).toBeNull();
    }

    expect(resolveContactFormMode("production").mode).toBe("production_unavailable");
    expect(resolveContactFormMode("test").mode).toBe("active");
    expect(resolveContactFormMode("staging").mode).toBe("preview");
    expect(resolveContactFormMode("development").mode).toBe("preview");
    expect(resolveContactFormMode(undefined).mode).toBe("preview");
    expect(resolveContactFormMode("Test").mode).toBe("preview");

    process.env.NEXT_PUBLIC_SITE_ENV = "production";
    const prodHtml = renderToString(React.createElement(ContactPage));
    expect(prodHtml).toContain(PRODUCTION_FORM_UNAVAILABLE_MESSAGE.replace(/'/g, "&#x27;"));
    process.env.NEXT_PUBLIC_SITE_ENV = "staging";
    const stagingHtml = renderToString(React.createElement(ContactPage));
    expect(stagingHtml).toContain(PREVIEW_ONLY_FORM_MESSAGE);
    process.env.NEXT_PUBLIC_SITE_ENV = "test";

    expect(isAllowedNoticeEnvironmentScope("production", "nonproduction")).toBe(false);
    expect(isAllowedNoticeEnvironmentScope("test", "nonproduction")).toBe(true);
    expect(isAllowedNoticeEnvironmentScope("test", "production")).toBe(false);
    expect(isAllowedNoticeEnvironmentScope("staging", "nonproduction")).toBe(false);

    // Verify verifyImmutableNoticeRecord rejects nonproduction notice when expectedEnvironmentScope = "production"
    const now = new Date("2026-12-07T12:00:00Z");
    const check = verifyImmutableNoticeRecord(
      {
        noticeVersionId: FORM_NOTICE_V1_VERSION_ID,
        noticeType: "enquiry",
        environmentScope: "nonproduction",
        status: "published_immutable",
        defaultEnquiryBasisCode: "voluntary_provision",
        coversEnquiryProcessing: true,
        coversProductUpdatesEmail: false,
        contentSnapshot: FORM_NOTICE_V1_TEXT,
        contentSha256: FORM_NOTICE_V1.sha256,
        publishedAt: new Date("2026-12-07T00:00:00Z"),
        effectiveAt: new Date("2026-12-07T00:00:00Z"),
        supersededAt: null,
        ownerApprovedBy: "Owner",
        ownerApprovedAt: new Date("2026-12-07T00:00:00Z"),
      },
      "enquiry_processing",
      now,
      { expectedEnvironmentScope: "production" }
    );
    expect(check.valid).toBe(false);

    // No v1 notice rows in any migration or bootstrap file, and 0004/bootstrap/schema default environment_scope to 'nonproduction' (C3)
    const migrationsDir = path.join(process.cwd(), "lib", "db", "migrations");
    for (const file of fs.readdirSync(migrationsDir)) {
      const sqlContent = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      expect(sqlContent).not.toContain(FORM_NOTICE_V1_VERSION_ID);
      expect(sqlContent).not.toContain(FORM_NOTICE_V1_TEXT);
      expect(sqlContent.toUpperCase()).not.toMatch(/INSERT\s+INTO\s+PRIVACY_NOTICE_VERSIONS/);
    }
    const migration0004 = fs.readFileSync(path.join(migrationsDir, "0004_notice_scope.sql"), "utf8");
    const bootstrapSql = fs.readFileSync(path.join(migrationsDir, "STAGING_BOOTSTRAP_ALL.sql"), "utf8");
    const schemaTs = fs.readFileSync(path.join(process.cwd(), "lib", "db", "schema.ts"), "utf8");
    expect(migration0004).toContain("DEFAULT 'nonproduction'");
    expect(migration0004).not.toContain("DEFAULT 'production'");
    expect(bootstrapSql).toContain("environment_scope TEXT NOT NULL DEFAULT 'nonproduction'");
    expect(bootstrapSql).not.toContain("environment_scope TEXT NOT NULL DEFAULT 'production'");
    expect(schemaTs).toContain('environmentScope: text("environment_scope").default("nonproduction").notNull()');
    expect(privacyNoticeVersions.environmentScope.default).toBe("nonproduction");
  });

  it("B02/B03 & Amendment 8 §2: enforces DATABASE_URL local host guard, rejects forged notice/basis/timestamp, refuses missing 0003/0004 tables with zero legacy fallback", async () => {
    expect(parseLocalDatabaseUrl("postgres://127.0.0.1:5432/ycn_test").allowed).toBe(true);
    expect(parseLocalDatabaseUrl("postgresql://localhost:5432/ycn_test").allowed).toBe(true);
    expect(parseLocalDatabaseUrl("postgres://[::1]:5432/ycn_test").allowed).toBe(true);
    expect(parseLocalDatabaseUrl(undefined).allowed).toBe(false);
    expect(parseLocalDatabaseUrl("").allowed).toBe(false);
    expect(parseLocalDatabaseUrl("not-a-url").allowed).toBe(false);
    expect(parseLocalDatabaseUrl("http://127.0.0.1:5432/db").allowed).toBe(false);
    expect(parseLocalDatabaseUrl("postgres://ep-demo.ap-south-1.aws.neon.tech/neondb").allowed).toBe(false);
    // C2: query string host / hostaddr overrides (any case) are strictly refused
    for (const queryOverrideUrl of [
      "postgres://127.0.0.1:5432/ycn_test?host=evil.example.com",
      "postgres://localhost:5432/ycn_test?HOST=127.0.0.1",
      "postgres://127.0.0.1:5432/ycn_test?sslmode=disable&hostaddr=203.0.113.10",
      "postgres://[::1]:5432/ycn_test?HostAddr=127.0.0.1",
    ]) {
      expect(parseLocalDatabaseUrl(queryOverrideUrl).allowed).toBe(false);
      expect(() =>
        assertTestSeedAllowed({
          NODE_ENV: "test",
          NEXT_PUBLIC_SITE_ENV: "test",
          DATABASE_URL: queryOverrideUrl,
        })
      ).toThrow();
    }

    const basePayload = {
      name: "Asha Rao",
      email: "asha@example.invalid",
      projectType: "Not sure yet — need guidance on the right digital format",
      whatHappensToday: "WhatsApp enquiries get lost.",
      whatToChange: "Track every enquiry cleanly.",
      privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
    };

    // Unset DB URL in test -> 503 before TX
    delete process.env.DATABASE_URL;
    const unsetRes = await POST(
      new Request("http://127.0.0.1:3005/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(basePayload),
      })
    );
    expect(unsetRes.status).toBe(503);
    expect(mockTransaction).not.toHaveBeenCalled();

    // Non-local DB URL in test -> 503 before TX
    process.env.DATABASE_URL = "postgres://example.com:5432/prod_db";
    const remoteRes = await POST(
      new Request("http://127.0.0.1:3005/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(basePayload),
      })
    );
    expect(remoteRes.status).toBe(503);
    expect(mockTransaction).not.toHaveBeenCalled();

    // C2: query-string host/hostaddr override in DATABASE_URL -> API refuses with 503 before TX
    for (const overrideUrl of [
      "postgres://127.0.0.1:5432/ycn_test?host=evil.example.com",
      "postgres://localhost:5432/ycn_test?HostAddr=203.0.113.10",
    ]) {
      resetInMemoryRateLimitForTests();
      process.env.DATABASE_URL = overrideUrl;
      const overrideRes = await POST(
        new Request("http://127.0.0.1:3005/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(basePayload),
        })
      );
      expect(overrideRes.status).toBe(503);
      expect(mockTransaction).not.toHaveBeenCalled();
    }

    // Local DB restored -> forged notice/basis/action/timestamp refused before TX
    process.env.DATABASE_URL = "postgres://127.0.0.1:5432/ycn_test";
    for (const forgedPayload of [
      { ...basePayload, privacyNoticeVersion: "ycn-prod-v2-forged" },
      { ...basePayload, processingBasisCode: "consent" },
      { ...basePayload, eventAction: "granted" },
      { ...basePayload, occurredAt: "2025-01-01T00:00:00Z" },
      { ...basePayload, capturedAt: "2025-01-01T00:00:00Z" },
      { ...basePayload, unknownExtraField: "forged" },
    ]) {
      resetInMemoryRateLimitForTests();
      const forgedRes = await POST(
        new Request("http://127.0.0.1:3005/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(forgedPayload),
        })
      );
      expect(forgedRes.status).toBe(400);
      expect(mockTransaction).not.toHaveBeenCalled();
    }

    // Missing 0003/0004 tables (relation/column missing) -> 503, zero emails, zero legacy fallback
    mockTransaction.mockRejectedValueOnce(new Error('relation "privacy_notice_versions" does not exist'));
    const missingTableRes = await POST(
      new Request("http://127.0.0.1:3005/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(basePayload),
      })
    );
    expect(missingTableRes.status).toBe(503);
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("B05: enforces 5/1h keyed HMAC rate-limit in unconfigured fallback and fails closed on missing production secret", async () => {
    const reqForIp = (ip: string) =>
      new Request("http://127.0.0.1:3005/api/contact", {
        headers: { "x-forwarded-for": ip },
      });

    const ip = "203.0.113.77";
    const t0 = Date.UTC(2026, 11, 7, 12, 0, 0);
    const hmac = hashClientIp(reqForIp(ip));
    expect(hmac).toHaveLength(64);
    expect(hmac).not.toContain(ip);
    expect(hmac).not.toBe(crypto.createHash("sha256").update(ip).digest("hex"));

    for (let i = 0; i < 5; i++) {
      const r = await checkRateLimit(reqForIp(ip), "contact", { now: t0 + i * 1000 });
      expect(r.success).toBe(true);
      expect(r.limit).toBe(5);
    }

    const blocked = await checkRateLimit(reqForIp(ip), "contact", { now: t0 + 10_000 });
    expect(blocked.success).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.resetSeconds).toBeGreaterThan(3500);

    // Distinct IP remains independent
    const otherIp = await checkRateLimit(reqForIp("203.0.113.88"), "contact", { now: t0 + 10_000 });
    expect(otherIp.success).toBe(true);

    // Window expiry restores quota
    const afterWindow = await checkRateLimit(reqForIp(ip), "contact", { now: t0 + 3600_001 });
    expect(afterWindow.success).toBe(true);

    // Missing secret fails closed in production
    delete process.env.RATE_LIMIT_HASH_SECRET;
    process.env.NEXT_PUBLIC_SITE_ENV = "production";
    expect(() => getRateLimitSecret()).toThrow(/RATE_LIMIT_HASH_SECRET is required/);

    process.env.NEXT_PUBLIC_SITE_ENV = "test";
    process.env.RATE_LIMIT_HASH_SECRET = "too-short";
    expect(() => getRateLimitSecret()).toThrow(/at least 16/);
  });

  it("B07 & Q1: enforces server field bounds and preserves exact Q1 labels and stored values", () => {
    expect(IMPROVEMENT_GOALS).toEqual([
      { id: "get-found", label: "Get found", value: "Help customers find my business (Websites & presence)" },
      { id: "enquiries-bookings", label: "Enquiries/bookings/orders", value: "Make enquiries, bookings or orders easier (Customer journeys)" },
      { id: "manual-work", label: "Less manual work", value: "Reduce repetitive work (Business systems & automation)" },
      { id: "build-product", label: "Build a product", value: "Build a software product (web application)" },
      { id: "something-else", label: "Something else", value: "Custom software / Specific operational system" },
      { id: "not-sure", label: "Not sure", value: "Not sure yet — need guidance on the right digital format" },
    ]);

    const base = {
      name: "Asha Rao",
      email: "asha@example.invalid",
      projectType: IMPROVEMENT_GOALS[5].value,
      whatToChange: "1234567890", // exactly 10 chars (valid)
      privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
    };
    expect(enquirySubmissionSchema.safeParse(base).success).toBe(true);
    expect(enquirySubmissionSchema.safeParse({ ...base, whatToChange: "123456789" }).success).toBe(false);
    expect(enquirySubmissionSchema.safeParse({ ...base, whatToChange: "a".repeat(2501) }).success).toBe(false);
    expect(enquirySubmissionSchema.safeParse({ ...base, whatHappensToday: "b".repeat(2501) }).success).toBe(false);
  });

  it("B01 & Amendment 8 §3 (R2 production send verification): visitor acknowledgement contains zero visitor text, sends once, and never fails accepted enquiry", async () => {
    process.env.NEXT_PUBLIC_SITE_ENV = "production";
    process.env.UPSTASH_REDIS_REST_URL = "https://example-upstash.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash_test_token_value";
    vi.spyOn(noticeRegistry, "getActiveEnquiryNotice").mockImplementation((env) =>
      env === "production"
        ? {
            ...FORM_NOTICE_V1,
            scope: "production",
          }
        : null
    );

    expect(VISITOR_ACK_EMAIL.subject).toBe("We received your enquiry — YCN Labs");
    expect(VISITOR_ACK_EMAIL.text).toBe(
      "Hello,\n\nThank you for contacting YCN Labs. We have received your enquiry.\n\nIf you did not send it, you can ignore this email.\n\nYaseen\nYCN Labs"
    );

    const sentinelName = "UNIQUE_VISITOR_NAME_SENTINEL";
    const sentinelCompany = "UNIQUE_COMPANY_SENTINEL";
    const sentinelToday = "UNIQUE_TODAY_SENTINEL";
    const sentinelChange = "UNIQUE_CHANGE_SENTINEL_OVER_10_CHARS";

    mockTransaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        execute: vi.fn().mockResolvedValue([]),
        select: () => ({
          from: (table: unknown) => ({
            where: () => {
              if (table === privacyNoticeVersions) {
                return {
                  limit: () => ({
                    for: async () => [
                      {
                        noticeVersionId: FORM_NOTICE_V1_VERSION_ID,
                        noticeType: "enquiry",
                        environmentScope: "production",
                        status: "published_immutable",
                        defaultEnquiryBasisCode: "voluntary_provision",
                        coversEnquiryProcessing: true,
                        coversProductUpdatesEmail: false,
                        contentSnapshot: FORM_NOTICE_V1_TEXT,
                        contentSha256: FORM_NOTICE_V1.sha256,
                        publishedAt: new Date("2026-12-07T00:00:00Z"),
                        effectiveAt: new Date("2026-12-07T00:00:00Z"),
                        supersededAt: null,
                        ownerApprovedBy: "Owner",
                        ownerApprovedAt: new Date("2026-12-07T00:00:00Z"),
                      },
                    ],
                  }),
                };
              }
              if (table === leadSubmissionReceipts || table === leads || table === leadSubmissionClaims) {
                return { limit: async () => [] };
              }
              return { limit: async () => [] };
            },
          }),
        }),
        insert: (table: unknown) => ({
          values: () => {
            if (table === leads) {
              return { onConflictDoNothing: () => ({ returning: async () => [{ leadId: "lead_ack_test" }] }) };
            }
            if (table === leadSubmissionClaims) {
              return { onConflictDoUpdate: () => ({ returning: async () => [{ id: 1, leadId: "lead_ack_test" }] }) };
            }
            if (table === leadConsentEvents || table === leadSubmissionReceipts) {
              return Promise.resolve([]);
            }
            return Promise.resolve([]);
          },
        }),
      })
    );

    mockSendEmail
      .mockResolvedValueOnce({ data: { id: "owner_mail_1" }, error: null })
      .mockRejectedValueOnce(new Error("Ack email failed"));

    const res = await POST(
      new Request("https://ycnlabs.com/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-nf-client-connection-ip": "203.0.113.55",
        },
        body: JSON.stringify({
          name: sentinelName,
          email: "visitor@example.invalid",
          company: sentinelCompany,
          projectType: IMPROVEMENT_GOALS[5].value,
          budget: "UNIQUE_BUDGET_SENTINEL",
          timeline: "Flexible",
          whatHappensToday: sentinelToday,
          whatToChange: sentinelChange,
          privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
          idempotencyKey: "66666666-6666-4666-8666-666666666666",
        }),
      })
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.accepted).toBe(true);
    expect(json.data.acknowledgementSent).toBe(false);
    expect(mockSendEmail).toHaveBeenCalledTimes(2);

    const ownerMail = mockSendEmail.mock.calls[0][0];
    expect(ownerMail.text).toContain(sentinelToday);
    expect(ownerMail.text).toContain(sentinelChange);

    const ackMail = mockSendEmail.mock.calls[1][0];
    expect(ackMail.replyTo).toBe("hello@ycnlabs.com");
    const ackCombined = `${ackMail.subject}\n${ackMail.text}`;
    expect(ackCombined).not.toContain(sentinelName);
    expect(ackCombined).not.toContain(sentinelCompany);
    expect(ackCombined).not.toContain(sentinelToday);
    expect(ackCombined).not.toContain(sentinelChange);
    expect(ackCombined).not.toContain("UNIQUE_BUDGET_SENTINEL");
    expect(ackCombined).not.toContain("Flexible");

    // Notification + retry formatter includes split answers cleanly
    const formatted = formatOperatorLeadNotification({
      leadId: "lead_1",
      name: "Asha",
      email: "asha@example.invalid",
      whatHappensToday: "Orders via chat",
      whatToChange: "One inbox",
    });
    expect(formatted.usesSplitFields).toBe(true);
    expect(formatted.text).toContain("Orders via chat");
    expect(formatted.text).toContain("One inbox");

    mockSelectLimit.mockResolvedValueOnce([
      {
        leadId: "lead_retry_split",
        name: "Asha",
        email: "asha@example.invalid",
        company: null,
        projectType: IMPROVEMENT_GOALS[0].value,
        budget: null,
        timeline: null,
        preferredContactMethod: null,
        whatHappensToday: "Manual register",
        whatToChange: "Shared sheet replacement",
        message: null,
        notificationAttempts: 0,
        notificationStatus: "failed",
      },
    ]);
    mockSendEmail.mockResolvedValueOnce({ data: { id: "retry_mail" }, error: null });
    const retryRes = await retryLeadNotification("lead_retry_split");
    expect(retryRes.success).toBe(true);
    expect(mockSendEmail.mock.calls[2][0].text).toContain("Manual register");
    expect(mockSendEmail.mock.calls[2][0].text).toContain("Shared sheet replacement");
  });

  it("M13-CODE-02 R1/R2: non-production skips Resend cleanly even with RESEND_API_KEY set and records 'skipped'", async () => {
    process.env.NEXT_PUBLIC_SITE_ENV = "test";
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.LEAD_DESTINATION_EMAIL = "hello@ycnlabs.com";

    mockTransaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        execute: vi.fn().mockResolvedValue([]),
        select: () => ({
          from: (table: unknown) => ({
            where: () => {
              if (table === privacyNoticeVersions) {
                return {
                  limit: () => ({
                    for: async () => [
                      {
                        noticeVersionId: FORM_NOTICE_V1_VERSION_ID,
                        noticeType: "enquiry",
                        environmentScope: "nonproduction",
                        status: "published_immutable",
                        defaultEnquiryBasisCode: "voluntary_provision",
                        coversEnquiryProcessing: true,
                        coversProductUpdatesEmail: false,
                        contentSnapshot: FORM_NOTICE_V1_TEXT,
                        contentSha256: FORM_NOTICE_V1.sha256,
                        publishedAt: new Date("2026-12-07T00:00:00Z"),
                        effectiveAt: new Date("2026-12-07T00:00:00Z"),
                        supersededAt: null,
                        ownerApprovedBy: "Owner",
                        ownerApprovedAt: new Date("2026-12-07T00:00:00Z"),
                      },
                    ],
                  }),
                };
              }
              return { limit: async () => [] };
            },
          }),
        }),
        insert: (table: unknown) => ({
          values: () => {
            if (table === leads) {
              return { onConflictDoNothing: () => ({ returning: async () => [{ leadId: "lead_nonprod_skip" }] }) };
            }
            if (table === leadSubmissionClaims) {
              return { onConflictDoUpdate: () => ({ returning: async () => [{ id: 1, leadId: "lead_nonprod_skip" }] }) };
            }
            return Promise.resolve([]);
          },
        }),
      })
    );

    const res = await POST(
      new Request("http://127.0.0.1:3005/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Asha Rao",
          email: "asha@example.invalid",
          projectType: IMPROVEMENT_GOALS[5].value,
          whatHappensToday: "Orders via chat.",
          whatToChange: "One inbox cleanly.",
          privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
          idempotencyKey: "77777777-7777-4777-8777-777777777777",
        }),
      })
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data.accepted).toBe(true);
    expect(json.data.acknowledgementSent).toBe(false);
    expect(mockSendEmail).not.toHaveBeenCalled();
    expect(mockUpdateSet).toHaveBeenCalledWith(
      expect.objectContaining({ notificationStatus: "skipped" })
    );

    const retryRes = await retryLeadNotification("lead_nonprod_skip");
    expect(retryRes).toEqual({
      success: false,
      leadId: "lead_nonprod_skip",
      reason: "NON_PRODUCTION_EMAIL_SKIPPED",
      error: "Email delivery is disabled outside production",
    });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("B09: seed-test-notice guard requires exact env 'test' AND local database host", () => {
    expect(
      assertTestSeedAllowed({
        NODE_ENV: "test",
        NEXT_PUBLIC_SITE_ENV: "test",
        DATABASE_URL: "postgres://127.0.0.1:5432/ycn_test",
      })
    ).toEqual({ siteEnv: "test", databaseHost: "127.0.0.1" });

    for (const badEnv of ["development", "staging", "production", undefined, "", "Test"]) {
      expect(() =>
        assertTestSeedAllowed({
          NODE_ENV: "test",
          ...(badEnv !== undefined ? { NEXT_PUBLIC_SITE_ENV: badEnv } : {}),
          DATABASE_URL: "postgres://127.0.0.1:5432/ycn_test",
        })
      ).toThrow();
    }

    for (const badDb of [
      undefined,
      "",
      "postgres://ep-prod.neon.tech/ycn",
      "postgres://user:pass@db.example.com:5432/app",
    ]) {
      expect(() =>
        assertTestSeedAllowed({
          NODE_ENV: "test",
          NEXT_PUBLIC_SITE_ENV: "test",
          ...(badDb !== undefined ? { DATABASE_URL: badDb } : {}),
        })
      ).toThrow();
    }
  });

  it("B08: /privacy and /terms match Appendices verbatim (modulo §3I header), contain noindex, footer links, and keep Draft status in production", () => {
    process.env.NEXT_PUBLIC_SITE_ENV = "production";

    const privacyHtml = renderToString(React.createElement(PrivacyPage));
    const termsHtml = renderToString(React.createElement(TermsPage));
    const footerHtml = renderToString(React.createElement(Footer));

    const renderedPrivacyText = extractLinesFromRenderedLegalHtml(privacyHtml).join("\n");
    const expectedPrivacyCanonical = APPENDIX_A_EXPECTED_TEXT.split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
    expect(renderedPrivacyText).toBe(expectedPrivacyCanonical);
    expect(computeNoticeContentSha256(renderedPrivacyText)).toBe(computeNoticeContentSha256(expectedPrivacyCanonical));
    expect(renderedPrivacyText).not.toContain("[");

    const renderedTermsText = extractLinesFromRenderedLegalHtml(termsHtml).join("\n");
    const expectedTermsCanonical = APPENDIX_B_NORMALIZED_EXPECTED_TEXT.split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
    expect(renderedTermsText).toBe(expectedTermsCanonical);
    expect(computeNoticeContentSha256(renderedTermsText)).toBe(computeNoticeContentSha256(expectedTermsCanonical));

    expect(privacyHtml).toContain("Version 1 · Draft · Not yet in force");
    expect(termsHtml).toContain("Version 1 · Draft · Not yet in force");
    expect(privacyHtml).not.toContain("In force from");
    expect(termsHtml).not.toContain("In force from");
    expect(termsHtml).not.toContain("Draft [date]");

    expect(privacyMetadata.robots).toEqual({ index: false, follow: true });
    expect(termsMetadata.robots).toEqual({ index: false, follow: true });
    expect(footerHtml).toContain('href="/privacy"');
    expect(footerHtml).toContain('href="/terms"');
  });
});
