import type postgres from "postgres";
import { Resend, type CreateEmailOptions } from "resend";
import { VISITOR_ACK_EMAIL } from "../contact/notification";
import { escapeHtml } from "../security/sanitize";
import { assertEnabled, type Settings } from "./gate";
import type { Alert } from "./store";

type Message = { subject: string; text: string; html?: string };
type Outcome = "sent" | "failed" | "unknown" | "skipped";
export type Capture = {
  owner: (message: Message) => Promise<"accepted" | "rejected" | "unknown">;
  visitor: (to: string, message: Message) => Promise<void>;
};

// Same sender as contact. Neither route accepts an owner address from the
// caller. Ambiguous responses require manual inspection before recovery.
type Send = (mail: CreateEmailOptions) => Promise<{
  data: { id: string } | null;
  error: { statusCode?: number | null } | null;
}>;
export function notificationPath(send: Send, ownerDestination: string): Capture {
  const from = "YCN Labs <leads@ycnlabs.com>";
  return {
    async owner(message) {
      const { data, error } = await send({ ...message, from, to: ownerDestination });
      if (!error && data?.id) return "accepted";
      if (!data && error?.statusCode && [400, 401, 403, 422, 429].includes(error.statusCode)) {
        return "rejected";
      }
      return "unknown";
    },
    async visitor(to, message) {
      await send({ ...message, from, to });
    },
  };
}

const CHAT_MAIL_DEADLINE_MS = 3000;

function delivery(cfg: Settings) {
  if (cfg.mode === "test") return undefined;
  const client = new Resend(cfg.mailKey);
  return notificationPath(async mail => {
    const controller = new AbortController();
    const options: RequestInit = { signal: controller.signal };
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Resend forwards request options to fetch. Bound the wait even if the
    // transport ignores cancellation. An abort cannot prove non-delivery.
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("Chat mail deadline exceeded"));
        controller.abort();
      }, CHAT_MAIL_DEADLINE_MS);
    });
    try {
      return await Promise.race([client.emails.send(mail, options), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }, cfg.destination);
}

type Recovery = {
  authorized: true;
  confirmedNotDelivered: true;
  previous: "pending" | "sending" | "unknown" | "failed";
  attempt: string | null;
};

function formatOwner(row: postgres.Row, kind: Alert["kind"]): Message {
  const created = kind === "creation";
  const subject = "Guided chat " + kind + " · " + row.lead_id;
  const lines = [
    "Name: " + row.name, "Need: " + row.message, "Phone: " + row.phone,
    "Received: " + row.created_at.toISOString(),
    "Enquiry only. Check current permissions and reply choice before contact.",
  ];
  if (created) {
    lines.push("Incomplete at receipt. Wait for completion or the editing deadline.",
      "Phone and WhatsApp agreed. A later reply preference takes priority.");
  } else {
    lines.push("Completed: " + row.chat_completed_at.toISOString(),
      "Business: " + row.business_type, "Reply: " + row.chat_reply_method);
    if (row.chat_reply_method === "email") lines.push("Email: " + row.email);
    lines.push("Note: " + (row.note ?? "Skipped"));
  }
  const text = lines.join("\n");
  return { subject, text, html: "<pre>" + escapeHtml(text) + "</pre>" };
}

// Call only after commit. No external work under a database lock. Automatic
// attempts can only claim pending. Recovery must match the inspected attempt.
export async function dispatch(sql: postgres.Sql, cfg: Settings, alert: Alert,
  capture?: Capture, recovery?: Recovery) {
  assertEnabled(cfg);
  if (cfg.mode === "production" && recovery &&
      (!recovery.attempt || !["failed", "unknown"].includes(recovery.previous))) return;
  capture ??= delivery(cfg);
  const { leadId, kind } = alert;
  const first = kind === "creation";
  const status = sql(first ? "notification_status" : "chat_completion_status");
  const attempted = sql(first ? "last_notification_attempt_at" : "chat_completion_attempted_at");
  const target = sql`lead_id=${leadId} AND enquiry_kind='chat' AND chat_namespace=${cfg.namespace}
    AND chat_notice_id=${cfg.notice.id} AND ${first ? sql`true` : sql`chat_step='complete'`}`;
  const allowed = sql`chat_token_hash IS NOT NULL AND
    (SELECT count(DISTINCT outreach_channel) FROM lead_consent_events WHERE lead_id=${leadId}
      AND event_action='granted' AND purpose_code='enquiry_processing' AND source_channel='chat'
      AND notice_version_id=${cfg.notice.id} AND outreach_channel IN ('phone','whatsapp'))=2
    AND NOT EXISTS (SELECT 1 FROM lead_consent_events
    WHERE lead_id=${leadId} AND event_action='withdrawn')`;
  if (!capture) {
    // Non-production request path. No mail provider or visitor delivery.
    await sql`UPDATE leads SET ${status}='skipped' WHERE ${target} AND ${status}='pending'`;
    return;
  }
  if (recovery && (!recovery.authorized || !recovery.confirmedNotDelivered ||
      !["pending", "sending", "unknown", "failed"].includes(recovery.previous))) return;
  const [claim] = await sql`UPDATE leads SET ${status}='sending', ${attempted}=clock_timestamp()
    ${first ? sql`, notification_attempts=notification_attempts+1, last_notification_error=NULL` : sql``}
    WHERE ${target} AND ${allowed} AND ${status}=${recovery?.previous ?? "pending"}
      AND ${attempted}::text IS NOT DISTINCT FROM ${recovery?.attempt ?? null}
    RETURNING ${attempted}::text AS stamp`;
  if (!claim) return;
  const current = sql`${target} AND ${status}='sending' AND ${attempted}::text=${claim.stamp}`;
  const [row] = await sql`SELECT lead_id, name, phone, message, created_at AT TIME ZONE 'UTC' AS created_at, business_type,
    chat_reply_method, email, note, chat_completed_at FROM leads WHERE ${current} AND ${allowed}`;
  let outcome: Outcome = "skipped";
  if (row) {
    const message = formatOwner(row, kind);
    assertEnabled(cfg);
    try {
      const response = await capture.owner(message);
      outcome = response === "accepted" ? "sent" : response === "rejected" ? "failed" : "unknown";
    } catch {
      outcome = "unknown";
    }
  }
  // A failed DB acknowledgement leaves sending for reconciliation, never a resend.
  const saved = await sql`UPDATE leads SET ${status}=${outcome}
    ${first ? sql`, notified_at=CASE WHEN ${outcome}='sent' THEN clock_timestamp() ELSE NULL END,
      last_notification_error=${outcome === "failed" || outcome === "unknown" ? outcome : null}` : sql``}
    WHERE ${current} RETURNING lead_id`;
  if (!saved.length) return "unknown";
  if (first || recovery || !row || row.chat_reply_method !== "email") return outcome;
  const [visitor] = await sql`SELECT email FROM leads WHERE ${target} AND ${allowed}
    AND chat_reply_method='email' AND email IS NOT NULL
    AND EXISTS (SELECT 1 FROM lead_consent_events WHERE lead_id=${leadId}
      AND notice_version_id=${cfg.notice.id} AND source_channel='chat'
      AND purpose_code='enquiry_processing' AND outreach_channel='email' AND event_action='granted')`;
  if (!visitor) return outcome;
  assertEnabled(cfg);
  try {
    await capture.visitor(visitor.email, VISITOR_ACK_EMAIL);
  } catch {
    // Courtesy only. Never replay, log the exception or affect acceptance.
  }
  return outcome;
}
