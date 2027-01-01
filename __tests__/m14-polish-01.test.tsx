import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { LEGAL_STATUS_BADGE_CLASS } from "@/components/legal/LegalStatusBadge";

const ROOT = process.cwd();

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(clean.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("YCN-FULL-V1-M14-POLISH-01", () => {
  it("P1: /privacy and /terms share LegalStatusBadge with font-mono", () => {
    expect(LEGAL_STATUS_BADGE_CLASS).toContain("font-mono");
    expect(LEGAL_STATUS_BADGE_CLASS).not.toContain("type-mono");

    const privacySrc = fs.readFileSync(path.join(ROOT, "app/privacy/page.tsx"), "utf8");
    const termsSrc = fs.readFileSync(path.join(ROOT, "app/terms/page.tsx"), "utf8");
    expect(privacySrc).toContain("<LegalStatusBadge>");
    expect(termsSrc).toContain("<LegalStatusBadge>");
    expect(privacySrc).not.toContain("type-mono");
  });

  it("P2: Footer logos use object-contain with left-center objectPosition in the approved 144 × 113 box", () => {
    const footerSrc = fs.readFileSync(path.join(ROOT, "components/Footer.tsx"), "utf8");
    expect(footerSrc).toContain("w-36 h-[113px]");
    expect(footerSrc).toContain("object-contain block dark:hidden");
    expect(footerSrc).toContain("object-contain hidden dark:block");
    expect(footerSrc).toContain('style={{ objectPosition: "left center" }}');
  });

  it("P3: Light-mode Sending button keeps full opacity and >= 4.5:1 WCAG AA contrast", () => {
    const globalsSrc = fs.readFileSync(path.join(ROOT, "app/globals.css"), "utf8");
    const brand700 = globalsSrc.match(/--ycn-brand-700:\s*(#[0-9a-fA-F]{6})/)?.[1];
    const onPrimary = globalsSrc.match(/--brand-on-primary:\s*(#[0-9a-fA-F]{6})/)?.[1];
    expect(brand700).toBeTruthy();
    expect(onPrimary).toBeTruthy();
    const ratio = contrastRatio(onPrimary!, brand700!);
    expect(ratio).toBeGreaterThanOrEqual(4.5);

    const btnSrc = fs.readFileSync(path.join(ROOT, "components/contact/FormSubmitButton.tsx"), "utf8");
    expect(btnSrc).toContain("disabled:opacity-100 disabled:cursor-wait");
  });

  it("P4: Chip hover rules are gated by @media (hover: hover) and (pointer: fine)", () => {
    const globalsSrc = fs.readFileSync(path.join(ROOT, "app/globals.css"), "utf8");
    expect(globalsSrc).toMatch(/@media\s*\(hover:\s*hover\)\s*and\s*\(pointer:\s*fine\)\s*\{\s*\.ycn-chip-hover:hover/);

    const r2Css = fs.readFileSync(path.join(ROOT, "app/ycn-r2.css"), "utf8");
    expect(r2Css).toMatch(/@media\s*\(hover:\s*hover\)\s*and\s*\(pointer:\s*fine\)\s*\{\s*\.ycnr-switch button:hover/);

    const optionGroupSrc = fs.readFileSync(path.join(ROOT, "components/contact/FormOptionGroup.tsx"), "utf8");
    expect(optionGroupSrc).toContain("ycn-chip-hover");
  });
});
