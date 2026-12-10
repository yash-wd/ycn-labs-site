import crypto from "crypto";
import { and, eq, lte, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/lib/db/schema";
import {
  leads,
  privacyNoticeVersions,
  leadConsentEvents,
  leadSubmissionReceipts,
  leadSubmissionClaims,
} from "@/lib/db/schema";
import {
  enquirySubmissionSchema,
  type EnquirySubmissionData,
} from "@/lib/validation/contact";
import type { NoticeEnvironmentScope } from "@/lib/contact/notices";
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
export type NoticeValidationScope =
  | "enquiry_processing"
  | "product_updates_email";
export type ProductUpdatesStatus =
  | "granted"
  | "declined"
  | "withdrawn"
  | "unknown";

export interface PrivacyNoticeRecord {
  noticeVersionId: string;
  noticeType: string;
  environmentScope?: NoticeEnvironmentScope | string;
  status: string;
  defaultEnquiryBasisCode: string;
  coversEnquiryProcessing: boolean;
  coversProductUpdatesEmail: boolean;
  contentSnapshot: string;
  contentSha256: string;
  publishedAt: Date | null;
  effectiveAt: Date | null;
  supersededAt: Date | null;
  ownerApprovedBy: string | null;
  ownerApprovedAt: Date | null;
}

export interface NormalizedEnquiryPayload {
  enquiryKind: "contact" | "brief";
  name: string;
  email: string;
  topic: string | null;
  message: string | null;
  businessType: string | null;
  service: string | null;
  goals: string[] | null;
  features: string[] | null;
  pages: string | null;
  contentReadiness: string | null;
  budgetRange: string | null;
  timeline: string | null;
  note: string | null;
  privacyNoticeVersion: string;
  productUpdatesOffered: boolean;
  productUpdatesOptIn: boolean;
  productUpdatesNoticeVersion: string | null;
  idempotencyKey: string;
}

export type AcceptEnquiryResult =
  | {
      accepted: true;
      duplicate: false;
      leadId: string;
      shouldNotify: true;
      noticeVersionId: string;
      productUpdatesNoticeVersionId: string | null;
      enquiryBasisCode: EnquiryProcessingBasisCode;
      productUpdatesAction: "granted" | "declined" | "not_offered";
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
  expectedEnvironmentScope?: NoticeEnvironmentScope;
  expectedEnquiryContentSha256?: string;
  requestId?: string;
  now?: Date;
  dedupeWindowMs?: number;
  hmacSecret?: string;
  env?: NodeJS.ProcessEnv;
  leadIdGenerator?: () => string;
  eventIdGenerator?: () => string;
}

class SemanticRaceBindAliasAbortError extends Error {
  constructor(public readonly existingLeadId: string) {
    super(`Semantic race matched committed lead ${existingLeadId}`);
    this.name = "SemanticRaceBindAliasAbortError";
  }
}

class IdempotencyConflictAbortError extends Error {
  constructor() {
    super("Idempotency key reused with conflicting payload or namespace");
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
  const productUpdatesOffered = Boolean(data.productUpdatesOffered);
  const common = {
    name: data.name.trim(),
    email: data.email.trim().toLowerCase(),
    privacyNoticeVersion: data.privacyNoticeVersion.trim(),
    productUpdatesOffered,
    productUpdatesOptIn: productUpdatesOffered
      ? Boolean(data.productUpdatesOptIn)
      : false,
    productUpdatesNoticeVersion: productUpdatesOffered
      ? data.productUpdatesNoticeVersion?.trim() || null
      : null,
    idempotencyKey: data.idempotencyKey.trim(),
  };

  if (data.kind === "contact") {
    return {
      enquiryKind: "contact",
      ...common,
      topic: data.topic,
      message: data.message.trim(),
      businessType: null,
      service: null,
      goals: null,
      features: null,
      pages: null,
      contentReadiness: null,
      budgetRange: null,
      timeline: null,
      note: null,
    };
  }

  return {
    enquiryKind: "brief",
    ...common,
    topic: null,
    message: null,
    businessType: data.businessType,
    service: data.service,
    goals: [...data.goals].sort(),
    features: [...data.features].sort(),
    pages: data.pages,
    contentReadiness: data.contentReadiness,
    budgetRange: data.budgetRange,
    timeline: data.timeline,
    note: data.note?.trim() || null,
  };
}

/**
 * Resolves the HMAC secret for semantic duplicate fingerprints and receipt digests.
 * Never falls back to a hardcoded value in NODE_ENV === "production".
 * Key rotation strategy prerequisite: before rotating RATE_LIMIT_HASH_SECRET in production,
 * future M13 rotation tooling must support dual-secret or versioned digest verification so
 * existing durable receipts are never falsely rejected.
 */
export function resolveSemanticDedupeHmacSecret(
  secretOverride?: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  if (secretOverride && secretOverride.trim().length >= 16) {
    return secretOverride.trim();
  }
  if (
    env.RATE_LIMIT_HASH_SECRET &&
    env.RATE_LIMIT_HASH_SECRET.trim().length >= 16
  ) {
    return env.RATE_LIMIT_HASH_SECRET.trim();
  }
  if (env.NODE_ENV === "production") {
    throw new Error(
      "RATE_LIMIT_HASH_SECRET is required in production for semantic duplicate and receipt protection."
    );
  }
  return getRateLimitSecret();
}

function buildCanonicalSubmissionIdentity(
  normalized: NormalizedEnquiryPayload,
  environmentNamespace: string
): string {
  return JSON.stringify({
    ns: environmentNamespace,
    enquiryKind: normalized.enquiryKind,
    name: normalized.name,
    email: normalized.email,
    topic: normalized.topic ?? "",
    message: normalized.message ?? "",
    businessType: normalized.businessType ?? "",
    service: normalized.service ?? "",
    goals: normalized.goals ? [...normalized.goals].sort() : [],
    features: normalized.features ? [...normalized.features].sort() : [],
    pages: normalized.pages ?? "",
    contentReadiness: normalized.contentReadiness ?? "",
    budgetRange: normalized.budgetRange ?? "",
    timeline: normalized.timeline ?? "",
    note: normalized.note ?? "",
    privacyNoticeVersion: normalized.privacyNoticeVersion,
    productUpdatesOffered: normalized.productUpdatesOffered,
    productUpdatesOptIn: normalized.productUpdatesOptIn,
    productUpdatesNoticeVersion: normalized.productUpdatesNoticeVersion ?? "",
  });
}

export function computeSemanticFingerprintHmac(
  normalized: NormalizedEnquiryPayload,
  secret: string,
  environmentNamespace: string
): string {
  const canonical = buildCanonicalSubmissionIdentity(
    normalized,
    environmentNamespace
  );
  return crypto
    .createHmac("sha256", secret)
    .update(`ycn:enquiry:semantic:v2:${canonical}`)
    .digest("hex");
}

export function computePayloadDigestHmac(
  normalized: NormalizedEnquiryPayload,
  secret: string,
  environmentNamespace: string
): string {
  const canonical = buildCanonicalSubmissionIdentity(
    normalized,
    environmentNamespace
  );
  return crypto
    .createHmac("sha256", secret)
    .update(`ycn:enquiry:payload:v2:${canonical}`)
    .digest("hex");
}

export function verifyImmutableNoticeRecord(
  notice: PrivacyNoticeRecord | undefined,
  requiredScope: NoticeValidationScope,
  now: Date,
  options: {
    allowSupersededForWithdrawal?: boolean;
    expectedEnvironmentScope?: NoticeEnvironmentScope;
    expectedContentSha256?: string;
  } = {}
):
  | { valid: true; basis: EnquiryProcessingBasisCode }
  | { valid: false; reason: string } {
  if (!notice) {
    return { valid: false, reason: "notice_not_found" };
  }

  if (options.expectedEnvironmentScope) {
    if (!notice.environmentScope) {
      return { valid: false, reason: "notice_missing_environment_scope" };
    }
    if (notice.environmentScope !== options.expectedEnvironmentScope) {
      return {
        valid: false,
        reason: `notice_environment_scope_${notice.environmentScope}`,
      };
    }
  }

  const allowedStatuses = options.allowSupersededForWithdrawal
    ? ["published_immutable", "superseded"]
    : ["published_immutable"];

  if (!allowedStatuses.includes(notice.status)) {
    return { valid: false, reason: `notice_status_${notice.status}` };
  }

  if (!options.allowSupersededForWithdrawal && notice.supersededAt !== null) {
    return { valid: false, reason: "notice_superseded" };
  }

  if (!notice.ownerApprovedBy || !notice.ownerApprovedBy.trim()) {
    return { valid: false, reason: "notice_missing_owner_approval" };
  }
  if (!notice.ownerApprovedAt) {
    return { valid: false, reason: "notice_missing_approval_timestamp" };
  }
  if (notice.ownerApprovedAt.getTime() > now.getTime()) {
    return { valid: false, reason: "notice_future_approval_timestamp" };
  }

  if (!notice.publishedAt) {
    return { valid: false, reason: "notice_unpublished" };
  }
  if (notice.publishedAt.getTime() > now.getTime()) {
    return { valid: false, reason: "notice_future_published_timestamp" };
  }
  if (notice.publishedAt.getTime() < notice.ownerApprovedAt.getTime()) {
    return { valid: false, reason: "notice_published_before_approval" };
  }

  if (notice.effectiveAt) {
    if (notice.effectiveAt.getTime() > now.getTime()) {
      return { valid: false, reason: "notice_not_yet_effective" };
    }
    if (notice.effectiveAt.getTime() < notice.ownerApprovedAt.getTime()) {
      return { valid: false, reason: "notice_effective_before_approval" };
    }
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
  if (
    computeNoticeContentSha256(notice.contentSnapshot) !== notice.contentSha256
  ) {
    return { valid: false, reason: "notice_hash_mismatch" };
  }
  if (
    options.expectedContentSha256 &&
    notice.contentSha256 !== options.expectedContentSha256
  ) {
    return { valid: false, reason: "notice_expected_hash_mismatch" };
  }

  if (requiredScope === "enquiry_processing") {
    if (
      !notice.coversEnquiryProcessing ||
      (notice.noticeType !== "enquiry" && notice.noticeType !== "bundled")
    ) {
      return { valid: false, reason: "notice_does_not_cover_enquiry" };
    }
  } else {
    if (
      !notice.coversProductUpdatesEmail ||
      (notice.noticeType !== "product_updates" &&
        notice.noticeType !== "bundled")
    ) {
      return {
        valid: false,
        reason: "notice_does_not_cover_product_updates_email",
      };
    }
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

type AcceptanceTx = Parameters<
  Parameters<DrizzleAcceptanceDb["transaction"]>[0]
>[0];

const NOTICE_SELECT_FIELDS = {
  noticeVersionId: privacyNoticeVersions.noticeVersionId,
  noticeType: privacyNoticeVersions.noticeType,
  environmentScope: privacyNoticeVersions.environmentScope,
  status: privacyNoticeVersions.status,
  defaultEnquiryBasisCode: privacyNoticeVersions.defaultEnquiryBasisCode,
  coversEnquiryProcessing: privacyNoticeVersions.coversEnquiryProcessing,
  coversProductUpdatesEmail: privacyNoticeVersions.coversProductUpdatesEmail,
  contentSnapshot: privacyNoticeVersions.contentSnapshot,
  contentSha256: privacyNoticeVersions.contentSha256,
  publishedAt: privacyNoticeVersions.publishedAt,
  effectiveAt: privacyNoticeVersions.effectiveAt,
  supersededAt: privacyNoticeVersions.supersededAt,
  ownerApprovedBy: privacyNoticeVersions.ownerApprovedBy,
  ownerApprovedAt: privacyNoticeVersions.ownerApprovedAt,
};

/**
 * Computes a deterministic, namespaced 64-bit PostgreSQL transaction-scoped
 * advisory lock key pair (int4, int4) for a globally unique request idempotencyKey.
 */
export function computeIdempotencyAdvisoryLockPair(
  idempotencyKey: string
): [number, number] {
  const digest = crypto
    .createHash("sha256")
    .update(`ycn:enquiry:idempotency_key:v1\0${idempotencyKey}`, "utf8")
    .digest();
  return [digest.readInt32BE(0), digest.readInt32BE(4)];
}

async function acquireIdempotencyAdvisoryLock(
  tx: AcceptanceTx,
  idempotencyKey: string
): Promise<void> {
  const [lockKey1, lockKey2] = computeIdempotencyAdvisoryLockPair(idempotencyKey);
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(${lockKey1}::integer, ${lockKey2}::integer)`
  );
}

function getPgErrorCode(err: unknown): string | null {
  let current: unknown = err;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && code.length > 0) {
      return code;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

function isUniqueConstraintViolation(err: unknown): boolean {
  return getPgErrorCode(err) === "23505";
}

async function resolveReceiptOrLegacyConflictInTx(
  tx: AcceptanceTx,
  params: {
    idempotencyKey: string;
    environmentNamespace: string;
    payloadDigest: string;
  }
): Promise<{
  accepted: true;
  duplicate: true;
  duplicateReason: "idempotency_key";
  leadId: string;
  shouldNotify: false;
} | null> {
  const existingReceipts = await tx
    .select({
      leadId: leadSubmissionReceipts.leadId,
      environmentNamespace: leadSubmissionReceipts.environmentNamespace,
      payloadDigest: leadSubmissionReceipts.payloadDigest,
    })
    .from(leadSubmissionReceipts)
    .where(eq(leadSubmissionReceipts.idempotencyKey, params.idempotencyKey))
    .limit(1);

  if (existingReceipts.length > 0) {
    const receipt = existingReceipts[0];
    if (
      receipt.environmentNamespace === params.environmentNamespace &&
      receipt.payloadDigest === params.payloadDigest
    ) {
      return {
        accepted: true as const,
        duplicate: true as const,
        duplicateReason: "idempotency_key" as const,
        leadId: receipt.leadId,
        shouldNotify: false as const,
      };
    }
    throw new IdempotencyConflictAbortError();
  }

  // Guard historical pre-0003 leads that lack a receipt digest: fail closed, never manufacture a match.
  const legacyLeadByKey = await tx
    .select({ leadId: leads.leadId })
    .from(leads)
    .where(eq(leads.idempotencyKey, params.idempotencyKey))
    .limit(1);

  if (legacyLeadByKey.length > 0) {
    throw new IdempotencyConflictAbortError();
  }

  return null;
}

async function resolveReceiptAfterUniqueViolationInFreshTx(
  database: DrizzleAcceptanceDb,
  params: {
    idempotencyKey: string;
    environmentNamespace: string;
    payloadDigest: string;
  }
): Promise<
  | {
      accepted: true;
      duplicate: true;
      duplicateReason: "idempotency_key";
      leadId: string;
      shouldNotify: false;
    }
  | {
      accepted: false;
      code: "IDEMPOTENCY_CONFLICT";
      message: string;
    }
> {
  try {
    return await database.transaction(async (tx) => {
      await acquireIdempotencyAdvisoryLock(tx, params.idempotencyKey);
      const existing = await resolveReceiptOrLegacyConflictInTx(tx, params);
      if (existing) {
        return existing;
      }
      throw new IdempotencyConflictAbortError();
    });
  } catch (err) {
    if (err instanceof IdempotencyConflictAbortError) {
      return {
        accepted: false,
        code: "IDEMPOTENCY_CONFLICT",
        message:
          "This submission request conflicts with a previous submission. Please refresh and try again.",
      };
    }
    throw err;
  }
}

async function lockAndVerifyRequiredNotices(
  tx: AcceptanceTx,
  params: {
    enquiryNoticeVersionId: string;
    updatesOffered: boolean;
    updatesNoticeVersionId: string | null;
    expectedEnvironmentScope?: NoticeEnvironmentScope;
    expectedEnquiryContentSha256?: string;
    now: Date;
  }
): Promise<{
  verifiedEnquiryNotice: PrivacyNoticeRecord;
  enquiryBasis: EnquiryProcessingBasisCode;
  verifiedUpdatesNotice: PrivacyNoticeRecord | null;
}> {
  if (params.updatesOffered && !params.updatesNoticeVersionId) {
    throw new InvalidNoticeAbortError("missing_product_updates_notice_version");
  }

  // Acquire transaction-held FOR SHARE row locks in deterministic sorted order
  // so concurrent supersession waits until commit (or blocks acceptance first).
  const distinctNoticeIds = Array.from(
    new Set([
      params.enquiryNoticeVersionId,
      ...(params.updatesOffered && params.updatesNoticeVersionId
        ? [params.updatesNoticeVersionId]
        : []),
    ])
  ).sort();

  const lockedNotices = new Map<string, PrivacyNoticeRecord | undefined>();
  for (const noticeId of distinctNoticeIds) {
    const rows = await tx
      .select(NOTICE_SELECT_FIELDS)
      .from(privacyNoticeVersions)
      .where(eq(privacyNoticeVersions.noticeVersionId, noticeId))
      .limit(1)
      .for("share");
    lockedNotices.set(noticeId, rows[0]);
  }

  const verifiedEnquiryNotice = lockedNotices.get(params.enquiryNoticeVersionId);
  const enquiryCheck = verifyImmutableNoticeRecord(
    verifiedEnquiryNotice,
    "enquiry_processing",
    params.now,
    {
      expectedEnvironmentScope: params.expectedEnvironmentScope,
      expectedContentSha256: params.expectedEnquiryContentSha256,
    }
  );
  if (!enquiryCheck.valid || !verifiedEnquiryNotice) {
    throw new InvalidNoticeAbortError(
      enquiryCheck.valid ? "missing_notice" : enquiryCheck.reason
    );
  }

  let verifiedUpdatesNotice: PrivacyNoticeRecord | null = null;
  if (params.updatesOffered && params.updatesNoticeVersionId) {
    const candidateUpdatesNotice = lockedNotices.get(
      params.updatesNoticeVersionId
    );
    const updatesCheck = verifyImmutableNoticeRecord(
      candidateUpdatesNotice,
      "product_updates_email",
      params.now,
      { expectedEnvironmentScope: params.expectedEnvironmentScope }
    );
    if (!updatesCheck.valid || !candidateUpdatesNotice) {
      throw new InvalidNoticeAbortError(
        updatesCheck.valid ? "missing_notice" : updatesCheck.reason
      );
    }
    verifiedUpdatesNotice = candidateUpdatesNotice;
  }

  return {
    verifiedEnquiryNotice,
    enquiryBasis: enquiryCheck.basis,
    verifiedUpdatesNotice,
  };
}

async function bindAliasReceiptInTransaction(
  database: DrizzleAcceptanceDb,
  params: {
    idempotencyKey: string;
    environmentNamespace: string;
    targetLeadId: string;
    payloadDigest: string;
    enquiryNoticeVersionId: string;
    productUpdatesNoticeVersionId: string | null;
    expectedEnvironmentScope?: NoticeEnvironmentScope;
    now: Date;
  }
): Promise<{ leadId: string; reason: "idempotency_key" | "semantic_window" }> {
  return await database.transaction(async (tx) => {
    await acquireIdempotencyAdvisoryLock(tx, params.idempotencyKey);

    const existingReceipt = await resolveReceiptOrLegacyConflictInTx(tx, {
      idempotencyKey: params.idempotencyKey,
      environmentNamespace: params.environmentNamespace,
      payloadDigest: params.payloadDigest,
    });
    if (existingReceipt) {
      return {
        leadId: existingReceipt.leadId,
        reason: "idempotency_key" as const,
      };
    }

    // Lock and verify notices with FOR SHARE before inserting a new alias receipt
    // so concurrent supersession cannot race past alias binding.
    await lockAndVerifyRequiredNotices(tx, {
      enquiryNoticeVersionId: params.enquiryNoticeVersionId,
      updatesOffered: params.productUpdatesNoticeVersionId !== null,
      updatesNoticeVersionId: params.productUpdatesNoticeVersionId,
      expectedEnvironmentScope: params.expectedEnvironmentScope,
      now: params.now,
    });

    // Confirm target committed lead exists before inserting alias receipt (no orphaned receipt)
    const targetLead = await tx
      .select({ leadId: leads.leadId })
      .from(leads)
      .where(eq(leads.leadId, params.targetLeadId))
      .limit(1);

    if (targetLead.length === 0) {
      throw new Error(
        `Cannot bind alias receipt: target lead ${params.targetLeadId} missing`
      );
    }

    const insertedAlias = await tx
      .insert(leadSubmissionReceipts)
      .values({
        idempotencyKey: params.idempotencyKey,
        environmentNamespace: params.environmentNamespace,
        leadId: params.targetLeadId,
        payloadDigest: params.payloadDigest,
        enquiryNoticeVersionId: params.enquiryNoticeVersionId,
        productUpdatesNoticeVersionId: params.productUpdatesNoticeVersionId,
        createdAt: params.now,
      })
      .onConflictDoNothing({ target: leadSubmissionReceipts.idempotencyKey })
      .returning({
        id: leadSubmissionReceipts.id,
        leadId: leadSubmissionReceipts.leadId,
      });

    if (!insertedAlias || insertedAlias.length === 0) {
      const racedAlias = await resolveReceiptOrLegacyConflictInTx(tx, {
        idempotencyKey: params.idempotencyKey,
        environmentNamespace: params.environmentNamespace,
        payloadDigest: params.payloadDigest,
      });
      if (racedAlias) {
        return {
          leadId: racedAlias.leadId,
          reason: "idempotency_key" as const,
        };
      }
      throw new IdempotencyConflictAbortError();
    }

    return {
      leadId: insertedAlias[0].leadId,
      reason: "semantic_window" as const,
    };
  });
}

/**
 * Non-routed full V1 transactional enquiry acceptance core (YCN-FULL-V1-ENQUIRY-01A-CORRECTION-02).
 * Coordinates per-request-key PostgreSQL advisory locks across durable receipt lookups and legacy checks,
 * holds deterministic FOR SHARE row locks on privacy notices until commit, and preserves committed
 * receipts across semantic-window expiry and subsequent notice supersession.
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
  const payloadDigest = computePayloadDigestHmac(
    normalized,
    hmacSecret,
    environmentNamespace
  );
  const nextLeadId =
    options.leadIdGenerator?.() ?? `lead_${crypto.randomUUID()}`;
  const makeEventId =
    options.eventIdGenerator ?? (() => `evt_${crypto.randomUUID()}`);
  const claimExpiresAt = new Date(now.getTime() + dedupeWindowMs);

  try {
    return await database.transaction(async (tx) => {
      // 1. Serialize per globally unique request key before receipt and legacy lookups (T01).
      await acquireIdempotencyAdvisoryLock(tx, normalized.idempotencyKey);

      const existingOrLegacyConflict =
        await resolveReceiptOrLegacyConflictInTx(tx, {
          idempotencyKey: normalized.idempotencyKey,
          environmentNamespace,
          payloadDigest,
        });
      if (existingOrLegacyConflict) {
        return existingOrLegacyConflict;
      }

      // 2. Acquire FOR SHARE row locks in sorted order and validate notices until commit (T02).
      const {
        verifiedEnquiryNotice,
        enquiryBasis,
        verifiedUpdatesNotice,
      } = await lockAndVerifyRequiredNotices(tx, {
        enquiryNoticeVersionId: normalized.privacyNoticeVersion,
        updatesOffered: normalized.productUpdatesOffered,
        updatesNoticeVersionId: normalized.productUpdatesNoticeVersion,
        expectedEnvironmentScope: options.expectedEnvironmentScope,
        expectedEnquiryContentSha256: options.expectedEnquiryContentSha256,
        now,
      });

      // 3. Fast path for active semantic claim: bind durable alias receipt without creating lead/evidence.
      const existingClaim = await tx
        .select({
          leadId: leadSubmissionClaims.leadId,
          expiresAt: leadSubmissionClaims.expiresAt,
        })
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

      if (
        existingClaim.length > 0 &&
        existingClaim[0].expiresAt.getTime() > now.getTime()
      ) {
        const activeLeadId = existingClaim[0].leadId;
        const insertedAlias = await tx
          .insert(leadSubmissionReceipts)
          .values({
            idempotencyKey: normalized.idempotencyKey,
            environmentNamespace,
            leadId: activeLeadId,
            payloadDigest,
            enquiryNoticeVersionId: verifiedEnquiryNotice.noticeVersionId,
            productUpdatesNoticeVersionId:
              verifiedUpdatesNotice?.noticeVersionId ?? null,
            createdAt: now,
          })
          .onConflictDoNothing({
            target: leadSubmissionReceipts.idempotencyKey,
          })
          .returning({ leadId: leadSubmissionReceipts.leadId });

        if (!insertedAlias || insertedAlias.length === 0) {
          const racedReceipt = await resolveReceiptOrLegacyConflictInTx(tx, {
            idempotencyKey: normalized.idempotencyKey,
            environmentNamespace,
            payloadDigest,
          });
          if (racedReceipt) {
            return racedReceipt;
          }
          throw new IdempotencyConflictAbortError();
        }

        return {
          accepted: true as const,
          duplicate: true as const,
          duplicateReason: "semantic_window" as const,
          leadId: insertedAlias[0].leadId,
          shouldNotify: false as const,
        };
      }

      // 4. Insert new accepted lead. Same-key races converge on winner receipt.
      const insertedLeads = await tx
        .insert(leads)
        .values({
          leadId: nextLeadId,
          idempotencyKey: normalized.idempotencyKey,
          enquiryKind: normalized.enquiryKind,
          name: normalized.name,
          email: normalized.email,
          topic: normalized.topic,
          message: normalized.message,
          businessType: normalized.businessType,
          service: normalized.service,
          goals: normalized.goals,
          features: normalized.features,
          pages: normalized.pages,
          contentReadiness: normalized.contentReadiness,
          budgetRange: normalized.budgetRange,
          timeline: normalized.timeline,
          note: normalized.note,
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
        const racedReceipt = await resolveReceiptOrLegacyConflictInTx(tx, {
          idempotencyKey: normalized.idempotencyKey,
          environmentNamespace,
          payloadDigest,
        });
        if (racedReceipt) {
          return racedReceipt;
        }
        throw new IdempotencyConflictAbortError();
      }

      const acceptedLeadId = insertedLeads[0].leadId;

      // 5. Append-only privacy and permission evidence in the same transaction.
      const consentEventsToInsert: Array<{
        eventId: string;
        leadId: string;
        purposeCode: string;
        eventAction: string;
        processingBasisCode: string;
        noticeVersionId: string;
        outreachChannel: string | null;
        occurredAt: Date;
        capturedAt: Date;
        sourceChannel: string;
        formRevision: string;
        evidenceMetadata: Record<string, string | boolean | number | null>;
      }> = [
        {
          eventId: makeEventId(),
          leadId: acceptedLeadId,
          purposeCode: "enquiry_processing",
          eventAction: "notice_presented",
          processingBasisCode: enquiryBasis,
          noticeVersionId: verifiedEnquiryNotice.noticeVersionId,
          outreachChannel: null,
          occurredAt: now,
          capturedAt: now,
          sourceChannel: WEBSITE_SOURCE_CHANNEL,
          formRevision: FULL_FORM_REVISION,
          evidenceMetadata: {
            requestId,
            splitAnswersCaptured: true,
            noticeContentSha256: verifiedEnquiryNotice.contentSha256,
          },
        },
        {
          eventId: makeEventId(),
          leadId: acceptedLeadId,
          purposeCode: "enquiry_processing",
          eventAction: "processing_recorded",
          processingBasisCode: enquiryBasis,
          noticeVersionId: verifiedEnquiryNotice.noticeVersionId,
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
      ];

      const productUpdatesAction: "granted" | "declined" | "not_offered" =
        verifiedUpdatesNotice
          ? normalized.productUpdatesOptIn
            ? "granted"
            : "declined"
          : "not_offered";

      if (verifiedUpdatesNotice) {
        consentEventsToInsert.push({
          eventId: makeEventId(),
          leadId: acceptedLeadId,
          purposeCode: "product_updates",
          eventAction:
            productUpdatesAction === "granted" ? "granted" : "declined",
          processingBasisCode: "consent",
          noticeVersionId: verifiedUpdatesNotice.noticeVersionId,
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
            updatesNoticeSha256: verifiedUpdatesNotice.contentSha256,
          },
        });
      }

      await tx.insert(leadConsentEvents).values(consentEventsToInsert);

      // 6. Atomically claim or reclaim expired semantic window (never mutating historical receipts).
      const claimRows = await tx
        .insert(leadSubmissionClaims)
        .values({
          environmentNamespace,
          fingerprintHmac,
          leadId: acceptedLeadId,
          noticeVersionId: verifiedEnquiryNotice.noticeVersionId,
          expiresAt: claimExpiresAt,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [
            leadSubmissionClaims.environmentNamespace,
            leadSubmissionClaims.fingerprintHmac,
          ],
          set: {
            leadId: acceptedLeadId,
            noticeVersionId: verifiedEnquiryNotice.noticeVersionId,
            expiresAt: claimExpiresAt,
            updatedAt: now,
          },
          setWhere: lte(leadSubmissionClaims.expiresAt, now),
        })
        .returning({
          id: leadSubmissionClaims.id,
          leadId: leadSubmissionClaims.leadId,
        });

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
        throw new SemanticRaceBindAliasAbortError(activeClaimRows[0].leadId);
      }

      // 7. Insert permanent receipt mapping for the winning request key.
      await tx.insert(leadSubmissionReceipts).values({
        idempotencyKey: normalized.idempotencyKey,
        environmentNamespace,
        leadId: acceptedLeadId,
        payloadDigest,
        enquiryNoticeVersionId: verifiedEnquiryNotice.noticeVersionId,
        productUpdatesNoticeVersionId:
          verifiedUpdatesNotice?.noticeVersionId ?? null,
        createdAt: now,
      });

      return {
        accepted: true as const,
        duplicate: false as const,
        leadId: acceptedLeadId,
        shouldNotify: true as const,
        noticeVersionId: verifiedEnquiryNotice.noticeVersionId,
        productUpdatesNoticeVersionId:
          verifiedUpdatesNotice?.noticeVersionId ?? null,
        enquiryBasisCode: enquiryBasis,
        productUpdatesAction,
        capturedAt: now,
      };
    });
  } catch (err) {
    if (err instanceof SemanticRaceBindAliasAbortError) {
      // Tentative lead & evidence rolled back; durably commit alias receipt before returning duplicate.
      try {
        const bound = await bindAliasReceiptInTransaction(database, {
          idempotencyKey: normalized.idempotencyKey,
          environmentNamespace,
          targetLeadId: err.existingLeadId,
          payloadDigest,
          enquiryNoticeVersionId: normalized.privacyNoticeVersion,
          productUpdatesNoticeVersionId: normalized.productUpdatesNoticeVersion,
          expectedEnvironmentScope: options.expectedEnvironmentScope,
          now,
        });
        return {
          accepted: true,
          duplicate: true,
          duplicateReason: bound.reason,
          leadId: bound.leadId,
          shouldNotify: false,
        };
      } catch (aliasErr) {
        if (isUniqueConstraintViolation(aliasErr)) {
          return await resolveReceiptAfterUniqueViolationInFreshTx(database, {
            idempotencyKey: normalized.idempotencyKey,
            environmentNamespace,
            payloadDigest,
          });
        }
        if (aliasErr instanceof IdempotencyConflictAbortError) {
          return {
            accepted: false,
            code: "IDEMPOTENCY_CONFLICT",
            message:
              "This submission request conflicts with a previous submission. Please refresh and try again.",
          };
        }
        if (aliasErr instanceof InvalidNoticeAbortError) {
          return {
            accepted: false,
            code: "INVALID_NOTICE",
            message:
              "The referenced privacy notice is invalid or no longer active.",
          };
        }
        throw aliasErr;
      }
    }
    if (isUniqueConstraintViolation(err)) {
      // Transaction already rolled back cleanly; never query an aborted transaction.
      return await resolveReceiptAfterUniqueViolationInFreshTx(database, {
        idempotencyKey: normalized.idempotencyKey,
        environmentNamespace,
        payloadDigest,
      });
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
        message:
          "The referenced privacy notice is invalid or no longer active.",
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
      .select(NOTICE_SELECT_FIELDS)
      .from(privacyNoticeVersions)
      .where(eq(privacyNoticeVersions.noticeVersionId, input.noticeVersionId))
      .limit(1)
      .for("share");

    const noticeCheck = verifyImmutableNoticeRecord(
      noticeRows[0],
      "product_updates_email",
      now,
      { allowSupersededForWithdrawal: true }
    );
    if (!noticeCheck.valid) {
      throw new Error(
        `Notice version ${input.noticeVersionId} invalid for email-marketing withdrawal (${noticeCheck.reason})`
      );
    }

    // Require legitimate historical product_updates email grant evidence on this lead.
    const priorLeadEvents = await tx
      .select({
        purposeCode: leadConsentEvents.purposeCode,
        eventAction: leadConsentEvents.eventAction,
        outreachChannel: leadConsentEvents.outreachChannel,
        noticeVersionId: leadConsentEvents.noticeVersionId,
        capturedAt: leadConsentEvents.capturedAt,
      })
      .from(leadConsentEvents)
      .where(eq(leadConsentEvents.leadId, input.leadId));

    const currentStatus = deriveCurrentProductUpdatesPermission(
      priorLeadEvents,
      "email"
    );
    if (currentStatus !== "granted") {
      throw new Error(
        `Lead ${input.leadId} has no active historical email product-updates grant to withdraw (status=${currentStatus})`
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
        whatsappMarketingPermitted: false,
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
