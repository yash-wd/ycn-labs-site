/**
 * Immutable Enquiry Privacy Notice Registry & Environment Scope Policy (YCN-FULL-V1-ENQUIRY-01B).
 *
 * Authority (Amendment 8 §§1-2):
 * - Exact "production": requires an approved "production"-scope notice (none exists yet -> fail-closed).
 * - Exact "test": allows draft notice v1 ("nonproduction" scope). Page UI renders the active form;
 *   API/seed require DATABASE_URL host to be localhost, 127.0.0.1, or ::1.
 * - "staging", "development", unset, empty, or any other value: preview-only (form disabled,
 *   "Preview only. Enquiries are switched off here, so nothing will be sent.", API 503).
 */

export const NONPRODUCTION_NOTICE_ALLOWLIST = ["test"] as const;

export type NoticeEnvironmentScope = "nonproduction" | "production";

export type EnquiryFormMode = "active" | "preview" | "production_unavailable";

export interface EnquiryNoticeRecordSpec {
  readonly versionId: string;
  readonly scope: NoticeEnvironmentScope;
  readonly noticeType: "enquiry";
  readonly locale: "en-IN";
  readonly jurisdictionScope: "IN";
  readonly defaultEnquiryBasisCode: "voluntary_provision";
  readonly text: string;
  readonly sha256: string;
  readonly documentUrl: string;
  readonly draftLabel: string;
}

export const FORM_NOTICE_V1_VERSION_ID = "ycn-enquiry-notice-v1-draft";

export const FORM_NOTICE_V1_TEXT =
  "We use these details to reply to your enquiry and, if you ask, to prepare a quote. Our Privacy Policy explains who helps us process them, how long we keep them and your rights. Please don't include passwords, payment details or other sensitive information.";

export const FORM_NOTICE_V1_SHA256 =
  "b678167ee0bb53ff3f795f13d0bd2c9b92d021304d73afd6b78200355342725f";

export const PRODUCTION_FORM_UNAVAILABLE_MESSAGE =
  "Our enquiry form isn't available right now. Please contact us directly by email at hello@ycnlabs.com or on WhatsApp, and we'll reply as soon as we can.";

export const PREVIEW_ONLY_FORM_MESSAGE =
  "Preview only. Enquiries are switched off here, so nothing will be sent.";

export const FORM_NOTICE_V1: EnquiryNoticeRecordSpec = Object.freeze({
  versionId: FORM_NOTICE_V1_VERSION_ID,
  scope: "nonproduction",
  noticeType: "enquiry",
  locale: "en-IN",
  jurisdictionScope: "IN",
  defaultEnquiryBasisCode: "voluntary_provision",
  text: FORM_NOTICE_V1_TEXT,
  sha256: FORM_NOTICE_V1_SHA256,
  documentUrl: "/privacy#v1-draft",
  draftLabel: "Version 1 · Draft · Not yet in force",
});

// Ordered registry of static notices. Production currently has zero approved notices.
export const ENQUIRY_NOTICE_REGISTRY: readonly EnquiryNoticeRecordSpec[] = Object.freeze([
  FORM_NOTICE_V1,
]);

export function isAllowedNoticeEnvironmentScope(
  siteEnv: string | undefined,
  noticeScope: NoticeEnvironmentScope
): boolean {
  if (siteEnv === "production") {
    return noticeScope === "production";
  }
  if (NONPRODUCTION_NOTICE_ALLOWLIST.includes(siteEnv as (typeof NONPRODUCTION_NOTICE_ALLOWLIST)[number])) {
    return noticeScope === "nonproduction";
  }
  return false;
}

/**
 * Selects the single active enquiry notice for the current server environment.
 * Returns null unless the runtime environment explicitly authorizes a matching notice scope.
 */
export function getActiveEnquiryNotice(
  ...args: [siteEnv?: string]
): EnquiryNoticeRecordSpec | null {
  const siteEnv = args.length === 0 ? process.env.NEXT_PUBLIC_SITE_ENV : args[0];
  if (siteEnv === "production") {
    return ENQUIRY_NOTICE_REGISTRY.find((n) => n.scope === "production") ?? null;
  }
  if (NONPRODUCTION_NOTICE_ALLOWLIST.includes(siteEnv as (typeof NONPRODUCTION_NOTICE_ALLOWLIST)[number])) {
    return ENQUIRY_NOTICE_REGISTRY.find((n) => n.scope === "nonproduction") ?? null;
  }
  return null;
}

/**
 * Determines how the /contact page should render without requiring database credentials.
 * - "production": fails closed with PRODUCTION_FORM_UNAVAILABLE_MESSAGE (unless a production notice exists).
 * - "test": renders active form with draft notice v1.
 * - Anything else ("staging", "development", unset, empty, misspelled): preview-only mode.
 */
export function resolveContactFormMode(
  ...args: [siteEnv?: string]
): {
  mode: EnquiryFormMode;
  noticeText: string;
  noticeVersionId: string | null;
} {
  const siteEnv = args.length === 0 ? process.env.NEXT_PUBLIC_SITE_ENV : args[0];
  const activeNotice = getActiveEnquiryNotice(siteEnv);
  if (siteEnv === "production") {
    if (activeNotice) {
      return {
        mode: "active",
        noticeText: activeNotice.text,
        noticeVersionId: activeNotice.versionId,
      };
    }
    return {
      mode: "production_unavailable",
      noticeText: FORM_NOTICE_V1.text,
      noticeVersionId: null,
    };
  }

  if (activeNotice && siteEnv === "test") {
    return {
      mode: "active",
      noticeText: activeNotice.text,
      noticeVersionId: activeNotice.versionId,
    };
  }

  return {
    mode: "preview",
    noticeText: FORM_NOTICE_V1.text,
    noticeVersionId: null,
  };
}

const LOCAL_DATABASE_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

/**
 * Verifies DATABASE_URL is configured and targets strictly a local loopback host
 * (localhost, 127.0.0.1, or ::1). Refuses unset, malformed, or remote hosts.
 */
export function parseLocalDatabaseUrl(databaseUrl: string | undefined): {
  allowed: boolean;
  host: string | null;
  reason: string;
} {
  if (!databaseUrl || databaseUrl.trim() === "") {
    return { allowed: false, host: null, reason: "database_url_unset" };
  }

  let parsed: URL;
  try {
    parsed = new URL(databaseUrl.trim());
  } catch {
    return { allowed: false, host: null, reason: "database_url_invalid" };
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    return { allowed: false, host: parsed.hostname || null, reason: "database_protocol_invalid" };
  }

  const normalizedHost = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!LOCAL_DATABASE_HOSTS.has(normalizedHost)) {
    return { allowed: false, host: normalizedHost || null, reason: "database_host_not_local" };
  }

  for (const key of parsed.searchParams.keys()) {
    const lowerKey = key.toLowerCase();
    if (lowerKey === "host" || lowerKey === "hostaddr") {
      return { allowed: false, host: parsed.hostname || null, reason: "database_query_host_override" };
    }
  }
  if (/(?:^|[?&])(?:host|hostaddr)(?:=|&|$)/i.test(parsed.search)) {
    return { allowed: false, host: parsed.hostname || null, reason: "database_query_host_override" };
  }

  return { allowed: true, host: normalizedHost, reason: "ok" };
}
