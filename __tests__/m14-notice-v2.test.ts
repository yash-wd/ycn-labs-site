import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const {
  mockSendEmail,
  mockTransaction,
  mockUpdateSet,
  mockUpdateWhere,
  mockUpstashLimit,
  mockExecute,
  mockNoticeLookupFor,
  mockReceiptLookupLimit,
  mockLegacyLeadLookupLimit,
  mockLeadInsertReturning,
} = vi.hoisted(() => ({
  mockSendEmail: vi.fn(),
  mockTransaction: vi.fn(),
  mockUpdateSet: vi.fn(),
  mockUpdateWhere: vi.fn(),
  mockUpstashLimit: vi.fn(),
  mockExecute: vi.fn(),
  mockNoticeLookupFor: vi.fn(),
  mockReceiptLookupLimit: vi.fn(),
  mockLegacyLeadLookupLimit: vi.fn(),
  mockLeadInsertReturning: vi.fn(),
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

import {
  leads,
  privacyNoticeVersions,
  leadSubmissionReceipts,
  leadSubmissionClaims,
} from "@/lib/db/schema";

vi.mock("@/lib/db/db", () => ({
  db: {
    transaction: async (cb: (tx: unknown) => Promise<unknown>) =>
      mockTransaction(cb),
    update: () => ({ set: mockUpdateSet }),
  },
}));

import { POST } from "@/app/api/contact/route";
import PrivacyPage, { metadata as privacyMetadata } from "@/app/privacy/page";
import { evaluateContactResponse } from "@/components/ContactForm";
import { computeNoticeContentSha256 } from "@/lib/contact/acceptance";
import {
  FORM_NOTICE_V1_TEXT,
  FORM_NOTICE_V1_VERSION_ID,
  FORM_NOTICE_V2,
  FORM_NOTICE_V2_SHA256,
  FORM_NOTICE_V2_TEXT,
  FORM_NOTICE_V2_VERSION_ID,
  PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
  getActiveEnquiryNotice,
  resolveContactFormMode,
} from "@/lib/contact/notices";
import { resetInMemoryRateLimitForTests } from "@/lib/security/ratelimit";

function extractLinesFromRenderedPrivacyHtml(html: string): string[] {
  return html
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
    .replace(/&gt;/g, ">")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function makeProdRequest(noticeVersionId = FORM_NOTICE_V2_VERSION_ID) {
  return new Request("https://ycnlabs.com/api/contact", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-nf-client-connection-ip": "203.0.113.42",
    },
    body: JSON.stringify({
      name: "Asha Rao",
      email: "asha@example.invalid",
      company: "Rao Traders",
      projectType: "Help customers find my business (Websites & presence)",
      budget: "Not sure yet",
      timeline: "Not sure yet",
      whatHappensToday: "Orders come in over WhatsApp.",
      whatToChange: "Put every enquiry in one shared place.",
      privacyNoticeVersion: noticeVersionId,
      honeypot: "",
      idempotencyKey: "99999999-9999-4999-8999-999999999999",
    }),
  });
}

describe("YCN-FULL-V1-M14-NOTICE-01 Verification Suite", () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimitForTests();
    process.env.NEXT_PUBLIC_SITE_ENV = "production";
    process.env.UPSTASH_REDIS_REST_URL = "https://example-upstash.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash_test_token_value";
    process.env.RATE_LIMIT_HASH_SECRET = "ycn-prod-secret-minimum-32-characters!";
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.LEAD_DESTINATION_EMAIL = "hello@ycnlabs.com";

    mockUpdateSet.mockReturnValue({ where: mockUpdateWhere });
    mockUpdateWhere.mockResolvedValue({ rowCount: 1 });
    mockUpstashLimit.mockResolvedValue({
      success: true,
      limit: 5,
      remaining: 4,
      reset: Date.now() + 3600_000,
    });
    mockExecute.mockResolvedValue([]);
    mockReceiptLookupLimit.mockResolvedValue([]);
    mockLegacyLeadLookupLimit.mockResolvedValue([]);
    mockTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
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
                return { limit: async () => [] };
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
              return { onConflictDoUpdate: () => ({ returning: async () => [{ id: 1, leadId: "lead_unused" }] }) };
            }
            return Promise.resolve([]);
          },
        }),
      })
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv)) delete process.env[k];
    }
    Object.assign(process.env, savedEnv);
  });

  it("Scope A & E: rendered /privacy text equals canonical v2 snapshot (whitespace-normalised), keeps v2 label & noindex", () => {
    const html = renderToString(React.createElement(PrivacyPage));
    const renderedLines = extractLinesFromRenderedPrivacyHtml(html);

    const expectedLines = [
      "Privacy Policy",
      "Version 2 · Final draft · Not yet in force",
      ...FORM_NOTICE_V2_TEXT.split("\n").map((line) => line.replace(/^- /, "")),
    ]
      .map((line) => line.trim())
      .filter(Boolean);

    expect(renderedLines).toEqual(expectedLines);
    expect(renderedLines.join("\n")).not.toContain("[");
    expect(html).toContain("Version 2 · Final draft · Not yet in force");
    expect(html).not.toContain("Version 1 · Draft · Not yet in force");
    expect(html).toContain('<ul class="list-disc pl-5 space-y-1.5">');
    expect(html).not.toContain("list-none");
    expect(privacyMetadata.robots).toEqual({ index: false, follow: true });
  });

  it("Scope B, C & E: FORM_NOTICE_V2 hash matches canonical snapshot, production mode shows short notice, and db/production/insert-notice-v2.sql matches byte-for-byte", () => {
    const actualSha = crypto.createHash("sha256").update(FORM_NOTICE_V2_TEXT, "utf8").digest("hex");
    expect(FORM_NOTICE_V2_SHA256).toBe(actualSha);
    expect(computeNoticeContentSha256(FORM_NOTICE_V2_TEXT)).toBe(FORM_NOTICE_V2_SHA256);
    expect(FORM_NOTICE_V2.versionId).toBe("ycn-enquiry-notice-v2");
    expect(FORM_NOTICE_V2.scope).toBe("production");
    expect(FORM_NOTICE_V2.documentUrl).toBe("/privacy");
    expect(getActiveEnquiryNotice("production")).toEqual(FORM_NOTICE_V2);
    expect(resolveContactFormMode("production")).toEqual({
      mode: "active",
      noticeText: FORM_NOTICE_V1_TEXT,
      noticeVersionId: "ycn-enquiry-notice-v2",
    });
    expect(resolveContactFormMode("production").noticeText).not.toBe(FORM_NOTICE_V2_TEXT);

    const sqlPath = path.join(process.cwd(), "db", "production", "insert-notice-v2.sql");
    const sqlText = fs.readFileSync(sqlPath, "utf8");
    expect(sqlText).toContain("'ycn-enquiry-notice-v2'");
    expect(sqlText).toContain("'production'");
    expect(sqlText).toContain("'published_immutable'");
    expect(sqlText).toContain("'Yaseen Sayyad'");
    expect(sqlText).toContain(`'${FORM_NOTICE_V2_SHA256}'`);
    expect(sqlText).toContain("ON CONFLICT (notice_version_id) DO NOTHING");
    expect(sqlText).toContain("SELECT");
    expect(sqlText).toContain(
      "encode(sha256(convert_to(content_snapshot, 'UTF8')), 'hex') = content_sha256 AS snapshot_hash_ok"
    );
    expect(sqlText).toContain(`$ycn_notice_v2$${FORM_NOTICE_V2_TEXT}$ycn_notice_v2$`);

    const prod503 = evaluateContactResponse(
      false,
      {
        success: false,
        error: {
          code: "SERVICE_UNAVAILABLE",
          message:
            "We couldn't confirm your request. Please press “Send my enquiry” again (it won't create a duplicate), or contact us by email or WhatsApp.",
        },
      },
      { status: 503, isProduction: true }
    );
    expect(prod503).toEqual({
      shouldShowSuccess: false,
      errorMessage: PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
    });
  });

  it("Scope D & E: fails closed 503 with unavailable message, zero DB inserts, and zero emails when production DB row is missing", async () => {
    mockNoticeLookupFor.mockResolvedValueOnce([]);

    const res = await POST(makeProdRequest());
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.error.message).toBe(PRODUCTION_FORM_UNAVAILABLE_MESSAGE);
    expect(mockLeadInsertReturning).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("Scope D & E: fails closed 503 with unavailable message, zero DB inserts, and zero emails when DB row sha256 differs", async () => {
    const tamperedText = `${FORM_NOTICE_V2_TEXT}\nTampered line.`;
    const tamperedSha = computeNoticeContentSha256(tamperedText);

    mockNoticeLookupFor.mockResolvedValueOnce([
      {
        noticeVersionId: FORM_NOTICE_V2_VERSION_ID,
        noticeType: "enquiry",
        environmentScope: "production",
        status: "published_immutable",
        defaultEnquiryBasisCode: "voluntary_provision",
        coversEnquiryProcessing: true,
        coversProductUpdatesEmail: false,
        contentSnapshot: tamperedText,
        contentSha256: tamperedSha,
        publishedAt: new Date("2026-12-09T00:00:00Z"),
        effectiveAt: new Date("2026-12-09T00:00:00Z"),
        supersededAt: null,
        ownerApprovedBy: "Yaseen Sayyad",
        ownerApprovedAt: new Date("2026-12-09T00:00:00Z"),
      },
    ]);

    const res = await POST(makeProdRequest());
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.error.message).toBe(PRODUCTION_FORM_UNAVAILABLE_MESSAGE);
    expect(mockLeadInsertReturning).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("Scope E: nonproduction ('test') mode remains unchanged (FORM_NOTICE_V1)", () => {
    expect(getActiveEnquiryNotice("test")?.versionId).toBe(FORM_NOTICE_V1_VERSION_ID);
    expect(resolveContactFormMode("test").mode).toBe("active");
    expect(resolveContactFormMode("test").noticeVersionId).toBe(FORM_NOTICE_V1_VERSION_ID);
    expect(resolveContactFormMode("staging").mode).toBe("preview");
  });
});
