/**
 * Playwright & Test Preflight Guard (YCN-FULL-V1-M13-CODE-02, Amendment 1 M1).
 * Refuses to execute browser/real-DB tests if any `.env*` file (except `.env.example`)
 * or `*.local` file exists anywhere in the working tree.
 * Prints file paths only (never reads or outputs file contents).
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SKIP_DIRS = new Set([".git", "node_modules", ".next", "test-results"]);

export function isForbiddenEnvFilename(filename: string): boolean {
  if (filename === ".env.example") {
    return false;
  }
  return filename.startsWith(".env") || filename.endsWith(".local");
}

export function findForbiddenEnvFiles(rootDir: string = process.cwd()): string[] {
  const found: string[] = [];

  function walk(currentDir: string): void {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) {
          continue;
        }
        walk(path.join(currentDir, entry.name));
        continue;
      }

      if (isForbiddenEnvFilename(entry.name)) {
        found.push(path.relative(rootDir, path.join(currentDir, entry.name)));
      }
    }
  }

  walk(rootDir);
  return found.sort();
}

export function assertNoEnvFilesInWorkingTree(rootDir: string = process.cwd()): void {
  const forbidden = findForbiddenEnvFiles(rootDir);
  if (forbidden.length > 0) {
    throw new Error(
      `PREFLIGHT_ENV_FILE_DETECTED: Remove or retire forbidden env file(s) before running tests (paths only): ${forbidden.join(", ")}`
    );
  }
}

export default async function globalSetup(): Promise<void> {
  assertNoEnvFilesInWorkingTree(process.cwd());
}

const isCli =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  try {
    assertNoEnvFilesInWorkingTree(process.cwd());
    process.stdout.write("PREFLIGHT_NO_ENV_OK: 0 forbidden .env* / *.local files in working tree.\n");
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`${message}\n`);
    process.exit(1);
  }
}
