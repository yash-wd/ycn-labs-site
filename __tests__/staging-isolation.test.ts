import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import ContactPage from "@/app/contact/page";
import * as notices from "@/lib/contact/notices";
import {
  FORM_NOTICE_V1,
  FORM_NOTICE_V1_TEXT,
  FORM_NOTICE_V1_VERSION_ID,
  PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
} from "@/lib/contact/notices";
import {
  leads,
  privacyNoticeVersions,
  leadSubmissionReceipts,
  leadSubmissionClaims,
} from "@/lib/db/schema";

const mockExecute = vi.fn();
const mockReceiptLookupLimit = vi.fn();
const mockLegacyLeadLookupLimit = vi.fn();
const mockNoticeLookupFor = vi.fn();
const mockClaimLookupLimit = vi.fn();
const mockLeadInsertReturning = vi.fn();
const mockConsentValues = vi.fn();
const mockClaimReturning = vi.fn();
const mockReceiptValues = vi.fn();

const mockUpdate = vi.fn();
const mockSet = vi.fn();
const mockWhere = vi.fn();

const validSeededNotice = {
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
  ownerApprovedBy: "Seat #1 / Owner Draft Notice v1",
  ownerApprovedAt: new Date("2026-12-07T00:00:00Z"),
};

function makeTx() {
  return {
    execute: (...args: unknown[]) => mockExecute(...args),
    select: () => ({
      from: (table: unknown) => ({
        where: () => {
          if (table === privacyNoticeVersions) {
            return { limit: () => ({ for: () => mockNoticeLookupFor() }) };
          }
          if (table === leadSubmissionReceipts) {
            return { limit: () => mockReceiptLookupLimit() };
          }
          if (table === leads) {
            return { limit: () => mockLegacyLeadLookupLimit() };
          }
          if (table === leadSubmissionClaims) {
            return { limit: () => mockClaimLookupLimit() };
          }
          return { limit: async () => [] };
        },
      }),
    }),
    insert: (table: unknown) => ({
      values: (...args: unknown[]) => {
        if (table === leads) {
          return { onConflictDoNothing: () => ({ returning: () => mockLeadInsertReturning(...args) }) };
        }
        if (table === leadSubmissionClaims) {
          return { onConflictDoUpdate: () => ({ returning: () => mockClaimReturning(...args) }) };
        }
        if (table === leadSubmissionReceipts) {
          return mockReceiptValues(...args);
        }
        return mockConsentValues(...args);
      },
    }),
  };
}

vi.mock("@/lib/db/db", () => ({
  db: {
    transaction: async (cb: (tx: ReturnType<typeof makeTx>) => Promise<unknown>) =>
      cb(makeTx()),
    update: (...args: unknown[]) => mockUpdate(...args),
  },
}));

const mockCheckRateLimit = vi.fn();
vi.mock("@/lib/security/ratelimit", () => ({
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  getRateLimitSecret: () => "synthetic-test-secret-at-least-32-chars",
}));

const mockSendEmail = vi.fn();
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

import { POST } from "@/app/api/contact/route";

function createValidRequest(): Request {
  const payload = {
    name: "Test Customer",
    email: "customer@example.com",
    company: "Test Co",
    projectType: "Build a software product (web application)",
    budget: "Not sure yet",
    timeline: "Not sure yet",
    whatHappensToday: "Manual orders.",
    whatToChange: "Automated portal for order follow-up.",
    privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
    honeypot: "",
    idempotencyKey: "123e4567-e89b-12d3-a456-426614174000",
  };

  return new Request("http://127.0.0.1:3005/api/contact", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": "198.51.100.1",
    },
    body: JSON.stringify(payload),
  });
}

