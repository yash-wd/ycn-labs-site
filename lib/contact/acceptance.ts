import crypto from "crypto";
import { and, eq, lte } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/lib/db/schema";
import {
  leads,
  privacyNoticeVersions,
  leadConsentEvents,
  leadSubmissionClaims,
} from "@/lib/db/schema";
import {
  composeLegacyEnquiryMessage,
  enquirySubmissionSchema,
  type EnquirySubmissionData,
} from "@/lib/validation/contact";
import { getRateLimitSecret } from "@/lib/security/ratelimit";

export const DEFAULT_SEMANTIC_DEDUPE_WINDOW_MS = 10 * 60 * 1000;
export const FULL_FORM_REVISION = "contact-form-v2-split";
export const WEBSITE_SOURCE_CHANNEL = "website_contact_form";
export const APPROVED_CANDIDATE_ENQUIRY_BASES = [
  "voluntary_provision",
  "consent",
] as const;

export type EnquiryProcessingBasisCode =
  (typeof APPROVED_CANDIDATE_ENQUIRY_BASES)[number];
export type NoticeStatus =
  | "draft"
  | "reviewed"
  | "published_immutable"
  | "superseded";
export type ProductUpdatesStatus =
  | "granted"
  | "declined"
  | "withdrawn"
  | "unknown";

export interface PrivacyNoticeRecord {
  noticeVersionId: string;
  noticeType: string;
  status: string;
  defaultEnquiryBasisCode: string;
  contentSnapshot: string;
  contentSha256: string;
  publishedAt: Date | null;
  effectiveAt: Date | null;
  supersededAt: Date | null;
}

export interface NormalizedEnquiryPayload {
  name: string;
  email: string;
  company: string | null;
  projectType: string;
  budget: string | null;
  timeline: string | null;
  preferredContactMethod: string | null;
  whatHappensToday: string | null;
  whatToChange: string;
  composedMessage: string;
  privacyNoticeVersion: string;
  productUpdatesOptIn: boolean;
  idempotencyKey: string;
}

export type AcceptEnquiryResult =
  | {
      accepted: true;
      duplicate: false;
      leadId: string;
      shouldNotify: true;
      noticeVersionId: string;
      enquiryBasisCode: EnquiryProcessingBasisCode;
      productUpdatesAction: "granted" | "declined";
      capturedAt: Date;
    }
  | {
      accepted: true;
      duplicate: true;
      duplicateReason: "idempotency_key" | "semantic_window";
      leadId: string;
      shouldNotify: false;
    }
  | {
      accepted: false;
      code:
        | "INVALID_INPUT"
        | "INVALID_NOTICE"
        | "IDEMPOTENCY_CONFLICT"
        | "HONEYPOT_TRIGGERED";
      message: string;
      fieldErrors?: Record<string, string[] | undefined>;
    };

export interface AcceptEnquiryOptions {
  environmentNamespace?: string;
  requestId?: string;
  now?: Date;
  dedupeWindowMs?: number;
  hmacSecret?: string;
  env?: NodeJS.ProcessEnv;
  leadIdGenerator?: () => string;
  eventIdGenerator?: () => string;
}

class SemanticDuplicateAbortError extends Error {
  constructor(public readonly existingLeadId: string) {
    super(`Semantic duplicate matched lead ${existingLeadId}`);
    this.name = "SemanticDuplicateAbortError";
  }
}

class IdempotencyConflictAbortError extends Error {
  constructor() {
    super("Idempotency key reused with conflicting payload");
    this.name = "IdempotencyConflictAbortError";
  }
}

class InvalidNoticeAbortError extends Error {
  constructor(public readonly reason: string) {
    super(`Invalid privacy notice: ${reason}`);
    this.name = "InvalidNoticeAbortError";
  }
}

