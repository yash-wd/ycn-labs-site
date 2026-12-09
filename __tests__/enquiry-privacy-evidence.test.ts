import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  acceptEnquiryInTransaction,
  computeIdempotencyAdvisoryLockPair,
  computeNoticeContentSha256,
  deriveCurrentProductUpdatesPermission,
  recordMarketingWithdrawal,
  resolveSemanticDedupeHmacSecret,
  type DrizzleAcceptanceDb,
} from "@/lib/contact/acceptance";
import { formatOperatorLeadNotification } from "@/lib/contact/notification";
import {
  leads,
  privacyNoticeVersions,
  leadConsentEvents,
  leadSubmissionReceipts,
  leadSubmissionClaims,
} from "@/lib/db/schema";
import {
  contactSchema,
  enquirySubmissionSchema,
  composeLegacyEnquiryMessage,
} from "@/lib/validation/contact";

const dialect = new PgDialect();

interface StoredLead {
  id: number;
  leadId: string;
  idempotencyKey: string | null;
  name: string;
  email: string;
  company: string | null;
  projectType: string | null;
  budget: string | null;
  timeline: string | null;
  preferredContactMethod: string | null;
  whatHappensToday: string | null;
  whatToChange: string | null;
  message: string | null;
  status: string;
  notificationStatus: string;
  notificationAttempts: number;
  lastMeaningfulContactAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredNotice {
  noticeVersionId: string;
  noticeType: string;
  locale: string;
  jurisdictionScope: string;
  status: string;
  defaultEnquiryBasisCode: string;
  coversEnquiryProcessing: boolean;
  coversProductUpdatesEmail: boolean;
  contentSnapshot: string;
  contentSha256: string;
  documentUrl: string | null;
  publishedAt: Date | null;
  effectiveAt: Date | null;
  supersededAt: Date | null;
  ownerApprovedBy: string | null;
  ownerApprovedAt: Date | null;
}

interface StoredConsentEvent {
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
}

interface StoredReceipt {
  id: number;
  idempotencyKey: string;
  environmentNamespace: string;
  leadId: string;
  payloadDigest: string;
  enquiryNoticeVersionId: string;
  productUpdatesNoticeVersionId: string | null;
  createdAt: Date;
}

interface StoredClaim {
  id: number;
  environmentNamespace: string;
  fingerprintHmac: string;
  leadId: string;
  noticeVersionId: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface DbSnapshot {
  leads: StoredLead[];
  notices: StoredNotice[];
  events: StoredConsentEvent[];
  receipts: StoredReceipt[];
  claims: StoredClaim[];
  seqLeadId: number;
  seqReceiptId: number;
  seqClaimId: number;
}

/**
 * In-memory PostgreSQL ACID transaction & unique-constraint simulator for unit tests.
 * Note: Unit simulation does NOT substitute for live PostgreSQL concurrency/migration proof (Watchpoint R08 / M13 gate).
 */
class TransactionalPostgresSimulator {
  private committed: DbSnapshot = {
    leads: [],
    notices: [],
    events: [],
    receipts: [],
    claims: [],
    seqLeadId: 1,
    seqReceiptId: 1,
    seqClaimId: 1,
  };

  private txChain: Promise<unknown> = Promise.resolve();

  public injectFaults: {
    failConsentEventsInsert?: boolean;
    failReceiptInsert?: boolean;
    failClaimUpsert?: boolean;
    failOnCommit?: boolean;
    simulateExternalReceipt23505Once?: {
      leadId: string;
      idempotencyKey: string;
      environmentNamespace: string;
      payloadDigest: string;
      enquiryNoticeVersionId: string;
    };
  } = {};

  public trace: Array<{
    txId: number;
    op: string;
    detail: string;
    params?: unknown[];
  }> = [];

  private nextTxSeq = 1;

  seedNotice(notice: StoredNotice) {
    this.committed.notices.push({ ...notice });
  }

  seedLegacyLead(
    lead: Partial<StoredLead> & { leadId: string; name: string; email: string }
  ) {
    this.committed.leads.push({
      id: this.committed.seqLeadId++,
      leadId: lead.leadId,
      idempotencyKey: lead.idempotencyKey ?? null,
      name: lead.name,
      email: lead.email,
      company: lead.company ?? null,
      projectType: lead.projectType ?? null,
      budget: lead.budget ?? null,
      timeline: lead.timeline ?? null,
      preferredContactMethod: lead.preferredContactMethod ?? null,
      whatHappensToday: lead.whatHappensToday ?? null,
      whatToChange: lead.whatToChange ?? null,
      message: lead.message ?? null,
      status: lead.status ?? "accepted",
      notificationStatus: lead.notificationStatus ?? "pending",
      notificationAttempts: lead.notificationAttempts ?? 0,
      lastMeaningfulContactAt: lead.lastMeaningfulContactAt ?? null,
      createdAt: lead.createdAt ?? new Date("2026-10-01T00:00:00Z"),
      updatedAt: lead.updatedAt ?? new Date("2026-10-01T00:00:00Z"),
    });
  }

  supersedeNotice(noticeVersionId: string, supersededAt: Date) {
    const notice = this.committed.notices.find(
      (n) => n.noticeVersionId === noticeVersionId
    );
    if (!notice) throw new Error("Notice not found");
    notice.status = "superseded";
    notice.supersededAt = supersededAt;
  }

  get state() {
    return this.committed;
  }

  private cloneState(): DbSnapshot {
    return {
      leads: this.committed.leads.map((r) => ({ ...r })),
      notices: this.committed.notices.map((r) => ({ ...r })),
      events: this.committed.events.map((r) => ({
        ...r,
        evidenceMetadata: { ...r.evidenceMetadata },
      })),
      receipts: this.committed.receipts.map((r) => ({ ...r })),
      claims: this.committed.claims.map((r) => ({ ...r })),
      seqLeadId: this.committed.seqLeadId,
      seqReceiptId: this.committed.seqReceiptId,
      seqClaimId: this.committed.seqClaimId,
    };
  }

