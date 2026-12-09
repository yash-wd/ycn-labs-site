"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, AlertCircle } from "lucide-react";
import {
  CONTACT_TOPIC_OPTIONS,
  FORMS_COPY,
  type ContactTopicCode,
} from "@/lib/contact/forms-spec";
import { quickContactUiSchema } from "@/lib/validation/contact";
import {
  FORM_NOTICE_V1_VERSION_ID,
  FORM_NOTICE_V2_VERSION_ID,
  PREVIEW_ONLY_FORM_MESSAGE,
  PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
  type EnquiryFormMode,
} from "@/lib/contact/notices";
import { FormOptionGroup } from "./contact/FormOptionGroup";
import { FormSubmitButton } from "./contact/FormSubmitButton";

export function generateUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const TEMPORARY_FAILURE_MESSAGE =
  "We couldn't confirm your request. Please press “Send my enquiry” again (it won't create a duplicate), or contact us by email or WhatsApp.";

const VALIDATION_SUMMARY_MESSAGE =
  "Check the highlighted details and try again.";

const CONFLICT_MESSAGE =
  "We already received an earlier version of this request. To send your changes as a new request, press “Send my enquiry” again, or email us at hello@ycnlabs.com.";

const RATE_LIMITED_MESSAGE =
  "You've sent several requests in a short time. Please try again a little later, or contact us directly by email or WhatsApp.";

type SubmitErrorKind = "validation" | "conflict" | "rate_limit" | "server" | "unavailable";

interface SubmitErrorState {
  kind: SubmitErrorKind;
  message: string;
  sequence: number;
  focusAlert: boolean;
  focusField?: ContactFieldKey | null;
}

const ERROR_TITLES: Record<SubmitErrorKind, string> = {
  validation: "Please check your details",
  conflict: "Already received",
  rate_limit: "Please wait a little",
  server: "Not confirmed yet",
  unavailable: "Form not available",
};

type ContactFieldKey = "topic" | "message" | "name" | "email";

const FIELD_ORDER: ReadonlyArray<ContactFieldKey> = [
  "topic",
  "message",
  "name",
  "email",
];

function getFieldElement(field: ContactFieldKey): HTMLElement | null {
  if (typeof document === "undefined") return null;
  if (field === "topic") {
    return document.querySelector<HTMLInputElement>('input[name="topic"]');
  }
  return document.getElementById(field);
}

function getHeaderClearancePx(): number {
  if (typeof document === "undefined") return 80;
  const headerEl = document.getElementById("navbar-root");
  const headerBottom = headerEl ? headerEl.getBoundingClientRect().bottom : 64;
  return Math.max(headerBottom, 64) + 16;
}

function scrollElementBelowHeader(el: HTMLElement | null): void {
  if (typeof window === "undefined" || !el) return;
  const clearance = getHeaderClearancePx();
  const rect = el.getBoundingClientRect();
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  if (rect.top < clearance || rect.bottom > viewportHeight - 16) {
    const targetTop = Math.max(0, window.scrollY + rect.top - clearance);
    window.scrollTo({ top: targetTop, behavior: "instant" as ScrollBehavior });
  }
}

function focusFieldByKey(field: ContactFieldKey): void {
  const el = getFieldElement(field);
  if (el && typeof el.focus === "function") {
    el.focus({ preventScroll: true });
  }
}

export function evaluateContactResponse(
  resOk: boolean,
  inputData: unknown,
  options?: { status?: number; isProduction?: boolean }
): { shouldShowSuccess: boolean; errorMessage?: string } {
  const resData = inputData as
    | {
        success?: boolean;
        data?: { accepted?: unknown };
        error?: { code?: string; message?: string };
      }
    | null
    | undefined;
  if (!resOk || !resData?.success || resData?.data?.accepted !== true) {
    if (options?.status === 503 && options?.isProduction) {
      return {
        shouldShowSuccess: false,
        errorMessage: PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
      };
    }
    return {
      shouldShowSuccess: false,
      errorMessage: resData?.error?.message || TEMPORARY_FAILURE_MESSAGE,
    };
  }
  return { shouldShowSuccess: true };
}

export interface ContactFormProps {
  isPreview?: boolean;
  mode?: EnquiryFormMode;
  noticeVersion?: string | null;
}

