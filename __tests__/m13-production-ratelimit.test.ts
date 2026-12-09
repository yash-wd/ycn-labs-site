import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import crypto from "node:crypto";

const {
  mockUpstashLimit,
  mockTransaction,
  mockSendEmail,
  mockAcceptEnquiry,
} = vi.hoisted(() => ({
  mockUpstashLimit: vi.fn(),
  mockTransaction: vi.fn(),
  mockSendEmail: vi.fn(),
  mockAcceptEnquiry: vi.fn(),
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

vi.mock("@/lib/db/db", () => ({
  db: {
    transaction: (...args: unknown[]) => mockTransaction(...args),
    update: vi.fn(),
  },
}));

vi.mock("@/lib/contact/acceptance", () => ({
  acceptEnquiryInTransaction: (...args: unknown[]) => mockAcceptEnquiry(...args),
}));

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
import * as notices from "@/lib/contact/notices";
import * as serverEnv from "@/lib/env/server";
import {
  extractProductionClientIp,
  normalizeIpForRateLimit,
} from "@/lib/contact/client-ip";
import {
  checkRateLimit,
  getRateLimitSecret,
  resetInMemoryRateLimitForTests,
} from "@/lib/security/ratelimit";
import { FORM_NOTICE_V1_TEXT } from "@/lib/contact/notices";

const PROD_SECRET_32 = "ycn-prod-secret-minimum-32-characters!";
const VALID_PROD_NOTICE: notices.EnquiryNoticeRecordSpec = {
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

function makePayload() {
  return {
    name: "Asha Rao",
    email: "asha@example.invalid",
    company: "Rao Traders",
    projectType: "Help customers find my business (Websites & presence)",
    budget: "Not sure yet",
    timeline: "Not sure yet",
    whatHappensToday: "Orders come in on paper notes.",
    whatToChange: "Put every enquiry and status in one shared place.",
    privacyNoticeVersion: VALID_PROD_NOTICE.versionId,
    honeypot: "",
    idempotencyKey: crypto.randomUUID(),
  };
}

function makeContactRequest(headers: Record<string, string> = {}) {
  return new Request("https://ycnlabs.com/api/contact", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(makePayload()),
  });
}

describe("M13 Production Trusted Client IP, Required Upstash, S1/S2 & M1/M2", () => {
  const savedEnv = { ...process.env };
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;

  function getAuditCategories(): Array<Record<string, unknown>> {
    const entries: Array<Record<string, unknown>> = [];
    for (const call of consoleLogSpy.mock.calls) {
      const first = call[0];
      if (typeof first === "string" && first.startsWith("{")) {
        try {
          entries.push(JSON.parse(first) as Record<string, unknown>);
        } catch {
          // ignore non-JSON logs
        }
      }
    }
    return entries;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    resetInMemoryRateLimitForTests();
    consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    process.env.NEXT_PUBLIC_SITE_ENV = "production";
    process.env.UPSTASH_REDIS_REST_URL = "https://example-upstash.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash_test_token_value";
    process.env.RATE_LIMIT_HASH_SECRET = PROD_SECRET_32;

    vi.spyOn(notices, "getActiveEnquiryNotice").mockImplementation((env) =>
      env === "production" ? VALID_PROD_NOTICE : null
    );
    mockUpstashLimit.mockResolvedValue({
      success: true,
      limit: 5,
      remaining: 4,
      reset: Date.now() + 3600_000,
    });
    mockAcceptEnquiry.mockResolvedValue({
      accepted: true,
      duplicate: false,
      leadId: "lead_m13_ok",
      shouldNotify: true,
      noticeVersionId: VALID_PROD_NOTICE.versionId,
      productUpdatesNoticeVersionId: null,
      enquiryBasisCode: "voluntary_provision",
      productUpdatesAction: "not_offered",
      capturedAt: new Date(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv)) {
        delete process.env[k];
      }
    }
    Object.assign(process.env, savedEnv);
  });

  it("M2 / 3.A: production with missing x-nf-client-connection-ip returns 503 before any DB work with RATE_LIMIT_CLIENT_IP_MISSING", async () => {
    const res = await POST(makeContactRequest());
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.error.message).toContain("We couldn't confirm your request");
    expect(mockUpstashLimit).not.toHaveBeenCalled();
    expect(mockAcceptEnquiry).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(getAuditCategories().at(-1)?.errorCategory).toBe("RATE_LIMIT_CLIENT_IP_MISSING");
  });

  it("M2 / 3.A: production ignores spoofed x-forwarded-for / x-real-ip when x-nf-client-connection-ip is absent", async () => {
    const res = await POST(
      makeContactRequest({
        "x-forwarded-for": "203.0.113.55",
        "x-real-ip": "203.0.113.56",
      })
    );
    expect(res.status).toBe(503);
    expect(mockUpstashLimit).not.toHaveBeenCalled();
    expect(mockAcceptEnquiry).not.toHaveBeenCalled();
    expect(getAuditCategories().at(-1)?.errorCategory).toBe("RATE_LIMIT_CLIENT_IP_MISSING");
  });

  it("M2 / 3.A: production rejects invalid x-nf-client-connection-ip with 503 RATE_LIMIT_CLIENT_IP_INVALID and never logs raw header value", async () => {
    const secretSentinel = "not-an-ip, 198.51.100.1-sentinel-probe";
    for (const badHeader of [
      secretSentinel,
      "203.0.113.10:8443",
      "visitor.example.com",
      "[2001:db8::1]",
      "fe80::1%eth0",
    ]) {
      consoleLogSpy.mockClear();
      const res = await POST(
        makeContactRequest({ "x-nf-client-connection-ip": badHeader })
      );
      expect(res.status).toBe(503);
      expect(mockUpstashLimit).not.toHaveBeenCalled();
      expect(mockAcceptEnquiry).not.toHaveBeenCalled();
      expect(getAuditCategories().at(-1)?.errorCategory).toBe("RATE_LIMIT_CLIENT_IP_INVALID");
      const allLogs = consoleLogSpy.mock.calls.flat().join("\n");
      expect(allLogs).not.toContain(badHeader);
    }
  });

  it("M2 / 3.A: production with valid x-nf-client-connection-ip hashes trusted header and ignores spoofed x-forwarded-for", async () => {
    const trustedIp = "198.51.100.77";
    const spoofedIp = "203.0.113.99";

    const res = await POST(
      makeContactRequest({
        "x-nf-client-connection-ip": `  ${trustedIp}  `,
        "x-forwarded-for": spoofedIp,
        "x-real-ip": spoofedIp,
      })
    );

    expect(res.status).toBe(200);
    expect(mockUpstashLimit).toHaveBeenCalledTimes(1);
    const expectedTrustedKey = crypto
      .createHmac("sha256", PROD_SECRET_32)
      .update(trustedIp)
      .digest("hex");
    const forbiddenSpoofKey = crypto
      .createHmac("sha256", PROD_SECRET_32)
      .update(spoofedIp)
      .digest("hex");
    expect(mockUpstashLimit).toHaveBeenCalledWith(expectedTrustedKey);
    expect(mockUpstashLimit).not.toHaveBeenCalledWith(forbiddenSpoofKey);
    expect(mockAcceptEnquiry).toHaveBeenCalledTimes(1);
  });

  it("S1: IPv6 clients are normalized to their /64 prefix for rate-limit keying", async () => {
    expect(normalizeIpForRateLimit("2001:db8:85a3:0042::1")).toBe("2001:0db8:85a3:0042::/64");
    expect(
      normalizeIpForRateLimit("2001:db8:85a3:0042:ffff:1111:2222:3333")
    ).toBe("2001:0db8:85a3:0042::/64");
    expect(normalizeIpForRateLimit("2001:db8:85a3:0043::1")).toBe("2001:0db8:85a3:0043::/64");

    await POST(
      makeContactRequest({ "x-nf-client-connection-ip": "2001:db8:85a3:42::1" })
    );
    await POST(
      makeContactRequest({
        "x-nf-client-connection-ip": "2001:db8:85a3:42:9999:aaaa:bbbb:cccc",
      })
    );
    await POST(
      makeContactRequest({ "x-nf-client-connection-ip": "2001:db8:85a3:43::1" })
    );

    expect(mockUpstashLimit).toHaveBeenCalledTimes(3);
    const key1 = mockUpstashLimit.mock.calls[0][0];
    const key2 = mockUpstashLimit.mock.calls[1][0];
    const key3 = mockUpstashLimit.mock.calls[2][0];
    expect(key1).toBe(key2);
    expect(key1).not.toBe(key3);
  });

  it("R2 / L1: IPv4-mapped IPv6 (dotted ::ffff:a.b.c.d and hex ::ffff:xxxx:yyyy) keys by embedded IPv4 and isolates distinct mapped hosts", async () => {
    // 198.51.100.77 in hex: c633:644d ; 198.51.100.78 in hex: c633:644e
    expect(normalizeIpForRateLimit("::ffff:198.51.100.77")).toBe("198.51.100.77");
    expect(normalizeIpForRateLimit("::ffff:c633:644d")).toBe("198.51.100.77");
    expect(normalizeIpForRateLimit("0:0:0:0:0:ffff:c633:644d")).toBe("198.51.100.77");
    expect(normalizeIpForRateLimit("::ffff:198.51.100.78")).toBe("198.51.100.78");
    expect(normalizeIpForRateLimit("::ffff:c633:644e")).toBe("198.51.100.78");

    await POST(makeContactRequest({ "x-nf-client-connection-ip": "198.51.100.77" }));
    await POST(makeContactRequest({ "x-nf-client-connection-ip": "::ffff:198.51.100.77" }));
    await POST(makeContactRequest({ "x-nf-client-connection-ip": "::ffff:c633:644d" }));
    await POST(makeContactRequest({ "x-nf-client-connection-ip": "::ffff:198.51.100.78" }));
    await POST(makeContactRequest({ "x-nf-client-connection-ip": "::ffff:c633:644e" }));

    expect(mockUpstashLimit).toHaveBeenCalledTimes(5);
    const keyIpv4 = mockUpstashLimit.mock.calls[0][0];
    const keyMappedDottedA = mockUpstashLimit.mock.calls[1][0];
    const keyMappedHexA = mockUpstashLimit.mock.calls[2][0];
    const keyMappedDottedB = mockUpstashLimit.mock.calls[3][0];
    const keyMappedHexB = mockUpstashLimit.mock.calls[4][0];

    expect(keyMappedDottedA).toBe(keyIpv4);
    expect(keyMappedHexA).toBe(keyIpv4);
    expect(keyMappedDottedB).toBe(keyMappedHexB);
    expect(keyMappedDottedA).not.toBe(keyMappedDottedB);
  });

  it("R1: production getServerEnv() failure in getUpstashRedis fails closed with 503 RATE_LIMIT_CONFIG_INVALID without crashing", async () => {
    const getEnvSpy = vi
      .spyOn(serverEnv, "getServerEnv")
      .mockImplementationOnce(() => {
        throw new Error("Missing required production env var");
      });

    const res = await POST(
      makeContactRequest({ "x-nf-client-connection-ip": "198.51.100.77" })
    );
    const body = await res.json();

    expect(getEnvSpy).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(503);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.error.message).toContain("We couldn't confirm your request");
    expect(mockUpstashLimit).not.toHaveBeenCalled();
    expect(mockAcceptEnquiry).not.toHaveBeenCalled();
    expect(getAuditCategories().at(-1)?.errorCategory).toBe("RATE_LIMIT_CONFIG_INVALID");
  });

  it("L2: production rejects non-https UPSTASH_REDIS_REST_URL (http://) with 503 RATE_LIMIT_BACKEND_MISSING", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "http://insecure-redis.upstash.io";

    const res = await POST(
      makeContactRequest({ "x-nf-client-connection-ip": "198.51.100.77" })
    );
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(body.error.message).toContain("We couldn't confirm your request");
    expect(mockUpstashLimit).not.toHaveBeenCalled();
    expect(mockAcceptEnquiry).not.toHaveBeenCalled();
    expect(getAuditCategories().at(-1)?.errorCategory).toBe("RATE_LIMIT_BACKEND_MISSING");
  });

  it("S2: production requires RATE_LIMIT_HASH_SECRET of at least 32 characters, otherwise 503", async () => {
    process.env.RATE_LIMIT_HASH_SECRET = "only-31-characters-short-secret"; // 31 chars
    expect(() => getRateLimitSecret()).toThrow(/at least 32/);

    const shortRes = await POST(
      makeContactRequest({ "x-nf-client-connection-ip": "198.51.100.77" })
    );
    expect(shortRes.status).toBe(503);
    expect(mockUpstashLimit).not.toHaveBeenCalled();
    expect(mockAcceptEnquiry).not.toHaveBeenCalled();
    expect(getAuditCategories().at(-1)?.errorCategory).toBe("RATE_LIMIT_SECRET_UNAVAILABLE");

    delete process.env.RATE_LIMIT_HASH_SECRET;
    const missingRes = await POST(
      makeContactRequest({ "x-nf-client-connection-ip": "198.51.100.77" })
    );
    expect(missingRes.status).toBe(503);
    expect(mockAcceptEnquiry).not.toHaveBeenCalled();
    expect(getAuditCategories().at(-1)?.errorCategory).toBe("RATE_LIMIT_SECRET_UNAVAILABLE");
  });

  it("3.B / M2: missing UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN returns 503 RATE_LIMIT_BACKEND_MISSING with zero in-memory fallback", async () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    const noUrlRes = await POST(
      makeContactRequest({ "x-nf-client-connection-ip": "198.51.100.77" })
    );
    expect(noUrlRes.status).toBe(503);
    expect(mockAcceptEnquiry).not.toHaveBeenCalled();
    expect(getAuditCategories().at(-1)?.errorCategory).toBe("RATE_LIMIT_BACKEND_MISSING");

    process.env.UPSTASH_REDIS_REST_URL = "https://example-upstash.upstash.io";
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    for (let i = 0; i < 6; i++) {
      const noTokRes = await POST(
        makeContactRequest({ "x-nf-client-connection-ip": "198.51.100.77" })
      );
      expect(noTokRes.status).toBe(503);
      expect(getAuditCategories().at(-1)?.errorCategory).toBe("RATE_LIMIT_BACKEND_MISSING");
    }
    expect(mockAcceptEnquiry).not.toHaveBeenCalled();
  });

  it("3.B / M2: Upstash limit() throwing an error fails closed with 503 RATE_LIMIT_BACKEND_ERROR before DB work", async () => {
    mockUpstashLimit.mockRejectedValueOnce(new Error("Upstash connection refused"));

    const res = await POST(
      makeContactRequest({ "x-nf-client-connection-ip": "198.51.100.77" })
    );
    expect(res.status).toBe(503);
    expect(mockAcceptEnquiry).not.toHaveBeenCalled();
    expect(getAuditCategories().at(-1)?.errorCategory).toBe("RATE_LIMIT_BACKEND_ERROR");
  });

  it("M1 / M2: Upstash limit() returning { success: true, reason: 'timeout' } fails closed with 503 RATE_LIMIT_BACKEND_TIMEOUT before DB work", async () => {
    mockUpstashLimit.mockResolvedValueOnce({
      success: true,
      limit: 5,
      remaining: 5,
      reset: Date.now() + 3600_000,
      reason: "timeout",
    });

    const res = await POST(
      makeContactRequest({ "x-nf-client-connection-ip": "198.51.100.77" })
    );
    expect(res.status).toBe(503);
    expect(mockAcceptEnquiry).not.toHaveBeenCalled();
    expect(getAuditCategories().at(-1)?.errorCategory).toBe("RATE_LIMIT_BACKEND_TIMEOUT");
  });

  it("M1: hanging Upstash limit() times out deterministically (<= 3 s) and fails closed with RATE_LIMIT_BACKEND_TIMEOUT", async () => {
    mockUpstashLimit.mockImplementationOnce(() => new Promise(() => {}));
    const req = new Request("https://ycnlabs.com/api/contact", {
      headers: { "x-nf-client-connection-ip": "198.51.100.77" },
    });

    const result = await checkRateLimit(req, "contact", { timeoutMs: 20 });
    expect(result.unavailable).toBe(true);
    expect(result.errorCategory).toBe("RATE_LIMIT_BACKEND_TIMEOUT");
  });

  it("3.B: non-production ('test') keeps keyed in-memory fallback when Upstash credentials are absent", async () => {
    process.env.NEXT_PUBLIC_SITE_ENV = "test";
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.RATE_LIMIT_HASH_SECRET;

    const req = new Request("http://127.0.0.1:3005/api/contact", {
      headers: { "x-forwarded-for": "203.0.113.10" },
    });
    const res = await checkRateLimit(req, "contact");
    expect(res.unavailable).toBeUndefined();
    expect(res.success).toBe(true);
    expect(extractProductionClientIp(new Request("https://x", {})).ok).toBe(false);
  });

  it("S1: outside production, never calls Upstash even when stray UPSTASH_REDIS_* env vars are set", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://stray-upstash.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "stray_upstash_token";

    for (const nonProdEnv of ["test", "staging", "development"]) {
      process.env.NEXT_PUBLIC_SITE_ENV = nonProdEnv;
      resetInMemoryRateLimitForTests();
      const req = new Request("http://127.0.0.1:3005/api/contact", {
        headers: { "x-forwarded-for": "198.51.100.88" },
      });
      const res = await checkRateLimit(req, "contact");
      expect(res.success).toBe(true);
      expect(res.unavailable).toBeUndefined();
    }
    expect(mockUpstashLimit).not.toHaveBeenCalled();
  });
});
