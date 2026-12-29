import { sql } from "drizzle-orm";
import {
  smallint,
  pgTable,
  serial,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const leads = pgTable(
  "leads",
  {
    id: serial("id").primaryKey(),
    leadId: text("lead_id").notNull().unique(),
    idempotencyKey: text("idempotency_key"),
    enquiryKind: text("enquiry_kind").notNull(),
    name: text("name").notNull(),
    // 0006 enforces email for every non-chat lead and completed email choice.
    email: text("email"),
    phone: text("phone"),
    chatReplyMethod: text("chat_reply_method").$type<"phone" | "whatsapp" | "email">(),
    chatStep: text("chat_step").$type<"business" | "method" | "email" | "more" | "complete">(),
    chatRevision: smallint("chat_revision"),
    chatNamespace: text("chat_namespace"),
    chatNoticeId: text("chat_notice_id").references(
      () => privacyNoticeVersions.noticeVersionId, { onDelete: "restrict" }
    ),
    chatCompletedAt: timestamp("chat_completed_at", { withTimezone: true }),
    chatTokenHash: text("chat_token_hash"),
    chatTokenExpiresAt: timestamp("chat_token_expires_at", { withTimezone: true }),
    chatCompletionStatus: text("chat_completion_status")
      .$type<"pending" | "sending" | "sent" | "failed" | "unknown" | "skipped">(),
    chatCompletionAttemptedAt: timestamp("chat_completion_attempted_at", {
      withTimezone: true, mode: "string",
    }),
    topic: text("topic"),
    businessType: text("business_type"),
    service: text("service"),
    goals: text("goals").array(),
    features: text("features").array(),
    pages: text("pages"),
    contentReadiness: text("content_readiness"),
    budgetRange: text("budget_range"),
    note: text("note"),
    company: text("company"),
    projectType: text("project_type"),
    budget: text("budget"),
    timeline: text("timeline"),
    preferredContactMethod: text("preferred_contact_method"),
    whatHappensToday: text("what_happens_today"),
    whatToChange: text("what_to_change"),
    message: text("message"),
    status: text("status").default("accepted").notNull(),
    notificationStatus: text("notification_status").default("pending").notNull(),
    notificationAttempts: integer("notification_attempts").default(0).notNull(),
    lastNotificationError: text("last_notification_error"),
    lastNotificationAttemptAt: timestamp("last_notification_attempt_at"),
    notifiedAt: timestamp("notified_at"),
    lastMeaningfulContactAt: timestamp("last_meaningful_contact_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("idx_leads_idempotency_key").on(table.idempotencyKey),
    index("idx_leads_chat_phone").on(table.phone).where(sql`${table.enquiryKind} = 'chat'`),
    uniqueIndex("idx_leads_chat_token").on(table.chatNamespace, table.chatTokenHash)
      .where(sql`${table.chatTokenHash} IS NOT NULL`),
  ]
);

export const privacyNoticeVersions = pgTable("privacy_notice_versions", {
  noticeVersionId: text("notice_version_id").primaryKey(),
  noticeType: text("notice_type").notNull(),
  locale: text("locale").default("en-IN").notNull(),
  jurisdictionScope: text("jurisdiction_scope").default("IN").notNull(),
  environmentScope: text("environment_scope").default("nonproduction").notNull(),
  status: text("status").default("draft").notNull(),
  defaultEnquiryBasisCode: text("default_enquiry_basis_code").notNull(),
  coversEnquiryProcessing: boolean("covers_enquiry_processing")
    .default(false)
    .notNull(),
  coversProductUpdatesEmail: boolean("covers_product_updates_email")
    .default(false)
    .notNull(),
  contentSnapshot: text("content_snapshot").notNull(),
  contentSha256: text("content_sha256").notNull(),
  documentUrl: text("document_url"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  effectiveAt: timestamp("effective_at", { withTimezone: true }),
  supersededAt: timestamp("superseded_at", { withTimezone: true }),
  ownerApprovedBy: text("owner_approved_by"),
  ownerApprovedAt: timestamp("owner_approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const leadConsentEvents = pgTable(
  "lead_consent_events",
  {
    eventId: text("event_id").primaryKey(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.leadId, { onDelete: "restrict" }),
    purposeCode: text("purpose_code").notNull(),
    eventAction: text("event_action").notNull(),
    processingBasisCode: text("processing_basis_code").notNull(),
    noticeVersionId: text("notice_version_id")
      .notNull()
      .references(() => privacyNoticeVersions.noticeVersionId, {
        onDelete: "restrict",
      }),
    outreachChannel: text("outreach_channel"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    capturedAt: timestamp("captured_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    sourceChannel: text("source_channel").notNull(),
    formRevision: text("form_revision").notNull(),
    evidenceMetadata: jsonb("evidence_metadata")
      .$type<Record<string, string | boolean | number | null>>()
      .default({})
      .notNull(),
  },
  (table) => [
    index("idx_lead_consent_events_lead_id").on(table.leadId),
    index("idx_lead_consent_events_lead_purpose_captured").on(
      table.leadId,
      table.purposeCode,
      table.capturedAt
    ),
    index("idx_lead_consent_events_notice_version").on(table.noticeVersionId),
  ]
);

export const leadSubmissionReceipts = pgTable(
  "lead_submission_receipts",
  {
    id: serial("id").primaryKey(),
    idempotencyKey: text("idempotency_key").notNull(),
    environmentNamespace: text("environment_namespace").notNull(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.leadId, { onDelete: "restrict" }),
    payloadDigest: text("payload_digest").notNull(),
    enquiryNoticeVersionId: text("enquiry_notice_version_id")
      .notNull()
      .references(() => privacyNoticeVersions.noticeVersionId, {
        onDelete: "restrict",
      }),
    productUpdatesNoticeVersionId: text("product_updates_notice_version_id").references(
      () => privacyNoticeVersions.noticeVersionId,
      { onDelete: "restrict" }
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("idx_lead_submission_receipts_idempotency_key").on(
      table.idempotencyKey
    ),
    index("idx_lead_submission_receipts_lead_id").on(table.leadId),
  ]
);

export const leadSubmissionClaims = pgTable(
  "lead_submission_claims",
  {
    id: serial("id").primaryKey(),
    environmentNamespace: text("environment_namespace").notNull(),
    fingerprintHmac: text("fingerprint_hmac").notNull(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.leadId, { onDelete: "restrict" }),
    noticeVersionId: text("notice_version_id")
      .notNull()
      .references(() => privacyNoticeVersions.noticeVersionId, {
        onDelete: "restrict",
      }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("idx_lead_submission_claims_env_fp").on(
      table.environmentNamespace,
      table.fingerprintHmac
    ),
    index("idx_lead_submission_claims_expires_at").on(table.expiresAt),
  ]
);

export const newsletterSignups = pgTable("newsletter_signups", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
