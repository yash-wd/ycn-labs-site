import { z } from "zod";
import {
  BRIEF_BUDGET_CODES,
  BRIEF_BUSINESS_TYPE_CODES,
  BRIEF_CONTENT_READINESS_CODES,
  BRIEF_FEATURE_CODES,
  BRIEF_GOAL_CODES,
  BRIEF_PAGES_CODES,
  BRIEF_SERVICE_CODES,
  BRIEF_TIMELINE_CODES,
  CONTACT_TOPIC_CODES,
  FORMS_COPY,
} from "../contact/forms-spec";

// Skip Zod's runtime code-generation probe before constructing the browser schemas.
if (typeof window !== "undefined") z.config({ jitless: true });

const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;

function noControlChars(label: string) {
  return z
    .string()
    .refine((val) => !CONTROL_CHARS_RE.test(val), {
      message: `${label} contains invalid control characters`,
    });
}

function uniqueAllowlistedArray<T extends [string, ...string[]]>(
  codes: T,
  maxLen: number,
  label: string
) {
  return z
    .array(z.enum(codes))
    .max(maxLen, `${label} has too many selections`)
    .refine((arr) => new Set(arr).size === arr.length, {
      message: `${label} contains duplicate selections`,
    })
    .default([]);
}

const commonMetaFields = {
  name: noControlChars("Name")
    .trim()
    .min(2, FORMS_COPY.nameError)
    .max(100, "Name must be 100 characters or fewer"),
  email: noControlChars("Email")
    .trim()
    .max(254, "Email must be 254 characters or fewer")
    .email(FORMS_COPY.emailError),
  honeypot: z.string().max(0, "Bot detected").optional().or(z.literal("")),
};

const commonSubmissionMeta = {
  privacyNoticeVersion: noControlChars("Privacy notice version")
    .trim()
    .min(1, "Privacy notice version is required")
    .max(100, "Privacy notice version must be 100 characters or fewer"),
  productUpdatesOffered: z.boolean().default(false),
  productUpdatesOptIn: z.boolean().default(false),
  productUpdatesNoticeVersion: z
    .string()
    .trim()
    .min(1, "Product updates notice version cannot be empty")
    .max(100, "Product updates notice version must be 100 characters or fewer")
    .optional(),
  idempotencyKey: z.string().uuid("Valid idempotency key is required"),
};

export const quickContactUiSchema = z
  .object({
    kind: z.literal("contact").default("contact"),
    topic: z.enum(CONTACT_TOPIC_CODES, {
      error: FORMS_COPY.contact.topicError,
    }),
    message: noControlChars("Message")
      .trim()
      .min(1, FORMS_COPY.contact.messageMissingError)
      .min(10, FORMS_COPY.contact.messageShortError)
      .max(1000, FORMS_COPY.contact.messageLongError),
    ...commonMetaFields,
  })
  .strict();

export type QuickContactUiData = z.infer<typeof quickContactUiSchema>;

export const projectBriefUiSchema = z
  .object({
    kind: z.literal("brief").default("brief"),
    businessType: z.enum(BRIEF_BUSINESS_TYPE_CODES, {
      error: FORMS_COPY.brief.businessError,
    }),
    service: z.enum(BRIEF_SERVICE_CODES, {
      error: FORMS_COPY.brief.serviceError,
    }),
    goals: uniqueAllowlistedArray(BRIEF_GOAL_CODES, 7, "Goals"),
    features: uniqueAllowlistedArray(BRIEF_FEATURE_CODES, 8, "Features"),
    pages: z.enum(BRIEF_PAGES_CODES, {
      error: FORMS_COPY.brief.pagesError,
    }),
    contentReadiness: z.enum(BRIEF_CONTENT_READINESS_CODES, {
      error: FORMS_COPY.brief.contentError,
    }),
    budgetRange: z.enum(BRIEF_BUDGET_CODES, {
      error: FORMS_COPY.brief.budgetError,
    }),
    timeline: z.enum(BRIEF_TIMELINE_CODES, {
      error: FORMS_COPY.brief.timelineError,
    }),
    note: noControlChars("Note")
      .trim()
      .max(1000, FORMS_COPY.brief.noteLongError)
      .optional()
      .or(z.literal("")),
    ...commonMetaFields,
  })
  .strict();

export type ProjectBriefUiData = z.infer<typeof projectBriefUiSchema>;

export const contactEnquirySubmissionSchema = quickContactUiSchema
  .extend(commonSubmissionMeta)
  .strict();

export const briefEnquirySubmissionSchema = projectBriefUiSchema
  .extend(commonSubmissionMeta)
  .strict();

export const enquirySubmissionSchema = z
  .discriminatedUnion("kind", [
    contactEnquirySubmissionSchema,
    briefEnquirySubmissionSchema,
  ])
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
