import crypto from "crypto";
import * as Sentry from "@sentry/nextjs";
import { Resend, type CreateEmailOptions } from "resend";
import { db } from "@/lib/db/db";
import { updateLeadNotificationStatus } from "@/lib/db/recovery";
import { acceptEnquiryInTransaction } from "@/lib/contact/acceptance";
import {
  formatOperatorLeadNotification,
  VISITOR_ACK_EMAIL,
} from "@/lib/contact/notification";
import {
  getActiveEnquiryNotice,
  parseLocalDatabaseUrl,
  PREVIEW_ONLY_FORM_MESSAGE,
  PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
} from "@/lib/contact/notices";
import { checkRateLimit } from "@/lib/security/ratelimit";
import { createErrorResponse, createSuccessResponse } from "@/lib/security/response";
import { sanitizeNotificationError } from "@/lib/security/sanitize";
import { enquirySubmissionSchema } from "@/lib/validation/contact";

const MAX_BODY_SIZE = 64 * 1024; // 64 KB

const TEMPORARY_FAILURE_MESSAGE =
  "We couldn't confirm your request. Please press “Send my enquiry” again (it won't create a duplicate), or contact us by email or WhatsApp.";

const VALIDATION_ERROR_MESSAGE =
  "Check the highlighted details and try again.";

const RATE_LIMITED_MESSAGE =
  "You've sent several requests in a short time. Please try again a little later, or contact us directly by email or WhatsApp.";

const IDEMPOTENCY_CONFLICT_MESSAGE =
  "We already received an earlier version of this request. To send your changes as a new request, press “Send my enquiry” again, or email us at hello@ycnlabs.com.";

const MAIL_DEADLINE_MS = 3000;

