import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import React from "react";
import { renderToString } from "react-dom/server";
import ContactPage from "@/app/contact/page";
import StartProjectPage from "@/app/start/page";
import { enquirySubmissionSchema } from "@/lib/validation/contact";
import { formatOperatorLeadNotification } from "@/lib/contact/notification";
import {
  FORM_NOTICE_V1_VERSION_ID,
  FORM_NOTICE_V2_VERSION_ID,
  FORM_NOTICE_V2_SHA256,
  FORM_NOTICE_V2_TEXT,
} from "@/lib/contact/notices";

const ROOT = process.cwd();
const read = (...segments: string[]) => fs.readFileSync(path.join(ROOT, ...segments), "utf8");

describe("YCN-FULL-V1-M14-FORMS-01 + Amendment 1", () => {
  it("F2a: zero localStorage, sessionStorage, or document.cookie usage in form components", () => {
    const files = [
      read("components", "ContactForm.tsx"),
      read("components", "contact", "ProjectBriefForm.tsx"),
      read("components", "contact", "FormOptionGroup.tsx"),
      read("components", "contact", "FormSubmitButton.tsx"),
    ];
    for (const src of files) {
      expect(src).not.toMatch(/localStorage|sessionStorage|document\.cookie/);
    }
  });

  it("F2b: /contact and /start carry zero GSAP or MotionPrimitives", () => {
    for (const src of [read("app", "contact", "page.tsx"), read("app", "start", "page.tsx")]) {
      expect(src).not.toMatch(/gsap|MotionPageScope|MotionHeroWords|ScrollTrigger/);
    }
  });

  it("F4a: noticeVersion (privacyNoticeVersion) is strictly required for both contact and brief", () => {
    const validContact = {
      kind: "contact",
      topic: "website_project",
      message: "Need a new website for my shop.",
      name: "Asha Rao",
      email: "asha@example.invalid",
      privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
    };
    const validBrief = {
      kind: "brief",
      businessType: "shop_retail",
      service: "new_website",
      goals: ["more_enquiries"],
      features: ["contact_form"],
      pages: "two_to_five",
      contentReadiness: "partly_ready",
      budgetRange: "15k_30k",
      timeline: "one_two_months",
      name: "Asha Rao",
      email: "asha@example.invalid",
      privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
      idempotencyKey: "22222222-2222-4222-8222-222222222222",
    };

    expect(enquirySubmissionSchema.safeParse(validContact).success).toBe(true);
    expect(enquirySubmissionSchema.safeParse(validBrief).success).toBe(true);

    const { privacyNoticeVersion: _c, ...contactNoNotice } = validContact;
    const { privacyNoticeVersion: _b, ...briefNoNotice } = validBrief;
    expect(enquirySubmissionSchema.safeParse(contactNoNotice).success).toBe(false);
    expect(enquirySubmissionSchema.safeParse(briefNoNotice).success).toBe(false);
    expect(
      enquirySubmissionSchema.safeParse({ ...validContact, privacyNoticeVersion: "" }).success
    ).toBe(false);
    expect(
      enquirySubmissionSchema.safeParse({ ...validBrief, privacyNoticeVersion: "" }).success
    ).toBe(false);
  });

  it("R-a: enforces strict Policy §2 field parity and rejects company / preferredContactMethod / extra fields", () => {
    const baseContact = {
      kind: "contact",
      topic: "general_question",
      message: "Checking availability for next month.",
      name: "Asha Rao",
      email: "asha@example.invalid",
      privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
      idempotencyKey: "33333333-3333-4333-8333-333333333333",
    };
    const baseBrief = {
      kind: "brief",
      businessType: "clinic_healthcare",
      service: "website_and_software",
      goals: [],
      features: [],
      pages: "six_to_ten",
      contentReadiness: "all_ready",
      budgetRange: "30k_60k",
      timeline: "within_month",
      name: "Asha Rao",
      email: "asha@example.invalid",
      privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
      idempotencyKey: "44444444-4444-4444-8444-444444444444",
    };

    for (const extra of [
      { company: "Acme" },
      { phone: "9876543210" },
      { preferredContactMethod: "WhatsApp" },
      { howYouHeard: "Google" },
      { websiteUrl: "https://example.com" },
    ]) {
      expect(enquirySubmissionSchema.safeParse({ ...baseContact, ...extra }).success).toBe(false);
      expect(enquirySubmissionSchema.safeParse({ ...baseBrief, ...extra }).success).toBe(false);
    }

    const acceptanceSrc = read("lib", "contact", "acceptance.ts");
    expect(acceptanceSrc).not.toContain("preferredContactMethod");
    expect(acceptanceSrc).not.toContain("company:");
  });

  it("R-b: zero references to retired hashes cc2ebac7 or 3d02d08e in active code or tests", () => {
    const scanDirs = ["app", "components", "lib", "db", "__tests__", "e2e"];
    const hits: string[] = [];
    const walk = (dir: string) => {
      const full = path.join(ROOT, dir);
      if (!fs.existsSync(full)) return;
      for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
        const rel = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(rel);
        } else if (/\.(ts|tsx|sql|mjs|js)$/.test(entry.name)) {
          // Exclude this self-test file's regex literal
          if (rel === path.join("__tests__", "m14-forms-01.test.tsx")) continue;
          const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
          if (/cc2ebac7|3d02d08e/i.test(content)) {
            hits.push(rel);
          }
        }
      }
    };
    for (const d of scanDirs) walk(d);
    expect(hits).toEqual([]);
  });

  it("C5: owner notification formats contact, brief, and legacy records cleanly without visitor name in subject", () => {
    const contactMail = formatOperatorLeadNotification({
      leadId: "lead_c1",
      enquiryKind: "contact",
      topic: "website_project",
      message: "Need a clean 5-page site.",
      name: "Asha SecretName",
      email: "asha@example.invalid",
    });
    expect(contactMail.subject).toBe("New enquiry — Contact — lead_c1");
    expect(contactMail.subject).not.toContain("Asha");
    expect(contactMail.text).toContain("Topic: Website project");
    expect(contactMail.text).toContain("Need a clean 5-page site.");

    const briefMail = formatOperatorLeadNotification({
      leadId: "lead_b1",
      enquiryKind: "brief",
      businessType: "restaurant_cafe",
      service: "new_website",
      goals: ["take_bookings"],
      features: ["whatsapp_button"],
      pages: "two_to_five",
      contentReadiness: "partly_ready",
      budgetRange: "15k_30k",
      timeline: "within_month",
      note: "Menu photos ready.",
      name: "Ravi SecretName",
      email: "ravi@example.invalid",
    });
    expect(briefMail.subject).toBe("New enquiry — Project brief — lead_b1");
    expect(briefMail.subject).not.toContain("Ravi");
    expect(briefMail.text).toContain("Business type: Restaurant or café");
    expect(briefMail.text).toContain("Service: New website");
    expect(briefMail.text).toContain("Budget range: ₹15,000–₹30,000");
    expect(briefMail.text).toContain("Menu photos ready.");
  });

  it("C7: FORM_NOTICE_V2_TEXT matches SHA-256 7673bc69881b2abe39287838bf74ea4631d19825a45d33d4dbf17908b78afb5e", () => {
    const digest = crypto.createHash("sha256").update(FORM_NOTICE_V2_TEXT, "utf8").digest("hex");
    expect(FORM_NOTICE_V2_SHA256).toBe(
      "7673bc69881b2abe39287838bf74ea4631d19825a45d33d4dbf17908b78afb5e"
    );
    expect(digest).toBe(FORM_NOTICE_V2_SHA256);
    expect(FORM_NOTICE_V2_VERSION_ID).toBe("ycn-enquiry-notice-v2");
  });

  it("SSR /start renders Step 1 of 5, pre-load Loading… button, and Contact link", async () => {
    const prev = process.env.NEXT_PUBLIC_SITE_ENV;
    process.env.NEXT_PUBLIC_SITE_ENV = "test";
    try {
      const html = renderToString(await StartProjectPage());
      expect(html).toContain("Start a project");
      expect(html).toContain("Step 1 of 5: Your business");
      expect(html).toContain("Loading…");
      expect(html).toContain('aria-disabled="true"');
      expect(html).toContain('method="post"');
      expect(html).toContain('href="/contact"');

      const contactHtml = renderToString(await ContactPage());
      expect(contactHtml).toContain("Planning a project?");
      expect(contactHtml).toContain('href="/start"');
    } finally {
      if (prev !== undefined) process.env.NEXT_PUBLIC_SITE_ENV = prev;
      else delete process.env.NEXT_PUBLIC_SITE_ENV;
    }
  });
});
