import { z } from "zod";

export const TIMELINE_OPTIONS = [
  "ASAP (within 1 month)",
  "1 – 3 months",
  "3 – 6 months",
  "Flexible",
  "Not sure yet",
] as const;

export const PROJECT_TYPES = [
  "Website or digital presence",
  "Web application or workflow tool",
  "Business system or integration",
  "Software product or platform",
  "General consultation or other",
] as const;

export const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Please enter your name")
    .max(100, "Name must be less than 100 characters"),
  email: z
    .string()
    .trim()
    .email("Enter a full email address, like name@company.com")
    .max(255, "Email must be less than 255 characters"),
  company: z
    .string()
    .trim()
    .max(100, "Company name must be less than 100 characters")
    .optional()
    .or(z.literal("")),
  projectType: z.string().trim().min(1, "Please select a project type"),
  budget: z.string().trim().optional().or(z.literal("")),
  timeline: z.string().trim().optional().or(z.literal("")),
  preferredContactMethod: z
    .string()
    .trim()
    .max(50, "Preferred contact method must be less than 50 characters")
    .optional()
    .or(z.literal("")),
  message: z
    .string()
    .trim()
    .min(10, "Message must be at least 10 characters")
    .max(5000, "Message must be less than 5000 characters"),
  idempotencyKey: z.string().uuid().optional(),
  honeypot: z.string().max(0, "Bot detected").optional().or(z.literal("")),
});

export type ContactFormData = z.infer<typeof contactSchema>;

export const contactFormUiSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Please enter your name")
      .max(100, "Name must be less than 100 characters"),
    email: z
      .string()
      .trim()
      .email("Enter a full email address, like name@company.com")
      .max(255, "Email must be less than 255 characters"),
    company: z
      .string()
      .trim()
      .max(100, "Company name must be less than 100 characters")
      .optional()
      .or(z.literal("")),
    projectType: z
      .string()
      .trim()
      .min(1, "Please select a project type")
      .max(200, "Project type must be less than 200 characters"),
    budget: z
      .string()
      .trim()
      .max(120, "Budget must be less than 120 characters")
      .optional()
      .or(z.literal("")),
    timeline: z
      .string()
      .trim()
      .max(100, "Timeline must be less than 100 characters")
      .optional()
      .or(z.literal("")),
    whatHappensToday: z
      .string()
      .trim()
      .max(2500, "Please keep 'What happens today?' under 2500 characters")
      .optional()
      .or(z.literal("")),
    whatToChange: z
      .string()
      .trim()
      .min(10, "Please describe what you would like to change (at least 10 characters)")
      .max(2500, "Please keep 'What would you like to change?' under 2500 characters"),
    honeypot: z.string().max(0, "Bot detected").optional().or(z.literal("")),
  })
  .strict();

export type ContactFormUiData = z.infer<typeof contactFormUiSchema>;

/**
 * Full V1 enquiry submission DTO (YCN-FULL-V1-ENQUIRY-01A).
 * Separates "What happens today?" (optional) from "What would you like to change?" (required),
 * requires an immutable privacy notice version reference, and keeps optional product-updates
 * permission OFF by default. Strict object parsing blocks forged basis/event fields.
 */
export const enquirySubmissionSchema = contactFormUiSchema
  .extend({
    preferredContactMethod: z
      .string()
      .trim()
      .max(50, "Preferred contact method must be less than 50 characters")
      .optional()
      .or(z.literal("")),
    privacyNoticeVersion: z
      .string()
      .trim()
      .min(1, "Privacy notice version is required")
      .max(100, "Privacy notice version must be less than 100 characters"),
    productUpdatesOffered: z.boolean().default(false),
    productUpdatesOptIn: z.boolean().default(false),
    productUpdatesNoticeVersion: z
      .string()
      .trim()
      .min(1, "Product updates notice version cannot be empty")
      .max(100, "Product updates notice version must be less than 100 characters")
      .optional(),
    idempotencyKey: z.string().uuid("Valid idempotency key is required"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.productUpdatesOptIn && !data.productUpdatesOffered) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["productUpdatesOptIn"],
        message: "Product updates cannot be opted into when no optional control is offered.",
      });
    }
    if ((data.productUpdatesOffered || data.productUpdatesOptIn) && !data.productUpdatesNoticeVersion) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["productUpdatesNoticeVersion"],
        message: "An approved email product-updates notice version is required when optional updates are offered.",
      });
    }
    if (!data.productUpdatesOffered && data.productUpdatesNoticeVersion) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["productUpdatesNoticeVersion"],
        message: "Product updates notice version cannot be supplied when no optional control is offered.",
      });
    }
  });

export type EnquirySubmissionData = z.infer<typeof enquirySubmissionSchema>;

export function composeLegacyEnquiryMessage(input: {
  whatHappensToday?: string | null;
  whatToChange?: string | null;
}): string {
  const today = input.whatHappensToday?.trim() || "";
  const change = input.whatToChange?.trim() || "";
  return [
    today ? `What happens today:\n${today}` : "",
    change ? `What we want to change:\n${change}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
