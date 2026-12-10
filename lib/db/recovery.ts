import { db } from "./db";
import {
  leads,
  leadConsentEvents,
  leadSubmissionReceipts,
  leadSubmissionClaims,
} from "./schema";
import { eq, or, sql, inArray } from "drizzle-orm";
import { Resend } from "resend";
import { sanitizeNotificationError } from "../security/sanitize";
import { formatOperatorLeadNotification } from "../contact/notification";

export interface RecoveryResult {
  success: boolean;
  leadId: string;
  alreadySent?: boolean;
  error?: string;
  reason?: string;
}

/**
 * Updates notification status for a specific leadId.
 * Guarantees that only bounded, non-PII operational error categories are stored in the database.
 */
export async function updateLeadNotificationStatus(
  leadId: string,
  status: "sent" | "failed" | "skipped",
  errorMessage?: string
): Promise<void> {
  const now = new Date();

  if (status === "sent") {
    await db
      .update(leads)
      .set({
        notificationStatus: "sent",
        notifiedAt: now,
        lastNotificationError: null,
        notificationAttempts: sql`${leads.notificationAttempts} + 1`,
        updatedAt: now,
      })
      .where(eq(leads.leadId, leadId));
  } else if (status === "skipped") {
    await db
      .update(leads)
      .set({
        notificationStatus: "skipped",
        updatedAt: now,
      })
      .where(eq(leads.leadId, leadId));
  } else {
    await db
      .update(leads)
      .set({
        notificationStatus: "failed",
        lastNotificationError: sanitizeNotificationError(errorMessage),
        lastNotificationAttemptAt: now,
        notificationAttempts: sql`${leads.notificationAttempts} + 1`,
        updatedAt: now,
      })
      .where(eq(leads.leadId, leadId));
  }
}

/**
 * Retrieves leads that have not yet been successfully delivered to the operator.
 */
export async function getPendingOrFailedLeads(limit = 50) {
  return await db
    .select({
      id: leads.id,
      leadId: leads.leadId,
      enquiryKind: leads.enquiryKind,
      name: leads.name,
      email: leads.email,
      topic: leads.topic,
      businessType: leads.businessType,
      service: leads.service,
      goals: leads.goals,
      features: leads.features,
      pages: leads.pages,
      contentReadiness: leads.contentReadiness,
      budgetRange: leads.budgetRange,
      note: leads.note,
      company: leads.company,
      projectType: leads.projectType,
      budget: leads.budget,
      timeline: leads.timeline,
      preferredContactMethod: leads.preferredContactMethod,
      whatHappensToday: leads.whatHappensToday,
      whatToChange: leads.whatToChange,
      message: leads.message,
      status: leads.status,
      notificationStatus: leads.notificationStatus,
      notificationAttempts: leads.notificationAttempts,
      lastNotificationError: leads.lastNotificationError,
      lastNotificationAttemptAt: leads.lastNotificationAttemptAt,
      notifiedAt: leads.notifiedAt,
      createdAt: leads.createdAt,
    })
    .from(leads)
    .where(or(eq(leads.notificationStatus, "pending"), eq(leads.notificationStatus, "failed")))
    .limit(limit);
}

/**
 * Retries sending operator notification for a single accepted lead.
 * Does NOT duplicate the lead record.
 */
export async function retryLeadNotification(leadId: string): Promise<RecoveryResult> {
  if (process.env.NEXT_PUBLIC_SITE_ENV !== "production") {
    return {
      success: false,
      leadId,
      reason: "NON_PRODUCTION_EMAIL_SKIPPED",
      error: "Email delivery is disabled outside production",
    };
  }

  const rows = await db.select().from(leads).where(eq(leads.leadId, leadId)).limit(1);

  if (!rows || rows.length === 0) {
    return { success: false, leadId, reason: "LEAD_NOT_FOUND" };
  }

  const lead = rows[0];

  if (lead.notificationStatus === "sent") {
    return { success: true, leadId, alreadySent: true };
  }

  const resendApiKey = process.env.RESEND_API_KEY || "";
  if (!resendApiKey) {
    await updateLeadNotificationStatus(
      leadId,
      "failed",
      "RESEND_API_KEY not configured in environment"
    );
    return {
      success: false,
      leadId,
      error: "RESEND_API_KEY not configured in environment",
    };
  }

  const resend = new Resend(resendApiKey);
  const fromEmail = resendApiKey.startsWith("re_")
    ? "YCN Labs <leads@ycnlabs.com>"
    : "onboarding@resend.dev";
  const adminDestEmail = process.env.LEAD_DESTINATION_EMAIL || "hello@ycnlabs.com";
  const formatted = formatOperatorLeadNotification(lead, {
    isRetry: true,
    retryAttempt: lead.notificationAttempts + 1,
  });

  try {
    const result = await resend.emails.send({
      from: fromEmail,
      to: adminDestEmail,
      subject: formatted.subject,
      text: formatted.text,
      html: formatted.html,
    });

    if (result.error) {
      const safeError = sanitizeNotificationError(result.error.message);
      await updateLeadNotificationStatus(leadId, "failed", safeError);
      return { success: false, leadId, error: safeError };
    }

    await updateLeadNotificationStatus(leadId, "sent");
    return { success: true, leadId };
  } catch (sendError: any) {
    const safeError = sanitizeNotificationError(sendError);
    await updateLeadNotificationStatus(leadId, "failed", safeError);
    return { success: false, leadId, error: safeError };
  }
}

