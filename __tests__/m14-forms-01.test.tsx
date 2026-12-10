import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import crypto from "crypto";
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

      // F1/B1: exact shared channel hrefs on both /contact and /start, zero unapproved +91 96765 65439
      for (const pageHtml of [html, contactHtml]) {
        expect(pageHtml).toContain('href="tel:+918341226694"');
        expect(pageHtml).toContain('href="https://wa.me/918500098868"');
        expect(pageHtml).toContain('href="mailto:hello@ycnlabs.com"');
        expect(pageHtml).not.toContain("96765");
      }
      // M1/B3: shared short notice on /contact and in ProjectBriefForm Step 5 via ShortFormPrivacyNotice
      expect(contactHtml).toContain(
        "We use these details to reply to your enquiry and, if you ask, to prepare a quote."
      );
      expect(contactHtml).toContain(
        "Please don&#x27;t include passwords, payment details or other sensitive information."
      );
      expect(read("components", "contact", "ProjectBriefForm.tsx")).toContain("<ShortFormPrivacyNotice");
      expect(read("components", "ContactForm.tsx")).toContain("<ShortFormPrivacyNotice");

      // C4 + N17: removed old /contact italic example and duplicate Step X of 5 kicker
      expect(contactHtml).not.toContain("For example: enquiries come on WhatsApp");
      expect(html).not.toContain(">Step 1 of 5</p>");
    } finally {
      if (prev !== undefined) process.env.NEXT_PUBLIC_SITE_ENV = prev;
      else delete process.env.NEXT_PUBLIC_SITE_ENV;
    }
  });

  it("E5 (C4): rejects unknown codes, duplicate array items, >7 goals, >8 features, note >1000, control chars, and cross-kind fields", () => {
    const baseContact = {
      kind: "contact" as const,
      topic: "website_project" as const,
      message: "Need a clean business site.",
      name: "Asha Rao",
      email: "asha@example.invalid",
      privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
      idempotencyKey: "11111111-1111-4111-8111-111111111111",
    };
    const baseBrief = {
      kind: "brief" as const,
      businessType: "shop_retail" as const,
      service: "new_website" as const,
      goals: ["more_enquiries"] as const,
      features: ["contact_form"] as const,
      pages: "two_to_five" as const,
      contentReadiness: "partly_ready" as const,
      budgetRange: "15k_30k" as const,
      timeline: "within_month" as const,
      name: "Asha Rao",
      email: "asha@example.invalid",
      privacyNoticeVersion: FORM_NOTICE_V1_VERSION_ID,
      idempotencyKey: "22222222-2222-4222-8222-222222222222",
    };

    // Unknown codes
    expect(enquirySubmissionSchema.safeParse({ ...baseContact, topic: "unknown_topic" }).success).toBe(false);
    expect(enquirySubmissionSchema.safeParse({ ...baseBrief, businessType: "unknown_biz" }).success).toBe(false);
    expect(enquirySubmissionSchema.safeParse({ ...baseBrief, service: "unknown_svc" }).success).toBe(false);

    // Duplicate array items
    expect(
      enquirySubmissionSchema.safeParse({ ...baseBrief, goals: ["more_enquiries", "more_enquiries"] }).success
    ).toBe(false);
    expect(
      enquirySubmissionSchema.safeParse({ ...baseBrief, features: ["contact_form", "contact_form"] }).success
    ).toBe(false);

    // Exceeding array caps (>7 goals, >8 features)
    expect(
      enquirySubmissionSchema.safeParse({
        ...baseBrief,
        goals: [
          "more_enquiries",
          "look_trustworthy",
          "take_bookings",
          "sell_online",
          "save_admin_time",
          "show_work",
          "other",
          "more_enquiries",
        ],
      }).success
    ).toBe(false);
    expect(
      enquirySubmissionSchema.safeParse({
        ...baseBrief,
        features: [
          "contact_form",
          "online_booking",
          "online_payments",
          "whatsapp_button",
          "photo_gallery",
          "blog_articles",
          "multi_language",
          "other",
          "contact_form",
        ],
      }).success
    ).toBe(false);

    // Note > 1000 chars
    expect(
      enquirySubmissionSchema.safeParse({ ...baseBrief, note: "a".repeat(1001) }).success
    ).toBe(false);

    // Control character
    expect(
      enquirySubmissionSchema.safeParse({ ...baseContact, message: "Hello\u0007world!" }).success
    ).toBe(false);
    expect(
      enquirySubmissionSchema.safeParse({ ...baseBrief, note: "Bad\u0000note" }).success
    ).toBe(false);

    // Contact sent with a brief field
    expect(
      enquirySubmissionSchema.safeParse({ ...baseContact, businessType: "shop_retail" }).success
    ).toBe(false);
  });
});