export function ContactForm({
  isPreview = false,
  mode,
  noticeVersion,
}: ContactFormProps = {}) {
  const effectiveMode: EnquiryFormMode = mode ?? (isPreview ? "preview" : "active");
  const isPreviewMode = effectiveMode === "preview";

  const [isMounted, setIsMounted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<SubmitErrorState | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<string>("");
  const [messageLen, setMessageLen] = useState<number>(0);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ContactFieldKey, string>>>({});

  const formRef = useRef<HTMLFormElement>(null);
  const topicInputRef = useRef<HTMLInputElement>(null);
  const idempotencyKeyRef = useRef<string>(generateUUID());
  const rotateKeyOnNextSubmitRef = useRef<boolean>(false);
  const inFlightRef = useRef<boolean>(false);
  const errorSequenceRef = useRef<number>(0);
  const errorAlertRef = useRef<HTMLDivElement>(null);
  const successCardRef = useRef<HTMLDivElement>(null);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setIsMounted(true);
    if (typeof performance !== "undefined" && typeof performance.mark === "function") {
      performance.mark("ycn-contact-form-ready");
    }
    // Preserve any topic radio tapped before hydration
    if (formRef.current) {
      const fd = new FormData(formRef.current);
      const preTopic = String(fd.get("topic") ?? "");
      if (preTopic) setSelectedTopic(preTopic);
      const preMsg = String(fd.get("message") ?? "");
      if (preMsg) setMessageLen(preMsg.length);
    }
  }, []);

  useEffect(() => {
    if (!submitSuccess) return;
    const rafId = window.requestAnimationFrame(() => {
      scrollElementBelowHeader(successCardRef.current);
      successHeadingRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [submitSuccess]);

  useEffect(() => {
    if (!submitError) return;
    const rafId = window.requestAnimationFrame(() => {
      if (submitError.focusField) {
        scrollElementBelowHeader(getFieldElement(submitError.focusField));
        focusFieldByKey(submitError.focusField);
        return;
      }
      if (submitError.focusAlert) {
        scrollElementBelowHeader(errorAlertRef.current);
        errorAlertRef.current?.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [submitError]);

  const showSubmitError = (
    kind: SubmitErrorKind,
    message: string,
    opts?: { focusAlert?: boolean; focusField?: ContactFieldKey | null }
  ) => {
    errorSequenceRef.current += 1;
    setSubmitError({
      kind,
      message,
      sequence: errorSequenceRef.current,
      focusAlert: opts?.focusAlert ?? true,
      focusField: opts?.focusField ?? null,
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (effectiveMode !== "active" || isPreviewMode || !isMounted) {
      showSubmitError("server", PREVIEW_ONLY_FORM_MESSAGE);
      return;
    }
    if (inFlightRef.current || !formRef.current) return;

    const fd = new FormData(formRef.current);
    const rawTopic = String(fd.get("topic") ?? selectedTopic ?? "").trim();
    const rawMessage = String(fd.get("message") ?? "");
    const rawName = String(fd.get("name") ?? "");
    const rawEmail = String(fd.get("email") ?? "");
    const rawHoneypot = String(fd.get("honeypot") ?? "");

    const parsedClient = quickContactUiSchema.safeParse({
      kind: "contact",
      topic: rawTopic || undefined,
      message: rawMessage,
      name: rawName,
      email: rawEmail,
      honeypot: rawHoneypot,
    });

    if (!parsedClient.success) {
      const nextErrors: Partial<Record<ContactFieldKey, string>> = {};
      for (const issue of parsedClient.error.issues) {
        const key = issue.path[0] as ContactFieldKey | undefined;
        if (key && FIELD_ORDER.includes(key) && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      const firstInvalid = FIELD_ORDER.find((f) => Boolean(nextErrors[f])) ?? null;
      const errorCount = Object.keys(nextErrors).length;
      if (errorCount >= 2) {
        showSubmitError("validation", VALIDATION_SUMMARY_MESSAGE, {
          focusAlert: true,
          focusField: firstInvalid,
        });
      } else {
        setSubmitError(null);
        if (firstInvalid) {
          scrollElementBelowHeader(getFieldElement(firstInvalid));
          focusFieldByKey(firstInvalid);
        }
      }
      return;
    }

    setFieldErrors({});
    inFlightRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);

    if (rotateKeyOnNextSubmitRef.current) {
      idempotencyKeyRef.current = generateUUID();
      rotateKeyOnNextSubmitRef.current = false;
    }

    const requestKey = idempotencyKeyRef.current;
    const payload = {
      kind: "contact" as const,
      topic: parsedClient.data.topic as ContactTopicCode,
      message: parsedClient.data.message,
      name: parsedClient.data.name,
      email: parsedClient.data.email,
      privacyNoticeVersion: noticeVersion ?? FORM_NOTICE_V1_VERSION_ID,
      idempotencyKey: requestKey,
      honeypot: parsedClient.data.honeypot ?? "",
    };

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const resData = await response.json().catch(() => null);
      const isProductionForm =
        process.env.NEXT_PUBLIC_SITE_ENV === "production" ||
        noticeVersion === FORM_NOTICE_V2_VERSION_ID;
      const evaluation = evaluateContactResponse(response.ok, resData, {
        status: response.status,
        isProduction: isProductionForm,
      });

      if (!evaluation.shouldShowSuccess) {
        if (response.status === 409 || resData?.error?.code === "IDEMPOTENCY_CONFLICT") {
          rotateKeyOnNextSubmitRef.current = true;
          showSubmitError("conflict", resData?.error?.message || CONFLICT_MESSAGE);
          return;
        }
        if (response.status === 429 || resData?.error?.code === "RATE_LIMITED") {
          rotateKeyOnNextSubmitRef.current = false;
          showSubmitError("rate_limit", resData?.error?.message || RATE_LIMITED_MESSAGE);
          return;
        }
        if (response.status === 400 && resData?.error?.details && typeof resData.error.details === "object") {
          const details = resData.error.details as Record<string, string[] | undefined>;
          const serverErrors: Partial<Record<ContactFieldKey, string>> = {};
          let firstServerField: ContactFieldKey | null = null;
          for (const field of FIELD_ORDER) {
            const msg = details[field]?.[0];
            if (msg) {
              serverErrors[field] = msg;
              if (!firstServerField) firstServerField = field;
            }
          }
          setFieldErrors(serverErrors);
          rotateKeyOnNextSubmitRef.current = false;
          showSubmitError("validation", evaluation.errorMessage || VALIDATION_SUMMARY_MESSAGE, {
            focusAlert: true,
            focusField: firstServerField,
          });
          return;
        }
        rotateKeyOnNextSubmitRef.current = false;
        showSubmitError(
          response.status === 503 && isProductionForm ? "unavailable" : "server",
          evaluation.errorMessage || TEMPORARY_FAILURE_MESSAGE
        );
        return;
      }

      idempotencyKeyRef.current = generateUUID();
      rotateKeyOnNextSubmitRef.current = false;
      setSubmitSuccess(true);
      formRef.current.reset();
      setSelectedTopic("");
      setMessageLen(0);
    } catch {
      rotateKeyOnNextSubmitRef.current = false;
      showSubmitError("server", TEMPORARY_FAILURE_MESSAGE);
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (submitSuccess) {
    return (
      <div
        ref={successCardRef}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="scroll-mt-24 p-8 sm:p-10 rounded-2xl border border-status-success/30 bg-status-success/5 text-center space-y-4"
      >
        <div className="w-12 h-12 rounded-full bg-status-success/10 text-status-success flex items-center justify-center mx-auto">
          <CheckCircle2 aria-hidden="true" className="w-6 h-6" />
        </div>
        <h3
          ref={successHeadingRef}
          tabIndex={-1}
          className="scroll-mt-24 text-xl sm:text-2xl font-bold text-[var(--text-primary)] font-display focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-md"
        >
          We received your enquiry.
        </h3>
        <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
          We read your note ourselves and reply by email.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
          <button
            type="button"
            onClick={() => setSubmitSuccess(false)}
            className="min-h-[44px] inline-flex items-center justify-center px-3 text-xs font-semibold text-[var(--action-blue)] hover:underline cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-lg"
          >
            Send another message
          </button>
          <Link
            href="/"
            className="min-h-[44px] inline-flex items-center justify-center px-3 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-lg"
          >
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      method="post"
      onSubmit={handleSubmit}
      className="space-y-6"
      noValidate
    >
      {/* Honeypot */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="honeypot">Leave this empty</label>
        <input id="honeypot" name="honeypot" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>

      {isPreviewMode && (
        <div
          role="status"
          aria-live="polite"
          data-testid="contact-preview-notice"
          className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] leading-relaxed"
        >
          {PREVIEW_ONLY_FORM_MESSAGE}
        </div>
      )}

      {submitError && (
        <div
          ref={errorAlertRef}
          tabIndex={-1}
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
          className={`scroll-mt-24 p-4 rounded-xl flex items-start gap-3 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
            submitError.kind === "conflict" || submitError.kind === "rate_limit"
              ? "bg-[var(--bg-card)] border border-[var(--border-strong)] text-[var(--text-primary)]"
              : "bg-status-error/10 border border-status-error/30 text-status-error"
          }`}
        >
          <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-[var(--text-primary)]">
              {ERROR_TITLES[submitError.kind]}
            </p>
            <p className="leading-relaxed">{submitError.message}</p>
          </div>
        </div>
      )}

      {/* 1. Topic */}
      <FormOptionGroup
        name="topic"
        type="radio"
        legend={FORMS_COPY.contact.topicLegend}
        hint={FORMS_COPY.contact.topicHint}
        options={CONTACT_TOPIC_OPTIONS}
        selectedValues={selectedTopic}
        onChange={(code) => {
          setSelectedTopic(code);
          if (fieldErrors.topic) setFieldErrors((prev) => ({ ...prev, topic: undefined }));
        }}
        error={fieldErrors.topic}
        errorId="topic-error"
        firstInputRef={topicInputRef}
      />

      {/* 2. Message */}
      <div>
        <label htmlFor="message" className="block text-[14px] font-semibold text-[var(--text-primary)] font-sans mb-1">
          {FORMS_COPY.contact.messageLabel}{" "}
          <span className="font-normal text-xs text-[var(--text-secondary)]">
            — {FORMS_COPY.contact.messageHint}
          </span>
        </label>
        <textarea
          id="message"
          name="message"
          rows={4}
          maxLength={1000}
          defaultValue=""
          onChange={(e) => {
            setMessageLen(e.target.value.length);
            if (fieldErrors.message) setFieldErrors((prev) => ({ ...prev, message: undefined }));
          }}
          aria-invalid={Boolean(fieldErrors.message)}
          aria-describedby={fieldErrors.message ? "message-error" : undefined}
          className="scroll-mt-24 w-full px-4 py-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--action-blue)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] resize-none transition-colors"
        />
        <div className="flex items-center justify-between gap-2 mt-1">
          {fieldErrors.message ? (
            <p id="message-error" className="text-xs text-status-error m-0" role="alert">
              {fieldErrors.message}
            </p>
          ) : (
            <span />
          )}
          {messageLen > 800 && (
            <span className="text-xs text-[var(--text-secondary)] tabular-nums" aria-live="polite">
              {messageLen} / 1,000
            </span>
          )}
        </div>
      </div>

      {/* 3. Name & Email */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="name" className="block text-[13px] font-semibold text-[var(--text-primary)] font-sans mb-1.5">
            Your Name *
          </label>
          <input
            id="name"
            name="name"
            type="text"
            autoComplete="name"
            maxLength={100}
            defaultValue=""
            onChange={() => {
              if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: undefined }));
            }}
            placeholder="Full name"
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? "name-error" : undefined}
            className="scroll-mt-24 w-full px-4 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--action-blue)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] min-h-[44px] transition-colors"
          />
          {fieldErrors.name && (
            <p id="name-error" className="text-xs text-status-error mt-1" role="alert">
              {fieldErrors.name}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="email" className="block text-[13px] font-semibold text-[var(--text-primary)] font-sans mb-1.5">
            Email Address *
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            defaultValue=""
            onChange={() => {
              if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
            }}
            placeholder="name@company.com"
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "email-error" : undefined}
            className="scroll-mt-24 w-full px-4 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--action-blue)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] min-h-[44px] transition-colors"
          />
          {fieldErrors.email && (
            <p id="email-error" className="text-xs text-status-error mt-1" role="alert">
              {fieldErrors.email}
            </p>
          )}
        </div>
      </div>

      {/* Privacy Notice + Submit */}
      <div className="space-y-4 pt-2 border-t border-[var(--border-subtle)]">
        <p
          id="enquiry-privacy-notice"
          data-testid="contact-form-notice"
          className="text-xs text-[var(--text-secondary)] leading-relaxed"
        >
          We use these details to reply to your enquiry and, if you ask, to prepare a quote. Our{" "}
          <Link
            href="/privacy"
            className="underline text-[var(--link-text)] hover:text-[var(--action-blue)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-xs"
          >
            Privacy Policy
          </Link>{" "}
          explains who helps us process them, how long we keep them and your rights. Please don&apos;t include passwords, payment details or other sensitive information.
        </p>

        <FormSubmitButton
          isMounted={isMounted}
          isSubmitting={isSubmitting}
          isPreviewMode={isPreviewMode}
          previewTitle={PREVIEW_ONLY_FORM_MESSAGE}
        />
      </div>
    </form>
  );
}