export function computeNoticeContentSha256(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

export function normalizeEnquirySubmission(
  data: EnquirySubmissionData
): NormalizedEnquiryPayload {
  const whatHappensToday = data.whatHappensToday?.trim() || null;
  const whatToChange = data.whatToChange.trim();

  return {
    name: data.name.trim(),
    email: data.email.trim().toLowerCase(),
    company: data.company?.trim() || null,
    projectType: data.projectType.trim(),
    budget: data.budget?.trim() || null,
    timeline: data.timeline?.trim() || null,
    preferredContactMethod: data.preferredContactMethod?.trim() || null,
    whatHappensToday,
    whatToChange,
    composedMessage: composeLegacyEnquiryMessage({
      whatHappensToday,
      whatToChange,
    }),
    privacyNoticeVersion: data.privacyNoticeVersion.trim(),
    productUpdatesOptIn: Boolean(data.productUpdatesOptIn),
    idempotencyKey: data.idempotencyKey.trim(),
  };
}

/**
 * Resolves the HMAC secret for semantic duplicate fingerprints.
 * Never falls back to a hardcoded value in NODE_ENV === "production".
 */
export function resolveSemanticDedupeHmacSecret(
  secretOverride?: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  if (secretOverride && secretOverride.trim().length >= 16) {
    return secretOverride.trim();
  }
  if (env.RATE_LIMIT_HASH_SECRET && env.RATE_LIMIT_HASH_SECRET.trim().length >= 16) {
    return env.RATE_LIMIT_HASH_SECRET.trim();
  }
  if (env.NODE_ENV === "production") {
    throw new Error(
      "RATE_LIMIT_HASH_SECRET is required in production for semantic duplicate protection."
    );
  }
  return getRateLimitSecret();
}

export function computeSemanticFingerprintHmac(
  normalized: NormalizedEnquiryPayload,
  secret: string,
  environmentNamespace: string
): string {
  const canonical = JSON.stringify({
    ns: environmentNamespace,
    name: normalized.name,
    email: normalized.email,
    company: normalized.company ?? "",
    projectType: normalized.projectType,
    budget: normalized.budget ?? "",
    timeline: normalized.timeline ?? "",
    preferredContactMethod: normalized.preferredContactMethod ?? "",
    whatHappensToday: normalized.whatHappensToday ?? "",
    whatToChange: normalized.whatToChange,
    productUpdatesOptIn: normalized.productUpdatesOptIn,
  });
  return crypto
    .createHmac("sha256", secret)
    .update(`ycn:enquiry:semantic:v1:${canonical}`)
    .digest("hex");
}

export function computePayloadDigestHmac(
  normalized: NormalizedEnquiryPayload,
  secret: string
): string {
  const canonical = JSON.stringify({
    name: normalized.name,
    email: normalized.email,
    company: normalized.company ?? "",
    projectType: normalized.projectType,
    budget: normalized.budget ?? "",
    timeline: normalized.timeline ?? "",
    preferredContactMethod: normalized.preferredContactMethod ?? "",
    whatHappensToday: normalized.whatHappensToday ?? "",
    whatToChange: normalized.whatToChange,
    privacyNoticeVersion: normalized.privacyNoticeVersion,
    productUpdatesOptIn: normalized.productUpdatesOptIn,
  });
  return crypto
    .createHmac("sha256", secret)
    .update(`ycn:enquiry:payload:v1:${canonical}`)
    .digest("hex");
}

export function verifyImmutableNoticeRecord(
  notice: PrivacyNoticeRecord | undefined,
  now: Date
): { valid: true; basis: EnquiryProcessingBasisCode } | { valid: false; reason: string } {
  if (!notice) {
    return { valid: false, reason: "notice_not_found" };
  }
  if (notice.status !== "published_immutable") {
    return { valid: false, reason: `notice_status_${notice.status}` };
  }
  if (notice.supersededAt !== null) {
    return { valid: false, reason: "notice_superseded" };
  }
  if (!notice.publishedAt) {
    return { valid: false, reason: "notice_unpublished" };
  }
  if (notice.effectiveAt && notice.effectiveAt.getTime() > now.getTime()) {
    return { valid: false, reason: "notice_not_yet_effective" };
  }
  if (
    !APPROVED_CANDIDATE_ENQUIRY_BASES.includes(
      notice.defaultEnquiryBasisCode as EnquiryProcessingBasisCode
    )
  ) {
    return { valid: false, reason: "invalid_candidate_basis" };
  }
  if (!notice.contentSnapshot.trim()) {
    return { valid: false, reason: "empty_notice_snapshot" };
  }
  const actualSha256 = computeNoticeContentSha256(notice.contentSnapshot);
  if (actualSha256 !== notice.contentSha256) {
    return { valid: false, reason: "notice_hash_mismatch" };
  }

  return {
    valid: true,
    basis: notice.defaultEnquiryBasisCode as EnquiryProcessingBasisCode,
  };
}

export type DrizzleAcceptanceDb = Pick<
  PostgresJsDatabase<typeof schema>,
  "transaction" | "select" | "insert"
>;

/**
 * Non-routed full V1 transactional enquiry acceptance core (YCN-FULL-V1-ENQUIRY-01A).
 * Commits lead + immutable notice reference + append-only privacy evidence + atomic
 * submission claim in one PostgreSQL transaction. Never exposes a public route here.
 */
export async function acceptEnquiryInTransaction(
  database: DrizzleAcceptanceDb,
  rawInput: unknown,
  options: AcceptEnquiryOptions = {}
): Promise<AcceptEnquiryResult> {
  if (
    rawInput &&
    typeof rawInput === "object" &&
    "honeypot" in rawInput &&
    typeof (rawInput as { honeypot?: unknown }).honeypot === "string" &&
    ((rawInput as { honeypot: string }).honeypot || "").trim() !== ""
  ) {
    return {
      accepted: false,
      code: "HONEYPOT_TRIGGERED",
      message: "Enquiry was not accepted.",
    };
  }

  const parsed = enquirySubmissionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      accepted: false,
      code: "INVALID_INPUT",
      message: "Check the highlighted details and try again.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const normalized = normalizeEnquirySubmission(parsed.data);
  const now = options.now ?? new Date();
  const dedupeWindowMs =
    options.dedupeWindowMs ?? DEFAULT_SEMANTIC_DEDUPE_WINDOW_MS;
  const environmentNamespace = options.environmentNamespace ?? "production";
  const requestId = options.requestId ?? crypto.randomUUID();
  const hmacSecret = resolveSemanticDedupeHmacSecret(
    options.hmacSecret,
    options.env
  );
  const fingerprintHmac = computeSemanticFingerprintHmac(
    normalized,
    hmacSecret,
    environmentNamespace
  );
  const payloadDigest = computePayloadDigestHmac(normalized, hmacSecret);
  const nextLeadId =
    options.leadIdGenerator?.() ?? `lead_${crypto.randomUUID()}`;
  const makeEventId =
    options.eventIdGenerator ?? (() => `evt_${crypto.randomUUID()}`);
  const claimExpiresAt = new Date(now.getTime() + dedupeWindowMs);

  try {
    return await database.transaction(async (tx) => {
      // 1. Check whether idempotencyKey already corresponds to a committed lead + claim.
      // Genuine committed retries succeed even if the referenced notice was later superseded.
      const existingByKey = await tx
        .select({
          leadId: leads.leadId,
          payloadDigest: leadSubmissionClaims.payloadDigest,
        })
        .from(leads)
        .leftJoin(
          leadSubmissionClaims,
          eq(leadSubmissionClaims.leadId, leads.leadId)
        )
        .where(eq(leads.idempotencyKey, normalized.idempotencyKey))
        .limit(1);

      if (existingByKey.length > 0) {
        const existing = existingByKey[0];
        if (existing.payloadDigest && existing.payloadDigest === payloadDigest) {
          return {
            accepted: true as const,
            duplicate: true as const,
            duplicateReason: "idempotency_key" as const,
            leadId: existing.leadId,
            shouldNotify: false as const,
          };
        }
        throw new IdempotencyConflictAbortError();
      }

      // 2. Verify trusted immutable privacy notice record before writing anything.
      const noticeRows = await tx
        .select({
          noticeVersionId: privacyNoticeVersions.noticeVersionId,
          noticeType: privacyNoticeVersions.noticeType,
          status: privacyNoticeVersions.status,
          defaultEnquiryBasisCode:
            privacyNoticeVersions.defaultEnquiryBasisCode,
          contentSnapshot: privacyNoticeVersions.contentSnapshot,
          contentSha256: privacyNoticeVersions.contentSha256,
          publishedAt: privacyNoticeVersions.publishedAt,
          effectiveAt: privacyNoticeVersions.effectiveAt,
          supersededAt: privacyNoticeVersions.supersededAt,
        })
        .from(privacyNoticeVersions)
        .where(
          eq(
            privacyNoticeVersions.noticeVersionId,
            normalized.privacyNoticeVersion
          )
        )
        .limit(1);

      const noticeCheck = verifyImmutableNoticeRecord(noticeRows[0], now);
      if (!noticeCheck.valid) {
        throw new InvalidNoticeAbortError(noticeCheck.reason);
      }

      const verifiedNotice = noticeRows[0];

      // 3. Insert lead with split problem answers + auditable lastMeaningfulContactAt.
      const insertedLeads = await tx
        .insert(leads)
        .values({
          leadId: nextLeadId,
          idempotencyKey: normalized.idempotencyKey,
          name: normalized.name,
          email: normalized.email,
          company: normalized.company,
          projectType: normalized.projectType,
          budget: normalized.budget,
          timeline: normalized.timeline,
          preferredContactMethod: normalized.preferredContactMethod,
          whatHappensToday: normalized.whatHappensToday,
          whatToChange: normalized.whatToChange,
          message: normalized.composedMessage,
          status: "accepted",
          notificationStatus: "pending",
          notificationAttempts: 0,
          lastMeaningfulContactAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: leads.idempotencyKey })
        .returning({ leadId: leads.leadId });

      if (!insertedLeads || insertedLeads.length === 0) {
        const raced = await tx
          .select({
            leadId: leads.leadId,
            payloadDigest: leadSubmissionClaims.payloadDigest,
          })
          .from(leads)
          .leftJoin(
            leadSubmissionClaims,
            eq(leadSubmissionClaims.leadId, leads.leadId)
          )
          .where(eq(leads.idempotencyKey, normalized.idempotencyKey))
          .limit(1);

        if (
          raced.length > 0 &&
          raced[0].payloadDigest &&
          raced[0].payloadDigest === payloadDigest
        ) {
          return {
            accepted: true as const,
            duplicate: true as const,
            duplicateReason: "idempotency_key" as const,
            leadId: raced[0].leadId,
            shouldNotify: false as const,
          };
        }
        throw new IdempotencyConflictAbortError();
      }

      const acceptedLeadId = insertedLeads[0].leadId;
      const productUpdatesAction = normalized.productUpdatesOptIn
        ? ("granted" as const)
        : ("declined" as const);

      // 4. Insert append-only privacy and permission evidence in the same transaction.
      await tx.insert(leadConsentEvents).values([
        {
          eventId: makeEventId(),
          leadId: acceptedLeadId,
          purposeCode: "enquiry_processing",
          eventAction: "notice_presented",
          processingBasisCode: noticeCheck.basis,
          noticeVersionId: verifiedNotice.noticeVersionId,
          outreachChannel: null,
          occurredAt: now,
          capturedAt: now,
          sourceChannel: WEBSITE_SOURCE_CHANNEL,
          formRevision: FULL_FORM_REVISION,
          evidenceMetadata: {
            requestId,
            splitAnswersCaptured: true,
            noticeContentSha256: verifiedNotice.contentSha256,
          },
        },
        {
          eventId: makeEventId(),
          leadId: acceptedLeadId,
          purposeCode: "enquiry_processing",
          eventAction: "processing_recorded",
          processingBasisCode: noticeCheck.basis,
          noticeVersionId: verifiedNotice.noticeVersionId,
          outreachChannel: null,
          occurredAt: now,
          capturedAt: now,
          sourceChannel: WEBSITE_SOURCE_CHANNEL,
          formRevision: FULL_FORM_REVISION,
          evidenceMetadata: {
            requestId,
            txAtomicLeadAndEvidence: true,
          },
        },
        {
          eventId: makeEventId(),
          leadId: acceptedLeadId,
          purposeCode: "product_updates",
          eventAction: productUpdatesAction,
          processingBasisCode: "consent",
          noticeVersionId: verifiedNotice.noticeVersionId,
          outreachChannel: "email",
          occurredAt: now,
          capturedAt: now,
          sourceChannel: WEBSITE_SOURCE_CHANNEL,
          formRevision: FULL_FORM_REVISION,
          evidenceMetadata: {
            requestId,
            uiControlDefaultOff: true,
            optInChecked: normalized.productUpdatesOptIn,
            inferredFromEnquiry: false,
            whatsappMarketingPermitted: false,
          },
        },
      ]);

      // 5. Claim or atomically reclaim the semantic deduplication window.
      // If an unexpired claim exists, abort transaction to roll back tentative lead & evidence.
      const claimRows = await tx
        .insert(leadSubmissionClaims)
        .values({
          environmentNamespace,
          fingerprintHmac,
          payloadDigest,
          idempotencyKey: normalized.idempotencyKey,
          leadId: acceptedLeadId,
          noticeVersionId: verifiedNotice.noticeVersionId,
          expiresAt: claimExpiresAt,
          createdAt: now,
        })
        .onConflictDoUpdate({
          target: [
            leadSubmissionClaims.environmentNamespace,
            leadSubmissionClaims.fingerprintHmac,
          ],
          set: {
            leadId: acceptedLeadId,
            idempotencyKey: normalized.idempotencyKey,
            payloadDigest,
            noticeVersionId: verifiedNotice.noticeVersionId,
            expiresAt: claimExpiresAt,
            createdAt: now,
          },
          setWhere: lte(leadSubmissionClaims.expiresAt, now),
        })
        .returning({ id: leadSubmissionClaims.id, leadId: leadSubmissionClaims.leadId });

      if (!claimRows || claimRows.length === 0) {
        const activeClaimRows = await tx
          .select({ leadId: leadSubmissionClaims.leadId })
          .from(leadSubmissionClaims)
          .where(
            and(
              eq(
                leadSubmissionClaims.environmentNamespace,
                environmentNamespace
              ),
              eq(leadSubmissionClaims.fingerprintHmac, fingerprintHmac)
            )
          )
          .limit(1);

        if (activeClaimRows.length === 0) {
          throw new Error(
            "Semantic deduplication claim conflict without retrievable active claim"
          );
        }
        throw new SemanticDuplicateAbortError(activeClaimRows[0].leadId);
      }

      return {
        accepted: true as const,
        duplicate: false as const,
        leadId: acceptedLeadId,
        shouldNotify: true as const,
        noticeVersionId: verifiedNotice.noticeVersionId,
        enquiryBasisCode: noticeCheck.basis,
        productUpdatesAction,
        capturedAt: now,
      };
    });
  } catch (err) {
    if (err instanceof SemanticDuplicateAbortError) {
      return {
        accepted: true,
        duplicate: true,
        duplicateReason: "semantic_window",
        leadId: err.existingLeadId,
        shouldNotify: false,
      };
    }
    if (err instanceof IdempotencyConflictAbortError) {
      return {
        accepted: false,
        code: "IDEMPOTENCY_CONFLICT",
        message:
          "This submission request conflicts with a previous submission. Please refresh and try again.",
      };
    }
    if (err instanceof InvalidNoticeAbortError) {
      return {
        accepted: false,
        code: "INVALID_NOTICE",
        message: "The referenced privacy notice is invalid or no longer active.",
      };
    }
    throw err;
  }
}

export async function recordMarketingWithdrawal(
  database: DrizzleAcceptanceDb,
  input: {
    leadId: string;
    noticeVersionId: string;
    requestId?: string;
    now?: Date;
    eventIdGenerator?: () => string;
  }
): Promise<{ eventId: string; leadId: string; action: "withdrawn" }> {
  const now = input.now ?? new Date();
  const requestId = input.requestId ?? crypto.randomUUID();
  const eventId = input.eventIdGenerator?.() ?? `evt_${crypto.randomUUID()}`;

  return await database.transaction(async (tx) => {
    const existingLead = await tx
      .select({ leadId: leads.leadId })
      .from(leads)
      .where(eq(leads.leadId, input.leadId))
      .limit(1);

    if (existingLead.length === 0) {
      throw new Error(`Lead ${input.leadId} not found for withdrawal event`);
    }

    const noticeRows = await tx
      .select({
        noticeVersionId: privacyNoticeVersions.noticeVersionId,
        status: privacyNoticeVersions.status,
        contentSnapshot: privacyNoticeVersions.contentSnapshot,
        contentSha256: privacyNoticeVersions.contentSha256,
      })
      .from(privacyNoticeVersions)
      .where(eq(privacyNoticeVersions.noticeVersionId, input.noticeVersionId))
      .limit(1);

    if (
      noticeRows.length === 0 ||
      noticeRows[0].status === "draft" ||
      computeNoticeContentSha256(noticeRows[0].contentSnapshot) !==
        noticeRows[0].contentSha256
    ) {
      throw new Error(
        `Notice version ${input.noticeVersionId} invalid for withdrawal event`
      );
    }

    await tx.insert(leadConsentEvents).values({
      eventId,
      leadId: input.leadId,
      purposeCode: "product_updates",
      eventAction: "withdrawn",
      processingBasisCode: "consent",
      noticeVersionId: input.noticeVersionId,
      outreachChannel: "email",
      occurredAt: now,
      capturedAt: now,
      sourceChannel: "operator_withdrawal_workflow",
      formRevision: "operator-v1",
      evidenceMetadata: {
        requestId,
        operatorRecorded: true,
        preservesHistoricalEvents: true,
      },
    });

    return { eventId, leadId: input.leadId, action: "withdrawn" as const };
  });
}

export function deriveCurrentProductUpdatesPermission(
  events: ReadonlyArray<{
    purposeCode: string;
    eventAction: string;
    outreachChannel: string | null;
    capturedAt: Date;
  }>,
  outreachChannel: "email" = "email"
): ProductUpdatesStatus {
  const relevant = events
    .filter(
      (ev) =>
        ev.purposeCode === "product_updates" &&
        ev.outreachChannel === outreachChannel &&
        (ev.eventAction === "granted" ||
          ev.eventAction === "declined" ||
          ev.eventAction === "withdrawn")
    )
    .sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());

  if (relevant.length === 0) {
    return "unknown";
  }

  const latest = relevant[relevant.length - 1];
  if (latest.eventAction === "withdrawn") return "withdrawn";
  if (latest.eventAction === "granted") return "granted";
  if (latest.eventAction === "declined") return "declined";
  return "unknown";
}
