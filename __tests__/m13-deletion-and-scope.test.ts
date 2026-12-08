import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  parseDeleteEnquiryArgs,
  validateExplicitDatabaseUrl,
} from "@/scripts/delete-enquiry";

describe("M13 Deletion & Notice Scope Verification Unit Contracts", () => {
  it("M3: refuses missing DATABASE_URL, non-postgres scheme, and host/hostaddr query overrides", () => {
    expect(() => validateExplicitDatabaseUrl(undefined)).toThrow(/DATABASE_URL must be set/);
    expect(() => validateExplicitDatabaseUrl("")).toThrow(/DATABASE_URL must be set/);
    expect(() => validateExplicitDatabaseUrl("http://127.0.0.1:5432/db")).toThrow(
      /postgres:\/\//
    );
    expect(() =>
      validateExplicitDatabaseUrl("postgres://127.0.0.1:5432/db?host=evil.internal")
    ).toThrow(/query parameter/);
    expect(() =>
      validateExplicitDatabaseUrl("postgres://127.0.0.1:5432/db?HostAddr=127.0.0.1")
    ).toThrow(/query parameter/);

    expect(
      validateExplicitDatabaseUrl("postgres://user:pass@db.example.com:5432/ycn").host
    ).toBe("db.example.com");
  });

  it("M3: CLI arg parser requires explicit --confirm=<host>, --months=N (no default), and --expect-count=N for retention deletion", () => {
    // Bare --confirm refused
    expect(() => parseDeleteEnquiryArgs(["--lead-id=lead_1", "--confirm"])).toThrow(
      /--confirm=<host>/
    );

    // Dry run allowed without --confirm
    expect(parseDeleteEnquiryArgs(["--lead-id=lead_1"])).toEqual({
      mode: "single",
      leadId: "lead_1",
      confirmHost: null,
      expectCount: null,
    });

    // Retention refuses missing --months
    expect(() => parseDeleteEnquiryArgs(["--retention"])).toThrow(/--months/);
    expect(() => parseDeleteEnquiryArgs(["--retention", "--months=0"])).toThrow(/--months/);
    expect(() => parseDeleteEnquiryArgs(["--retention", "--months=abc"])).toThrow(/--months/);

    // Retention dry run requires --months=N and allows omitted --confirm/--expect-count
    expect(parseDeleteEnquiryArgs(["--retention", "--months=12"])).toEqual({
      mode: "retention",
      months: 12,
      confirmHost: null,
      expectCount: null,
    });

    // Retention delete refuses missing --expect-count
    expect(() =>
      parseDeleteEnquiryArgs([
        "--retention",
        "--months=12",
        "--confirm=127.0.0.1",
      ])
    ).toThrow(/--expect-count/);

    expect(
      parseDeleteEnquiryArgs([
        "--retention",
        "--months=12",
        "--confirm=127.0.0.1",
        "--expect-count=3",
      ])
    ).toEqual({
      mode: "retention",
      months: 12,
      confirmHost: "127.0.0.1",
      expectCount: 3,
    });
  });

  it("C / S3 / M3 invariants hold in source contracts without weakening ON DELETE RESTRICT", () => {
    const deleteSrc = fs.readFileSync(
      path.join(process.cwd(), "scripts", "delete-enquiry.ts"),
      "utf8"
    );
    const scopeSrc = fs.readFileSync(
      path.join(process.cwd(), "scripts", "check-notice-scope-default.ts"),
      "utf8"
    );
    const recoverySrc = fs.readFileSync(
      path.join(process.cwd(), "lib", "db", "recovery.ts"),
      "utf8"
    );
    const migration0003 = fs.readFileSync(
      path.join(process.cwd(), "lib", "db", "migrations", "0003_enquiry_privacy_evidence.sql"),
      "utf8"
    );

    // ON DELETE RESTRICT preserved
    expect(migration0003.match(/ON DELETE RESTRICT/g)?.length).toBeGreaterThanOrEqual(7);

    // Child-first deletes & SQL retention interval & row locks & non-zero unknown delete (L4) present
    expect(deleteSrc).toContain("FOR UPDATE");
    expect(deleteSrc).toContain(
      "COALESCE(last_meaningful_contact_at, created_at) < now() - make_interval(months =>"
    );
    expect(deleteSrc).toContain('throw new Error("lead not found")');
    expect(deleteSrc.indexOf("DELETE FROM lead_consent_events")).toBeLessThan(
      deleteSrc.indexOf("DELETE FROM leads")
    );
    expect(deleteSrc.indexOf("DELETE FROM lead_submission_receipts")).toBeLessThan(
      deleteSrc.indexOf("DELETE FROM leads")
    );
    expect(deleteSrc.indexOf("DELETE FROM lead_submission_claims")).toBeLessThan(
      deleteSrc.indexOf("DELETE FROM leads")
    );

    // R3: purgeLeadsOlderThan computes retention cutoff in SQL (now() - make_interval) taking months
    expect(recoverySrc).toContain("purgeLeadsOlderThan(\n  months: number");
    expect(recoverySrc).toContain("now() - make_interval(months =>");

    // READ ONLY transaction + CHECK constraint audit present
    expect(scopeSrc).toContain('sql.begin("read only"');
    expect(scopeSrc).toContain("pg_constraint");
    expect(scopeSrc).toContain("normalizedDefault === \"nonproduction\"");
  });
});