  asDrizzle(): DrizzleAcceptanceDb {
    const traceLog = this.trace;
    const committedRef = () => this.committed;
    const allocTxId = () => this.nextTxSeq++;
    const faults = this.injectFaults;
    const getSnapshot = () => this.cloneState();
    const commitSnapshot = (nextState: DbSnapshot) => {
      this.committed = nextState;
    };
    const enqueueTx = <T,>(run: () => Promise<T>): Promise<T> => {
      const next = this.txChain.then(run, run);
      this.txChain = next.catch(() => undefined);
      return next;
    };

    const insertReceiptRow = (
      working: DbSnapshot,
      row: Omit<StoredReceipt, "id">,
      ignoreConflict: boolean
    ): StoredReceipt | null => {
      if (faults.simulateExternalReceipt23505Once) {
        const external = faults.simulateExternalReceipt23505Once;
        faults.simulateExternalReceipt23505Once = undefined;
        const committed = committedRef();
        if (!committed.leads.some((l) => l.leadId === external.leadId)) {
          committed.leads.push({
            id: committed.seqLeadId++,
            leadId: external.leadId,
            idempotencyKey: external.idempotencyKey,
            name: "Concurrent Winner",
            email: "winner@example.invalid",
            company: null,
            projectType: "Website",
            budget: null,
            timeline: null,
            preferredContactMethod: null,
            whatHappensToday: null,
            whatToChange: "Concurrent winner committed externally",
            message: "Concurrent winner",
            status: "accepted",
            notificationStatus: "pending",
            notificationAttempts: 0,
            lastMeaningfulContactAt: new Date(),
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }
        committed.receipts.push({
          id: committed.seqReceiptId++,
          idempotencyKey: external.idempotencyKey,
          environmentNamespace: external.environmentNamespace,
          leadId: external.leadId,
          payloadDigest: external.payloadDigest,
          enquiryNoticeVersionId: external.enquiryNoticeVersionId,
          productUpdatesNoticeVersionId: null,
          createdAt: new Date(),
        });
        const err = new Error(
          "duplicate key value violates unique constraint \"idx_lead_submission_receipts_idempotency_key\""
        ) as Error & { code: string };
        err.code = "23505";
        throw err;
      }
      if (faults.failReceiptInsert) {
        throw new Error("Simulated receipt write error");
      }
      const leadExists = working.leads.some((l) => l.leadId === row.leadId);
      const enquiryNoticeExists = working.notices.some(
        (n) => n.noticeVersionId === row.enquiryNoticeVersionId
      );
      const updatesNoticeExists =
        row.productUpdatesNoticeVersionId === null ||
        working.notices.some(
          (n) => n.noticeVersionId === row.productUpdatesNoticeVersionId
        );
      if (!leadExists || !enquiryNoticeExists || !updatesNoticeExists) {
        throw new Error("Foreign key violation inserting lead_submission_receipts");
      }
      const dup = working.receipts.some(
        (r) => r.idempotencyKey === row.idempotencyKey
      );
      if (dup) {
        if (ignoreConflict) {
          return null;
        }
        const err = new Error(
          `Unique constraint violation on lead_submission_receipts.idempotency_key (${row.idempotencyKey})`
        ) as Error & { code: string };
        err.code = "23505";
        throw err;
      }
      const inserted: StoredReceipt = {
        id: working.seqReceiptId++,
        ...row,
        createdAt: row.createdAt ?? new Date(),
      };
      working.receipts.push(inserted);
      return inserted;
    };

    const buildTx = (working: DbSnapshot, txId: number) => {
      let aborted = false;
      const assertNotAborted = () => {
        if (aborted) {
          throw new Error(
            "current transaction is aborted, commands ignored until end of transaction block"
          );
        }
      };

      const tx = {
        async execute(sqlExpr: unknown) {
          assertNotAborted();
          const q = dialect.sqlToQuery(
            sqlExpr as Parameters<typeof dialect.sqlToQuery>[0]
          );
          traceLog.push({
            txId,
            op: "execute",
            detail: q.sql,
            params: q.params,
          });
          return [];
        },
        select() {
          return {
            from(table: unknown) {
              return {
                where(whereExpr: unknown) {
                  const q = dialect.sqlToQuery(
                    whereExpr as Parameters<typeof dialect.sqlToQuery>[0]
                  );
                  const tableLabel =
                    table === leadSubmissionReceipts
                      ? "lead_submission_receipts"
                      : table === leads
                        ? "leads"
                        : table === privacyNoticeVersions
                          ? "privacy_notice_versions"
                          : table === leadConsentEvents
                            ? "lead_consent_events"
                            : "lead_submission_claims";
                  const exec = (limitCount?: number, lockStrength?: string) => {
                    assertNotAborted();
                    traceLog.push({
                      txId,
                      op: lockStrength ? `select:${lockStrength}` : "select",
                      detail: tableLabel,
                      params: q.params,
                    });
                    if (table === leadSubmissionReceipts) {
                      const rows = working.receipts.filter(
                        (r) => r.idempotencyKey === q.params[0]
                      );
                      return typeof limitCount === "number"
                        ? rows.slice(0, limitCount)
                        : rows;
                    }
                    if (table === leads) {
                      let rows = working.leads;
                      if (q.sql.includes('"idempotency_key"')) {
                        rows = rows.filter(
                          (l) => l.idempotencyKey === q.params[0]
                        );
                      } else if (q.sql.includes('"lead_id"')) {
                        rows = rows.filter((l) => l.leadId === q.params[0]);
                      }
                      return typeof limitCount === "number"
                        ? rows.slice(0, limitCount)
                        : rows;
                    }
                    if (table === privacyNoticeVersions) {
                      const rows = working.notices.filter(
                        (n) => n.noticeVersionId === q.params[0]
                      );
                      return typeof limitCount === "number"
                        ? rows.slice(0, limitCount)
                        : rows;
                    }
                    if (table === leadConsentEvents) {
                      const rows = working.events.filter(
                        (e) => e.leadId === q.params[0]
                      );
                      return typeof limitCount === "number"
                        ? rows.slice(0, limitCount)
                        : rows;
                    }
                    if (table === leadSubmissionClaims) {
                      const rows = working.claims.filter(
                        (c) =>
                          c.environmentNamespace === q.params[0] &&
                          c.fingerprintHmac === q.params[1]
                      );
                      return typeof limitCount === "number"
                        ? rows.slice(0, limitCount)
                        : rows;
                    }
                    return [];
                  };
                  return {
                    limit: (n: number) => ({
                      for: async (strength: string) => exec(n, strength),
                      then: (
                        resolve: (v: unknown) => void,
                        reject: (e: unknown) => void
                      ) => Promise.resolve().then(() => exec(n)).then(resolve, reject),
                    }),
                    then: (
                      resolve: (v: unknown) => void,
                      reject: (e: unknown) => void
                    ) => Promise.resolve().then(() => exec()).then(resolve, reject),
                  };
                },
              };
            },
          };
        },
        insert(table: unknown) {
          return {
            values(rawValues: unknown) {
              const items = Array.isArray(rawValues) ? rawValues : [rawValues];

              if (table === leadConsentEvents) {
                const execInsert = async () => {
                  assertNotAborted();
                  try {
                    if (faults.failConsentEventsInsert) {
                      throw new Error("Simulated FK / evidence write error");
                    }
                    for (const ev of items as StoredConsentEvent[]) {
                      const leadExists = working.leads.some(
                        (l) => l.leadId === ev.leadId
                      );
                      const noticeExists = working.notices.some(
                        (n) => n.noticeVersionId === ev.noticeVersionId
                      );
                      if (!leadExists || !noticeExists) {
                        throw new Error(
                          "Foreign key violation inserting lead_consent_events"
                        );
                      }
                      working.events.push({
                        ...ev,
                        occurredAt: ev.occurredAt ?? new Date(),
                        capturedAt: ev.capturedAt ?? new Date(),
                        evidenceMetadata: { ...(ev.evidenceMetadata ?? {}) },
                      });
                    }
                    return items;
                  } catch (e) {
                    aborted = true;
                    throw e;
                  }
                };
                return {
                  then: (
                    resolve: (v: unknown) => void,
                    reject: (e: unknown) => void
                  ) => execInsert().then(resolve, reject),
                };
              }

              if (table === leadSubmissionReceipts) {
                const execDirectReceiptInsert = async () => {
                  assertNotAborted();
                  try {
                    const row = items[0] as Omit<StoredReceipt, "id">;
                    return [insertReceiptRow(working, row, false)];
                  } catch (e) {
                    aborted = true;
                    throw e;
                  }
                };
                return {
                  then: (
                    resolve: (v: unknown) => void,
                    reject: (e: unknown) => void
                  ) => execDirectReceiptInsert().then(resolve, reject),
                  onConflictDoNothing() {
                    return {
                      async returning() {
                        assertNotAborted();
                        try {
                          const row = items[0] as Omit<StoredReceipt, "id">;
                          const inserted = insertReceiptRow(working, row, true);
                          return inserted
                            ? [{ id: inserted.id, leadId: inserted.leadId }]
                            : [];
                        } catch (e) {
                          aborted = true;
                          throw e;
                        }
                      },
                    };
                  },
                };
              }

              return {
                onConflictDoNothing() {
                  return {
                    async returning() {
                      assertNotAborted();
                      if (table === leads) {
                        const row = items[0] as Partial<StoredLead>;
                        const duplicateKey =
                          row.idempotencyKey &&
                          working.leads.some(
                            (l) => l.idempotencyKey === row.idempotencyKey
                          );
                        if (duplicateKey) {
                          return [];
                        }
                        const inserted: StoredLead = {
                          id: working.seqLeadId++,
                          leadId: row.leadId!,
                          idempotencyKey: row.idempotencyKey ?? null,
                          name: row.name!,
                          email: row.email!,
                          company: row.company ?? null,
                          projectType: row.projectType ?? null,
                          budget: row.budget ?? null,
                          timeline: row.timeline ?? null,
                          preferredContactMethod:
                            row.preferredContactMethod ?? null,
                          whatHappensToday: row.whatHappensToday ?? null,
                          whatToChange: row.whatToChange ?? null,
                          message: row.message ?? null,
                          status: row.status ?? "accepted",
                          notificationStatus:
                            row.notificationStatus ?? "pending",
                          notificationAttempts: row.notificationAttempts ?? 0,
                          lastMeaningfulContactAt:
                            row.lastMeaningfulContactAt ?? null,
                          createdAt: row.createdAt ?? new Date(),
                          updatedAt: row.updatedAt ?? new Date(),
                        };
                        working.leads.push(inserted);
                        return [{ leadId: inserted.leadId }];
                      }
                      return [];
                    },
                  };
                },
                onConflictDoUpdate(opts: {
                  set: Record<string, unknown>;
                  setWhere?: unknown;
                }) {
                  return {
                    async returning() {
                      assertNotAborted();
                      try {
                        if (table === leadSubmissionClaims) {
                          if (faults.failClaimUpsert) {
                            throw new Error("Simulated claim upsert failure");
                          }
                          const row = items[0] as Omit<StoredClaim, "id">;
                          const existingIdx = working.claims.findIndex(
                            (c) =>
                              c.environmentNamespace ===
                                row.environmentNamespace &&
                              c.fingerprintHmac === row.fingerprintHmac
                          );
                          if (existingIdx === -1) {
                            const inserted: StoredClaim = {
                              id: working.seqClaimId++,
                              ...row,
                            };
                            working.claims.push(inserted);
                            return [{ id: inserted.id, leadId: inserted.leadId }];
                          }
                          const existing = working.claims[existingIdx];
                          let allowUpdate = true;
                          if (opts.setWhere) {
                            const q = dialect.sqlToQuery(
                              opts.setWhere as Parameters<
                                typeof dialect.sqlToQuery
                              >[0]
                            );
                            const boundary = new Date(
                              q.params[0] as string | Date
                            );
                            allowUpdate =
                              existing.expiresAt.getTime() <=
                              boundary.getTime();
                          }
                          if (!allowUpdate) {
                            return [];
                          }
                          const updated: StoredClaim = {
                            ...existing,
                            ...(opts.set as Partial<StoredClaim>),
                          };
                          working.claims[existingIdx] = updated;
                          return [{ id: updated.id, leadId: updated.leadId }];
                        }
                        return [];
                      } catch (e) {
                        aborted = true;
                        throw e;
                      }
                    },
                  };
                },
              };
            },
          };
        },
      };
      return tx;
    };

    return {
      transaction: <T,>(
        fn: Parameters<DrizzleAcceptanceDb["transaction"]>[0] extends (
          tx: infer Tx
        ) => Promise<unknown>
          ? (tx: Tx) => Promise<T>
          : never
      ): Promise<T> => {
        return enqueueTx(async () => {
          const txId = allocTxId();
          const working = getSnapshot();
          const result = await fn(
            buildTx(working, txId) as unknown as Parameters<typeof fn>[0]
          );
          if (faults.failOnCommit) {
            throw new Error("Simulated transaction commit failure");
          }
          commitSnapshot(working);
          return result;
        });
      },
      select: (() => {
        throw new Error(
          "Direct non-transactional select forbidden in acceptance core"
        );
      }) as DrizzleAcceptanceDb["select"],
      insert: (() => {
        throw new Error(
          "Direct non-transactional insert forbidden in acceptance core"
        );
      }) as DrizzleAcceptanceDb["insert"],
    };
  }
}

function makeEnquiryNotice(overrides: Partial<StoredNotice> = {}): StoredNotice {
  const contentSnapshot =
    overrides.contentSnapshot ??
    "Synthetic enquiry notice v1 text for unit test only: details used to reply to your enquiry.";
  return {
    noticeVersionId: "synthetic-enquiry-notice-v1",
    noticeType: "enquiry",
    locale: "en-IN",
    jurisdictionScope: "IN",
    status: "published_immutable",
    defaultEnquiryBasisCode: "voluntary_provision",
    coversEnquiryProcessing: true,
    coversProductUpdatesEmail: false,
    contentSnapshot,
    contentSha256: computeNoticeContentSha256(contentSnapshot),
    documentUrl: "/privacy#enquiry-v1",
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    effectiveAt: new Date("2026-12-01T00:00:00Z"),
    supersededAt: null,
    ownerApprovedBy: "Owner (Synthetic Test Fixture)",
    ownerApprovedAt: new Date("2026-11-30T12:00:00Z"),
    ...overrides,
  };
}

function makeUpdatesNotice(overrides: Partial<StoredNotice> = {}): StoredNotice {
  const contentSnapshot =
    overrides.contentSnapshot ??
    "Synthetic optional product updates email notice v1 text for unit test only.";
  return {
    noticeVersionId: "synthetic-updates-notice-v1",
    noticeType: "product_updates",
    locale: "en-IN",
    jurisdictionScope: "IN",
    status: "published_immutable",
    defaultEnquiryBasisCode: "consent",
    coversEnquiryProcessing: false,
    coversProductUpdatesEmail: true,
    contentSnapshot,
    contentSha256: computeNoticeContentSha256(contentSnapshot),
    documentUrl: "/privacy#updates-v1",
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    effectiveAt: new Date("2026-12-01T00:00:00Z"),
    supersededAt: null,
    ownerApprovedBy: "Owner (Synthetic Test Fixture)",
    ownerApprovedAt: new Date("2026-11-30T12:00:00Z"),
    ...overrides,
  };
}

function makeValidPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: "Asha Rao",
    email: "  Asha@ExampleShop.invalid ",
    company: "Rao Electricals",
    projectType: "Make enquiries, bookings or orders easier (Customer journeys)",
    budget: "Not sure yet",
    timeline: "1 – 3 months",
    preferredContactMethod: "Email",
    whatHappensToday: "Customers message on WhatsApp and two staff lose track.",
    whatToChange:
      "Store every customer request in one shared workspace with status.",
    privacyNoticeVersion: "synthetic-enquiry-notice-v1",
    idempotencyKey: crypto.randomUUID(),
    ...overrides,
  };
}

describe("YCN-FULL-V1-ENQUIRY-01A-CORRECTION-01: Transactional Enquiry Core & Privacy Evidence", () => {
  it("A01: validates split problem fields & separate updates notice contract, keeps legacy contactSchema intact, and blocks forged fields", () => {
    const legacyParsed = contactSchema.safeParse({
      name: "Ravi Kumar",
      email: "ravi@example.invalid",
      projectType: "Web application or workflow tool",
      message: "Legacy combined message still accepted until 01B",
    });
    expect(legacyParsed.success).toBe(true);

    // Split DTO requires whatToChange >= 10 chars, defaults productUpdatesOffered=false and productUpdatesOptIn=false
    const splitValid = enquirySubmissionSchema.parse(makeValidPayload());
    expect(splitValid.productUpdatesOffered).toBe(false);
    expect(splitValid.productUpdatesOptIn).toBe(false);
    expect(splitValid.productUpdatesNoticeVersion).toBeUndefined();

    // Opt-in without productUpdatesOffered or productUpdatesNoticeVersion must fail DTO validation
    expect(
      enquirySubmissionSchema.safeParse(
        makeValidPayload({ productUpdatesOptIn: true })
      ).success
    ).toBe(false);
    expect(
      enquirySubmissionSchema.safeParse(
        makeValidPayload({
          productUpdatesOffered: true,
          productUpdatesOptIn: true,
        })
      ).success
    ).toBe(false);
    expect(
      enquirySubmissionSchema.safeParse(
        makeValidPayload({
          productUpdatesOffered: false,
          productUpdatesOptIn: false,
          productUpdatesNoticeVersion: "synthetic-updates-notice-v1",
        })
      ).success
    ).toBe(false);

    // Valid offered updates control with explicit updates notice version
    const offeredDecline = enquirySubmissionSchema.safeParse(
      makeValidPayload({
        productUpdatesOffered: true,
        productUpdatesOptIn: false,
        productUpdatesNoticeVersion: "synthetic-updates-notice-v1",
      })
    );
    expect(offeredDecline.success).toBe(true);

    const shortChangeRejected = enquirySubmissionSchema.safeParse(
      makeValidPayload({ whatToChange: "Too short" })
    );
    expect(shortChangeRejected.success).toBe(false);

    // Forged processing basis / event action rejected by strict DTO
    const forgedBasis = enquirySubmissionSchema.safeParse(
      makeValidPayload({
        processingBasisCode: "consent",
        eventAction: "granted",
      })
    );
    expect(forgedBasis.success).toBe(false);

    expect(
      composeLegacyEnquiryMessage({
        whatHappensToday: "Manual register",
        whatToChange: "Clear tracking",
      })
    ).toBe(
      "What happens today:\nManual register\n\nWhat we want to change:\nClear tracking"
    );
  });

  it("A01/notification: formats split answers for primary and retry notifications and falls back explicitly for legacy records", () => {
    const splitFormatted = formatOperatorLeadNotification({
      leadId: "lead_split_1",
      name: "Asha <Owner>",
      email: "asha@example.invalid",
      company: "Rao & Sons",
      preferredContactMethod: "Email",
      projectType: "Website",
      budget: "₹45,000",
      timeline: "1 month",
      whatHappensToday: "Orders live in WhatsApp chats",
      whatToChange: "One order intake form and summary <screen>",
    });

    expect(splitFormatted.usesSplitFields).toBe(true);
    expect(splitFormatted.subject).toBe(
      "New Lead: Asha &lt;Owner&gt; (Rao &amp; Sons) [lead_split_1]"
    );
    expect(splitFormatted.text).toContain(
      "What happens today:\nOrders live in WhatsApp chats"
    );
    expect(splitFormatted.text).toContain(
      "What we want to change:\nOne order intake form and summary <screen>"
    );
    expect(splitFormatted.html).toContain("&lt;screen&gt;");
    expect(splitFormatted.html).not.toContain("<screen>");

    const legacyRetry = formatOperatorLeadNotification(
      {
        leadId: "lead_legacy_1",
        name: "Legacy Lead",
        email: "legacy@example.invalid",
        message: "Old single message before split",
        notificationAttempts: 1,
      },
      { isRetry: true }
    );
    expect(legacyRetry.usesSplitFields).toBe(false);
    expect(legacyRetry.subject).toContain("[RETRY] ");
    expect(legacyRetry.text).toContain(
      "Message (legacy record):\nOld single message before split"
    );
    expect(legacyRetry.text).toContain("[Notification retry attempt: 2]");
  });

  it("Regression #1-#4 (C01+C02): separates durable receipts for A & B across C reclaim, expiry, notice supersession, and changed/namespace conflicts", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(makeEnquiryNotice());

    const keyA = crypto.randomUUID();
    const keyB = crypto.randomUUID();
    const keyC = crypto.randomUUID();
    const t0 = new Date("2026-12-05T11:00:00Z");

    // 1. Original key A accepted
    const resA = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ idempotencyKey: keyA }),
      { now: t0 }
    );
    expect(resA.accepted && !resA.duplicate && resA.shouldNotify).toBe(true);
    if (!resA.accepted || resA.duplicate) return;
    const leadIdA = resA.leadId;

