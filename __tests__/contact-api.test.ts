import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as notices from "@/lib/contact/notices";
import {
  FORM_NOTICE_V1,
  FORM_NOTICE_V1_TEXT,
  FORM_NOTICE_V1_VERSION_ID,
  PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
} from "@/lib/contact/notices";

// Mock database operations supporting 01A/01B transactional acceptance core
const mockExecute = vi.fn();
const mockReceiptLookupLimit = vi.fn();
const mockLegacyLeadLookupLimit = vi.fn();
const mockNoticeLookupFor = vi.fn();
const mockClaimLookupLimit = vi.fn();
const mockLeadInsertReturning = vi.fn();
const mockConsentValues = vi.fn();
const mockClaimReturning = vi.fn();
const mockReceiptValues = vi.fn();

const mockUpdateWhere = vi.fn();
const mockSet = vi.fn();
const mockUpdate = vi.fn();

import {
  leads,
  privacyNoticeVersions,
  leadConsentEvents,
  leadSubmissionReceipts,
  leadSubmissionClaims,
} from "@/lib/db/schema";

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

const VALID_PROD_NOTICE_SPEC: notices.EnquiryNoticeRecordSpec = {
  versionId: "enquiry_v2_prod_stub",
  noticeType: "enquiry",
  scope: "production",
  locale: "en-IN",
  jurisdictionScope: "IN",
  defaultEnquiryBasisCode: "voluntary_provision",
  documentUrl: "/privacy",
  draftLabel: "Version 2 · Production (unit stub)",
  text: FORM_NOTICE_V1_TEXT,
  sha256: crypto.createHash("sha256").update(FORM_NOTICE_V1_TEXT, "utf8").digest("hex"),
};

const VALID_PROD_DB_NOTICE = {
  ...validSeededNotice,
  noticeVersionId: VALID_PROD_NOTICE_SPEC.versionId,
  environmentScope: "production",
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
vi.mock("resend", () => {
  return {
    Resend: class {
      emails = {
        send: (...args: unknown[]) => mockSendEmail(...args),
      };
    },
  };
});

vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
}));

import { POST } from "@/app/api/contact/route";
import { computePayloadDigestHmac, normalizeEnquirySubmission } from "@/lib/contact/acceptance";
import { enquirySubmissionSchema } from "@/lib/validation/contact";

