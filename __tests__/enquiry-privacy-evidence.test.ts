import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  acceptEnquiryInTransaction,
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
  contentSnapshot: string;
  contentSha256: string;
  documentUrl: string | null;
  publishedAt: Date | null;
  effectiveAt: Date | null;
  supersededAt: Date | null;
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

interface StoredClaim {
  id: number;
  environmentNamespace: string;
  fingerprintHmac: string;
  payloadDigest: string;
  idempotencyKey: string;
  leadId: string;
  noticeVersionId: string;
  expiresAt: Date;
  createdAt: Date;
}

interface DbSnapshot {
  leads: StoredLead[];
  notices: StoredNotice[];
  events: StoredConsentEvent[];
  claims: StoredClaim[];
  seqLeadId: number;
  seqClaimId: number;
}

/**
 * In-memory PostgreSQL ACID transaction & unique-constraint simulator for unit tests.
 * Note: Unit simulation does NOT substitute for live PostgreSQL concurrency/migration proof (Watchpoint R08).
 */
class TransactionalPostgresSimulator {
  private committed: DbSnapshot = {
    leads: [],
    notices: [],
    events: [],
    claims: [],
    seqLeadId: 1,
    seqClaimId: 1,
  };

  private txChain: Promise<unknown> = Promise.resolve();

  public injectFaults: {
    failConsentEventsInsert?: boolean;
    failClaimUpsert?: boolean;
    failOnCommit?: boolean;
  } = {};

  seedNotice(notice: StoredNotice) {
    this.committed.notices.push({ ...notice });
  }