async function sendWithDeadline(client: Resend, message: CreateEmailOptions) {
  const controller = new AbortController();
  const options: RequestInit = { signal: controller.signal };
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A timeout is unconfirmed delivery. Bound the wait even if the SDK ignores abort.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Mail timeout"));
      controller.abort();
    }, MAIL_DEADLINE_MS);
  });
  try {
    const result = await Promise.race([client.emails.send(message, options), deadline]);
    if (!result.error && !result.data?.id) throw new Error("Mail delivery unconfirmed");
    return result;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();

  try {
    const siteEnv = process.env.NEXT_PUBLIC_SITE_ENV;
    const activeNotice = getActiveEnquiryNotice(siteEnv);

    // 0. Environment Matrix + Database Guard (Amendment 8 §§1-2)
    // - "production": requires an approved "production"-scope notice (currently none -> 503).
    // - "test": active with draft notice v1 ONLY if DATABASE_URL targets localhost/127.0.0.1/::1.
    // - "staging", "development", unset, empty, or any other value: unchanged 503 preview boundary.
    if (siteEnv === "production") {
      if (!activeNotice) {
        logAudit(requestId, "/api/contact", 503, startTime, "SERVICE_UNAVAILABLE");
        return createErrorResponse(
          "SERVICE_UNAVAILABLE",
          PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
          requestId,
          503
        );
      }
    } else if (siteEnv !== "test" || !activeNotice) {
      logAudit(requestId, "/api/contact", 503, startTime, "SERVICE_UNAVAILABLE");
      return createErrorResponse(
        "SERVICE_UNAVAILABLE",
        PREVIEW_ONLY_FORM_MESSAGE,
        requestId,
        503
      );
    } else {
      const dbGuard = parseLocalDatabaseUrl(process.env.DATABASE_URL);
      if (!dbGuard.allowed) {
        logAudit(requestId, "/api/contact", 503, startTime, "DATABASE_GUARD_BLOCKED");
        return createErrorResponse(
          "SERVICE_UNAVAILABLE",
          TEMPORARY_FAILURE_MESSAGE,
          requestId,
          503
        );
      }
    }

    // 1. Content-Type Check
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      logAudit(requestId, "/api/contact", 415, startTime, "UNSUPPORTED_MEDIA");
      return createErrorResponse(
        "UNSUPPORTED_MEDIA",
        "Content-Type must be application/json",
        requestId,
        415
      );
    }

    // 2. Fast Content-Length Check
    const contentLength = parseInt(
      request.headers.get("content-length") || "0",
      10
    );
    if (contentLength > MAX_BODY_SIZE) {
      logAudit(requestId, "/api/contact", 413, startTime, "PAYLOAD_TOO_LARGE");
      return createErrorResponse(
        "PAYLOAD_TOO_LARGE",
        "Payload exceeds 64KB size limit",
        requestId,
        413
      );
    }

    // 3. Read raw text and enforce actual byte length
    let rawText = "";
    try {
      rawText = await request.text();
    } catch {
      logAudit(requestId, "/api/contact", 400, startTime, "INVALID_INPUT");
      return createErrorResponse(
        "INVALID_INPUT",
        "Failed to read request body",
        requestId,
        400
      );
    }

    const byteLength = new TextEncoder().encode(rawText).length;
    if (byteLength > MAX_BODY_SIZE) {
      logAudit(requestId, "/api/contact", 413, startTime, "PAYLOAD_TOO_LARGE");
      return createErrorResponse(
        "PAYLOAD_TOO_LARGE",
        "Payload exceeds 64KB size limit",
        requestId,
        413
      );
    }

    // 4. Safely parse JSON
    let body: unknown;
    try {
      body = JSON.parse(rawText);
    } catch {
      logAudit(requestId, "/api/contact", 400, startTime, "INVALID_INPUT");
      return createErrorResponse(
        "INVALID_INPUT",
        "Invalid JSON body format",
        requestId,
        400
      );
    }

    // 5. Honeypot check (Silent non-accepted response)
    if (
      body &&
      typeof body === "object" &&
      "honeypot" in body &&
      typeof (body as { honeypot?: unknown }).honeypot === "string" &&
      ((body as { honeypot: string }).honeypot || "").trim() !== ""
    ) {
      logAudit(requestId, "/api/contact", 200, startTime, "HONEYPOT_TRIGGERED");
      return createSuccessResponse({ processed: true, accepted: false }, requestId, 200);
    }

    // 6. Rate Limiting (production: strict x-nf-client-connection-ip + required Upstash; zero DB work before passing)
    const rateLimit = await checkRateLimit(request, "contact");
    if (rateLimit.unavailable) {
      logAudit(
        requestId,
        "/api/contact",
        503,
        startTime,
        rateLimit.errorCategory ?? "RATE_LIMIT_UNAVAILABLE"
      );
      return createErrorResponse(
        "SERVICE_UNAVAILABLE",
        TEMPORARY_FAILURE_MESSAGE,
        requestId,
        503
      );
    }
    if (!rateLimit.success) {
      logAudit(requestId, "/api/contact", 429, startTime, "RATE_LIMITED");
      return createErrorResponse(
        "RATE_LIMITED",
        RATE_LIMITED_MESSAGE,
        requestId,
        429,
        { "Retry-After": String(rateLimit.resetSeconds) }
      );
    }

    // 7. Strict 01A DTO Validation + Server Notice Authority
    const parsed = enquirySubmissionSchema.safeParse(body);
    if (!parsed.success) {
      logAudit(requestId, "/api/contact", 400, startTime, "INVALID_INPUT");
      return createErrorResponse(
        "INVALID_INPUT",
        VALIDATION_ERROR_MESSAGE,
        requestId,
        400,
        undefined,
        parsed.error.flatten().fieldErrors
      );
    }

    // Server selects the active notice; any conflicting notice version from client is refused.
    if (parsed.data.privacyNoticeVersion.trim() !== activeNotice.versionId) {
      logAudit(requestId, "/api/contact", 400, startTime, "INVALID_NOTICE");
      return createErrorResponse(
        "INVALID_INPUT",
        VALIDATION_ERROR_MESSAGE,
        requestId,
        400
      );
    }

    // 8. Transactional Acceptance Core (acceptance.ts only — zero legacy fallback)
    const serverPayload = {
      ...parsed.data,
      privacyNoticeVersion: activeNotice.versionId,
    };

    let acceptance;
    try {
      acceptance = await acceptEnquiryInTransaction(db, serverPayload, {
        environmentNamespace: siteEnv,
        expectedEnvironmentScope: activeNotice.scope,
        expectedEnquiryContentSha256: activeNotice.sha256,
        requestId,
      });
    } catch (dbError) {
      logAudit(requestId, "/api/contact", 503, startTime, "STORAGE_FAILURE");
      Sentry.captureException(dbError, {
        tags: { route: "/api/contact", stage: "durable_acceptance" },
        extra: { requestId },
      });
      console.error(`🚨 [ALERT] Lead storage failed. RequestID: ${requestId}`);
      return createErrorResponse(
        "SERVICE_UNAVAILABLE",
        TEMPORARY_FAILURE_MESSAGE,
        requestId,
        503
      );
    }

    if (!acceptance.accepted) {
      if (acceptance.code === "HONEYPOT_TRIGGERED") {
        logAudit(requestId, "/api/contact", 200, startTime, "HONEYPOT_TRIGGERED");
        return createSuccessResponse({ processed: true, accepted: false }, requestId, 200);
      }
      if (acceptance.code === "INVALID_INPUT") {
        logAudit(requestId, "/api/contact", 400, startTime, "INVALID_INPUT");
        const cleanDetails = acceptance.fieldErrors
          ? Object.fromEntries(
              Object.entries(acceptance.fieldErrors).filter(
                (entry): entry is [string, string[]] => Array.isArray(entry[1])
              )
            )
          : undefined;
        return createErrorResponse(
          "INVALID_INPUT",
          VALIDATION_ERROR_MESSAGE,
          requestId,
          400,
          undefined,
          cleanDetails
        );
      }
      if (acceptance.code === "IDEMPOTENCY_CONFLICT") {
        logAudit(requestId, "/api/contact", 409, startTime, "IDEMPOTENCY_CONFLICT");
        Sentry.captureException(
          new Error("Idempotency key reused with conflicting enquiry payload"),
          {
            tags: { route: "/api/contact", stage: "idempotency_validation" },
            extra: { requestId },
          }
        );
        return createErrorResponse(
          "IDEMPOTENCY_CONFLICT",
          IDEMPOTENCY_CONFLICT_MESSAGE,
          requestId,
          409
        );
      }

      // INVALID_NOTICE from DB lookup (e.g. unseeded/mismatched notice row) fails closed cleanly.
      logAudit(requestId, "/api/contact", 503, startTime, "INVALID_NOTICE");
      return createErrorResponse(
        "SERVICE_UNAVAILABLE",
        siteEnv === "production"
          ? PRODUCTION_FORM_UNAVAILABLE_MESSAGE
          : TEMPORARY_FAILURE_MESSAGE,
        requestId,
        503
      );
    }

    const leadId = acceptance.leadId;

    // Duplicate retry or semantic window match: return confirmed receipt with ZERO emails.
    if (acceptance.duplicate) {
      const category =
        acceptance.duplicateReason === "semantic_window"
          ? "DUPLICATE_SEMANTIC"
          : "DUPLICATE_IDEMPOTENT";
      logAudit(requestId, "/api/contact", 200, startTime, category, leadId);
      return createSuccessResponse(
        {
          message: "We received your enquiry.",
          leadId,
          accepted: true,
          duplicate: true,
          duplicateReason: acceptance.duplicateReason,
          acknowledgementSent: false,
        },
        requestId,
        200
      );
    }

    // 9. Post-Commit Notifications (isolated from durable acceptance; once per accepted lead)
    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    const formattedNotification = formatOperatorLeadNotification(
      parsed.data.kind === "contact"
        ? {
            leadId,
            enquiryKind: "contact",
            name: parsed.data.name.trim(),
            email: normalizedEmail,
            topic: parsed.data.topic,
            message: parsed.data.message.trim(),
          }
        : {
            leadId,
            enquiryKind: "brief",
            name: parsed.data.name.trim(),
            email: normalizedEmail,
            businessType: parsed.data.businessType,
            service: parsed.data.service,
            goals: parsed.data.goals,
            features: parsed.data.features,
            pages: parsed.data.pages,
            contentReadiness: parsed.data.contentReadiness,
            budgetRange: parsed.data.budgetRange,
            timeline: parsed.data.timeline,
            note: parsed.data.note?.trim() || null,
          }
    );

    const isProductionEnv = process.env.NEXT_PUBLIC_SITE_ENV === "production";
    let acknowledgementSent = false;
    let notificationStatus: "pending" | "sent" | "failed" | "skipped" = isProductionEnv
      ? "pending"
      : "skipped";

    try {
      if (!isProductionEnv) {
        try {
          await updateLeadNotificationStatus(leadId, "skipped");
        } catch (statusErr) {
          console.error("Failed to record skipped notification status", statusErr);
        }
      } else {
        const resendApiKey = process.env.RESEND_API_KEY || "";

        if (resendApiKey) {
          const resend = new Resend(resendApiKey);
          const fromEmail = resendApiKey.startsWith("re_")
            ? "YCN Labs <leads@ycnlabs.com>"
            : "onboarding@resend.dev";
          const adminDestEmail =
            process.env.LEAD_DESTINATION_EMAIL || "hello@ycnlabs.com";

          try {
            const ownerResult = await sendWithDeadline(resend, {
              from: fromEmail,
              to: adminDestEmail,
              subject: formattedNotification.subject,
              text: formattedNotification.text,
              html: formattedNotification.html,
            });

            if (ownerResult.error) {
              notificationStatus = "failed";
              const safeCategory = sanitizeNotificationError(ownerResult.error.message);
              try {
                await updateLeadNotificationStatus(leadId, "failed", safeCategory);
              } catch (statusErr) {
                console.error("Failed to update notification status", statusErr);
              }
              Sentry.captureException(new Error(`Resend notification failure: ${safeCategory}`), {
                tags: { route: "/api/contact", stage: "owner_notification", category: safeCategory },
                extra: { requestId, leadId },
              });
              console.error(
                `🚨 [ALERT] Lead ${leadId} persisted but OWNER notification returned error (${safeCategory}). RequestID: ${requestId}`
              );
            } else {
              notificationStatus = "sent";
              try {
                await updateLeadNotificationStatus(leadId, "sent");
              } catch (statusErr) {
                console.error("Failed to update notification status", statusErr);
              }
            }
          } catch (ownerEmailError: unknown) {
            notificationStatus = "failed";
            const safeCategory = sanitizeNotificationError(ownerEmailError);
            try {
              await updateLeadNotificationStatus(leadId, "failed", safeCategory);
            } catch (statusErr) {
              console.error("Failed to update notification status", statusErr);
            }
            Sentry.captureException(new Error(`Resend notification exception: ${safeCategory}`), {
              tags: { route: "/api/contact", stage: "owner_notification", category: safeCategory },
              extra: { requestId, leadId },
            });
            console.error(
              `🚨 [ALERT] Lead ${leadId} persisted but OWNER notification threw error (${safeCategory}). RequestID: ${requestId}`
            );
          }

          // Best-effort visitor acknowledgement: Seat #1 wording only, ZERO visitor-typed content
          try {
            const ackResult = await sendWithDeadline(resend, {
              from: fromEmail,
              to: normalizedEmail,
              replyTo: "hello@ycnlabs.com",
              subject: VISITOR_ACK_EMAIL.subject,
              text: VISITOR_ACK_EMAIL.text,
            });

            if (!ackResult.error) {
              acknowledgementSent = true;
            }
          } catch {
            // Acknowledgement error is non-fatal
          }
        }
      }
    } catch (postCommitError) {
      Sentry.captureException(postCommitError, {
        tags: { route: "/api/contact", stage: "post_commit_operations" },
        extra: { requestId, leadId },
      });
      console.error(`🚨 [ALERT] Post-commit error for lead ${leadId}. RequestID: ${requestId}`, postCommitError);
    }

    logAudit(requestId, "/api/contact", 200, startTime, undefined, leadId, notificationStatus);
    return createSuccessResponse(
      {
        message: "We received your enquiry.",
        leadId,
        accepted: true,
        acknowledgementSent,
      },
      requestId,
      200
    );
  } catch (error) {
    Sentry.captureException(error, {
      tags: { route: "/api/contact", stage: "route_exception" },
      extra: { requestId },
    });
    console.error(`❌ [ERROR] Contact API route exception. RequestID: ${requestId}`);
    logAudit(requestId, "/api/contact", 503, startTime, "SERVICE_UNAVAILABLE");
    return createErrorResponse(
      "SERVICE_UNAVAILABLE",
      TEMPORARY_FAILURE_MESSAGE,
      requestId,
      503
    );
  }
}

function logAudit(
  requestId: string,
  route: string,
  status: number,
  startTime: number,
  errorCategory?: string,
  leadId?: string,
  notificationStatus?: string
) {
  const durationMs = Date.now() - startTime;
  console.log(
    JSON.stringify({
      requestId,
      route,
      status,
      durationMs,
      ...(leadId ? { leadId } : {}),
      ...(notificationStatus ? { notificationStatus } : {}),
      ...(errorCategory ? { errorCategory } : {}),
    })
  );
}
