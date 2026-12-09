import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, it, expect, afterEach } from "vitest";
import {
  assertNoEnvFilesInWorkingTree,
  findForbiddenEnvFiles,
  isForbiddenEnvFilename,
} from "@/scripts/preflight-no-env";

describe("M1: scripts/preflight-no-env working-tree .env* guard", () => {
  const tempDirs: string[] = [];

  function makeTempRoot(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ycn-preflight-test-"));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("allows .env.example and regular source files only", () => {
    const root = makeTempRoot();
    fs.writeFileSync(path.join(root, ".env.example"), "NEXT_PUBLIC_SITE_ENV=staging\n", "utf8");
    fs.mkdirSync(path.join(root, "app"), { recursive: true });
    fs.writeFileSync(path.join(root, "app", "page.tsx"), "export default null;\n", "utf8");
    // node_modules is excluded
    fs.mkdirSync(path.join(root, "node_modules", "pkg"), { recursive: true });
    fs.writeFileSync(path.join(root, "node_modules", "pkg", ".env.local"), "IGNORED=1\n", "utf8");

    expect(isForbiddenEnvFilename(".env.example")).toBe(false);
    expect(findForbiddenEnvFiles(root)).toEqual([]);
    expect(() => assertNoEnvFilesInWorkingTree(root)).not.toThrow();
  });

  it("refuses if .env, .env.local, .env.test, .env.production, or *.local exists without exposing contents", () => {
    const secretSentinel = "SECRET_VALUE_MUST_NEVER_BE_READ_OR_PRINTED";
    for (const filename of [
      ".env",
      ".env.local",
      ".env.test",
      ".env.production",
      ".env.development.local",
      "settings.local",
    ]) {
      const root = makeTempRoot();
      fs.writeFileSync(path.join(root, filename), `RESEND_API_KEY=${secretSentinel}\n`, "utf8");
      let thrownMsg = "";
      try {
        assertNoEnvFilesInWorkingTree(root);
      } catch (err) {
        thrownMsg = err instanceof Error ? err.message : String(err);
      }
      expect(thrownMsg).toContain("PREFLIGHT_ENV_FILE_DETECTED");
      expect(thrownMsg).toContain(filename);
      expect(thrownMsg).not.toContain(secretSentinel);
    }
  });

  it("detects nested .env* variants inside workspace subdirectories", () => {
    const root = makeTempRoot();
    fs.mkdirSync(path.join(root, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(root, "scripts", ".env.staging"), "KEY=1\n", "utf8");
    expect(findForbiddenEnvFiles(root)).toEqual([path.join("scripts", ".env.staging")]);
    expect(() => assertNoEnvFilesInWorkingTree(root)).toThrow(/PREFLIGHT_ENV_FILE_DETECTED/);
  });

  it("CLI passes on current clean working tree", () => {
    const out = execFileSync(process.execPath, ["scripts/preflight-no-env.ts"], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    expect(out).toContain("PREFLIGHT_NO_ENV_OK");
  });
});