  seedLegacyLead(lead: Partial<StoredLead> & { leadId: string; name: string; email: string }) {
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
    const notice = this.committed.notices.find((n) => n.noticeVersionId === noticeVersionId);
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
      claims: this.committed.claims.map((r) => ({ ...r })),
      seqLeadId: this.committed.seqLeadId,
      seqClaimId: this.committed.seqClaimId,
    };
  }

  asDrizzle(): DrizzleAcceptanceDb {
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

    const buildTx = (working: DbSnapshot) => {
      const tx = {
        select(_fields?: unknown) {
          return {
            from(table: unknown) {
              let joinClaims = false;
              const chain = {
                leftJoin(joinTable: unknown, _onExpr: unknown) {
                  if (joinTable === leadSubmissionClaims) {
                    joinClaims = true;
                  }
                  return chain;
                },
                where(whereExpr: unknown) {
                  const q = dialect.sqlToQuery(whereExpr as Parameters<typeof dialect.sqlToQuery>[0]);
                  const exec = (limitCount?: number) => {
                    if (table === leads) {
                      let rows = working.leads;
                      if (q.sql.includes('"idempotency_key"')) {
                        rows = rows.filter((l) => l.idempotencyKey === q.params[0]);
                      } else if (q.sql.includes('"lead_id"')) {
                        rows = rows.filter((l) => l.leadId === q.params[0]);
                      }
                      const mapped = rows.map((l) => {
                        const claim = joinClaims
                          ? working.claims.find((c) => c.leadId === l.leadId)
                          : undefined;
                        return {
                          ...l,
                          payloadDigest: claim?.payloadDigest ?? null,
                          noticeVersionId: claim?.noticeVersionId ?? null,
                        };
                      });
                      return typeof limitCount === "number" ? mapped.slice(0, limitCount) : mapped;
                    }
                    if (table === privacyNoticeVersions) {
                      const rows = working.notices.filter(
                        (n) => n.noticeVersionId === q.params[0]
                      );
                      return typeof limitCount === "number" ? rows.slice(0, limitCount) : rows;
                    }
                    if (table === leadSubmissionClaims) {
                      const rows = working.claims.filter(
                        (c) =>
                          c.environmentNamespace === q.params[0] &&
                          c.fingerprintHmac === q.params[1]
                      );
                      return typeof limitCount === "number" ? rows.slice(0, limitCount) : rows;
                    }
                    return [];
                  };
                  return {
                    limit: async (n: number) => exec(n),
                    then: (resolve: (v: unknown) => void) => resolve(exec()),
                  };
                },
              };
              return chain;
            },
          };
        },
        insert(table: unknown) {
          return {
            values(rawValues: unknown) {
              const items = Array.isArray(rawValues) ? rawValues : [rawValues];

              if (table === leadConsentEvents) {
                const execInsert = async () => {
                  if (faults.failConsentEventsInsert) {
                    throw new Error("Simulated FK / evidence write error");
                  }
                  for (const ev of items as StoredConsentEvent[]) {
                    const leadExists = working.leads.some((l) => l.leadId === ev.leadId);
                    const noticeExists = working.notices.some(
                      (n) => n.noticeVersionId === ev.noticeVersionId
                    );
                    if (!leadExists || !noticeExists) {
                      throw new Error("Foreign key violation inserting lead_consent_events");
                    }
                    working.events.push({
                      ...ev,
                      occurredAt: ev.occurredAt ?? new Date(),
                      capturedAt: ev.capturedAt ?? new Date(),
                      evidenceMetadata: { ...(ev.evidenceMetadata ?? {}) },
                    });
                  }
                  return items;
                };
                return {
                  then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
                    execInsert().then(resolve, reject),
                };
              }

              return {
                onConflictDoNothing(_opts: unknown) {
                  return {
                    async returning(_fields: unknown) {
                      if (table === leads) {
                        const row = items[0] as Partial<StoredLead>;
                        const duplicateKey =
                          row.idempotencyKey &&
                          working.leads.some((l) => l.idempotencyKey === row.idempotencyKey);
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
                          preferredContactMethod: row.preferredContactMethod ?? null,
                          whatHappensToday: row.whatHappensToday ?? null,
                          whatToChange: row.whatToChange ?? null,
                          message: row.message ?? null,
                          status: row.status ?? "accepted",
                          notificationStatus: row.notificationStatus ?? "pending",
                          notificationAttempts: row.notificationAttempts ?? 0,
                          lastMeaningfulContactAt: row.lastMeaningfulContactAt ?? null,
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
                onConflictDoUpdate(opts: { set: Record<string, unknown>; setWhere?: unknown }) {
                  return {
                    async returning(_fields: unknown) {
                      if (table === leadSubmissionClaims) {
                        if (faults.failClaimUpsert) {
                          throw new Error("Simulated claim upsert failure");
                        }
                        const row = items[0] as Omit<StoredClaim, "id">;
                        const existingIdx = working.claims.findIndex(
                          (c) =>
                            c.environmentNamespace === row.environmentNamespace &&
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
                            opts.setWhere as Parameters<typeof dialect.sqlToQuery>[0]
                          );
                          const boundary = new Date(q.params[0] as string | Date);
                          allowUpdate = existing.expiresAt.getTime() <= boundary.getTime();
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
      // Serialize transactions sequentially just like PostgreSQL row locks on conflicting keys
      transaction: <T,>(
        fn: Parameters<DrizzleAcceptanceDb["transaction"]>[0] extends (tx: infer Tx) => Promise<unknown>
          ? (tx: Tx) => Promise<T>
          : never
      ): Promise<T> => {
        return enqueueTx(async () => {
          const working = getSnapshot();
          const result = await fn(
            buildTx(working) as unknown as Parameters<typeof fn>[0]
          );
          if (faults.failOnCommit) {
            throw new Error("Simulated transaction commit failure");
          }
          commitSnapshot(working);
          return result;
        });
      },
      select: (() => {
        throw new Error("Direct non-transactional select forbidden in acceptance core");
      }) as DrizzleAcceptanceDb["select"],
      insert: (() => {
        throw new Error("Direct non-transactional insert forbidden in acceptance core");
      }) as DrizzleAcceptanceDb["insert"],
    };
  }
}

function makePublishedNotice(
  overrides: Partial<StoredNotice> = {}
): StoredNotice {
  const contentSnapshot =
    overrides.contentSnapshot ??
    "Synthetic notice v1 text for unit test only: details used to reply to your enquiry.";
  return {
    noticeVersionId: "synthetic-test-notice-v1",
    noticeType: "enquiry",
    locale: "en-IN",
    jurisdictionScope: "IN",
    status: "published_immutable",
    defaultEnquiryBasisCode: "voluntary_provision",
    contentSnapshot,
    contentSha256: computeNoticeContentSha256(contentSnapshot),
    documentUrl: "/privacy#v1",
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    effectiveAt: new Date("2026-12-01T00:00:00Z"),
    supersededAt: null,
    ...overrides,
  };
}

function makeValidPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: "Asha Rao",
    email: "  Asha@ExampleShop.in ",
    company: "Rao Electricals",
    projectType: "Make enquiries, bookings or orders easier (Customer journeys)",
    budget: "Not sure yet",
    timeline: "1 – 3 months",
    preferredContactMethod: "Email",
    whatHappensToday: "Customers message on WhatsApp and two staff lose track.",
    whatToChange: "Store every customer request in one shared workspace with status.",
    privacyNoticeVersion: "synthetic-test-notice-v1",
    idempotencyKey: crypto.randomUUID(),
    ...overrides,
  };
}

describe("YCN-FULL-V1-ENQUIRY-01A: Transactional Enquiry Core & Privacy Evidence", () => {
  it("A01: validates distinct problem fields, leaves legacy contactSchema intact, and blocks forged fields", () => {
    const legacyParsed = contactSchema.safeParse({
      name: "Ravi Kumar",
      email: "ravi@example.in",
      projectType: "Web application or workflow tool",
      message: "Legacy combined message still accepted until 01B",
    });
    expect(legacyParsed.success).toBe(true);

    // Split DTO requires whatToChange >= 10 chars, keeps whatHappensToday optional, defaults productUpdatesOptIn false
    const splitValid = enquirySubmissionSchema.parse(makeValidPayload());
    expect(splitValid.productUpdatesOptIn).toBe(false);
    expect(splitValid.whatHappensToday).toContain("WhatsApp");
    expect(splitValid.whatToChange).toContain("shared workspace");

    const optionalTodayOmitted = enquirySubmissionSchema.safeParse(
      makeValidPayload({ whatHappensToday: "" })
    );
    expect(optionalTodayOmitted.success).toBe(true);

    const shortChangeRejected = enquirySubmissionSchema.safeParse(
      makeValidPayload({ whatToChange: "Too short" })
    );
    expect(shortChangeRejected.success).toBe(false);

    // Forged processing basis / event action rejected by strict DTO
    const forgedBasis = enquirySubmissionSchema.safeParse(
      makeValidPayload({ processingBasisCode: "consent", eventAction: "granted" })
    );
    expect(forgedBasis.success).toBe(false);

    expect(
      composeLegacyEnquiryMessage({
        whatHappensToday: "Manual register",
        whatToChange: "Clear tracking",
      })
    ).toBe("What happens today:\nManual register\n\nWhat we want to change:\nClear tracking");
  });

  it("A01/notification: formats split answers for primary and retry notifications and falls back explicitly for legacy records", () => {
    const splitFormatted = formatOperatorLeadNotification({
      leadId: "lead_split_1",
      name: "Asha <Owner>",
      email: "asha@example.in",
      company: "Rao & Sons",
      preferredContactMethod: "Email",
      projectType: "Website",
      budget: "₹45,000",
      timeline: "1 month",
      whatHappensToday: "Orders live in WhatsApp chats",
      whatToChange: "One order intake form and summary <screen>",
    });

    expect(splitFormatted.usesSplitFields).toBe(true);
    expect(splitFormatted.subject).toBe("New Lead: Asha &lt;Owner&gt; (Rao &amp; Sons) [lead_split_1]");
    expect(splitFormatted.text).toContain("What happens today:\nOrders live in WhatsApp chats");
    expect(splitFormatted.text).toContain(
      "What we want to change:\nOne order intake form and summary <screen>"
    );
    expect(splitFormatted.html).toContain("&lt;screen&gt;");
    expect(splitFormatted.html).not.toContain("<screen>");

    const legacyRetry = formatOperatorLeadNotification(
      {
        leadId: "lead_legacy_1",
        name: "Legacy Lead",
        email: "legacy@example.in",
        message: "Old single message before split",
        notificationAttempts: 1,
      },
      { isRetry: true }
    );
    expect(legacyRetry.usesSplitFields).toBe(false);
    expect(legacyRetry.subject).toContain("[RETRY] ");
    expect(legacyRetry.text).toContain("Message (legacy record):\nOld single message before split");
    expect(legacyRetry.text).toContain("[Notification retry attempt: 2]");
  });

  it("A02/R01: commits lead, notice version, and append-only events atomically, and rolls back completely on evidence/commit failures", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(makePublishedNotice({ defaultEnquiryBasisCode: "voluntary_provision" }));
    sim.seedNotice(
      makePublishedNotice({
        noticeVersionId: "synthetic-test-notice-consent-alt",
        defaultEnquiryBasisCode: "consent",
      })
    );

    // 1. Simulated evidence insert failure rolls back lead completely
    sim.injectFaults.failConsentEventsInsert = true;
    await expect(
      acceptEnquiryInTransaction(sim.asDrizzle(), makeValidPayload(), {
        now: new Date("2026-12-05T10:00:00Z"),
      })
    ).rejects.toThrow(/Simulated FK/);
    expect(sim.state.leads).toHaveLength(0);
    expect(sim.state.events).toHaveLength(0);
    expect(sim.state.claims).toHaveLength(0);
    sim.injectFaults.failConsentEventsInsert = false;

    // 2. Simulated commit failure rolls back lead, evidence, and claim
    sim.injectFaults.failOnCommit = true;
    await expect(
      acceptEnquiryInTransaction(sim.asDrizzle(), makeValidPayload(), {
        now: new Date("2026-12-05T10:00:00Z"),
      })
    ).rejects.toThrow(/commit failure/);
    expect(sim.state.leads).toHaveLength(0);
    expect(sim.state.events).toHaveLength(0);
    expect(sim.state.claims).toHaveLength(0);
    sim.injectFaults.failOnCommit = false;

    // 3. Successful atomic commit models candidate basis from DB notice without marketing inference
    const t0 = new Date("2026-12-05T10:00:00Z");
    const accepted = await acceptEnquiryInTransaction(sim.asDrizzle(), makeValidPayload(), {
      now: t0,
      requestId: "req_1",
    });
    expect(accepted.accepted).toBe(true);
    if (accepted.accepted && !accepted.duplicate) {
      expect(accepted.enquiryBasisCode).toBe("voluntary_provision");
      expect(accepted.productUpdatesAction).toBe("declined");
      expect(accepted.shouldNotify).toBe(true);
    }
    expect(sim.state.leads).toHaveLength(1);
    expect(sim.state.leads[0].whatHappensToday).toContain("WhatsApp");
    expect(sim.state.leads[0].whatToChange).toContain("shared workspace");
    expect(sim.state.leads[0].lastMeaningfulContactAt?.toISOString()).toBe(t0.toISOString());
    expect(sim.state.events).toHaveLength(3);
    expect(sim.state.events.map((e) => `${e.purposeCode}:${e.eventAction}`)).toEqual([
      "enquiry_processing:notice_presented",
      "enquiry_processing:processing_recorded",
      "product_updates:declined",
    ]);
    // Verify candidate alternative basis ("consent") is equally modeled via notice configuration
    const consentBased = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        email: "second@example.in",
        privacyNoticeVersion: "synthetic-test-notice-consent-alt",
      }),
      { now: new Date("2026-12-05T10:01:00Z") }
    );
    expect(consentBased.accepted).toBe(true);
    if (consentBased.accepted && !consentBased.duplicate) {
      expect(consentBased.enquiryBasisCode).toBe("consent");
    }
  });

  it("A03/R02/R03: deduplicates concurrent retries, rejects same-key changed content, and handles semantic window + expiry", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(makePublishedNotice());

    const sharedKey = crypto.randomUUID();
    const payloadA = makeValidPayload({ idempotencyKey: sharedKey });
    const t0 = new Date("2026-12-05T11:00:00Z");

    // 1. Concurrent retries with exact same idempotencyKey + payload
    const [r1, r2] = await Promise.all([
      acceptEnquiryInTransaction(sim.asDrizzle(), payloadA, { now: t0 }),
      acceptEnquiryInTransaction(sim.asDrizzle(), payloadA, { now: t0 }),
    ]);

    expect(r1.accepted && !r1.duplicate && r1.shouldNotify).toBe(true);
    expect(r2.accepted && r2.duplicate && !r2.shouldNotify).toBe(true);
    if (r1.accepted && r2.accepted) {
      expect(r2.leadId).toBe(r1.leadId);
    }
    expect(sim.state.leads).toHaveLength(1);
    expect(sim.state.events).toHaveLength(3);

    // 2. Changed enquiry details on SAME idempotencyKey (even with SAME email!) yields IDEMPOTENCY_CONFLICT (R03)
    const changedSameEmail = makeValidPayload({
      idempotencyKey: sharedKey,
      whatToChange: "Changed scope details using old idempotency key!",
    });
    const conflictResult = await acceptEnquiryInTransaction(sim.asDrizzle(), changedSameEmail, {
      now: new Date("2026-12-05T11:01:00Z"),
    });
    expect(conflictResult).toEqual(
      expect.objectContaining({
        accepted: false,
        code: "IDEMPOTENCY_CONFLICT",
      })
    );
    expect(sim.state.leads).toHaveLength(1);

    // 3. Different idempotencyKey + identical semantic payload inside 10m window rolls back tentative insert
    const newKeySameContent = makeValidPayload({ idempotencyKey: crypto.randomUUID() });
    const semanticDup = await acceptEnquiryInTransaction(sim.asDrizzle(), newKeySameContent, {
      now: new Date("2026-12-05T11:05:00Z"),
    });
    expect(semanticDup).toEqual(
      expect.objectContaining({
        accepted: true,
        duplicate: true,
        duplicateReason: "semantic_window",
        shouldNotify: false,
      })
    );
    expect(sim.state.leads).toHaveLength(1);
    expect(sim.state.events).toHaveLength(3);

    // 4. Exact expiry boundary (10 minutes later) atomically reclaims claim and accepts new lead
    const afterExpiry = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ idempotencyKey: crypto.randomUUID() }),
      { now: new Date("2026-12-05T11:10:00Z") }
    );
    expect(afterExpiry.accepted && !afterExpiry.duplicate && afterExpiry.shouldNotify).toBe(true);
    expect(sim.state.leads).toHaveLength(2);
    expect(sim.state.events).toHaveLength(6);
  });

  it("A04/R04/R05: rejects missing/draft/tampered/superseded notices while letting already-committed retries succeed, and preserves legacy rows", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(makePublishedNotice());
    sim.seedNotice(
      makePublishedNotice({
        noticeVersionId: "draft-notice",
        status: "draft",
        publishedAt: null,
      })
    );
    sim.seedNotice(
      makePublishedNotice({
        noticeVersionId: "tampered-notice",
        contentSha256: "0".repeat(64),
      })
    );
    sim.seedNotice(
      makePublishedNotice({
        noticeVersionId: "future-notice",
        effectiveAt: new Date("2027-01-01T00:00:00Z"),
      })
    );
    sim.seedLegacyLead({
      leadId: "lead_pre_0003",
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
      name: "Historical Client",
      email: "history@example.in",
      message: "Original pre-0003 prose message",
    });

    for (const badVersion of ["missing", "draft-notice", "tampered-notice", "future-notice"]) {
      const res = await acceptEnquiryInTransaction(
        sim.asDrizzle(),
        makeValidPayload({ privacyNoticeVersion: badVersion }),
        { now: new Date("2026-12-05T12:00:00Z") }
      );
      expect(res.accepted).toBe(false);
      if (!res.accepted) expect(res.code).toBe("INVALID_NOTICE");
    }

    // Ambiguous pre-0003 idempotency claim without digest refuses retry instead of manufacturing match
    const legacyConflict = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({
        email: "history@example.in",
        idempotencyKey: "11111111-1111-4111-8111-111111111111",
      }),
      { now: new Date("2026-12-05T12:00:00Z") }
    );
    expect(legacyConflict.accepted).toBe(false);
    if (!legacyConflict.accepted) expect(legacyConflict.code).toBe("IDEMPOTENCY_CONFLICT");

    // R04: Commit on published notice, then supersede it; retry STILL succeeds, new request STILL fails
    const retryKey = crypto.randomUUID();
    const initialPayload = makeValidPayload({ idempotencyKey: retryKey });
    const first = await acceptEnquiryInTransaction(sim.asDrizzle(), initialPayload, {
      now: new Date("2026-12-05T12:01:00Z"),
    });
    expect(first.accepted).toBe(true);

    sim.supersedeNotice("synthetic-test-notice-v1", new Date("2026-12-05T12:02:00Z"));

    const committedRetryAfterSupersession = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      initialPayload,
      { now: new Date("2026-12-05T12:03:00Z") }
    );
    expect(committedRetryAfterSupersession).toEqual(
      expect.objectContaining({
        accepted: true,
        duplicate: true,
        duplicateReason: "idempotency_key",
      })
    );

    const newEnquiryOnSupersededNotice = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ idempotencyKey: crypto.randomUUID() }),
      { now: new Date("2026-12-05T12:03:00Z") }
    );
    expect(newEnquiryOnSupersededNotice.accepted).toBe(false);
    if (!newEnquiryOnSupersededNotice.accepted) {
      expect(newEnquiryOnSupersededNotice.code).toBe("INVALID_NOTICE");
    }

    // R05: Historical legacy lead keeps null split fields, original message, and zero fabricated consent events
    const legacyRow = sim.state.leads.find((l) => l.leadId === "lead_pre_0003")!;
    expect(legacyRow.whatHappensToday).toBeNull();
    expect(legacyRow.whatToChange).toBeNull();
    expect(legacyRow.message).toBe("Original pre-0003 prose message");
    expect(sim.state.events.filter((e) => e.leadId === "lead_pre_0003")).toHaveLength(0);
  });

  it("A05: records optional email updates strictly opt-in and supports append-only withdrawal without mutating history", async () => {
    const sim = new TransactionalPostgresSimulator();
    sim.seedNotice(makePublishedNotice());

    const res = await acceptEnquiryInTransaction(
      sim.asDrizzle(),
      makeValidPayload({ productUpdatesOptIn: true }),
      { now: new Date("2026-12-05T13:00:00Z") }
    );
    expect(res.accepted).toBe(true);
    if (!res.accepted || res.duplicate) return;

    const initialMarketingEvent = sim.state.events.find(
      (e) => e.leadId === res.leadId && e.purposeCode === "product_updates"
    )!;
    expect(initialMarketingEvent.eventAction).toBe("granted");
    expect(initialMarketingEvent.outreachChannel).toBe("email");
    expect(initialMarketingEvent.evidenceMetadata.whatsappMarketingPermitted).toBe(false);
    expect(
      deriveCurrentProductUpdatesPermission(
        sim.state.events.filter((e) => e.leadId === res.leadId),
        "email"
      )
    ).toBe("granted");

    // Append withdrawal later without editing or removing the original granted event
    await recordMarketingWithdrawal(sim.asDrizzle(), {
      leadId: res.leadId,
      noticeVersionId: "synthetic-test-notice-v1",
      now: new Date("2026-12-05T14:00:00Z"),
    });

    const leadEvents = sim.state.events.filter((e) => e.leadId === res.leadId);
    expect(leadEvents).toHaveLength(4);
    expect(leadEvents.find((e) => e.eventAction === "granted")).toBeDefined();
    expect(leadEvents.find((e) => e.eventAction === "withdrawn")?.sourceChannel).toBe(
      "operator_withdrawal_workflow"
    );
    expect(deriveCurrentProductUpdatesPermission(leadEvents, "email")).toBe("withdrawn");
  });

  it("A07/A08/R06: verifies migration parity, non-PII HMAC claims, and production secret enforcement", () => {
    const migrationSql = fs.readFileSync(
      path.join(process.cwd(), "lib/db/migrations/0003_enquiry_privacy_evidence.sql"),
      "utf8"
    );
    const bootstrapSql = fs.readFileSync(
      path.join(process.cwd(), "lib/db/migrations/STAGING_BOOTSTRAP_ALL.sql"),
      "utf8"
    );

    // Migration 0003 is strictly additive — no destructive drops or lead message rewrites
    expect(migrationSql).not.toMatch(/\bDROP\s+TABLE\b/i);
    expect(migrationSql).not.toMatch(/\bUPDATE\s+leads\b/i);
    expect(migrationSql).toContain("ADD COLUMN IF NOT EXISTS what_happens_today TEXT");
    expect(migrationSql).toContain("ADD COLUMN IF NOT EXISTS what_to_change TEXT");
    expect(migrationSql).toContain("ADD COLUMN IF NOT EXISTS last_meaningful_contact_at TIMESTAMPTZ");
    expect(migrationSql).toContain("REFERENCES leads(lead_id) ON DELETE RESTRICT");
    expect(migrationSql).toContain("REFERENCES privacy_notice_versions(notice_version_id) ON DELETE RESTRICT");

    for (const table of [
      "privacy_notice_versions",
      "lead_consent_events",
      "lead_submission_claims",
    ]) {
      expect(migrationSql).toContain(table);
      expect(bootstrapSql).toContain(table);
    }

    // Production env MUST throw when RATE_LIMIT_HASH_SECRET is absent (R06)
    expect(() =>
      resolveSemanticDedupeHmacSecret(undefined, { NODE_ENV: "production" } as NodeJS.ProcessEnv)
    ).toThrow(/RATE_LIMIT_HASH_SECRET is required in production/);

    // Non-production dev fallback remains isolated to non-production
    expect(
      resolveSemanticDedupeHmacSecret(undefined, { NODE_ENV: "test" } as NodeJS.ProcessEnv).length
    ).toBeGreaterThanOrEqual(16);

    // Neither removed unsupported privacy sentence remains in public source files
    const formSrc = fs.readFileSync(
      path.join(process.cwd(), "components/ContactForm.tsx"),
      "utf8"
    );
    const contactPageSrc = fs.readFileSync(
      path.join(process.cwd(), "app/contact/page.tsx"),
      "utf8"
    );
    expect(formSrc).not.toContain("We respect your privacy. No data is shared or sold.");
    expect(contactPageSrc).not.toContain("Your information is never sold or used for marketing lists.");
    // Verify Drizzle table definitions export expected tables
    expect(privacyNoticeVersions).toBeDefined();
    expect(leadConsentEvents).toBeDefined();
    expect(leadSubmissionClaims).toBeDefined();
    expect(leads.whatHappensToday).toBeDefined();
    expect(leads.whatToChange).toBeDefined();
  });
});
