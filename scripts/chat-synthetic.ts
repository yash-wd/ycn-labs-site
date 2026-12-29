// Test-only shape. Nothing here is an approved notice or a service credential.
import { randomBytes } from "node:crypto";
import { vi } from "vitest";
import { sha } from "../lib/chat/contract";
import * as notices from "../lib/chat/notice";

const text = "Synthetic processing fixture. Disposable database only.";
export const synthetic = {
  versionId: "synthetic-production-scope", text, sha256: sha(text),
  scope: "production", noticeType: "enquiry", locale: "en-IN", jurisdictionScope: "IN",
  defaultEnquiryBasisCode: "voluntary_provision", documentUrl: "/fixture", draftLabel: "fixture",
  chat: { active: true, processingBasis: "voluntary_provision", grantBasis: "consent" },
} as const;

export function productionFixture() {
  const random = () => randomBytes(32).toString("hex");
  const env = {
    NODE_ENV: "production", NEXT_PUBLIC_SITE_ENV: "production", CONTEXT: "production",
    CHAT_ENABLED: "1", CHAT_MAIL_ENABLED: "1", CHAT_ORIGIN: "https://chat.example.invalid",
    DATABASE_URL: "postgresql://fixture:" + random() + "@fixture.neon.tech/test?sslmode=require",
    UPSTASH_REDIS_REST_URL: "https://fixture.upstash.io", UPSTASH_REDIS_REST_TOKEN: random(),
    RATE_LIMIT_HASH_SECRET: random(), LEAD_DESTINATION_EMAIL: "owner@example.invalid",
    RESEND_API_KEY: "re_" + random(),
  };
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  const selected = notices.productionNotice([synthetic]);
  vi.spyOn(notices, "productionNotice").mockReturnValue(selected);
  return env;
}
