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

export const FORM_NOTICE_V2_VERSION_ID = "ycn-enquiry-notice-v2";

export const FORM_NOTICE_V2_TEXT = `1. Who we are
YCN Labs is the trading name of Yaseen Sayyad, a sole proprietor based in Hyderabad, India. This policy explains how we handle personal information you share with us through this website or when you contact us directly.
Questions about your information: privacy@ycnlabs.com.

2. What we collect
You can contact us through two forms on this website. In this policy, we call what you send through either form your enquiry.
When you use our contact form, we collect:
- your name and email address;
- the topic you choose;
- your message.
When you send a project brief, we collect:
- your name and email address;
- your answers about your type of business, the service, goals and features you are interested in, the number of pages, how ready your content is, your budget range and your timeline;
- any note you add.
With each enquiry we also record a reference number, its status, whether our notification email was sent, when it was received and updated, and which version of this policy was shown to you.
If you contact us directly by email, WhatsApp or phone, we receive what you send through that service.
Like most websites, our hosting provider automatically records basic technical details of each visit, such as IP address, browser type and time, to run and secure the site.
Our own code sets no cookies. Your browser stores a few settings on your device: your light or dark theme choice, and, until you close the tab, whether you paused the homepage animation and whether the opening animation has already played. These settings contain no personal information, and we don't receive them.
We do not ask for passwords, payment details or other sensitive information. Please don't include them.

3. Why we use it
We use your enquiry only to:
- read and reply to it;
- prepare a quote or proposal if you ask for one;
- protect the forms from spam and abuse;
- keep a record of what you sent and which notice you saw, so we can show how we handled your information.
We do not sell or rent your information. We do not send you marketing messages because you sent an enquiry. If we ever offer updates, we will ask you separately, and saying no will not affect your enquiry.

4. Protecting the forms from abuse
To limit repeated submissions, we turn your IP address into a one-way code using a secret key, and send only that code to our rate-limiting provider, which uses it to count submissions over one hour. We do not store your IP address with your enquiry.
We also keep a one-way fingerprint of each submission so that an accidental repeat does not create a second enquiry. It is kept with your enquiry and deleted with it.

5. Who receives it
We use these service providers. Each receives only what it needs:
- Netlify: hosts this website, processes the forms and keeps standard request logs.
- Neon: our database, which stores your enquiry.
- Upstash: rate limiting. It receives only one-way codes, never the content of your enquiry.
- Resend: sends us a notification of your enquiry and tries to send you a short confirmation. If that email fails, your enquiry is still saved.
- Zoho Mail: our business mailbox, where notifications, replies to our confirmation email and your direct emails arrive.
- WhatsApp (Meta): only if you choose to contact us on WhatsApp.
Some of this processing happens outside India. The forms run in the United States, the database and rate limiting run in Singapore, and emails are sent from Japan. Our mailbox is in India. Netlify may keep its request logs in other countries.
We do not share your information with anyone else unless the law requires it.

6. How long we keep it
- Enquiries: we do not delete enquiries automatically or on a fixed schedule. We keep them until you ask us to delete them, or until we delete them ourselves because we no longer need them.
- If you ask us to delete your enquiry, email privacy@ycnlabs.com and we will delete it, unless the law requires us to keep it.
- If you become a client, the records needed for the project, the agreement and tax are kept separately, for as long as the law requires.
- The record of which policy version you saw, and the technical records that link your submission to your enquiry, are kept with your enquiry and deleted with it, unless the law requires us to keep them longer.
- Backups: our database provider keeps recovery copies for 6 hours, and we keep one copy of the database that we replace every week. After we delete an enquiry, it may remain in these copies for up to about 7 days, until they are replaced.
- Security and access logs are kept for the period the law requires.
- Your theme choice stays in your browser until you clear it. The two animation settings are removed when you close the tab.

7. How we protect it
Only YCN Labs and the service providers listed above can access enquiries. Our accounts with these providers are protected by two-step login. Information sent through this website travels over an encrypted connection (HTTPS). If a security breach affects your information, we will tell you and the authorities as the law requires.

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

export const FORM_NOTICE_V2_SHA256 =
  "b393966f4a7d45a01f365ea731ee749c09f99a358f66942e950f601267437c49";

export const FORM_NOTICE_V2: EnquiryNoticeRecordSpec = Object.freeze({
  versionId: FORM_NOTICE_V2_VERSION_ID,
  scope: "production",
  noticeType: "enquiry",
  locale: "en-IN",
  jurisdictionScope: "IN",
  defaultEnquiryBasisCode: "voluntary_provision",
  text: FORM_NOTICE_V2_TEXT,
  sha256: FORM_NOTICE_V2_SHA256,
  documentUrl: "/privacy",
  draftLabel: "Version 2 · Final draft · Not yet in force",
});

// Ordered registry of static notices.
export const ENQUIRY_NOTICE_REGISTRY: readonly EnquiryNoticeRecordSpec[] = Object.freeze([
  FORM_NOTICE_V1,
  FORM_NOTICE_V2,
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
        noticeText: FORM_NOTICE_V1.text,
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