export interface CompleteDeletionCounts {
  leadConsentEvents: number;
  leadSubmissionReceipts: number;
  leadSubmissionClaims: number;
  leads: number;
}

async function deleteLeadsAndChildrenInTx(
  tx: Pick<typeof db, "delete">,
  leadIds: string[]
): Promise<CompleteDeletionCounts> {
  if (leadIds.length === 0) {
    return {
      leadConsentEvents: 0,
      leadSubmissionReceipts: 0,
      leadSubmissionClaims: 0,
      leads: 0,
    };
  }

  const deletedConsent = await tx
    .delete(leadConsentEvents)
    .where(inArray(leadConsentEvents.leadId, leadIds))
    .returning({ id: leadConsentEvents.eventId });

  const deletedReceipts = await tx
    .delete(leadSubmissionReceipts)
    .where(inArray(leadSubmissionReceipts.leadId, leadIds))
    .returning({ id: leadSubmissionReceipts.id });

  const deletedClaims = await tx
    .delete(leadSubmissionClaims)
    .where(inArray(leadSubmissionClaims.leadId, leadIds))
    .returning({ id: leadSubmissionClaims.id });

  const deletedLeads = await tx
    .delete(leads)
    .where(inArray(leads.leadId, leadIds))
    .returning({ id: leads.id });

  return {
    leadConsentEvents: deletedConsent.length,
    leadSubmissionReceipts: deletedReceipts.length,
    leadSubmissionClaims: deletedClaims.length,
    leads: deletedLeads.length,
  };
}

/**
 * Data Subject Deletion Capability:
 * Deletes leads (and all ON DELETE RESTRICT children in one transaction) associated with an email address.
 */
export async function deleteLeadByEmail(
  email: string
): Promise<{ success: boolean; deletedCount: number; counts: CompleteDeletionCounts }> {
  const normalized = email.trim().toLowerCase();
  const counts = await db.transaction(async (tx) => {
    const locked = await tx
      .select({ leadId: leads.leadId })
      .from(leads)
      .where(eq(leads.email, normalized))
      .for("update");
    return deleteLeadsAndChildrenInTx(
      tx,
      locked.map((r) => r.leadId)
    );
  });
  return { success: true, deletedCount: counts.leads, counts };
}

/**
 * Data Subject Deletion Capability:
 * Deletes one lead and all linked FK children in one atomic transaction (children first).
 */
export async function deleteLeadById(
  leadId: string
): Promise<{ success: boolean; deletedCount: number; counts: CompleteDeletionCounts }> {
  const counts = await db.transaction(async (tx) => {
    const locked = await tx
      .select({ leadId: leads.leadId })
      .from(leads)
      .where(eq(leads.leadId, leadId))
      .for("update");
    return deleteLeadsAndChildrenInTx(
      tx,
      locked.map((r) => r.leadId)
    );
  });
  return { success: true, deletedCount: counts.leads, counts };
}

/**
 * Retention Policy Purge Capability:
 * Removes leads (and all linked FK children in one transaction) whose effective contact timestamp
 * (`COALESCE(last_meaningful_contact_at, created_at)`) is older than `months` computed in SQL
 * (`now() - make_interval(months => N)`). Operator deletions use `scripts/delete-enquiry.ts --retention`.
 */
export async function purgeLeadsOlderThan(
  months: number
): Promise<{ success: boolean; deletedCount: number; counts: CompleteDeletionCounts }> {
  if (!Number.isInteger(months) || months < 1) {
    throw new Error("Retention purge requires a positive integer number of months.");
  }

  const counts = await db.transaction(async (tx) => {
    const locked = await tx
      .select({ leadId: leads.leadId })
      .from(leads)
      .where(
        sql`COALESCE(${leads.lastMeaningfulContactAt}, ${leads.createdAt}) < now() - make_interval(months => ${months})`
      )
      .for("update");
    return deleteLeadsAndChildrenInTx(
      tx,
      locked.map((r) => r.leadId)
    );
  });
  return { success: true, deletedCount: counts.leads, counts };
}
