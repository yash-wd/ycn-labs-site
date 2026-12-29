/**
 * Complete Data-Subject Deletion & Retention Purge Utility (YCN-FULL-V1-M13-CODE-01)
 *
 * Deletes one lead and all ON DELETE RESTRICT children (lead_consent_events,
 * lead_submission_receipts, lead_submission_claims) in ONE atomic transaction
 * (children first), locking target rows with SELECT ... FOR UPDATE.
 *
 * Dry run by default (prints row counts per table, zero PII).
 * Deletions require `--confirm=<db-host>` matching DATABASE_URL host,
 * plus `--months=N` and `--expect-count=N` in `--retention` mode.
 */
import { pathToFileURL } from "node:url";
import postgres from "postgres";
import { lookupPhone, readPrivateLine } from "./chat-input.mjs";

export interface DeleteEnquiryOptions {
  mode: "single" | "retention" | "phone";
  leadId?: string;
  months?: number;
  confirmHost?: string | null;
  expectCount?: number | null;
}

export interface TableCounts {
  leads: number;
  lead_consent_events: number;
  lead_submission_receipts: number;
  lead_submission_claims: number;
}

export interface DeleteEnquiryResult {
  host: string;
  mode: "single" | "retention" | "phone";
  dryRun: boolean;
  months?: number;
  counts: TableCounts;
}

export function validateExplicitDatabaseUrl(rawUrl: string | undefined): {
  url: string;
  host: string;
} {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    throw new Error("DATABASE_URL must be set explicitly.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("DATABASE_URL is not a valid URL.");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use postgres:// or postgresql:// scheme.");
  }

  const host = parsed.hostname.trim().replace(/^\[|\]$/g, "");
  if (!host) {
    throw new Error("DATABASE_URL is missing a hostname.");
  }

  for (const key of parsed.searchParams.keys()) {
    const lower = key.trim().toLowerCase();
    if (lower === "host" || lower === "hostaddr") {
      throw new Error(
        `DATABASE_URL cannot contain query parameter "${key}".`
      );
    }
  }

  return { url: trimmed, host };
}

export function parseDeleteEnquiryArgs(argv: string[]): DeleteEnquiryOptions {
  let leadId: string | undefined;
  let retention = false;
  let phone = false;
  let months: number | undefined;
  let confirmHost: string | null = null;
  let expectCount: number | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--phone-stdin") {
      phone = true;
    } else if (arg === "--retention") {
      retention = true;
    } else if (arg.startsWith("--lead-id=")) {
      leadId = arg.slice("--lead-id=".length).trim();
    } else if (arg === "--lead-id") {
      const next = argv[++i];
      if (!next || next.startsWith("--")) {
        throw new Error("--lead-id requires a value.");
      }
      leadId = next.trim();
    } else if (arg.startsWith("--months=")) {
      const rawMonths = arg.slice("--months=".length).trim();
      if (!/^\d+$/.test(rawMonths)) {
        throw new Error("--months requires a positive integer (no default).");
      }
      const parsedMonths = Number.parseInt(rawMonths, 10);
      if (parsedMonths < 1) {
        throw new Error("--months must be >= 1.");
      }
      months = parsedMonths;
    } else if (arg === "--months") {
      throw new Error("Use --months=<N> with an explicit positive integer.");
    } else if (arg === "--confirm") {
      throw new Error("Use --confirm=<host> matching the DATABASE_URL host.");
    } else if (arg.startsWith("--confirm=")) {
      confirmHost = arg.slice("--confirm=".length).trim().replace(/^\[|\]$/g, "");
      if (!confirmHost) {
        throw new Error("--confirm=<host> requires a non-empty host name.");
      }
    } else if (arg.startsWith("--expect-count=")) {
      const rawCount = arg.slice("--expect-count=".length).trim();
      if (!/^\d+$/.test(rawCount)) {
        throw new Error("--expect-count=<N> requires a non-negative integer.");
      }
      expectCount = Number.parseInt(rawCount, 10);
    } else if (arg === "--expect-count") {
      throw new Error("Use --expect-count=<N> with an explicit integer.");
    } else {
      throw new Error("Unknown argument");
    }
  }

  if (phone) {
    if (retention || months !== undefined || !leadId ||
        (confirmHost !== null && expectCount !== 1) ||
        (expectCount !== null && expectCount !== 1)) {
      throw new Error("Use --phone-stdin --lead-id=<ref> with --confirm=<host> --expect-count=1 for deletion.");
    }
    return { mode: "phone", leadId, confirmHost, expectCount };
  }

  if (retention && leadId !== undefined) {
    throw new Error("Choose either --lead-id=<id> OR --retention, not both.");
  }

  if (!retention) {
    if (!leadId) {
      throw new Error(
        "Usage: --lead-id=<leadId> [--confirm=<host>] OR --retention --months=<N> [--confirm=<host> --expect-count=<N>]"
      );
    }
    if (months !== undefined) {
      throw new Error("--months is only valid with --retention.");
    }
    if (expectCount !== null) {
      throw new Error("--expect-count is only valid with --retention.");
    }
    return {
      mode: "single",
      leadId,
      confirmHost,
      expectCount: null,
    };
  }

  if (months === undefined) {
    throw new Error(
      "--retention requires an explicit --months=<N> argument (no default)."
    );
  }
  if (confirmHost !== null && expectCount === null) {
    throw new Error(
      "Deletion in --retention mode requires --expect-count=<N> matching the dry-run lead count."
    );
  }

  return {
    mode: "retention",
    months,
    confirmHost,
    expectCount,
  };
}

