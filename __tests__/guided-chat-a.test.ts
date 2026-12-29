import { describe, expect, it } from "vitest";
import { mkdtemp, chmod, readdir, rmdir, symlink, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { csvCell, writePrivateCsv } from "../scripts/export-chat";
import { lookupPhone } from "../scripts/chat-input.mjs";
import { parseDeleteEnquiryArgs } from "../scripts/delete-enquiry";
import { formatOperatorLeadNotification } from "../lib/contact/notification";

describe("GUIDED-CHAT-01-A operator boundaries", () => {
  it("keeps chat and missing email out of form notification and retry", () => {
    const lead = { leadId: "opaque", name: "Example", email: "test@example.invalid" };
    expect(() => formatOperatorLeadNotification({ ...lead, email: null })).toThrow();
    expect(() => formatOperatorLeadNotification({ ...lead, enquiryKind: "chat" },
      { isRetry: true })).toThrow();
  });

  it("normalizes only ten Indian digits or canonical stored phone for private lookup", () => {
    expect(lookupPhone("6876543210")).toBe("+916876543210");
    expect(lookupPhone("+919876543210")).toBe("+919876543210");
    for (const input of ["+19876543210", "5123456789", " 9876543210", "+91 9876543210",
      "987654321", "98765432100", "९८७६५४३२१०", "9876543210x"]) {
      expect(() => lookupPhone(input)).toThrow();
    }
  });

  it("requires explicit reference and one expected row for phone erasure", () => {
    const selector = ["--phone-stdin", "--lead-id=ref"];
    expect(parseDeleteEnquiryArgs(selector)).toMatchObject({ mode: "phone", confirmHost: null });
    expect(() => parseDeleteEnquiryArgs(["--phone-stdin"])).toThrow();
    expect(() => parseDeleteEnquiryArgs([...selector, "--retention"])).toThrow();
    expect(() => parseDeleteEnquiryArgs([...selector, "--confirm=localhost"])).toThrow();
    expect(() => parseDeleteEnquiryArgs([...selector, "--confirm=localhost", "--expect-count=2"])).toThrow();
    expect(() => parseDeleteEnquiryArgs(["--phone=9876543210"])).toThrow(/^Unknown argument$/);
  });

  it("protects every formula prefix including hidden and compatibility characters", () => {
    for (const value of ["=2+1", "+919876543210", "-1", "@x", "\tx", "\rfoo", "\nfoo",
      " \uFEFF\u200b=1", "\u00a0+1", "＝1", "＠x", "\u2060-1"]) {
      expect(csvCell(value)).toBe("\"'" + value + "\"");
    }
    expect(csvCell('₹15,000 "sample"\r\nline')).toBe('"₹15,000 ""sample""\r\nline"');
    expect(csvCell(null)).toBe('""');
    expect(() => csvCell("\u0000=1")).toThrow();
  });

  it("rejects shared directories and symlinks and removes incomplete files", async () => {
    const directory = await mkdtemp(join(tmpdir(), "private-chat-test-"));
    const alias = directory + "-link";
    async function* broken() {
      yield [];
      throw new Error("Synthetic interruption");
    }
    try {
      await chmod(directory, 0o755);
      await expect(writePrivateCsv(directory, broken())).rejects.toThrow(/Owner-only/);
      await chmod(directory, 0o700);
      await symlink(directory, alias);
      await expect(writePrivateCsv(alias, broken())).rejects.toThrow(/Unsafe/);
      await expect(writePrivateCsv(directory, broken())).rejects.toThrow(/Synthetic interruption/);
      expect(await readdir(directory)).toEqual([]);
    } finally {
      await unlink(alias).catch(() => {});
      await rmdir(directory);
    }
  });
});
