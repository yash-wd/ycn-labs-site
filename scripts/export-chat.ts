/**
 * Owner only. node scripts/export-chat.ts /absolute/private/directory --confirm=<db-host> --encrypted-offline
 * The flag attests the volume is encrypted, owner-controlled and never synced.
 * Import as text. Never upload. Erase all working copies at deletion or within 7 days.
 */
import { constants } from "node:fs";
import { open, realpath, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import postgres from "postgres";

const columns = [
  "reference", "accepted_utc", "completed_utc", "progress", "name", "phone", "email",
  "business", "need", "reply_method", "note", "creation_alert", "completion_alert",
] as const;

export function csvCell(value: string | Date | null): string {
  const text = value instanceof Date ? value.toISOString() : value ?? "";
  if (/[^\P{Cc}\t\r\n]/u.test(text)) throw new Error("Unsupported control character");
  // Inspect a normalized copy only. Keep user text and line breaks in the export.
  const probe = text.normalize("NFKC").replace(/^[\p{Z}\p{Cf}\p{M}]*/u, "");
  const prefix = /^[=+@\-\t\r\n]/u.test(probe) ? "'" : "";
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}

type ExportRow = Record<(typeof columns)[number], string | Date | null>;

export async function writePrivateCsv(directory: string, rows: AsyncIterable<ExportRow[]>) {
  const absolute = path.resolve(directory);
  if (process.platform !== "linux" || absolute !== directory || await realpath(directory) !== absolute
    || /\/(Desktop|YCN_LABS_MASTER|Dropbox|OneDrive|Google Drive|iCloud(?: Drive)?|Documents|Nextcloud|Syncthing|\.git)(\/|$)/i.test(absolute)
    || absolute === process.cwd() || absolute.startsWith(process.cwd() + "/")) {
    throw new Error("Unsafe output directory");
  }
  const dir = await open(absolute, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    const info = await dir.stat();
    const pinned = "/proc/self/fd/" + dir.fd;
    if (info.uid !== process.getuid?.() || (info.mode & 0o777) !== 0o700 ||
        await realpath(pinned) !== absolute) throw new Error("Owner-only directory required");
    const target = pinned + "/enquiries-" + randomUUID() + ".csv";
    const file = await open(target, constants.O_WRONLY | constants.O_CREAT |
      constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    let count = 0;
    try {
      await file.writeFile("\uFEFF" + columns.join(",") + "\r\n");
      for await (const batch of rows) {
        const lines = batch.map(row => columns.map(key => csvCell(row[key])).join(","));
        await file.writeFile(lines.join("\r\n") + "\r\n");
        count += batch.length;
      }
      await file.sync();
    } catch (error) {
      await unlink(target);
      throw error;
    } finally {
      await file.close();
    }
    return count;
  } finally {
    await dir.close();
  }
}

async function main() {
  const [directory, confirmation, custody, extra] = process.argv.slice(2);
  const raw = process.env.DATABASE_URL;
  if (!raw || !directory || extra !== undefined || custody !== "--encrypted-offline")
    throw new Error("Missing export authorization");
  const url = new URL(raw);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname ||
    confirmation !== "--confirm=" + url.hostname ||
    [...url.searchParams.keys()].some(key => /^(host|hostaddr)$/i.test(key.trim()))) {
    throw new Error("Invalid target");
  }
  const sql = postgres(raw, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const count = await sql.begin("read only", async tx => {
      await tx`SET LOCAL TIME ZONE 'UTC'`;
      const rows = tx<ExportRow[]>`
        SELECT lead_id AS reference, created_at AT TIME ZONE 'UTC' AS accepted_utc,
          chat_completed_at AS completed_utc, chat_step AS progress, name, phone, email,
          business_type AS business, message AS need, chat_reply_method AS reply_method,
          note, notification_status AS creation_alert, chat_completion_status AS completion_alert
        FROM leads WHERE enquiry_kind = 'chat' ORDER BY id
      `;
      return writePrivateCsv(directory, rows.cursor(100));
    });
    process.stdout.write("Exported chat count: " + count + "\n");
  } finally {
    await sql.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error("Export refused or incomplete. Verify private storage and remove any partial copy.");
    process.exitCode = 1;
  });
}
