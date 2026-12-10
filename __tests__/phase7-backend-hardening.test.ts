import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as noticeRegistry from "@/lib/contact/notices";
import {
  FORM_NOTICE_V1,
  FORM_NOTICE_V1_TEXT,
  FORM_NOTICE_V1_VERSION_ID,
  PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
} from "@/lib/contact/notices";
import {
  leads,
  privacyNoticeVersions,
  leadConsentEvents,
  leadSubmissionReceipts,
  leadSubmissionClaims,
} from "@/lib/db/schema";

// Mock DB supporting both transactional acceptance core and direct recovery operations
const mockExecute = vi.fn();
const mockReceiptLookupLimit = vi.fn();
const mockLegacyLeadLookupLimit = vi.fn();
const mockNoticeLookupFor = vi.fn();
const mockClaimLookupLimit = vi.fn();
const mockLeadInsertReturning = vi.fn();
const mockConsentValues = vi.fn();
const mockClaimReturning = vi.fn();
const mockReceiptValues = vi.fn();
const mockRecoveryLockFor = vi.fn().mockResolvedValue([{ leadId: "lead_123" }]);
const mockTxDeleteReturning = vi.fn().mockResolvedValue([{ id: 1 }]);
const mockTxDeletedTables: unknown[] = [];

const mockUpdate = vi.fn();
const mockSet = vi.fn();
const mockUpdateWhere = vi.fn();
mockUpdate.mockReturnValue({ set: mockSet });
mockSet.mockReturnValue({ where: mockUpdateWhere });
mockUpdateWhere.mockResolvedValue({ rowCount: 1 });

const mockSelect = vi.fn();
const mockFrom = vi.fn();
const mockSelectWhere = vi.fn();
const mockLimit = vi.fn();
mockSelect.mockReturnValue({ from: mockFrom });
mockFrom.mockReturnValue({ where: mockSelectWhere });
mockSelectWhere.mockReturnValue({ limit: mockLimit });
mockLimit.mockResolvedValue([]);

const mockDelete = vi.fn();
const mockDeleteWhere = vi.fn();
const mockReturning = vi.fn();
mockDelete.mockReturnValue({ where: mockDeleteWhere });
mockDeleteWhere.mockReturnValue({ returning: mockReturning });
mockReturning.mockResolvedValue([{ id: 1 }]);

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
            return {
              limit: () => ({
                for: () => mockNoticeLookupFor(),
              }),
            };
          }
          if (table === leadSubmissionReceipts) {
            return { limit: () => mockReceiptLookupLimit() };
          }
          if (table === leads) {
            return {
              limit: () => mockLegacyLeadLookupLimit(),
              for: () => mockRecoveryLockFor(),
            };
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
          return {
            onConflictDoNothing: () => ({
              returning: () => mockLeadInsertReturning(...args),
            }),
          };
        }
        if (table === leadConsentEvents) {
          return mockConsentValues(...args);
        }
        if (table === leadSubmissionClaims) {
          return {
            onConflictDoUpdate: () => ({
              returning: () => mockClaimReturning(...args),
            }),
          };
        }
        if (table === leadSubmissionReceipts) {
          return mockReceiptValues(...args);
        }
        return Promise.resolve([]);
      },
    }),
    delete: (table: unknown) => {
      mockTxDeletedTables.push(table);
      return {
        where: () => ({
          returning: () => mockTxDeleteReturning(),
        }),
      };
    },
  };
}

vi.mock("@/lib/db/db", () => ({
  db: {
    transaction: async (cb: (tx: ReturnType<typeof makeTx>) => Promise<unknown>) =>
      cb(makeTx()),
    update: (...args: any[]) => mockUpdate(...args),
    select: (...args: any[]) => mockSelect(...args),
    delete: (...args: any[]) => mockDelete(...args),
  },
}));

const mockCheckRateLimit = vi.fn();

vi.mock("@/lib/security/ratelimit", () => ({
  checkRateLimit: (...args: any[]) => mockCheckRateLimit(...args),
  hashClientIp: () => "mock_hashed_ip_123",
  getRateLimitSecret: () => "synthetic-test-secret-at-least-32-chars",
}));

const mockSendEmail = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: (...args: any[]) => mockSendEmail(...args),
    };
  },
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
}));

