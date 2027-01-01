import { escapeHtml } from "../security/sanitize";
import {
  BRIEF_BUDGET_OPTIONS,
  BRIEF_BUSINESS_TYPE_OPTIONS,
  BRIEF_CONTENT_READINESS_OPTIONS,
  BRIEF_FEATURE_OPTIONS,
  BRIEF_GOAL_OPTIONS,
  BRIEF_PAGES_OPTIONS,
  BRIEF_SERVICE_OPTIONS,
  BRIEF_TIMELINE_OPTIONS,
  CONTACT_TOPIC_OPTIONS,
  optionLabel,
  optionLabels,
} from "./forms-spec";

export interface LeadNotificationRecord {
  leadId: string;
  enquiryKind?: string | null;
  name: string;
  email: string | null;
  // Quick Contact fields
  topic?: string | null;
  message?: string | null;
  // Project Brief fields
  businessType?: string | null;
  service?: string | null;
  goals?: string[] | null;
  features?: string[] | null;
  pages?: string | null;
  contentReadiness?: string | null;
  budgetRange?: string | null;
  timeline?: string | null;
  note?: string | null;
  // Legacy pre-0005 fields (read-only for retry/recovery of historical rows)
  company?: string | null;
  preferredContactMethod?: string | null;
  projectType?: string | null;
  budget?: string | null;
  whatHappensToday?: string | null;
  whatToChange?: string | null;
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
 * Pure formatter for primary and retry operator notifications (#5 C5, C6).
 * - Subject never includes visitor name ("New enquiry — Project brief | Contact | Legacy — <ref>").
 * - Handles contact, brief, and legacy rows uniformly and escapes all free text in HTML.
 */
export function formatOperatorLeadNotification(
  lead: LeadNotificationRecord,
  options: { isRetry?: boolean; retryAttempt?: number } = {}
): FormattedOperatorNotification {
  // Chat has separate creation and completion alerts. Never send a chat
  // through the legacy formatter (including chats that supplied an email).
  if (lead.enquiryKind === "chat" || !lead.email?.trim()) {
    throw new Error("FORM_NOTIFICATION_REQUIRES_EMAIL_AND_NON_CHAT_KIND");
  }
  const kind =
    lead.enquiryKind === "brief"
      ? "brief"
      : lead.enquiryKind === "contact"
        ? "contact"
        : "legacy";

  const attemptNumber = options.retryAttempt ?? (lead.notificationAttempts ?? 0) + 1;
  const retryFooterText = options.isRetry
    ? `\n\n[Notification retry attempt: ${attemptNumber}]`
    : "";
  const subjectPrefix = options.isRetry ? "[RETRY] " : "";
  const kindSubjectLabel =
    kind === "brief" ? "Project brief" : kind === "contact" ? "Contact" : "Legacy";
  const subject = `${subjectPrefix}New enquiry — ${kindSubjectLabel} — ${lead.leadId}`;

  if (kind === "contact") {
    const topicLabel = optionLabel(CONTACT_TOPIC_OPTIONS, lead.topic);
    const msg = lead.message?.trim() || "Not provided";
    const text = [
      `Kind: Contact`,
      `Reference: ${lead.leadId}`,
      `Name: ${lead.name}`,
      `Email: ${lead.email}`,
      `Topic: ${topicLabel}`,
      "",
      `Message:\n${msg}${retryFooterText}`,
    ].join("\n");

    const html = [
      `<p><strong>Kind:</strong> Contact<br/><strong>Reference:</strong> ${escapeHtml(lead.leadId)}</p>`,
      `<p><strong>Name:</strong> ${escapeHtml(lead.name)}<br/><strong>Email:</strong> ${escapeHtml(lead.email)}<br/><strong>Topic:</strong> ${escapeHtml(topicLabel)}</p>`,
      `<p><strong>Message:</strong><br/>${escapeHtml(msg).replace(/\n/g, "<br/>")}</p>`,
      options.isRetry
        ? `<p><em>Notification retry attempt: ${escapeHtml(String(attemptNumber))}</em></p>`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    return { subject, text, html, usesSplitFields: false };
  }

  if (kind === "brief") {
    const rows: Array<[string, string]> = [
      ["Kind", "Project brief"],
      ["Reference", lead.leadId],
      ["Name", lead.name],
      ["Email", lead.email],
      ["Business type", optionLabel(BRIEF_BUSINESS_TYPE_OPTIONS, lead.businessType)],
      ["Service", optionLabel(BRIEF_SERVICE_OPTIONS, lead.service)],
      ["Goals", optionLabels(BRIEF_GOAL_OPTIONS, lead.goals)],
      ["Features", optionLabels(BRIEF_FEATURE_OPTIONS, lead.features)],
      ["Pages", optionLabel(BRIEF_PAGES_OPTIONS, lead.pages)],
      ["Content readiness", optionLabel(BRIEF_CONTENT_READINESS_OPTIONS, lead.contentReadiness)],
      ["Budget range", optionLabel(BRIEF_BUDGET_OPTIONS, lead.budgetRange)],
      ["Timeline", optionLabel(BRIEF_TIMELINE_OPTIONS, lead.timeline)],
    ];
    const note = lead.note?.trim() || "None";

    const text = [
      ...rows.map(([k, v]) => `${k}: ${v}`),
      "",
      `Note:\n${note}${retryFooterText}`,
    ].join("\n");

    const htmlRows = rows
      .map(([k, v]) => `<strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}`)
      .join("<br/>");
    const html = [
      `<p>${htmlRows}</p>`,
      `<p><strong>Note:</strong><br/>${escapeHtml(note).replace(/\n/g, "<br/>")}</p>`,
      options.isRetry
        ? `<p><em>Notification retry attempt: ${escapeHtml(String(attemptNumber))}</em></p>`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    return { subject, text, html, usesSplitFields: false };
  }

  // Legacy pre-0005 rows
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

  const text = [
    `Kind: Legacy`,
    `Reference: ${lead.leadId}`,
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
    `<p><strong>Kind:</strong> Legacy<br/><strong>Reference:</strong> ${escapeHtml(lead.leadId)}</p>`,
    `<p><strong>Name:</strong> ${escapeHtml(lead.name)}<br/><strong>Email:</strong> ${escapeHtml(lead.email)}<br/><strong>Company:</strong> ${escapeHtml(companyLabel)}<br/><strong>Preferred Contact:</strong> ${escapeHtml(preferredMethod)}<br/><strong>Project Type:</strong> ${escapeHtml(projectTypeLabel)}<br/><strong>Budget:</strong> ${escapeHtml(budgetLabel)}<br/><strong>Timeline:</strong> ${escapeHtml(timelineLabel)}</p>`,
    bodySectionHtml,
    options.isRetry
      ? `<p><em>Notification retry attempt: ${escapeHtml(String(attemptNumber))}</em></p>`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, text, html, usesSplitFields };
}
