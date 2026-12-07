import { escapeHtml } from "../security/sanitize";

export interface LeadNotificationRecord {
  leadId: string;
  name: string;
  email: string;
  company?: string | null;
  preferredContactMethod?: string | null;
  projectType?: string | null;
  budget?: string | null;
  timeline?: string | null;
  whatHappensToday?: string | null;
  whatToChange?: string | null;
  message?: string | null;
  notificationAttempts?: number;
}

export interface FormattedOperatorNotification {
  subject: string;
  text: string;
  html: string;
  usesSplitFields: boolean;
}

/**
 * Approved non-echo visitor acknowledgement email (YCN-FULL-V1-ENQUIRY-01B, Seat #1 / Amendment 8 §3).
 * Contains zero visitor-supplied fields and makes no reply-time promise.
 */
export const VISITOR_ACK_EMAIL = Object.freeze({
  subject: "We received your enquiry — YCN Labs",
  text: [
    "Hello,",
    "",
    "Thank you for contacting YCN Labs. We have received your enquiry.",
    "",
    "If you did not send it, you can ignore this email.",
    "",
    "Yaseen",
    "YCN Labs",
  ].join("\n"),
});

/**
 * Pure formatter for primary and retry operator lead notifications.
 * Preserves both distinct answers ("What happens today?" and "What we want to change")
 * when present, and falls back explicitly to legacy `message` for pre-0003 rows.
 */
export function formatOperatorLeadNotification(
  lead: LeadNotificationRecord,
  options: { isRetry?: boolean; retryAttempt?: number } = {}
): FormattedOperatorNotification {
  const companyLabel = lead.company?.trim() || "N/A";
  const preferredMethod = lead.preferredContactMethod?.trim() || "Email";
  const projectTypeLabel = lead.projectType?.trim() || "Not specified";
  const budgetLabel = lead.budget?.trim() || "Not specified";
  const timelineLabel = lead.timeline?.trim() || "Not specified";

  const today = lead.whatHappensToday?.trim() || "";
  const change = lead.whatToChange?.trim() || "";
  const legacyMessage = lead.message?.trim() || "";
  const usesSplitFields = Boolean(today || change);

  const bodySectionText = usesSplitFields
    ? [
        `What happens today:\n${today || "Not provided"}`,
        `What we want to change:\n${change || "Not provided"}`,
      ].join("\n\n")
    : `Message (legacy record):\n${legacyMessage || "Not provided"}`;

  const attemptNumber = options.retryAttempt ?? (lead.notificationAttempts ?? 0) + 1;
  const retryFooterText = options.isRetry
    ? `\n\n[Notification retry attempt: ${attemptNumber}]`
    : "";

  const subjectPrefix = options.isRetry ? "[RETRY] " : "";
  const subject = `${subjectPrefix}New Lead: ${escapeHtml(lead.name)} (${escapeHtml(companyLabel)}) [${lead.leadId}]`;

  const text = [
    `Lead ID: ${lead.leadId}`,
    `Name: ${lead.name}`,
    `Email: ${lead.email}`,
    `Company: ${companyLabel}`,
    `Preferred Contact: ${preferredMethod}`,
    `Project Type: ${projectTypeLabel}`,
    `Budget: ${budgetLabel}`,
    `Timeline: ${timelineLabel}`,
    "",
    bodySectionText + retryFooterText,
  ].join("\n");

  const bodySectionHtml = usesSplitFields
    ? [
        `<p><strong>What happens today:</strong><br/>${escapeHtml(today || "Not provided").replace(/\n/g, "<br/>")}</p>`,
        `<p><strong>What we want to change:</strong><br/>${escapeHtml(change || "Not provided").replace(/\n/g, "<br/>")}</p>`,
      ].join("\n")
    : `<p><strong>Message (legacy record):</strong><br/>${escapeHtml(legacyMessage || "Not provided").replace(/\n/g, "<br/>")}</p>`;

  const html = [
    `<p><strong>Lead ID:</strong> ${escapeHtml(lead.leadId)}</p>`,
    `<p><strong>Name:</strong> ${escapeHtml(lead.name)}<br/>`,
    `<strong>Email:</strong> ${escapeHtml(lead.email)}<br/>`,
    `<strong>Company:</strong> ${escapeHtml(companyLabel)}<br/>`,
    `<strong>Preferred Contact:</strong> ${escapeHtml(preferredMethod)}<br/>`,
    `<strong>Project Type:</strong> ${escapeHtml(projectTypeLabel)}<br/>`,
    `<strong>Budget:</strong> ${escapeHtml(budgetLabel)}<br/>`,
    `<strong>Timeline:</strong> ${escapeHtml(timelineLabel)}</p>`,
    bodySectionHtml,
    options.isRetry
      ? `<p><em>Notification retry attempt: ${escapeHtml(String(attemptNumber))}</em></p>`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    subject,
    text,
    html,
    usesSplitFields,
  };
}