describe("Contact API Route Handler (/api/contact) - 01B Wired Scenarios", () => {
  const prevSiteEnv = process.env.NEXT_PUBLIC_SITE_ENV;
  const prevDbUrl = process.env.DATABASE_URL;
  const prevResendKey = process.env.RESEND_API_KEY;
  const prevDestEmail = process.env.LEAD_DESTINATION_EMAIL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_ENV = "test";
    process.env.DATABASE_URL = "postgres://127.0.0.1:5432/ycn_test";
    process.env.RESEND_API_KEY = "re_test_12345";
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
    mockLeadInsertReturning.mockResolvedValue([{ leadId: "lead_test_123" }]);
    mockConsentValues.mockResolvedValue([]);
    mockClaimReturning.mockResolvedValue([{ id: 1, leadId: "lead_test_123" }]);
    mockReceiptValues.mockResolvedValue([]);

    mockUpdate.mockReturnValue({ set: mockSet });
    mockSet.mockReturnValue({ where: mockUpdateWhere });
    mockUpdateWhere.mockResolvedValue({ rowCount: 1 });

    mockSendEmail.mockResolvedValue({ data: { id: "email_123" }, error: null });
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
    process.env.NEXT_PUBLIC_SITE_ENV = "production";
    vi.spyOn(notices, "getActiveEnquiryNotice").mockImplementation((env) =>
      env === "production" ? VALID_PROD_NOTICE_SPEC : null
    );
    mockNoticeLookupFor.mockResolvedValue([VALID_PROD_DB_NOTICE]);
    return {
      ...validPayload,
      privacyNoticeVersion: VALID_PROD_NOTICE_SPEC.versionId,
    };
  }

  const validPayload = {
    kind: "contact",
    topic: "business_software",
    message: "We need a custom dispatch tool for our field engineers.",
    name: "Alex Morgan",
    email: "alex@example.invalid",
    privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
    idempotencyKey: "11111111-1111-4111-8111-111111111111",
  };

  // Production fail-closed gate when no production notice is active
  it("Production fails closed with 503, unavailable message, zero storage, and zero email", async () => {
    process.env.NEXT_PUBLIC_SITE_ENV = "production";
    vi.spyOn(notices, "getActiveEnquiryNotice").mockReturnValueOnce(null);
    const request = new Request("http://localhost:3000/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validPayload),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.error.message).toBe(PRODUCTION_FORM_UNAVAILABLE_MESSAGE);
    expect(mockLeadInsertReturning).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  // R1 / D: Non-production never calls Resend even when RESEND_API_KEY is set, and records "skipped"
  it("R1 / D: non-production ('test') with RESEND_API_KEY set skips Resend, records notificationStatus skipped, and keeps lead accepted", async () => {
    process.env.NEXT_PUBLIC_SITE_ENV = "test";
    process.env.RESEND_API_KEY = "re_stray_nonprod_key_must_not_send";
    const request = new Request("http://127.0.0.1:3005/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validPayload),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.accepted).toBe(true);
    expect(body.data.acknowledgementSent).toBe(false);
    expect(mockLeadInsertReturning).toHaveBeenCalledTimes(1);
    expect(mockSendEmail).not.toHaveBeenCalled();
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationStatus: "skipped",
      })
    );
  });

  // Scenario 1: valid lead stored + email attempted in production (stubbed prod notice + x-nf-client-connection-ip)
  it("Scenario 1: valid lead stored + email attempted returns 200 (production)", async () => {
    const prodPayload = enableProductionNoticeStub();
    const request = new Request("https://ycnlabs.com/api/contact", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-nf-client-connection-ip": "198.51.100.10",
      },
      body: JSON.stringify(prodPayload),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.accepted).toBe(true);
    expect(body.data.leadId).toBe("lead_test_123");
    expect(body.data.message).toBe("We received your enquiry.");
    expect(body.data.acknowledgementSent).toBe(true);

    expect(mockLeadInsertReturning).toHaveBeenCalledTimes(1);
    expect(mockSendEmail).toHaveBeenCalledTimes(2); // Owner notification + visitor ack
  });

  it.each([
    { owner: true, visitor: false },
    { owner: false, visitor: true },
    { owner: true, visitor: true },
  ])("bounds mail after a save (owner timeout $owner, visitor timeout $visitor)", async ({ owner, visitor }) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const signals: AbortSignal[] = [];
      for (const hang of [owner, visitor]) {
        mockSendEmail.mockImplementationOnce((_, options: RequestInit) => {
          signals.push(options.signal!);
          return hang ? new Promise(() => {}) : Promise.resolve({ data: { id: "ok" }, error: null });
        });
      }
      const pending = POST(new Request("https://ycnlabs.com/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-nf-client-connection-ip": "198.51.100.10" },
        body: JSON.stringify(enableProductionNoticeStub()),
      }));
      for (const [index, hang] of [owner, visitor].entries()) {
        if (!hang) continue;
        await vi.advanceTimersByTimeAsync(2999);
        expect(signals[index].aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(signals[index].aborted).toBe(true);
      }
      const response = await pending;
      expect(response.status).toBe(200);
      expect((await response.json()).data).toMatchObject({
        accepted: true, leadId: "lead_test_123", acknowledgementSent: !visitor,
      });
      expect(mockLeadInsertReturning).toHaveBeenCalledTimes(1);
      expect(mockReceiptValues.mock.invocationCallOrder[0]).toBeLessThan(mockSendEmail.mock.invocationCallOrder[0]);
      expect(mockSet).toHaveBeenCalledTimes(1);
      expect(mockSet).toHaveBeenCalledWith(expect.objectContaining(owner
        ? { notificationStatus: "failed", lastNotificationError: "NETWORK_TIMEOUT" }
        : { notificationStatus: "sent" }));
      expect(mockSendEmail).toHaveBeenCalledTimes(2);
      expect(signals.map(signal => signal.aborted)).toEqual([owner, visitor]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves an unconfirmed owner alert recoverable without replaying the receipt", async () => {
    mockSendEmail.mockResolvedValueOnce({ data: null, error: null });
    const response = await POST(new Request("https://ycnlabs.com/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-nf-client-connection-ip": "198.51.100.10" },
      body: JSON.stringify(enableProductionNoticeStub()),
    }));
    expect((await response.json()).data).toMatchObject({ accepted: true, acknowledgementSent: true });
    expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ notificationStatus: "failed" }));
    expect(mockSendEmail).toHaveBeenCalledTimes(2);
  });

  // Scenario 2: DB down → 503
  it("Scenario 2: DB down returns honest 503 and no email attempted", async () => {
    const prodPayload = enableProductionNoticeStub();
    mockLeadInsertReturning.mockImplementationOnce(() => {
      throw new Error("PostgreSQL connection timeout");
    });

    const request = new Request("https://ycnlabs.com/api/contact", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-nf-client-connection-ip": "198.51.100.10",
      },
      body: JSON.stringify(prodPayload),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  // Scenario 3: email fails after commit → 200 + lead kept + status failed
  it("Scenario 3: email fails after commit returns 200 with lead kept and notificationStatus failed", async () => {
    const prodPayload = enableProductionNoticeStub();
    mockSendEmail.mockResolvedValue({
      data: null,
      error: { message: "Resend quota exceeded" },
    });

    const request = new Request("https://ycnlabs.com/api/contact", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-nf-client-connection-ip": "198.51.100.10",
      },
      body: JSON.stringify(prodPayload),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.accepted).toBe(true);
    expect(body.data.leadId).toBe("lead_test_123");
    expect(body.data.acknowledgementSent).toBe(false);

    expect(mockLeadInsertReturning).toHaveBeenCalledTimes(1);
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationStatus: "failed",
      })
    );
  });

  // Scenario 4: same key twice → one row, same leadId, one email
  it("Scenario 4: same key twice results in one row, same leadId, and zero duplicate emails", async () => {
    const prodPayload = enableProductionNoticeStub();
    const fixedIdempotencyKey = "22222222-2222-4222-8222-222222222222";
    const payload = {
      ...prodPayload,
      idempotencyKey: fixedIdempotencyKey,
    };

    mockLeadInsertReturning.mockResolvedValueOnce([{ leadId: "lead_first_call" }]);
    mockClaimReturning.mockResolvedValueOnce([{ id: 10, leadId: "lead_first_call" }]);

    const request1 = new Request("https://ycnlabs.com/api/contact", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-nf-client-connection-ip": "198.51.100.10",
      },
      body: JSON.stringify(payload),
    });

    const response1 = await POST(request1);
    const body1 = await response1.json();

    expect(response1.status).toBe(200);
    expect(body1.success).toBe(true);
    expect(body1.data.accepted).toBe(true);
    expect(body1.data.leadId).toBe("lead_first_call");
    const emailCallsAfterFirst = mockSendEmail.mock.calls.length;
    expect(emailCallsAfterFirst).toBe(2);

    // Second identical request: existing durable receipt matches payload digest
    const normalized = normalizeEnquirySubmission(enquirySubmissionSchema.parse(payload));
    const expectedDigest = computePayloadDigestHmac(
      normalized,
      "synthetic-test-secret-at-least-32-chars",
      "production"
    );
    mockReceiptLookupLimit.mockResolvedValueOnce([
      {
        id: 1,
        leadId: "lead_first_call",
        environmentNamespace: "production",
        payloadDigest: expectedDigest,
      },
    ]);

    const request2 = new Request("https://ycnlabs.com/api/contact", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-nf-client-connection-ip": "198.51.100.10",
      },
      body: JSON.stringify(payload),
    });

    const response2 = await POST(request2);
    const body2 = await response2.json();

    expect(response2.status).toBe(200);
    expect(body2.success).toBe(true);
    expect(body2.data.accepted).toBe(true);
    expect(body2.data.leadId).toBe("lead_first_call");
    expect(body2.data.duplicate).toBe(true);
    expect(body2.data.acknowledgementSent).toBe(false);

    // Zero additional emails (neither owner nor visitor confirmation)
    expect(mockSendEmail.mock.calls.length).toBe(emailCallsAfterFirst);
  });

  // Scenario 5: invalid payload → 400
  it("Scenario 5: invalid payload returns 400 and rejects without DB insert", async () => {
    const invalidPayload = {
      kind: "contact",
      topic: "business_software",
      message: "Short",
      name: "A",
      email: "not-an-email",
      privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
    };

    const request = new Request("http://localhost:3000/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(invalidPayload),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INVALID_INPUT");
    expect(mockLeadInsertReturning).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  // Rate Limiting
  it("Rate limited request returns 429 with Retry-After header and 01B copy", async () => {
    mockCheckRateLimit.mockResolvedValueOnce({
      success: false,
      limit: 5,
      remaining: 0,
      resetSeconds: 120,
    });

    const request = new Request("http://localhost:3000/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validPayload),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(429);
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(body.error.message).toBe(
      "You've sent several requests in a short time. Please try again a little later, or contact us directly by email or WhatsApp."
    );
    expect(response.headers.get("Retry-After")).toBe("120");
    expect(mockLeadInsertReturning).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  // Conflict Scenario (b): same idempotency key with changed content returns 409 IDEMPOTENCY_CONFLICT
  it("Conflict branch (b): reusing idempotency key with changed content returns 409 IDEMPOTENCY_CONFLICT and Amendment 4 message", async () => {
    const fixedIdempotencyKey = "33333333-3333-4333-8333-333333333333";
    const payload = {
      ...validPayload,
      email: "different-user@example.com",
      idempotencyKey: fixedIdempotencyKey,
    };

    mockReceiptLookupLimit.mockResolvedValueOnce([
      {
        id: 42,
        leadId: "lead_orig_999",
        environmentNamespace: "test",
        payloadDigest: "different_digest_hex",
      },
    ]);

    const request = new Request("http://localhost:3000/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(body.error.message).toBe(
      "We already received an earlier version of this request. To send your changes as a new request, press “Send my enquiry” again, or email us at hello@ycnlabs.com."
    );
    expect(body.data?.leadId).toBeUndefined();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  // Conflict Scenario (c): DB transaction/unique anomaly with unresolvable receipt fails closed cleanly
  it("Conflict branch (c): unexpected persistence error during acceptance returns honest 503 SERVICE_UNAVAILABLE", async () => {
    const fixedIdempotencyKey = "44444444-4444-4444-8444-444444444444";
    const payload = {
      ...validPayload,
      idempotencyKey: fixedIdempotencyKey,
    };

    mockLeadInsertReturning.mockRejectedValueOnce(
      new Error("unexpected storage inconsistency")
    );

    const request = new Request("http://localhost:3000/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.data?.accepted).toBeUndefined();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