    expect(sim.state.leads).toHaveLength(1);
    expect(sim.state.events).toHaveLength(2); // not_offered => 2 enquiry events only
    expect(sim.state.receipts).toHaveLength(1);
    expect(sim.state.claims).toHaveLength(1);

    // 2. New key B with same content within window => binds durable alias receipt to leadIdA
    const resB = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ idempotencyKey: keyB }),
      { now: new Date("2026-12-05T11:05:00Z") }
    );
    expect(resB).toEqual({
      accepted: true,
      duplicate: true,
      duplicateReason: "semantic_window",
      leadId: leadIdA,
      shouldNotify: false,
    });
    expect(sim.state.leads).toHaveLength(1);
    expect(sim.state.events).toHaveLength(2);
    expect(sim.state.receipts).toHaveLength(2);
    expect(sim.state.receipts.map((r) => [r.idempotencyKey, r.leadId])).toEqual(
      [
        [keyA, leadIdA],
        [keyB, leadIdA],
      ]
    );

    // 3. New key C at exact 10m expiry => one additional lead; claim now points to C; A & B keep receipt for leadIdA
    const tExpiry = new Date("2026-12-05T11:10:00Z");
    const resC = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ idempotencyKey: keyC }),
      { now: tExpiry }
    );
    expect(resC.accepted && !resC.duplicate && resC.shouldNotify).toBe(true);
    if (!resC.accepted || resC.duplicate) return;
    const leadIdC = resC.leadId;
    expect(leadIdC).not.toBe(leadIdA);
    expect(sim.state.leads).toHaveLength(2);
    expect(sim.state.events).toHaveLength(4);
    expect(sim.state.claims).toHaveLength(1);
    expect(sim.state.claims[0].leadId).toBe(leadIdC);
    expect(sim.state.receipts).toHaveLength(3);

    // 4. Supersede the notice, then retry A, B, and C
    sim.supersedeNotice(
      "synthetic-enquiry-notice-v1",
      new Date("2026-12-05T11:12:00Z")
    );

    const retryAAfter = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ idempotencyKey: keyA }),
      { now: new Date("2026-12-05T11:15:00Z") }
    );
    const retryBAfter = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ idempotencyKey: keyB }),
      { now: new Date("2026-12-05T11:15:00Z") }
    );
    const retryCAfter = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ idempotencyKey: keyC }),
      { now: new Date("2026-12-05T11:15:00Z") }
    );

    expect(retryAAfter).toEqual({
      accepted: true,
      duplicate: true,
      duplicateReason: "idempotency_key",
      leadId: leadIdA,
      shouldNotify: false,
    });
    expect(retryBAfter).toEqual({
      accepted: true,
      duplicate: true,
      duplicateReason: "idempotency_key",
      leadId: leadIdA,
      shouldNotify: false,
    });
    expect(retryCAfter).toEqual({
      accepted: true,
      duplicate: true,
      duplicateReason: "idempotency_key",
      leadId: leadIdC,
      shouldNotify: false,
    });

    // 5. Changed content, changed notice, changed permission, or wrong environmentNamespace with A or B conflicts cleanly
    const conflictContentA = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        idempotencyKey: keyA,
        whatToChange: "Changed scope on reused key A",
      }),
      { now: new Date("2026-12-05T11:16:00Z") }
    );
    const conflictNoticeB = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        idempotencyKey: keyB,
        privacyNoticeVersion: "synthetic-enquiry-notice-v2",
      }),
      { now: new Date("2026-12-05T11:16:00Z") }
    );
    const conflictPermB = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        idempotencyKey: keyB,
        productUpdatesOffered: true,
        productUpdatesOptIn: false,
        productUpdatesNoticeVersion: "synthetic-updates-notice-v1",
      }),
      { now: new Date("2026-12-05T11:16:00Z") }
    );
    const conflictNamespaceA = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ idempotencyKey: keyA }),
      {
        now: new Date("2026-12-05T11:16:00Z"),
        environmentNamespace: "staging",
      }
    );

    for (const conflict of [
      conflictContentA,
      conflictNoticeB,
      conflictPermB,
      conflictNamespaceA,
    ]) {
      expect(conflict).toEqual(
        expect.objectContaining({
          accepted: false,
          code: "IDEMPOTENCY_CONFLICT",
        })
      );
    }
    expect(sim.state.leads).toHaveLength(2);
    expect(sim.state.receipts).toHaveLength(3);
  });

  it("Regression #5: handles concurrent identical A/A, A/B, and changed same-key races cleanly", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(makeEnquiryNotice());

    const keyA = crypto.randomUUID();
    const keyB = crypto.randomUUID();
    const keyRaceConflict = crypto.randomUUID();
    const t0 = new Date("2026-12-05T12:00:00Z");

    // Concurrent A/A + A/B in same semantic window -> one logical lead, both A & B have durable receipts
    const [r1, r2, r3] = await Promise.all([
      acceptEnquiryInTransaction(
        sim.asDrizzle(),
        makeValidPayload({ idempotencyKey: keyA }),
        { now: t0 }
      ),
      acceptEnquiryInTransaction(
        sim.asDrizzle(),
        makeValidPayload({ idempotencyKey: keyA }),
        { now: t0 }
      ),
      acceptEnquiryInTransaction(
        sim.asDrizzle(),
        makeValidPayload({ idempotencyKey: keyB }),
        { now: t0 }
      ),
    ]);

    expect(r1.accepted && !r1.duplicate && r1.shouldNotify).toBe(true);
    expect(r2.accepted && r2.duplicate && !r2.shouldNotify).toBe(true);
    expect(r3.accepted && r3.duplicate && !r3.shouldNotify).toBe(true);
    if (!r1.accepted || !r2.accepted || !r3.accepted) return;
    expect(r2.leadId).toBe(r1.leadId);
    expect(r3.leadId).toBe(r1.leadId);
    expect(sim.state.leads).toHaveLength(1);
    expect(sim.state.receipts).toHaveLength(2);

    // Changed same-key race -> one winner accepted, changed payload rejected with IDEMPOTENCY_CONFLICT
    const [w1, c1] = await Promise.all([
      acceptEnquiryInTransaction(
        sim.asDrizzle(),
        makeValidPayload({
          idempotencyKey: keyRaceConflict,
          email: "race-winner@example.invalid",
        }),
        { now: new Date("2026-12-05T12:01:00Z") }
      ),
      acceptEnquiryInTransaction(
        sim.asDrizzle(),
        makeValidPayload({
          idempotencyKey: keyRaceConflict,
          email: "race-winner@example.invalid",
          whatToChange: "Completely different change scope on same key!",
        }),
        { now: new Date("2026-12-05T12:01:00Z") }
      ),
    ]);

    expect(w1.accepted && !w1.duplicate).toBe(true);
    expect(c1).toEqual(
      expect.objectContaining({
        accepted: false,
        code: "IDEMPOTENCY_CONFLICT",
      })
    );
    expect(sim.state.leads).toHaveLength(2);
    expect(sim.state.receipts).toHaveLength(3);
  });

  it("Regression #6 & #7: rolls back all state on initial failure and prevents orphan mappings on alias failure (retry stays safe)", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(makeEnquiryNotice());
    const t0 = new Date("2026-12-05T13:00:00Z");

    // 1. Evidence insert failure rolls back lead, claim, and receipt completely
    sim.injectFaults.failConsentEventsInsert = true;
    await expect(
      acceptEnquiryInTransaction(sim.asDrizzle(), makeValidPayload(), {
        now: t0,
      })
    ).rejects.toThrow(/Simulated FK/);
    expect(sim.state.leads).toHaveLength(0);
    expect(sim.state.events).toHaveLength(0);
    expect(sim.state.claims).toHaveLength(0);
    expect(sim.state.receipts).toHaveLength(0);
    sim.injectFaults.failConsentEventsInsert = false;

    // 2. Receipt insert failure rolls back lead, evidence, and claim
    sim.injectFaults.failReceiptInsert = true;
    await expect(
      acceptEnquiryInTransaction(sim.asDrizzle(), makeValidPayload(), {
        now: t0,
      })
    ).rejects.toThrow(/Simulated receipt write error/);
    expect(sim.state.leads).toHaveLength(0);
    expect(sim.state.events).toHaveLength(0);
    expect(sim.state.claims).toHaveLength(0);
    expect(sim.state.receipts).toHaveLength(0);
    sim.injectFaults.failReceiptInsert = false;

    // 3. Claim upsert failure rolls back lead and evidence
    sim.injectFaults.failClaimUpsert = true;
    await expect(
      acceptEnquiryInTransaction(sim.asDrizzle(), makeValidPayload(), {
        now: t0,
      })
    ).rejects.toThrow(/Simulated claim upsert failure/);
    expect(sim.state.leads).toHaveLength(0);
    expect(sim.state.events).toHaveLength(0);
    expect(sim.state.claims).toHaveLength(0);
    expect(sim.state.receipts).toHaveLength(0);
    sim.injectFaults.failClaimUpsert = false;

    // 4. Commit failure rolls back everything
    sim.injectFaults.failOnCommit = true;
    await expect(
      acceptEnquiryInTransaction(sim.asDrizzle(), makeValidPayload(), {
        now: t0,
      })
    ).rejects.toThrow(/commit failure/);
    expect(sim.state.leads).toHaveLength(0);
    expect(sim.state.receipts).toHaveLength(0);
    sim.injectFaults.failOnCommit = false;

    // 5. Commit valid key A, then inject alias failure on key B -> no orphan lead/receipt, and retry with B later succeeds
    const keyA = crypto.randomUUID();
    const keyB = crypto.randomUUID();
    const acceptedA = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ idempotencyKey: keyA }),
      { now: t0 }
    );
    expect(acceptedA.accepted && !acceptedA.duplicate).toBe(true);
    if (!acceptedA.accepted || acceptedA.duplicate) return;

    sim.injectFaults.failReceiptInsert = true;
    await expect(
      acceptEnquiryInTransaction(
        sim.asDrizzle(),
        makeValidPayload({ idempotencyKey: keyB }),
        { now: new Date("2026-12-05T13:02:00Z") }
      )
    ).rejects.toThrow(/Simulated receipt write error/);
    expect(sim.state.leads).toHaveLength(1);
    expect(sim.state.receipts).toHaveLength(1);
    sim.injectFaults.failReceiptInsert = false;

    const retryBAfterAliasFailure = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ idempotencyKey: keyB }),
      { now: new Date("2026-12-05T13:03:00Z") }
    );
    expect(retryBAfterAliasFailure).toEqual({
      accepted: true,
      duplicate: true,
      duplicateReason: "semantic_window",
      leadId: acceptedA.leadId,
      shouldNotify: false,
    });
    expect(sim.state.receipts).toHaveLength(2);
  });

  it("Regression #8 (C03): differentiates semantic identity by notice/permission context and refuses stale/invalid notices even on identical text", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "synthetic-enquiry-notice-v1",
        defaultEnquiryBasisCode: "voluntary_provision",
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "synthetic-enquiry-notice-v2-consent",
        defaultEnquiryBasisCode: "consent",
      })
    );
    sim.seedNotice(makeUpdatesNotice());

    const t0 = new Date("2026-12-05T14:00:00Z");
    const first = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ privacyNoticeVersion: "synthetic-enquiry-notice-v1" }),
      { now: t0 }
    );
    expect(first.accepted && !first.duplicate).toBe(true);

    // Same business text under materially different valid notice => NOT deduplicated
    const diffNotice = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        privacyNoticeVersion: "synthetic-enquiry-notice-v2-consent",
      }),
      { now: new Date("2026-12-05T14:01:00Z") }
    );
    expect(diffNotice.accepted && !diffNotice.duplicate).toBe(true);
    if (diffNotice.accepted && !diffNotice.duplicate) {
      expect(diffNotice.enquiryBasisCode).toBe("consent");
    }

    // Same business text + same enquiry notice, but explicit email-updates control offered => NOT deduplicated
    const diffPermission = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        privacyNoticeVersion: "synthetic-enquiry-notice-v1",
        productUpdatesOffered: true,
        productUpdatesOptIn: true,
        productUpdatesNoticeVersion: "synthetic-updates-notice-v1",
      }),
      { now: new Date("2026-12-05T14:02:00Z") }
    );
    expect(diffPermission.accepted && !diffPermission.duplicate).toBe(true);
    expect(sim.state.leads).toHaveLength(3);

    // Supersede v1; new key with identical business text + superseded v1 MUST fail with INVALID_NOTICE
    sim.supersedeNotice(
      "synthetic-enquiry-notice-v1",
      new Date("2026-12-05T14:03:00Z")
    );
    const staleNewKey = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ privacyNoticeVersion: "synthetic-enquiry-notice-v1" }),
      { now: new Date("2026-12-05T14:04:00Z") }
    );
    expect(staleNewKey).toEqual(
      expect.objectContaining({
        accepted: false,
        code: "INVALID_NOTICE",
      })
    );
    expect(sim.state.leads).toHaveLength(3);
  });

  it("Regression #9 (C04): rejects unapproved, missing/future approval chronology, wrong purpose, draft, future, superseded, or tampered notices", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "unapproved-no-owner",
        ownerApprovedBy: null,
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "unapproved-blank-owner",
        ownerApprovedBy: "   ",
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "unapproved-no-time",
        ownerApprovedAt: null,
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "future-approval",
        ownerApprovedAt: new Date("2027-01-01T00:00:00Z"),
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "approved-after-published",
        publishedAt: new Date("2026-12-01T00:00:00Z"),
        ownerApprovedAt: new Date("2026-12-02T00:00:00Z"),
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "wrong-purpose-flag",
        coversEnquiryProcessing: false,
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "wrong-notice-type",
        noticeType: "product_updates",
        coversProductUpdatesEmail: true,
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "draft-notice",
        status: "draft",
        publishedAt: null,
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "reviewed-not-published",
        status: "reviewed_by_counsel",
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "future-published",
        publishedAt: new Date("2027-01-01T00:00:00Z"),
        effectiveAt: new Date("2027-01-01T00:00:00Z"),
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "superseded-notice",
        status: "superseded",
        supersededAt: new Date("2026-12-04T00:00:00Z"),
      })
    );
    sim.seedNotice(
      makeEnquiryNotice({
        noticeVersionId: "tampered-hash",
        contentSha256: "0".repeat(64),
      })
    );

    const invalidVersions = [
      "missing-notice",
      "unapproved-no-owner",
      "unapproved-blank-owner",
      "unapproved-no-time",
      "future-approval",
      "approved-after-published",
      "wrong-purpose-flag",
      "wrong-notice-type",
      "draft-notice",
      "reviewed-not-published",
      "future-published",
      "superseded-notice",
      "tampered-hash",
    ];

    for (const version of invalidVersions) {
      const res = await acceptEnquiryInTransaction(
        sim.asDrizzle(),
        makeValidPayload({ privacyNoticeVersion: version }),
        { now: new Date("2026-12-05T15:00:00Z") }
      );
      expect(res.accepted, `Expected failure for notice ${version}`).toBe(
        false
      );
      if (!res.accepted) {
        expect(res.code).toBe("INVALID_NOTICE");
      }
    }
    expect(sim.state.leads).toHaveLength(0);
    expect(sim.state.events).toHaveLength(0);
    expect(sim.state.receipts).toHaveLength(0);
  });

  it("Regression #10 & #11 (C04 — updated from prior A05 assumption): refuses enquiry-only marketing grants, creates zero marketing rows when unoffered, and requires purpose-matched updates notice for decline/opt-in", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(makeEnquiryNotice());
    sim.seedNotice(makeUpdatesNotice());
    sim.seedNotice(
      makeUpdatesNotice({
        noticeVersionId: "synthetic-bundled-notice-v1",
        noticeType: "bundled",
        coversEnquiryProcessing: true,
        coversProductUpdatesEmail: true,
      })
    );

    // 1. Enquiry-only notice offered as productUpdatesNoticeVersion must FAIL cleanly
    const enquiryOnlyForMarketing = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        productUpdatesOffered: true,
        productUpdatesOptIn: true,
        productUpdatesNoticeVersion: "synthetic-enquiry-notice-v1",
      }),
      { now: new Date("2026-12-05T16:00:00Z") }
    );
    expect(enquiryOnlyForMarketing).toEqual(
      expect.objectContaining({
        accepted: false,
        code: "INVALID_NOTICE",
      })
    );

    // 2. When optional control is NOT offered, enquiry succeeds with ZERO product_updates rows
    const notOffered = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        email: "no-marketing-control@example.invalid",
        productUpdatesOffered: false,
        productUpdatesOptIn: false,
      }),
      { now: new Date("2026-12-05T16:01:00Z") }
    );
    expect(notOffered.accepted).toBe(true);
    if (notOffered.accepted && !notOffered.duplicate) {
      expect(notOffered.productUpdatesAction).toBe("not_offered");
      expect(notOffered.productUpdatesNoticeVersionId).toBeNull();
      const events = sim.state.events.filter(
        (e) => e.leadId === notOffered.leadId
      );
      expect(events).toHaveLength(2);
      expect(
        events.some((e) => e.purposeCode === "product_updates")
      ).toBe(false);
      expect(
        deriveCurrentProductUpdatesPermission(events, "email")
      ).toBe("unknown");
    }

    // 3. Explicit control offered & declined -> appends declined linked to purpose-matched updates notice
    const declined = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        email: "explicit-decline@example.invalid",
        productUpdatesOffered: true,
        productUpdatesOptIn: false,
        productUpdatesNoticeVersion: "synthetic-updates-notice-v1",
      }),
      { now: new Date("2026-12-05T16:02:00Z") }
    );
    expect(declined.accepted).toBe(true);
    if (declined.accepted && !declined.duplicate) {
      expect(declined.productUpdatesAction).toBe("declined");
      const ev = sim.state.events.find(
        (e) =>
          e.leadId === declined.leadId && e.purposeCode === "product_updates"
      )!;
      expect(ev.eventAction).toBe("declined");
      expect(ev.noticeVersionId).toBe("synthetic-updates-notice-v1");
      expect(ev.outreachChannel).toBe("email");
    }

    // 4. Explicit opt-in with approved updates/bundled notice -> appends granted email permission (never WhatsApp)
    const granted = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        email: "explicit-optin@example.invalid",
        privacyNoticeVersion: "synthetic-bundled-notice-v1",
        productUpdatesOffered: true,
        productUpdatesOptIn: true,
        productUpdatesNoticeVersion: "synthetic-bundled-notice-v1",
      }),
      { now: new Date("2026-12-05T16:03:00Z") }
    );
    expect(granted.accepted).toBe(true);
    if (granted.accepted && !granted.duplicate) {
      expect(granted.productUpdatesAction).toBe("granted");
      const ev = sim.state.events.find(
        (e) =>
          e.leadId === granted.leadId && e.purposeCode === "product_updates"
      )!;
      expect(ev.eventAction).toBe("granted");
      expect(ev.outreachChannel).toBe("email");
      expect(ev.evidenceMetadata.whatsappMarketingPermitted).toBe(false);
    }
  });

  it("Regression #12 (C04): withdraws historical granted email permission after notice supersession and refuses illegitimate withdrawal references", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(makeEnquiryNotice());
    sim.seedNotice(makeUpdatesNotice());
    sim.seedNotice(
      makeUpdatesNotice({
        noticeVersionId: "draft-updates-notice",
        status: "draft",
        publishedAt: null,
      })
    );

    const grantedRes = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        email: "withdraw-user@example.invalid",
        productUpdatesOffered: true,
        productUpdatesOptIn: true,
        productUpdatesNoticeVersion: "synthetic-updates-notice-v1",
      }),
      { now: new Date("2026-12-05T17:00:00Z") }
    );
    expect(grantedRes.accepted && !grantedRes.duplicate).toBe(true);
    if (!grantedRes.accepted || grantedRes.duplicate) return;

    const unofferedRes = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ email: "never-granted@example.invalid" }),
      { now: new Date("2026-12-05T17:01:00Z") }
    );
    expect(unofferedRes.accepted && !unofferedRes.duplicate).toBe(true);
    if (!unofferedRes.accepted || unofferedRes.duplicate) return;

    // Supersede the updates notice AFTER consent was granted
    sim.supersedeNotice(
      "synthetic-updates-notice-v1",
      new Date("2026-12-05T17:05:00Z")
    );

    // Illegitimate withdrawal references must fail:
    // (a) enquiry-only notice, (b) draft updates notice, (c) lead without active email grant
    await expect(
      recordMarketingWithdrawal(sim.asDrizzle(), {
        leadId: grantedRes.leadId,
        noticeVersionId: "synthetic-enquiry-notice-v1",
        now: new Date("2026-12-05T17:10:00Z"),
      })
    ).rejects.toThrow(/invalid for email-marketing withdrawal/);

    await expect(
      recordMarketingWithdrawal(sim.asDrizzle(), {
        leadId: grantedRes.leadId,
        noticeVersionId: "draft-updates-notice",
        now: new Date("2026-12-05T17:10:00Z"),
      })
    ).rejects.toThrow(/invalid for email-marketing withdrawal/);

    await expect(
      recordMarketingWithdrawal(sim.asDrizzle(), {
        leadId: unofferedRes.leadId,
        noticeVersionId: "synthetic-updates-notice-v1",
        now: new Date("2026-12-05T17:10:00Z"),
      })
    ).rejects.toThrow(/has no active historical email product-updates grant/);

    // Legitimate withdrawal referencing the now-superseded updates notice SUCCEEDS append-only
    await recordMarketingWithdrawal(sim.asDrizzle(), {
      leadId: grantedRes.leadId,
      noticeVersionId: "synthetic-updates-notice-v1",
      now: new Date("2026-12-05T17:15:00Z"),
    });

    const leadEvents = sim.state.events.filter(
      (e) => e.leadId === grantedRes.leadId
    );
    expect(leadEvents).toHaveLength(4);
    expect(leadEvents.find((e) => e.eventAction === "granted")).toBeDefined();
    const withdrawn = leadEvents.find((e) => e.eventAction === "withdrawn")!;
    expect(withdrawn.sourceChannel).toBe("operator_withdrawal_workflow");
    expect(withdrawn.outreachChannel).toBe("email");
    expect(withdrawn.evidenceMetadata.whatsappMarketingPermitted).toBe(false);
    expect(deriveCurrentProductUpdatesPermission(leadEvents, "email")).toBe(
      "withdrawn"
    );
  });

  it("Regression #13: preserves legacy pre-0003 leads untouched and refuses retry without durable receipt", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(makeEnquiryNotice());
    sim.seedLegacyLead({
      leadId: "lead_pre_0003",
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
      name: "Historical Client",
      email: "history@example.invalid",
      message: "Original pre-0003 prose message",
    });

    const legacyConflict = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        email: "history@example.invalid",
        idempotencyKey: "11111111-1111-4111-8111-111111111111",
      }),
      { now: new Date("2026-12-05T18:00:00Z") }
    );
    expect(legacyConflict).toEqual(
      expect.objectContaining({
        accepted: false,
        code: "IDEMPOTENCY_CONFLICT",
      })
    );

    const legacyRow = sim.state.leads.find((l) => l.leadId === "lead_pre_0003")!;
    expect(legacyRow.whatHappensToday).toBeNull();
    expect(legacyRow.whatToChange).toBeNull();
    expect(legacyRow.message).toBe("Original pre-0003 prose message");
    expect(
      sim.state.events.filter((e) => e.leadId === "lead_pre_0003")
    ).toHaveLength(0);
    expect(
      sim.state.receipts.filter((r) => r.leadId === "lead_pre_0003")
    ).toHaveLength(0);
  });

  it("Regression #14 + R06/R08: enforces production secret fail-closed, schema/bootstrap/SQL parity, and untouched public UI/route boundaries", () => {
    const migrationSql = fs.readFileSync(
      path.join(
        process.cwd(),
        "lib/db/migrations/0003_enquiry_privacy_evidence.sql"
      ),
      "utf8"
    );
    const bootstrapSql = fs.readFileSync(
      path.join(process.cwd(), "lib/db/migrations/STAGING_BOOTSTRAP_ALL.sql"),
      "utf8"
    );

    // Strictly additive DDL: no drops or historical row rewrites
    expect(migrationSql).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(migrationSql).not.toMatch(/\bUPDATE\s+leads\b/i);
    expect(migrationSql).toContain(
      "ADD COLUMN IF NOT EXISTS what_happens_today TEXT"
    );
    expect(migrationSql).toContain(
      "ADD COLUMN IF NOT EXISTS what_to_change TEXT"
    );
    expect(migrationSql).toContain(
      "ADD COLUMN IF NOT EXISTS last_meaningful_contact_at TIMESTAMPTZ"
    );
    expect(migrationSql).toContain(
      "REFERENCES leads(lead_id) ON DELETE RESTRICT"
    );
    expect(migrationSql).toContain(
      "REFERENCES privacy_notice_versions(notice_version_id) ON DELETE RESTRICT"
    );
    expect(migrationSql).toContain("covers_enquiry_processing BOOLEAN");
    expect(migrationSql).toContain("covers_product_updates_email BOOLEAN");
    expect(migrationSql).toContain(
      "(notice_type = 'enquiry' AND covers_enquiry_processing = TRUE AND covers_product_updates_email = FALSE)"
    );
    expect(bootstrapSql).toContain(
      "(notice_type = 'enquiry' AND covers_enquiry_processing = TRUE AND covers_product_updates_email = FALSE)"
    );

    for (const table of [
      "privacy_notice_versions",
      "lead_consent_events",
      "lead_submission_receipts",
      "lead_submission_claims",
    ]) {
      expect(migrationSql).toContain(table);
      expect(bootstrapSql).toContain(table);
    }

    // Production env MUST throw when RATE_LIMIT_HASH_SECRET is absent
    expect(() =>
      resolveSemanticDedupeHmacSecret(undefined, {
        NODE_ENV: "production",
      } as NodeJS.ProcessEnv)
    ).toThrow(/RATE_LIMIT_HASH_SECRET is required in production/);

    // Non-production dev fallback remains isolated to non-production
    expect(
      resolveSemanticDedupeHmacSecret(undefined, {
        NODE_ENV: "test",
      } as NodeJS.ProcessEnv).length
    ).toBeGreaterThanOrEqual(16);

    // Copy removal intact on untouched public UI files
    const formSrc = fs.readFileSync(
      path.join(process.cwd(), "components/ContactForm.tsx"),
      "utf8"
    );
    const contactPageSrc = fs.readFileSync(
      path.join(process.cwd(), "app/contact/page.tsx"),
      "utf8"
    );
    expect(formSrc).not.toContain(
      "We respect your privacy. No data is shared or sold."
    );
    expect(contactPageSrc).not.toContain(
      "Your information is never sold or used for marketing lists."
    );

    // Public route is wired strictly to 01A transactional acceptance core with zero legacy direct insert fallback
    const routeSrc = fs.readFileSync(
      path.join(process.cwd(), "app/api/contact/route.ts"),
      "utf8"
    );
    expect(routeSrc).toContain("acceptEnquiryInTransaction");
    expect(routeSrc).not.toMatch(/\bdb\.insert\s*\(/);
    expect(routeSrc).toContain("503");

    // Drizzle table exports present
    expect(privacyNoticeVersions).toBeDefined();
    expect(leadConsentEvents).toBeDefined();
    expect(leadSubmissionReceipts).toBeDefined();
    expect(leadSubmissionClaims).toBeDefined();
    expect(leads.whatHappensToday).toBeDefined();
    expect(leads.whatToChange).toBeDefined();
  });

  it("T01/T02 (unit lock/recovery verification): emits advisory lock before lookups, deterministic sorted FOR SHARE locks, and clean fresh-tx 23505 recovery", async () => {
    const sim = new TransactionalPostgresSimulator();
    // Deliberately seed z-enquiry > a-updates alphabetically to prove sorted FOR SHARE lock ordering
    sim.seedNotice(
      makeEnquiryNotice({ noticeVersionId: "z-enquiry-notice-v1" })
    );
    sim.seedNotice(
      makeUpdatesNotice({ noticeVersionId: "a-updates-notice-v1" })
    );

    const key = crypto.randomUUID();
    const expectedLockPair = computeIdempotencyAdvisoryLockPair(key);
    expect(computeIdempotencyAdvisoryLockPair(key)).toEqual(expectedLockPair);
    expect(
      computeIdempotencyAdvisoryLockPair(crypto.randomUUID())
    ).not.toEqual(expectedLockPair);

    const res = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        idempotencyKey: key,
        privacyNoticeVersion: "z-enquiry-notice-v1",
        productUpdatesOffered: true,
        productUpdatesOptIn: true,
        productUpdatesNoticeVersion: "a-updates-notice-v1",
      }),
      { now: new Date("2026-12-05T19:00:00Z") }
    );
    expect(res.accepted && !res.duplicate).toBe(true);

    // 1. Advisory lock acquired BEFORE any receipt or legacy SELECT
    const tx1Ops = sim.trace.filter((t) => t.txId === 1);
    expect(tx1Ops[0].op).toBe("execute");
    expect(tx1Ops[0].detail).toContain("pg_advisory_xact_lock");
    expect(tx1Ops[0].params).toEqual(expectedLockPair);

    // 2. FOR SHARE locks acquired in sorted ascending order (a-updates before z-enquiry)
    const noticeLocks = tx1Ops.filter(
      (t) =>
        t.op === "select:share" && t.detail === "privacy_notice_versions"
    );
    expect(noticeLocks.map((l) => l.params?.[0])).toEqual([
      "a-updates-notice-v1",
      "z-enquiry-notice-v1",
    ]);

    // 3. Simulated 23505 unique violation aborts tx safely and resolves committed winner in fresh tx
    const raceKey = crypto.randomUUID();
    const racePayload = makeValidPayload({
      idempotencyKey: raceKey,
      email: "race23505@example.invalid",
      privacyNoticeVersion: "z-enquiry-notice-v1",
    });
    const probeSim = new TransactionalPostgresSimulator();
    probeSim.seedNotice(
      makeEnquiryNotice({ noticeVersionId: "z-enquiry-notice-v1" })
    );
    // Obtain exact payloadDigest produced for identical payload
    const firstCommit = await acceptEnquiryInTransaction(
      probeSim.asDrizzle(),
      racePayload,
      { now: new Date("2026-12-05T19:05:00Z") }
    );
    expect(firstCommit.accepted && !firstCommit.duplicate).toBe(true);
    const committedWinner = probeSim.state.receipts[0];

    const raceSim = new TransactionalPostgresSimulator();
    raceSim.seedNotice(
      makeEnquiryNotice({ noticeVersionId: "z-enquiry-notice-v1" })
    );
    raceSim.injectFaults.simulateExternalReceipt23505Once = {
      leadId: "lead_external_winner_23505",
      idempotencyKey: raceKey,
      environmentNamespace: committedWinner.environmentNamespace,
      payloadDigest: committedWinner.payloadDigest,
      enquiryNoticeVersionId: "z-enquiry-notice-v1",
    };

    const recovered = await acceptEnquiryInTransaction(
      raceSim.asDrizzle(),
      racePayload,
      { now: new Date("2026-12-05T19:05:00Z") }
    );
    expect(recovered).toEqual({
      accepted: true,
      duplicate: true,
      duplicateReason: "idempotency_key",
      leadId: "lead_external_winner_23505",
      shouldNotify: false,
    });
    // Fresh tx (#2) ran advisory lock and resolved winner without touching aborted tx (#1)
    expect(
      raceSim.trace.some(
        (t) =>
          t.txId === 2 &&
          t.op === "execute" &&
          t.detail.includes("pg_advisory_xact_lock")
      )
    ).toBe(true);
  });
});