describe("Staging & Production Fail-Closed Contact Isolation (Amendment 8)", () => {
  const originalSiteEnv = process.env.NEXT_PUBLIC_SITE_ENV;
  const originalEnv = process.env.NEXT_PUBLIC_ENV;
  const originalDbUrl = process.env.DATABASE_URL;
  const originalResendKey = process.env.RESEND_API_KEY;
  const originalDestEmail = process.env.LEAD_DESTINATION_EMAIL;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_SITE_ENV;
    delete process.env.NEXT_PUBLIC_ENV;
    process.env.DATABASE_URL = "postgres://127.0.0.1:5432/ycn_test";
    process.env.RESEND_API_KEY = "re_test_dummy";
    process.env.LEAD_DESTINATION_EMAIL = "hello@ycnlabs.com";

    mockCheckRateLimit.mockResolvedValue({ success: true, limit: 5, remaining: 4, resetSeconds: 3600 });
    mockExecute.mockResolvedValue([]);
    mockReceiptLookupLimit.mockResolvedValue([]);
    mockLegacyLeadLookupLimit.mockResolvedValue([]);
    mockNoticeLookupFor.mockResolvedValue([validSeededNotice]);
    mockClaimLookupLimit.mockResolvedValue([]);
    mockLeadInsertReturning.mockResolvedValue([{ leadId: "lead_test_01" }]);
    mockConsentValues.mockResolvedValue([]);
    mockClaimReturning.mockResolvedValue([{ id: 1, leadId: "lead_test_01" }]);
    mockReceiptValues.mockResolvedValue([]);
    mockUpdate.mockReturnValue({ set: mockSet });
    mockSet.mockReturnValue({ where: mockWhere });
    mockWhere.mockResolvedValue([]);
    mockSendEmail.mockResolvedValue({ data: { id: "email_test_01" }, error: null });
  });

  afterEach(() => {
    if (originalSiteEnv !== undefined) process.env.NEXT_PUBLIC_SITE_ENV = originalSiteEnv;
    else delete process.env.NEXT_PUBLIC_SITE_ENV;
    if (originalEnv !== undefined) process.env.NEXT_PUBLIC_ENV = originalEnv;
    else delete process.env.NEXT_PUBLIC_ENV;
    if (originalDbUrl !== undefined) process.env.DATABASE_URL = originalDbUrl;
    else delete process.env.DATABASE_URL;
    if (originalResendKey !== undefined) process.env.RESEND_API_KEY = originalResendKey;
    else delete process.env.RESEND_API_KEY;
    if (originalDestEmail !== undefined) process.env.LEAD_DESTINATION_EMAIL = originalDestEmail;
    else delete process.env.LEAD_DESTINATION_EMAIL;
  });

  describe("Fail-Closed Boundary: Preview & Unconfigured Environments Refuse Submissions", () => {
    it("1. Unset environment: refuses submissions with 503 and zero side-effects", async () => {
      delete process.env.NEXT_PUBLIC_SITE_ENV;
      delete process.env.NEXT_PUBLIC_ENV;

      const req = createValidRequest();
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(503);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
      expect(json.error.message).toBe("Preview only. Enquiries are switched off here, so nothing will be sent.");
      expect(json).not.toHaveProperty("data");
      expect(json).not.toHaveProperty("leadId");
      expect(json.error).not.toHaveProperty("accepted");

      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockCheckRateLimit).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("2. Explicit staging environment: refuses submissions with 503 and zero side-effects", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "staging";

      const req = createValidRequest();
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(503);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockCheckRateLimit).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("3. Explicit preview environment: refuses submissions with 503", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "preview";

      const req = createValidRequest();
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(503);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("4. Development, misspelled, and unexpected values fail closed with 503", async () => {
      const nonAcceptingValues = ["prod", "Production", "stg", "development", "local", "preview-123", "Test", "TEST"];

      for (const val of nonAcceptingValues) {
        process.env.NEXT_PUBLIC_SITE_ENV = val;
        const req = createValidRequest();
        const res = await POST(req);
        const json = await res.json();

        expect(res.status).toBe(503);
        expect(json.success).toBe(false);
        expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
      }

      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockCheckRateLimit).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("5. Response never claims durable acceptance or returns fake receipts in non-production", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "staging";

      const req = createValidRequest();
      const res = await POST(req);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.accepted).toBeUndefined();
      expect(json?.data?.accepted).toBeUndefined();
      expect(json?.leadId).toBeUndefined();
    });

    it("6. Direct HTTP POST with arbitrary headers cannot bypass non-production refusal", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "staging";

      const bypassAttempts: Record<string, string>[] = [
        { "x-bypass": "true" },
        { "x-preview-mode": "false" },
        { "authorization": "Bearer dummy" },
        { "cookie": "admin=1" },
      ];

      for (const headers of bypassAttempts) {
        const req = new Request("http://127.0.0.1:3005/api/contact", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...headers,
          },
          body: JSON.stringify({ name: "Bypass", email: "test@example.com", whatToChange: "test message here" }),
        });

        const res = await POST(req);
        expect(res.status).toBe(503);
      }

      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });
  });

  describe("Draft v1 Test Mode & Local Database Guard", () => {
    beforeEach(() => {
      process.env.NEXT_PUBLIC_SITE_ENV = "test";
    });

    it("test + local host (localhost / 127.0.0.1 / ::1) accepts valid enquiry with draft notice v1", async () => {
      process.env.DATABASE_URL = "postgres://127.0.0.1:5432/ycn_test";
      const req = createValidRequest();
      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.accepted).toBe(true);
      expect(json.data.leadId).toBe("lead_test_01");
      expect(json.data.acknowledgementSent).toBe(false);

      expect(mockCheckRateLimit).toHaveBeenCalledTimes(1);
      expect(mockLeadInsertReturning).toHaveBeenCalledTimes(1);
      expect(mockSendEmail).not.toHaveBeenCalled();
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({ notificationStatus: "skipped" })
      );
    });

    it("test + unset DATABASE_URL refuses with 503, stores nothing, sends nothing", async () => {
      delete process.env.DATABASE_URL;
      const req = createValidRequest();
      const res = await POST(req);
      expect(res.status).toBe(503);
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockCheckRateLimit).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("test + non-local DATABASE_URL (e.g. remote host) refuses with 503, stores nothing, sends nothing", async () => {
      process.env.DATABASE_URL = "postgres://user:pass@ep-demo.neon.tech/neondb";
      const req = createValidRequest();
      const res = await POST(req);
      expect(res.status).toBe(503);
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockCheckRateLimit).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("rejects invalid payload with 400 without database write", async () => {
      const req = new Request("http://127.0.0.1:3005/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "A", email: "invalid" }),
      });

      const res = await POST(req);
      expect(res.status).toBe(400);

      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });
  });

  describe("Fail-Closed Boundary: Legacy NEXT_PUBLIC_ENV Ignored Across Missing, Empty & Non-Production States", () => {
    it("primary 'staging' with legacy NEXT_PUBLIC_ENV='production' remains in staging", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "staging";
      process.env.NEXT_PUBLIC_ENV = "production";

      const req = createValidRequest();
      const res = await POST(req);
      expect(res.status).toBe(503);
      const json = await res.json();
      expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
      expect(json.error.message).toBe("Preview only. Enquiries are switched off here, so nothing will be sent.");
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockCheckRateLimit).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("both variables absent remains in staging (fail-safe inversion)", async () => {
      delete process.env.NEXT_PUBLIC_SITE_ENV;
      delete process.env.NEXT_PUBLIC_ENV;

      const req = createValidRequest();
      const res = await POST(req);
      expect(res.status).toBe(503);
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("primary absent or non-production with legacy NEXT_PUBLIC_ENV='production' fails closed with HTTP 503 and preview UI", async () => {
      process.env.NEXT_PUBLIC_ENV = "production";

      const candidatePrimaryValues: Array<string | undefined> = [
        undefined,
        "",
        "   ",
        "staging",
        "preview",
        "prod",
        "Production",
        "production ",
      ];

      for (const candidate of candidatePrimaryValues) {
        if (candidate === undefined) {
          delete process.env.NEXT_PUBLIC_SITE_ENV;
        } else {
          process.env.NEXT_PUBLIC_SITE_ENV = candidate;
        }

        const req = createValidRequest();
        const res = await POST(req);
        const json = await res.json();
        expect(res.status).toBe(503);
        expect(json.success).toBe(false);
        expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
        expect(json.error.message).toBe("Preview only. Enquiries are switched off here, so nothing will be sent.");
      }

      delete process.env.NEXT_PUBLIC_SITE_ENV;
      const html = renderToString(React.createElement(ContactPage));
      expect(html).toContain("Preview only. Enquiries are switched off here, so nothing will be sent.");
      expect(html).toContain('disabled=""');

      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockCheckRateLimit).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });
  });

  describe("Server-Rendered Initial HTML & Fail-Closed Production Behaviour", () => {
    it("in preview mode (staging/unset/development): renders approved preview notice, notice v1, and disabled button with POST method", () => {
      for (const envVal of ["staging", "development", undefined] as const) {
        if (envVal === undefined) delete process.env.NEXT_PUBLIC_SITE_ENV;
        else process.env.NEXT_PUBLIC_SITE_ENV = envVal;

        const html = renderToString(React.createElement(ContactPage));
        expect(html).toContain("Preview only. Enquiries are switched off here, so nothing will be sent.");
        expect(html).toContain('href="/privacy"');
        expect(html).toContain('disabled=""');
        expect(html).toContain('aria-disabled="true"');
        expect(html).toContain("Send my enquiry");
        expect(html).toContain('method="POST"');
        expect(html).toContain('action="#"');
      }
    });

    it("in test mode: initial SSR HTML renders notice v1, disabled button until hydration, with POST method even when DATABASE_URL is unset", () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "test";
      delete process.env.DATABASE_URL;

      const html = renderToString(React.createElement(ContactPage));
      expect(html).not.toContain("Preview only. Enquiries are switched off here");
      expect(html).toContain('href="/privacy"');
      expect(html).toContain('disabled=""');
      expect(html).toContain('aria-disabled="true"');
      expect(html).toContain("Send my enquiry");
      expect(html).toContain('method="POST"');
      expect(html).toContain('action="#"');
    });

    it("in production mode without an active production notice: replaces form with 3B message, omits form/POST, and API refuses with 503", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "production";
      vi.spyOn(notices, "resolveContactFormMode").mockReturnValueOnce({
        mode: "production_unavailable",
        noticeText: FORM_NOTICE_V1_TEXT,
        noticeVersionId: null,
      });
      vi.spyOn(notices, "getActiveEnquiryNotice").mockReturnValueOnce(null);

      const html = renderToString(React.createElement(ContactPage));
      expect(html).toContain(PRODUCTION_FORM_UNAVAILABLE_MESSAGE.replace(/'/g, "&#x27;"));
      expect(html).not.toContain("<form");
      expect(html).not.toContain("Send my enquiry");
      expect(html).toContain("hello@ycnlabs.com");
      expect(html).toContain("+91 83412 26694");

      const res = await POST(createValidRequest());
      const json = await res.json();
      expect(res.status).toBe(503);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
      expect(json.error.message).toBe(PRODUCTION_FORM_UNAVAILABLE_MESSAGE);
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("in production mode with FORM_NOTICE_V2 active in registry: /contact renders the form cleanly", () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "production";
      const html = renderToString(React.createElement(ContactPage));
      expect(html).toContain("<form");
      expect(html).toContain("Send my enquiry");
      expect(html).toContain('href="/privacy"');
    });
  });
});
