/**
 * Operator Recovery Tool for Contact Form Leads
 * Usage:
 *   pnpm tsx scripts/recover-leads.ts --list
 *   pnpm tsx scripts/recover-leads.ts --retry <leadId>
 *   node scripts/recover-leads.ts --list-chats | --phone-stdin | --email-stdin | --reference-stdin
 */

import postgres from "postgres";
import { lookupPhone, readPrivateLine } from "./chat-input.mjs";

async function listChats(command: string) {
  if (!process.env.DATABASE_URL) throw new Error("Missing database target");
  const target = new URL(process.env.DATABASE_URL);
  if (!["postgres:", "postgresql:"].includes(target.protocol) || !target.hostname ||
      [...target.searchParams.keys()].some(key => /^(host|hostaddr)$/i.test(key.trim()))) {
    throw new Error("Invalid database target");
  }
  const phone = command === "--phone-stdin" ? lookupPhone(await readPrivateLine()) : null;
  const email = command === "--email-stdin" ? (await readPrivateLine()).trim().toLowerCase() : null;
  const ref = command === "--reference-stdin" ? await readPrivateLine() : null;
  const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await sql.begin("read only", async (tx) => {
      // Include partial chats even after creation mail succeeds. No automatic takeover.
      const filter = phone ? tx`phone = ${phone}`
        : email ? tx`lower(email) = ${email}`
        : ref ? tx`lead_id = ${ref}`
        : tx`(chat_step <> 'complete' OR chat_token_hash IS NULL
          OR notification_status IN ('pending','sending','unknown','failed')
          OR chat_completion_status IN ('pending','sending','unknown','failed'))`;
      let total = 0;
      const query = tx`
        SELECT lead_id, chat_step, created_at, chat_completed_at,
          notification_status, last_notification_attempt_at::text,
          chat_completion_status, chat_completion_attempted_at::text,
          chat_token_hash IS NULL AS outreach_on_hold,
          coalesce(chat_token_expires_at > now(), false) AS editing,
          EXISTS (SELECT 1 FROM lead_consent_events e
                  WHERE e.lead_id = leads.lead_id AND e.event_action = 'withdrawn') AS withdrawn
        FROM leads WHERE enquiry_kind = 'chat' AND ${filter} ORDER BY id
      `;
      for await (const batch of query.cursor(100)) {
        for (const row of batch) process.stdout.write(JSON.stringify(row) + "\n");
        total += batch.length;
      }
      process.stdout.write(JSON.stringify({ total }) + "\n");
    });
  } finally {
    await sql.end();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || command === "--help" || command === "-h") {
    console.log(`
YCN Labs — Contact Lead Recovery & Operator Tool

Commands:
  --list                     List all pending or failed notification leads
  --retry <leadId>           Retry operator notification for a specific lead
  --list-chats               Review incomplete chats and outstanding alerts
  --phone-stdin | --email-stdin | --reference-stdin   Lookup via protected input
  Use scripts/delete-enquiry.ts for deletion.
    `);
    process.exit(0);
  }

  if (["--list-chats", "--phone-stdin", "--email-stdin", "--reference-stdin"].includes(command)
      && args.length === 1) return listChats(command);

  if (command === "--list" && args.length === 1) {
    const { getPendingOrFailedLeads } = await import("../lib/db/recovery");
    console.log("🔍 Checking for pending or failed notifications...");
    const leadsList = await getPendingOrFailedLeads();
    if (leadsList.length === 0) {
      console.log("✅ No pending or failed notifications found. Check chats separately with --list-chats.");
    } else {
      console.log(`⚠️ Found ${leadsList.length} undelivered lead(s):\n`);
      for (const lead of leadsList) {
        console.log({
          leadId: lead.leadId,
          status: lead.status,
          notificationStatus: lead.notificationStatus,
          attempts: lead.notificationAttempts,
          hasWhatHappensToday: Boolean(lead.whatHappensToday),
          hasWhatToChange: Boolean(lead.whatToChange),
          hasLegacyFallbackMessage: Boolean(lead.message),
          lastError: lead.lastNotificationError,
          lastAttemptAt: lead.lastNotificationAttemptAt,
          createdAt: lead.createdAt,
        });
      }
    }
    process.exit(0);
  }

  if (command === "--retry" && args.length === 2) {
    const { retryLeadNotification } = await import("../lib/db/recovery");
    const leadId = args[1];
    if (!leadId) {
      console.error("❌ Error: Missing <leadId> argument");
      process.exit(1);
    }
    const result = await retryLeadNotification(leadId);
    process.stdout.write(JSON.stringify({ success: result.success, alreadySent: result.alreadySent }) + "\n");
    process.exit(result.success ? 0 : 1);
  }

  throw new Error("Invalid recovery command");
}

main().catch(() => {
  console.error("Fatal error: RECOVERY_TOOL_FAILURE");
  process.exit(1);
});
