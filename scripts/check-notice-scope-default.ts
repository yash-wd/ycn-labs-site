/**
 * Read-Only Schema & Notice Scope Check (YCN-FULL-V1-M13-CODE-01, Amendment 1 S3)
 *
 * Runs strictly inside a READ ONLY PostgreSQL transaction:
 * 1. Verifies privacy_notice_versions.environment_scope column default is 'nonproduction'.
 * 2. Verifies the environment_scope CHECK constraint exists on privacy_notice_versions.
 * 3. Prints row counts grouped by environment_scope.
 * Exits non-zero unless both invariants hold. Performs zero writes.
 */
import { pathToFileURL } from "node:url";
import postgres from "postgres";

export interface NoticeScopeCheckResult {
  host: string;
  rawDefault: string | null;
  normalizedDefault: string | null;
  hasScopeCheckConstraint: boolean;
  constraintDefinitions: string[];
  countsByScope: Record<string, number>;
  passed: boolean;
}

function parseExplicitDatabaseUrl(rawUrl: string | undefined): {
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
      throw new Error(`DATABASE_URL cannot contain query parameter "${key}".`);
    }
  }

  return { url: trimmed, host };
}

function normalizeDefaultLiteral(rawDefault: string | null): string | null {
  if (!rawDefault) {
    return null;
  }
  const trimmed = rawDefault.trim();
  const match = /^'([^']+)'(?:::[a-zA-Z_ ]+)?$/.exec(trimmed);
  return match ? match[1] : trimmed;
}

export async function checkNoticeScopeDefault(
  rawDatabaseUrl: string | undefined = process.env.DATABASE_URL,
  writeLine: (line: string) => void = (line) =>
    process.stdout.write(`${line}\n`)
): Promise<NoticeScopeCheckResult> {
  const { url, host } = parseExplicitDatabaseUrl(rawDatabaseUrl);
  writeLine(`Target database host: ${host}`);

  const sql = postgres(url, { max: 1, prepare: false });
  try {
    const report = await sql.begin("read only", async (tx) => {
      const colRows = await tx<{ column_default: string | null }[]>`
        SELECT column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'privacy_notice_versions'
          AND column_name = 'environment_scope'
      `;

      if (colRows.length === 0) {
        throw new Error(
          "Column privacy_notice_versions.environment_scope does not exist."
        );
      }

      const rawDefault = colRows[0].column_default;
      const normalizedDefault = normalizeDefaultLiteral(rawDefault);

      const constraintRows = await tx<{ conname: string; def: string }[]>`
        SELECT conname, pg_get_constraintdef(oid) AS def
        FROM pg_constraint
        WHERE conrelid = 'public.privacy_notice_versions'::regclass
          AND contype = 'c'
        ORDER BY conname
      `;

      const scopeConstraints = constraintRows.filter((row) =>
        row.def.toLowerCase().includes("environment_scope")
      );
      const hasScopeCheckConstraint = scopeConstraints.some(
        (row) =>
          row.def.includes("'nonproduction'") &&
          row.def.includes("'production'")
      );

      const countRows = await tx<{ environment_scope: string; count: number }[]>`
        SELECT environment_scope, COUNT(*)::int AS count
        FROM privacy_notice_versions
        GROUP BY environment_scope
        ORDER BY environment_scope
      `;

      const countsByScope: Record<string, number> = {};
      for (const row of countRows) {
        countsByScope[row.environment_scope] = row.count;
      }

      const passed =
        normalizedDefault === "nonproduction" && hasScopeCheckConstraint;

      return {
        host,
        rawDefault,
        normalizedDefault,
        hasScopeCheckConstraint,
        constraintDefinitions: scopeConstraints.map(
          (row) => `${row.conname}: ${row.def}`
        ),
        countsByScope,
        passed,
      };
    });

    writeLine(
      `environment_scope default: ${String(report.rawDefault)} (normalized=${String(report.normalizedDefault)})`
    );
    writeLine(
      `environment_scope CHECK constraint present: ${report.hasScopeCheckConstraint ? "YES" : "NO"}`
    );
    writeLine(
      `privacy_notice_versions row counts per scope: ${JSON.stringify(report.countsByScope)}`
    );

    return report;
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
    const res = await checkNoticeScopeDefault(process.env.DATABASE_URL);
    if (!res.passed) {
      process.stderr.write(
        `FAIL: expected environment_scope default 'nonproduction' and valid CHECK constraint (got default=${String(res.normalizedDefault)}, check=${res.hasScopeCheckConstraint})\n`
      );
      process.exit(1);
    }
  })().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: ${message}\n`);
    process.exit(1);
  });
}