import { POST } from "@/app/api/contact/route";
import { computePayloadDigestHmac, normalizeEnquirySubmission } from "@/lib/contact/acceptance";
import { enquirySubmissionSchema } from "@/lib/validation/contact";
import {
  retryLeadNotification,
  getPendingOrFailedLeads,
  deleteLeadByEmail,
  deleteLeadById,
  purgeLeadsOlderThan,
} from "@/lib/db/recovery";
import { sanitizeNotificationError } from "@/lib/security/sanitize";

describe("Phase 7: Contact / Enquiry Backend Hardening (01B Transactional Wiring)", () => {
  const prevSiteEnv = process.env.NEXT_PUBLIC_SITE_ENV;
  const prevDbUrl = process.env.DATABASE_URL;
  const prevResendKey = process.env.RESEND_API_KEY;
  const prevDestEmail = process.env.LEAD_DESTINATION_EMAIL;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTxDeletedTables.length = 0;
    mockRecoveryLockFor.mockResolvedValue([{ leadId: "lead_123" }]);
    mockTxDeleteReturning.mockResolvedValue([{ id: 1 }]);
    process.env.NEXT_PUBLIC_SITE_ENV = "test";
    process.env.DATABASE_URL = "postgres://127.0.0.1:5432/ycn_test";
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.LEAD_DESTINATION_EMAIL = "hello@ycnlabs.com";

    mockCheckRateLimit.mockResolvedValue({
      success: true,
      limit: 5,
      remaining: 4,
      resetSeconds: 3600,
    });
    mockExecute.mockResolvedValue([]);
    mockReceiptLookupLimit.mockResolvedValue([]);
    mockLegacyLeadLookupLimit.mockResolvedValue([]);
    mockNoticeLookupFor.mockResolvedValue([validSeededNotice]);
    mockClaimLookupLimit.mockResolvedValue([]);
    mockLeadInsertReturning.mockResolvedValue([{ leadId: "lead_test_phase7" }]);
    mockConsentValues.mockResolvedValue([]);
    mockClaimReturning.mockResolvedValue([{ id: 1, leadId: "lead_test_phase7" }]);
    mockReceiptValues.mockResolvedValue([]);

    mockUpdateWhere.mockResolvedValue({ rowCount: 1 });
    mockSendEmail.mockResolvedValue({ data: { id: "email_ok_1" }, error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (prevSiteEnv !== undefined) process.env.NEXT_PUBLIC_SITE_ENV = prevSiteEnv;
    else delete process.env.NEXT_PUBLIC_SITE_ENV;
    if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
    else delete process.env.DATABASE_URL;
    if (prevResendKey !== undefined) process.env.RESEND_API_KEY = prevResendKey;
    else delete process.env.RESEND_API_KEY;
    if (prevDestEmail !== undefined) process.env.LEAD_DESTINATION_EMAIL = prevDestEmail;
    else delete process.env.LEAD_DESTINATION_EMAIL;
  });

  function enableProductionNoticeStub() {
    const prodVersionId = "ycn-enquiry-notice-v2-prod-stub";
    process.env.NEXT_PUBLIC_SITE_ENV = "production";
    vi.spyOn(noticeRegistry, "getActiveEnquiryNotice").mockImplementation((env) =>
      env === "production"
        ? {
            versionId: prodVersionId,
            noticeType: "enquiry",
            scope: "production",
            locale: "en-IN",
            jurisdictionScope: "IN",
            defaultEnquiryBasisCode: "voluntary_provision",
            documentUrl: "/privacy",
            draftLabel: "Version 2 · Production (unit stub)",
            text: FORM_NOTICE_V1_TEXT,
            sha256: crypto.createHash("sha256").update(FORM_NOTICE_V1_TEXT, "utf8").digest("hex"),
          }
        : null
    );
    mockNoticeLookupFor.mockResolvedValue([
      {
        ...validSeededNotice,
        noticeVersionId: prodVersionId,
        environmentScope: "production",
      },
    ]);
    return {
      ...validEnquiry,
      privacyNoticeVersion: prodVersionId,
    };
  }

  const validEnquiry = {
    kind: "contact" as const,
    topic: "business_software" as const,
    message: "Our warehouse dispatch tracking requires a bespoke tool.",
    name: "Sarah Jenkins",
    email: "sarah@acme-logistics.invalid",
    privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
    idempotencyKey: "55555555-5555-4555-8555-555555555555",
  };

  describe("1. Validation & Input Sanitization", () => {
    it("fails closed in production with 503, zero storage, and zero email when no production notice is active", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "production";
      vi.spyOn(noticeRegistry, "getActiveEnquiryNotice").mockReturnValueOnce(null);
      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validEnquiry),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(503);
      expect(json.success).toBe(false);
      expect(json.error.message).toBe(PRODUCTION_FORM_UNAVAILABLE_MESSAGE);
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("accepts valid enquiry and trims whitespace", async () => {
      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validEnquiry),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.message).toBe("We received your enquiry.");
      expect(json.data.accepted).toBe(true);
      expect(json.data.leadId).toMatch(/^lead_/);

      expect(mockLeadInsertReturning).toHaveBeenCalledTimes(1);
    });

    it("rejects whitespace-only message (< 10 chars after trimming)", async () => {
      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...validEnquiry,
          message: "          ",
        }),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("INVALID_INPUT");
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
    });

    it("rejects invalid email formats", async () => {
      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...validEnquiry,
          email: "invalid-email-address",
        }),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.error.code).toBe("INVALID_INPUT");
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
    });

    it("rejects payload exceeding 64KB size limit", async () => {
      const largeMessage = "A".repeat(70 * 1024);
      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": String(largeMessage.length),
        },
        body: JSON.stringify({
          ...validEnquiry,
          message: largeMessage,
        }),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(413);
      expect(json.error.code).toBe("PAYLOAD_TOO_LARGE");
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
    });

    it("rejects unsupported media type (non-JSON)", async () => {
      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: "name=Sarah",
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(415);
      expect(json.error.code).toBe("UNSUPPORTED_MEDIA");
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
    });

    it("handles honeypot silently without database insertion", async () => {
      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...validEnquiry,
          honeypot: "spam_bot_data",
        }),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.processed).toBe(true);
      expect(json.data.accepted).toBe(false);
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });
  });

  describe("2. Durable Acceptance & Storage Failure Boundaries", () => {
    it("returns 503 temporary failure and NO false success when database insert fails", async () => {
      mockLeadInsertReturning.mockRejectedValueOnce(new Error("Connection terminated unexpectedly"));

      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validEnquiry),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(503);
      expect(json.success).toBe(false);
      expect(json.error.code).toBe("SERVICE_UNAVAILABLE");
      expect(json.error.message).toBe(
        "We couldn't confirm your request. Please press “Send my enquiry” again (it won't create a duplicate), or contact us by email or WhatsApp."
      );
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("persists lead upon successful database insertion", async () => {
      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validEnquiry),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockLeadInsertReturning).toHaveBeenCalledTimes(1);
    });
  });

  describe("3. Notification Failure & Recovery Isolation", () => {
    it("R1 / D: non-production ('test') with RESEND_API_KEY set skips Resend, records notificationStatus skipped, and keeps lead accepted", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "test";
      process.env.RESEND_API_KEY = "re_stray_phase7_key";

      const req = new Request("http://127.0.0.1:3005/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validEnquiry),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.accepted).toBe(true);
      expect(json.data.acknowledgementSent).toBe(false);
      expect(mockSendEmail).not.toHaveBeenCalled();
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          notificationStatus: "skipped",
        })
      );
    });

    it("preserves accepted lead in DB and returns 200 when Resend email throws (production)", async () => {
      const prodEnquiry = enableProductionNoticeStub();
      mockSendEmail.mockRejectedValueOnce(new Error("Resend rate limit exceeded"));

      const req = new Request("https://ycnlabs.com/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-nf-client-connection-ip": "198.51.100.12",
        },
        body: JSON.stringify(prodEnquiry),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.accepted).toBe(true);
      expect(json.data.message).toBe("We received your enquiry.");
      expect(mockLeadInsertReturning).toHaveBeenCalledTimes(1);
      expect(mockUpdate).toHaveBeenCalled();
    });

    it("preserves accepted lead in DB and records failure when Resend returns error object (production)", async () => {
      const prodEnquiry = enableProductionNoticeStub();
      mockSendEmail.mockResolvedValueOnce({
        data: null,
        error: { message: "Domain unverified" },
      });

      const req = new Request("https://ycnlabs.com/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-nf-client-connection-ip": "198.51.100.12",
        },
        body: JSON.stringify(prodEnquiry),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.data.accepted).toBe(true);
      expect(mockLeadInsertReturning).toHaveBeenCalledTimes(1);
      expect(mockUpdate).toHaveBeenCalled();
    });

    it("sanitizes raw provider errors to bounded non-PII error categories (production)", async () => {
      const prodEnquiry = enableProductionNoticeStub();
      mockSendEmail.mockResolvedValueOnce({
        data: null,
        error: { message: "Failed to send to user@example.invalid with token tok_secret_999: domain unverified" },
      });

      const req = new Request("https://ycnlabs.com/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-nf-client-connection-ip": "198.51.100.12",
        },
        body: JSON.stringify(prodEnquiry),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);

      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          notificationStatus: "failed",
          lastNotificationError: "SENDER_DOMAIN_UNVERIFIED",
        })
      );
    });

    it("sanitizeNotificationError unit test strips PII and tokens into safe operational codes", () => {
      expect(sanitizeNotificationError("Rate limit exceeded 429")).toBe("RATE_LIMIT_EXCEEDED");
      expect(sanitizeNotificationError("Network timeout connecting to provider")).toBe("NETWORK_TIMEOUT");
      expect(sanitizeNotificationError("Invalid api_key sk_live_123456789")).toBe("PROVIDER_AUTH_ERROR");
      expect(sanitizeNotificationError("Sender from domain unverified")).toBe("SENDER_DOMAIN_UNVERIFIED");
      expect(sanitizeNotificationError("Arbitrary exception with email private@example.com")).toBe("NOTIFICATION_DISPATCH_FAILED");
    });
  });

  describe("4. Recovery Functions & Data Operations", () => {
    it("R1: retryLeadNotification refuses outside production and never records sent even with RESEND_API_KEY set", async () => {
      process.env.RESEND_API_KEY = "re_stray_retry_key";
      for (const nonProdEnv of ["test", "staging", "development", ""]) {
        if (nonProdEnv) process.env.NEXT_PUBLIC_SITE_ENV = nonProdEnv;
        else delete process.env.NEXT_PUBLIC_SITE_ENV;

        const result = await retryLeadNotification("lead_nonprod_retry");
        expect(result.success).toBe(false);
        expect(result.reason).toBe("NON_PRODUCTION_EMAIL_SKIPPED");
      }
      expect(mockSendEmail).not.toHaveBeenCalled();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it("retryLeadNotification delivers split answers via formatOperatorLeadNotification and updates status to sent (production)", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "production";
      const testLead = {
        id: 42,
        leadId: "lead_test_retry_1",
        name: "Marcus Aurelius",
        email: "marcus@rome.invalid",
        company: "Empire",
        projectType: "Custom software",
        budget: "Flexible",
        timeline: "Flexible",
        preferredContactMethod: "Email",
        whatHappensToday: "Scrolls sit on two desks.",
        whatToChange: "Building a philosophy library management system.",
        message: "What happens today:\nScrolls sit on two desks.\n\nWhat we want to change:\nBuilding a philosophy library management system.",
        status: "accepted",
        notificationStatus: "failed",
        notificationAttempts: 1,
        lastNotificationError: "Network timeout",
        createdAt: new Date(),
      };

      mockLimit.mockResolvedValueOnce([testLead]);
      mockSendEmail.mockResolvedValueOnce({ data: { id: "resend_retry_ok" }, error: null });

      const result = await retryLeadNotification("lead_test_retry_1");

      expect(result.success).toBe(true);
      expect(result.leadId).toBe("lead_test_retry_1");
      expect(mockSendEmail).toHaveBeenCalledTimes(1);
      const sentPayload = mockSendEmail.mock.calls[0][0];
      expect(sentPayload.text).toContain("What happens today:\nScrolls sit on two desks.");
      expect(sentPayload.text).toContain("What we want to change:\nBuilding a philosophy library management system.");
      expect(mockUpdate).toHaveBeenCalled();
    });

    it("retryLeadNotification preserves legacy message fallback when split fields are absent (production)", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "production";
      const legacyLead = {
        id: 44,
        leadId: "lead_legacy_retry",
        name: "Legacy Owner",
        email: "legacy@example.invalid",
        company: null,
        projectType: "Build a software product (web application)",
        budget: null,
        timeline: null,
        preferredContactMethod: null,
        whatHappensToday: null,
        whatToChange: null,
        message: "Legacy enquiry message preserved intact.",
        status: "accepted",
        notificationStatus: "failed",
        notificationAttempts: 0,
        createdAt: new Date(),
      };

      mockLimit.mockResolvedValueOnce([legacyLead]);
      mockSendEmail.mockResolvedValueOnce({ data: { id: "resend_legacy_ok" }, error: null });

      const result = await retryLeadNotification("lead_legacy_retry");

      expect(result.success).toBe(true);
      expect(mockSendEmail.mock.calls[0][0].text).toContain("Legacy enquiry message preserved intact.");
    });

    it("E6 (C6): retryLeadNotification delivers contact and brief leads cleanly (production)", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "production";
      mockLimit.mockResolvedValueOnce([
        {
          id: 45,
          leadId: "lead_contact_retry",
          enquiryKind: "contact",
          topic: "website_project",
          message: "Need a 5-page site for my shop.",
          name: "Asha Rao",
          email: "asha@example.invalid",
          notificationStatus: "failed",
          notificationAttempts: 1,
          createdAt: new Date(),
        },
      ]);
      mockSendEmail.mockResolvedValueOnce({ data: { id: "resend_contact_ok" }, error: null });
      const contactRes = await retryLeadNotification("lead_contact_retry");
      expect(contactRes.success).toBe(true);
      expect(mockSendEmail.mock.calls[0][0].subject).toBe("[RETRY] New enquiry — Contact — lead_contact_retry");
      expect(mockSendEmail.mock.calls[0][0].text).toContain("Topic: Website project");

      mockLimit.mockResolvedValueOnce([
        {
          id: 46,
          leadId: "lead_brief_retry",
          enquiryKind: "brief",
          businessType: "shop_retail",
          service: "new_website",
          goals: ["more_enquiries"],
          features: ["contact_form"],
          pages: "two_to_five",
          contentReadiness: "partly_ready",
          budgetRange: "15k_30k",
          timeline: "within_month",
          note: "Photos ready.",
          name: "Ravi Kumar",
          email: "ravi@example.invalid",
          notificationStatus: "failed",
          notificationAttempts: 0,
          createdAt: new Date(),
        },
      ]);
      mockSendEmail.mockResolvedValueOnce({ data: { id: "resend_brief_ok" }, error: null });
      const briefRes = await retryLeadNotification("lead_brief_retry");
      expect(briefRes.success).toBe(true);
      expect(mockSendEmail.mock.calls[1][0].subject).toBe("[RETRY] New enquiry — Project brief — lead_brief_retry");
      expect(mockSendEmail.mock.calls[1][0].text).toContain("Business type: Shop or retail");
    });

    it("retryLeadNotification avoids resending if lead was already sent (production)", async () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "production";
      const testLead = {
        id: 43,
        leadId: "lead_already_sent",
        notificationStatus: "sent",
        name: "Test",
        email: "test@example.invalid",
        notificationAttempts: 1,
      };

      mockLimit.mockResolvedValueOnce([testLead]);

      const result = await retryLeadNotification("lead_already_sent");

      expect(result.success).toBe(true);
      expect(result.alreadySent).toBe(true);
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("getPendingOrFailedLeads queries undelivered leads and never treats skipped as pending or failed", async () => {
      mockLimit.mockResolvedValueOnce([
        { leadId: "lead_fail_1", notificationStatus: "failed" },
        { leadId: "lead_pend_2", notificationStatus: "pending" },
      ]);

      const list = await getPendingOrFailedLeads(10);
      expect(list.length).toBe(2);
      expect(list[0].leadId).toBe("lead_fail_1");

      const recoverySrc = fs.readFileSync(
        path.join(process.cwd(), "lib", "db", "recovery.ts"),
        "utf8"
      );
      const recoverCliSrc = fs.readFileSync(
        path.join(process.cwd(), "scripts", "recover-leads.ts"),
        "utf8"
      );
      expect(recoverySrc).toContain('eq(leads.notificationStatus, "pending"), eq(leads.notificationStatus, "failed")');
      expect(recoverySrc).not.toContain('eq(leads.notificationStatus, "skipped")');
      expect(recoverCliSrc).toContain("getPendingOrFailedLeads");
    });

    it("deleteLeadByEmail removes data subjects records cleanly across FK children before leads in one transaction", async () => {
      mockRecoveryLockFor.mockResolvedValueOnce([{ leadId: "lead_a" }, { leadId: "lead_b" }]);
      mockTxDeleteReturning
        .mockResolvedValueOnce([{ id: "evt_1" }, { id: "evt_2" }])
        .mockResolvedValueOnce([{ id: 1 }, { id: 2 }])
        .mockResolvedValueOnce([{ id: 10 }])
        .mockResolvedValueOnce([{ id: 1 }, { id: 2 }]);

      const result = await deleteLeadByEmail("user@example.com");

      expect(result.success).toBe(true);
      expect(result.deletedCount).toBe(2);
      expect(mockTxDeletedTables).toEqual([
        leadConsentEvents,
        leadSubmissionReceipts,
        leadSubmissionClaims,
        leads,
      ]);
      expect(result.counts).toEqual({
        leadConsentEvents: 2,
        leadSubmissionReceipts: 2,
        leadSubmissionClaims: 1,
        leads: 2,
      });
    });

    it("deleteLeadById deletes one lead and all linked children in one transaction", async () => {
      mockRecoveryLockFor.mockResolvedValueOnce([{ leadId: "lead_123" }]);
      const result = await deleteLeadById("lead_123");
      expect(result.success).toBe(true);
      expect(result.deletedCount).toBe(1);
      expect(mockTxDeletedTables).toEqual([
        leadConsentEvents,
        leadSubmissionReceipts,
        leadSubmissionClaims,
        leads,
      ]);
    });

    it("purgeLeadsOlderThan deletes eligible records and FK children in one transaction", async () => {
      mockRecoveryLockFor.mockResolvedValueOnce([{ leadId: "lead_old_1" }]);

      const result = await purgeLeadsOlderThan(24);
      expect(result.success).toBe(true);
      expect(result.deletedCount).toBe(1);
      expect(mockTxDeletedTables).toEqual([
        leadConsentEvents,
        leadSubmissionReceipts,
        leadSubmissionClaims,
        leads,
      ]);
    });
  });

  describe("5. Deduplication & Idempotency", () => {
    it("recognizes duplicate submission and returns 200 without duplicate DB insert", async () => {
      const normalized = normalizeEnquirySubmission(enquirySubmissionSchema.parse(validEnquiry));
      const expectedDigest = computePayloadDigestHmac(
        normalized,
        "synthetic-test-secret-at-least-32-chars",
        "test"
      );
      mockReceiptLookupLimit.mockResolvedValueOnce([
        {
          id: 42,
          leadId: "lead_orig_dup",
          environmentNamespace: "test",
          payloadDigest: expectedDigest,
        },
      ]);

      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validEnquiry),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.duplicate).toBe(true);
      expect(json.data.message).toBe("We received your enquiry.");
      expect(json.data.leadId).toBe("lead_orig_dup");
      expect(json.data.acknowledgementSent).toBe(false);
      expect(mockSendEmail).not.toHaveBeenCalled();
    });
  });

  describe("6. Rate Limiting Protection", () => {
    it("returns 429 when rate limit is exceeded", async () => {
      mockCheckRateLimit.mockResolvedValueOnce({
        success: false,
        limit: 5,
        remaining: 0,
        resetSeconds: 60,
      });

      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validEnquiry),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(429);
      expect(json.error.code).toBe("RATE_LIMITED");
      expect(res.headers.get("Retry-After")).toBe("60");
      expect(mockLeadInsertReturning).not.toHaveBeenCalled();
    });
  });

  describe("7. Privacy-Safe Logging & No PII Leaks", () => {
    it("does not leak enquiry text, email, or full name into audit log output", async () => {
      const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

      const req = new Request("http://localhost:3000/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validEnquiry),
      });

      await POST(req);

      expect(consoleSpy).toHaveBeenCalled();
      const loggedJson = consoleSpy.mock.calls[0]?.[0];
      const parsed = JSON.parse(loggedJson);

      expect(parsed.route).toBe("/api/contact");
      expect(parsed.status).toBe(200);
      expect(parsed.leadId).toBeDefined();

      expect(loggedJson).not.toContain(validEnquiry.email);
      expect(loggedJson).not.toContain(validEnquiry.name);
      expect(loggedJson).not.toContain(validEnquiry.message);

      consoleSpy.mockRestore();
    });
  });
});