function unresolved(row: postgres.Row) {
  return [row.notification_status, row.chat_completion_status].some(
    (status) => status === "sending" || status === "unknown"
  );
}

function warnUnresolved() {
  console.warn("Dry run warning. Resolve outstanding chat dispatch before deletion.");
}

function assertReconciled(row: postgres.Row) {
  if (unresolved(row)) throw new Error("Resolve outstanding dispatch before deletion.");
}

export async function runDeleteEnquiry(
  options: DeleteEnquiryOptions,
  rawDatabaseUrl: string | undefined = process.env.DATABASE_URL,
  writeLine: (line: string) => void = (line) =>
    process.stdout.write(`${line}\n`)
): Promise<DeleteEnquiryResult> {
  const { url, host } = validateExplicitDatabaseUrl(rawDatabaseUrl);
  writeLine(`Target database host: ${host}`);

  const dryRun = options.confirmHost === null || options.confirmHost === undefined;
  if (!dryRun && options.confirmHost !== host) {
    throw new Error(
      `Refusing delete: --confirm host (${options.confirmHost}) does not match DATABASE_URL host (${host}).`
    );
  }

  // A shared phone is not a deletion key. Require both the verified phone
  // and a single selected reference, and recheck after taking the row lock.
  const phone = options.mode === "phone" ? lookupPhone(await readPrivateLine()) : null;
  if (phone && (!options.leadId || (!dryRun && options.expectCount !== 1))) {
    throw new Error("Phone deletion requires one selected reference");
  }
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const counts = await sql.begin(async (tx) => {
      if (options.mode === "single" || options.mode === "phone") {
        const targetLeadId = options.leadId!;
        const [target] = await tx`
          SELECT enquiry_kind, notification_status, chat_completion_status
          FROM leads WHERE lead_id = ${targetLeadId}
          ${phone ? tx`AND enquiry_kind = 'chat' AND phone = ${phone}` : tx``}
          FOR UPDATE
        `;
        if (phone && !target) throw new Error("lead not found");
        if (!dryRun && target?.enquiry_kind === "chat") {
          if (!phone) throw new Error("Verified phone input required for chat.");
          assertReconciled(target);
        }

        if (dryRun) {
          if (target?.enquiry_kind === "chat" && unresolved(target)) warnUnresolved();
          const [leadCountRow] = await tx<{ c: number }[]>`
            SELECT COUNT(*)::int AS c FROM leads WHERE lead_id = ${targetLeadId}
          `;
          const [consentCountRow] = await tx<{ c: number }[]>`
            SELECT COUNT(*)::int AS c FROM lead_consent_events WHERE lead_id = ${targetLeadId}
          `;
          const [receiptCountRow] = await tx<{ c: number }[]>`
            SELECT COUNT(*)::int AS c FROM lead_submission_receipts WHERE lead_id = ${targetLeadId}
          `;
          const [claimCountRow] = await tx<{ c: number }[]>`
            SELECT COUNT(*)::int AS c FROM lead_submission_claims WHERE lead_id = ${targetLeadId}
          `;
          return {
            leads: leadCountRow?.c ?? 0,
            lead_consent_events: consentCountRow?.c ?? 0,
            lead_submission_receipts: receiptCountRow?.c ?? 0,
            lead_submission_claims: claimCountRow?.c ?? 0,
          };
        }

        if (!target) {
          throw new Error("lead not found");
        }

        const deletedConsent = await tx`
          DELETE FROM lead_consent_events WHERE lead_id = ${targetLeadId} RETURNING event_id
        `;
        const deletedReceipts = await tx`
          DELETE FROM lead_submission_receipts WHERE lead_id = ${targetLeadId} RETURNING id
        `;
        const deletedClaims = await tx`
          DELETE FROM lead_submission_claims WHERE lead_id = ${targetLeadId} RETURNING id
        `;
        const deletedLeads = await tx`
          DELETE FROM leads WHERE lead_id = ${targetLeadId} RETURNING lead_id
        `;

        if (deletedLeads.length !== 1) throw new Error("Unexpected deletion count");
        return {
          leads: deletedLeads.length,
          lead_consent_events: deletedConsent.length,
          lead_submission_receipts: deletedReceipts.length,
          lead_submission_claims: deletedClaims.length,
        };
      }

      const months = options.months!;
      if (dryRun) {
        const [leadCountRow] = await tx<{ c: number; blocked: boolean }[]>`
          SELECT COUNT(*)::int AS c, bool_or(enquiry_kind='chat' AND
            (notification_status IN ('sending','unknown') OR chat_completion_status IN ('sending','unknown'))) AS blocked
          FROM leads
          WHERE COALESCE(last_meaningful_contact_at, created_at) < now() - make_interval(months => ${months})
        `;
        if (leadCountRow?.blocked) warnUnresolved();
        const [consentCountRow] = await tx<{ c: number }[]>`
          SELECT COUNT(*)::int AS c
          FROM lead_consent_events e
          INNER JOIN leads l ON l.lead_id = e.lead_id
          WHERE COALESCE(l.last_meaningful_contact_at, l.created_at) < now() - make_interval(months => ${months})
        `;
        const [receiptCountRow] = await tx<{ c: number }[]>`
          SELECT COUNT(*)::int AS c
          FROM lead_submission_receipts r
          INNER JOIN leads l ON l.lead_id = r.lead_id
          WHERE COALESCE(l.last_meaningful_contact_at, l.created_at) < now() - make_interval(months => ${months})
        `;
        const [claimCountRow] = await tx<{ c: number }[]>`
          SELECT COUNT(*)::int AS c
          FROM lead_submission_claims c
          INNER JOIN leads l ON l.lead_id = c.lead_id
          WHERE COALESCE(l.last_meaningful_contact_at, l.created_at) < now() - make_interval(months => ${months})
        `;
        return {
          leads: leadCountRow?.c ?? 0,
          lead_consent_events: consentCountRow?.c ?? 0,
          lead_submission_receipts: receiptCountRow?.c ?? 0,
          lead_submission_claims: claimCountRow?.c ?? 0,
        };
      }

      if (options.expectCount === null || options.expectCount === undefined) {
        throw new Error(
          "--expect-count=<N> is required when deleting in --retention mode."
        );
      }

      const locked = await tx`
        SELECT lead_id, enquiry_kind, notification_status, chat_completion_status
        FROM leads
        WHERE COALESCE(last_meaningful_contact_at, created_at) < now() - make_interval(months => ${months})
        ORDER BY id
        FOR UPDATE
      `;

      if (locked.length !== options.expectCount) {
        throw new Error(
          `Refusing retention delete: locked ${locked.length} lead(s), expected ${options.expectCount}.`
        );
      }

      if (locked.length === 0) {
        return {
          leads: 0,
          lead_consent_events: 0,
          lead_submission_receipts: 0,
          lead_submission_claims: 0,
        };
      }

      for (const row of locked) {
        if (row.enquiry_kind === "chat") assertReconciled(row);
      }
      const targetIds = locked.map((row) => row.lead_id as string);
      const deletedConsent = await tx`
        DELETE FROM lead_consent_events WHERE lead_id = ANY(${targetIds}) RETURNING event_id
      `;
      const deletedReceipts = await tx`
        DELETE FROM lead_submission_receipts WHERE lead_id = ANY(${targetIds}) RETURNING id
      `;
      const deletedClaims = await tx`
        DELETE FROM lead_submission_claims WHERE lead_id = ANY(${targetIds}) RETURNING id
      `;
      const deletedLeads = await tx`
        DELETE FROM leads WHERE lead_id = ANY(${targetIds}) RETURNING lead_id
      `;

      if (deletedLeads.length !== locked.length) throw new Error("Unexpected deletion count");
      return {
        leads: deletedLeads.length,
        lead_consent_events: deletedConsent.length,
        lead_submission_receipts: deletedReceipts.length,
        lead_submission_claims: deletedClaims.length,
      };
    });

    const prefix = dryRun ? "DRY RUN (zero rows deleted)" : "DELETED IN TRANSACTION";
    writeLine(
      `${prefix}: leads=${counts.leads}, lead_consent_events=${counts.lead_consent_events}, lead_submission_receipts=${counts.lead_submission_receipts}, lead_submission_claims=${counts.lead_submission_claims}`
    );
    writeLine(
      "External copies outside DB (handle manually per docs/RUNBOOK_ENQUIRY_DELETION.md): all local CSV and spreadsheet copies, Zoho operator inbox (hello@ycnlabs.com) and Resend message logs within provider retention."
    );

    return {
      host,
      mode: options.mode,
      ...(options.months !== undefined ? { months: options.months } : {}),
      dryRun,
      counts,
    };
  } finally {
    await sql.end();
  }
}

const isCli =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  (async () => {
    const opts = parseDeleteEnquiryArgs(process.argv.slice(2));
    await runDeleteEnquiry(opts, process.env.DATABASE_URL);
  })().catch((err: unknown) => {
    const message = err instanceof Error && err.message === "lead not found"
      ? err.message : "Deletion refused. Check arguments, host, counts and outstanding deliveries.";
    process.stderr.write(`Error: ${message}\n`);
    process.exit(1);
  });
}
