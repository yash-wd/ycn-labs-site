"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, AlertCircle, Loader2, Send } from "lucide-react";
import {
  contactFormUiSchema,
  type ContactFormUiData,
  TIMELINE_OPTIONS,
} from "@/lib/validation/contact";
import {
  FORM_NOTICE_V1_VERSION_ID,
  FORM_NOTICE_V2_VERSION_ID,
  PREVIEW_ONLY_FORM_MESSAGE,
  PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
  type EnquiryFormMode,
} from "@/lib/contact/notices";

function generateUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export const IMPROVEMENT_GOALS = [
  { id: "get-found", label: "Get found", value: "Help customers find my business (Websites & presence)" },
  { id: "enquiries-bookings", label: "Enquiries/bookings/orders", value: "Make enquiries, bookings or orders easier (Customer journeys)" },
  { id: "manual-work", label: "Less manual work", value: "Reduce repetitive work (Business systems & automation)" },
  { id: "build-product", label: "Build a product", value: "Build a software product (web application)" },
  { id: "something-else", label: "Something else", value: "Custom software / Specific operational system" },
  { id: "not-sure", label: "Not sure", value: "Not sure yet — need guidance on the right digital format" },
];

const DEFAULT_IMPROVEMENT_GOAL =
  IMPROVEMENT_GOALS.find((goal) => goal.id === "not-sure")?.value ?? IMPROVEMENT_GOALS[0].value;

const TEMPORARY_FAILURE_MESSAGE =
  "We couldn't confirm your request. Please press “Send my enquiry” again (it won't create a duplicate), or contact us by email or WhatsApp.";

const VALIDATION_SUMMARY_MESSAGE =
  "Check the highlighted details and try again.";

const CONFLICT_MESSAGE =
  "We already received an earlier version of this request. To send your changes as a new request, press “Send my enquiry” again, or email us at hello@ycnlabs.com.";

const RATE_LIMITED_MESSAGE =
  "You've sent several requests in a short time. Please try again a little later, or contact us directly by email or WhatsApp.";

type SubmitErrorKind = "validation" | "conflict" | "rate_limit" | "server";

interface SubmitErrorState {
  kind: SubmitErrorKind;
  message: string;
  sequence: number;
  focusAlert: boolean;
  focusField?: keyof ContactFormUiData | null;
}

const ERROR_TITLES: Record<SubmitErrorKind, string> = {
  validation: "Please check your details",
  conflict: "Already received",
  rate_limit: "Please wait a little",
  server: "Not confirmed yet",
};

const FIELD_ORDER: ReadonlyArray<keyof ContactFormUiData> = [
  "projectType",
  "whatHappensToday",
  "whatToChange",
  "name",
  "email",
  "company",
  "budget",
  "timeline",
];

function getFieldElement(field: keyof ContactFormUiData): HTMLElement | null {
  if (typeof document === "undefined") return null;
  if (field === "projectType") {
    return document.querySelector<HTMLButtonElement>("#improvement-goal-group button");
  }
  return document.getElementById(field);
}

function getFieldScrollTarget(field: keyof ContactFormUiData): HTMLElement | null {
  const el = getFieldElement(field);
  if (!el) return null;
  if (field === "projectType") {
    return document.getElementById("improvement-goal-label") ?? el;
  }
  const label = document.querySelector<HTMLLabelElement>(`label[for="${field}"]`);
  return label ?? el;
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

function focusFieldByKey(field: keyof ContactFormUiData): void {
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
      errorMessage:
        resData?.error?.message || TEMPORARY_FAILURE_MESSAGE,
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

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<SubmitErrorState | null>(null);
  const [isMounted, setIsMounted] = useState(false);

  // In-memory only (Amendment 5 §1): rotated ONLY on confirmed success OR on the next Send press after a 409 conflict.
  const idempotencyKeyRef = useRef<string>(generateUUID());
  const rotateKeyOnNextSubmitRef = useRef<boolean>(false);
  const inFlightRef = useRef<boolean>(false);
  const errorSequenceRef = useRef<number>(0);
  const errorAlertRef = useRef<HTMLDivElement>(null);
  const successCardRef = useRef<HTMLDivElement>(null);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (!submitError) return;
    const alertEl = errorAlertRef.current;
    const fieldEl = submitError.focusField ? getFieldElement(submitError.focusField) : null;
    const scrollTarget = submitError.focusField ? getFieldScrollTarget(submitError.focusField) : null;
    if (submitError.focusAlert) {
      if (alertEl) {
        scrollElementBelowHeader(alertEl);
        alertEl.focus({ preventScroll: true });
      }
      return;
    }

    if (fieldEl && alertEl) {
      const clearance = getHeaderClearancePx();
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      const alertRect = alertEl.getBoundingClientRect();
      const fieldRect = fieldEl.getBoundingClientRect();
      const spanBottomWhenAlertAtClearance = clearance + (fieldRect.bottom - alertRect.top);
      if (
        fieldRect.top >= alertRect.top &&
        spanBottomWhenAlertAtClearance <= viewportHeight - 16
      ) {
        scrollElementBelowHeader(alertEl);
      } else {
        scrollElementBelowHeader(scrollTarget ?? fieldEl);
      }
      if (submitError.focusField) {
        focusFieldByKey(submitError.focusField);
      }
    } else if (fieldEl) {
      scrollElementBelowHeader(scrollTarget ?? fieldEl);
      if (submitError.focusField) {
        focusFieldByKey(submitError.focusField);
      }
    } else if (alertEl) {
      scrollElementBelowHeader(alertEl);
      alertEl.focus({ preventScroll: true });
    }
  }, [submitError]);

  useEffect(() => {
    if (!submitSuccess) return;
    const headingEl = successHeadingRef.current;
    if (!headingEl) return;
    scrollElementBelowHeader(successCardRef.current ?? headingEl);
    headingEl.focus({ preventScroll: true });
  }, [submitSuccess]);

  const showSubmitError = (
    kind: SubmitErrorKind,
    message: string,
    opts: { focusAlert?: boolean; focusField?: keyof ContactFormUiData | null } = {}
  ) => {
    errorSequenceRef.current += 1;
    setSubmitError({
      kind,
      message,
      sequence: errorSequenceRef.current,
      focusAlert: opts.focusAlert ?? true,
      focusField: opts.focusField ?? null,
    });
  };

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    watch,
    reset,
    formState: { errors },
  } = useForm<ContactFormUiData>({
    resolver: zodResolver(contactFormUiSchema),
    shouldFocusError: false,
    defaultValues: {
      name: "",
      email: "",
      company: "",
      projectType: DEFAULT_IMPROVEMENT_GOAL,
      budget: "Not sure yet",
      timeline: "Not sure yet",
      whatHappensToday: "",
      whatToChange: "",
      honeypot: "",
    },
  });

  if (effectiveMode === "production_unavailable") {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="contact-form-unavailable"
        className="p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] leading-relaxed"
      >
        <p>{PRODUCTION_FORM_UNAVAILABLE_MESSAGE}</p>
      </div>
    );
  }

  const selectedGoal = watch("projectType");

  const handleInvalidSubmit = (formErrors: FieldErrors<ContactFormUiData>) => {
    const firstInvalid = FIELD_ORDER.find((field) => Boolean(formErrors[field])) ?? null;
    showSubmitError("validation", VALIDATION_SUMMARY_MESSAGE, {
      focusAlert: !firstInvalid,
      focusField: firstInvalid,
    });
  };

  const onSubmit = async (data: ContactFormUiData) => {
    if (effectiveMode !== "active" || isPreviewMode || !isMounted) {
      showSubmitError("server", PREVIEW_ONLY_FORM_MESSAGE);
      return;
    }

    // Synchronous double-click lock before any async gap
    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);

    // Amendment 5 key rotation: new key ONLY when visitor presses Send again after a 409 conflict
    if (rotateKeyOnNextSubmitRef.current) {
      idempotencyKeyRef.current = generateUUID();
      rotateKeyOnNextSubmitRef.current = false;
    }

    const requestKey = idempotencyKeyRef.current;

    const payload = {
      name: data.name,
      email: data.email,
      company: data.company ?? "",
      projectType: data.projectType,
      budget: data.budget ?? "",
      timeline: data.timeline ?? "",
      whatHappensToday: data.whatHappensToday ?? "",
      whatToChange: data.whatToChange,
      privacyNoticeVersion: noticeVersion ?? FORM_NOTICE_V1_VERSION_ID,
      idempotencyKey: requestKey,
      honeypot: data.honeypot ?? "",
    };

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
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
          let firstServerField: keyof ContactFormUiData | null = null;
          for (const field of FIELD_ORDER) {
            const msg = details[field]?.[0];
            if (msg) {
              setError(field, { message: msg });
              if (!firstServerField) firstServerField = field;
            }
          }
          rotateKeyOnNextSubmitRef.current = false;
          showSubmitError("validation", evaluation.errorMessage || VALIDATION_SUMMARY_MESSAGE, {
            focusAlert: true,
            focusField: firstServerField,
          });
          return;
        }

        rotateKeyOnNextSubmitRef.current = false;
        showSubmitError("server", evaluation.errorMessage || TEMPORARY_FAILURE_MESSAGE);
        return;
      }

      // Confirmed acceptance: reset fields and rotate idempotencyKey immediately
      idempotencyKeyRef.current = generateUUID();
      rotateKeyOnNextSubmitRef.current = false;
      setSubmitSuccess(true);
      reset();
    } catch {
      // Network error / timeout / JSON parse error: keep same key and typed content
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
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
          We&apos;ll read it ourselves and reply by email with our first thoughts on what could help.
        </p>
        <button
          type="button"
          onClick={() => {
            setSubmitSuccess(false);
            setSubmitError(null);
            idempotencyKeyRef.current = generateUUID();
            rotateKeyOnNextSubmitRef.current = false;
          }}
          className="min-h-[44px] inline-flex items-center justify-center px-3 text-xs font-semibold text-[var(--action-blue)] hover:underline pt-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-lg"
        >
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form
      action="#"
      method="POST"
      noValidate
      onSubmit={handleSubmit(onSubmit, handleInvalidSubmit)}
      className="space-y-8"
    >
      {/* Screen reader status announcements for sending state */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {isSubmitting ? "Sending your enquiry…" : ""}
      </div>

      {/* Visual-Only Preview State Notice (Fail-Closed Non-Production Boundary) */}
      {isPreviewMode && (
        <div
          role="status"
          aria-live="polite"
          data-testid="contact-preview-notice"
          className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] flex items-start gap-2.5"
        >
          <AlertCircle aria-hidden="true" className="w-4 h-4 text-[var(--action-blue)] shrink-0 mt-0.5" />
          <span>{PREVIEW_ONLY_FORM_MESSAGE}</span>
        </div>
      )}

      {/* Honeypot field (hidden from legitimate users) */}
      <input
        type="text"
        tabIndex={-1}
        autoComplete="off"
        className="hidden"
        aria-hidden="true"
        {...register("honeypot")}
      />

      {submitError && (
        <div
          ref={errorAlertRef}
          tabIndex={-1}
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
          className="scroll-mt-24 p-4 rounded-xl border border-status-error/30 bg-status-error/5 text-[var(--text-primary)] text-sm flex items-start gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          <AlertCircle aria-hidden="true" className="w-5 h-5 flex-shrink-0 text-status-error mt-0.5" />
          <div className="space-y-1">
            <p className="font-medium text-status-error">{ERROR_TITLES[submitError.kind]}</p>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{submitError.message}</p>
          </div>
        </div>
      )}

      {/* 1. What would you like to improve? */}
      <div className="space-y-3">
        <p id="improvement-goal-label" className="block text-[13px] font-semibold text-[var(--text-primary)] font-sans">
          1. What would you like to improve? *
        </p>
        <div
          role="group" aria-labelledby="improvement-goal-label"
          id="improvement-goal-group"
          aria-describedby={errors.projectType ? "projectType-error" : undefined}
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
        >
          {IMPROVEMENT_GOALS.map((goal) => {
            const isSelected = selectedGoal === goal.value;
            return (
              <button
                key={goal.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setValue("projectType", goal.value, { shouldValidate: true })}
                className={`min-h-[44px] flex items-center text-left p-3.5 rounded-xl border transition-all text-xs cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                  isSelected
                    ? "border-[var(--action-blue)] bg-[var(--action-blue)]/5 text-[var(--text-primary)] font-medium shadow-xs"
                    : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] ycn-chip-hover"
                }`}
              >
                <span>{goal.label}</span>
              </button>
            );
          })}
        </div>
        <input type="hidden" {...register("projectType")} />
        {errors.projectType && (
          <p id="projectType-error" className="text-xs text-status-error mt-1">
            {errors.projectType.message}
          </p>
        )}
      </div>

      {/* 2. What happens today? & 3. What would you like to change? */}
      <div className="space-y-4">
        <div>
          <label htmlFor="whatHappensToday" className="block text-[13px] font-semibold text-[var(--text-primary)] font-sans mb-1.5">
            2. What happens today?
          </label>
          <textarea
            id="whatHappensToday"
            rows={3}
            aria-invalid={Boolean(errors.whatHappensToday)}
            aria-describedby={errors.whatHappensToday ? "whatHappensToday-error" : undefined}
            {...register("whatHappensToday")}
            placeholder="Tell us what is slow, lost, manual, or painful in your day-to-day operations..."
            className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border bg-[var(--bg-canvas)] text-sm font-sans text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--action-blue)] focus:outline-none transition-colors ${
              errors.whatHappensToday ? "border-status-error/60" : "border-[var(--border-subtle)]"
            }`}
          />
          {errors.whatHappensToday && (
            <p id="whatHappensToday-error" className="text-xs text-status-error mt-1">
              {errors.whatHappensToday.message}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="whatToChange" className="block text-[13px] font-semibold text-[var(--text-primary)] font-sans mb-1.5">
            3. What would you like to change? *
          </label>
          <textarea
            id="whatToChange"
            rows={3}
            required
            aria-invalid={Boolean(errors.whatToChange)}
            aria-describedby={errors.whatToChange ? "whatToChange-error" : undefined}
            {...register("whatToChange")}
            placeholder="What outcome or system would make a concrete difference to your customers or team?"
            className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border bg-[var(--bg-canvas)] text-sm font-sans text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--action-blue)] focus:outline-none transition-colors ${
              errors.whatToChange ? "border-status-error/60" : "border-[var(--border-subtle)]"
            }`}
          />
          {errors.whatToChange && (
            <p id="whatToChange-error" className="text-xs text-status-error mt-1">
              {errors.whatToChange.message}
            </p>
          )}
        </div>
      </div>

      {/* 4. How should we contact you? */}
      <div className="space-y-3">
        <label className="block text-[13px] font-semibold text-[var(--text-primary)] font-sans">
          4. How should we contact you? *
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Your name *
            </label>
            <input
              id="name"
              type="text"
              required
              autoComplete="name"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? "name-error" : undefined}
              placeholder="Full name"
              {...register("name")}
              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm font-sans bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--action-blue)] focus:outline-none transition-colors ${
                errors.name ? "border-status-error/60" : "border-[var(--border-subtle)]"
              }`}
            />
            {errors.name && (
              <p id="name-error" className="text-xs text-status-error mt-1">
                {errors.name.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Email address *
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? "email-error" : undefined}
              placeholder="name@company.com"
              {...register("email")}
              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm font-sans bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--action-blue)] focus:outline-none transition-colors ${
                errors.email ? "border-status-error/60" : "border-[var(--border-subtle)]"
              }`}
            />
            {errors.email && (
              <p id="email-error" className="text-xs text-status-error mt-1">
                {errors.email.message}
              </p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="company" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            Company or organization (optional)
          </label>
          <input
            id="company"
            type="text"
            autoComplete="organization"
            aria-invalid={Boolean(errors.company)}
            aria-describedby={errors.company ? "company-error" : undefined}
            placeholder="Your business name"
            {...register("company")}
            className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border bg-[var(--bg-canvas)] text-sm font-sans text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--action-blue)] focus:outline-none transition-colors ${
              errors.company ? "border-status-error/60" : "border-[var(--border-subtle)]"
            }`}
          />
          {errors.company && (
            <p id="company-error" className="text-xs text-status-error mt-1">
              {errors.company.message}
            </p>
          )}
        </div>
      </div>

      {/* 5. Optional planning information */}
      <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
        <label className="block text-[13px] font-semibold text-[var(--text-muted)] font-sans">
          5. Optional planning information
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="budget" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Approximate budget estimate (optional)
            </label>
            <input
              id="budget"
              type="text"
              aria-invalid={Boolean(errors.budget)}
              aria-describedby={errors.budget ? "budget-error" : undefined}
              placeholder="Not sure yet"
              {...register("budget")}
              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border bg-[var(--bg-canvas)] text-sm font-sans text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--action-blue)] focus:outline-none transition-colors ${
                errors.budget ? "border-status-error/60" : "border-[var(--border-subtle)]"
              }`}
            />
            {errors.budget && (
              <p id="budget-error" className="text-xs text-status-error mt-1">
                {errors.budget.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="timeline" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              Target timeline (optional)
            </label>
            <select
              id="timeline"
              aria-invalid={Boolean(errors.timeline)}
              aria-describedby={errors.timeline ? "timeline-error" : undefined}
              {...register("timeline")}
              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border bg-[var(--bg-canvas)] text-sm font-sans text-[var(--text-primary)] focus:border-[var(--action-blue)] focus:outline-none transition-colors ${
                errors.timeline ? "border-status-error/60" : "border-[var(--border-subtle)]"
              }`}
            >
              {TIMELINE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            {errors.timeline && (
              <p id="timeline-error" className="text-xs text-status-error mt-1">
                {errors.timeline.message}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Form Notice v1 (exact §3A wording above submit button, Privacy Policy linked to /privacy) */}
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

        {/* Submit button */}
        <button
          type="submit"
          disabled={!isMounted || isSubmitting || isPreviewMode}
          aria-disabled={!isMounted || isSubmitting || isPreviewMode}
          title={isPreviewMode ? PREVIEW_ONLY_FORM_MESSAGE : undefined}
          className={`w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-[var(--action-blue)] hover:bg-[var(--action-blue-hover)] text-[var(--text-on-action)] font-semibold text-sm normal-case tracking-[0.01em] shadow-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] min-h-[44px] cursor-pointer ${
            isSubmitting
              ? "disabled:opacity-100 disabled:cursor-wait"
              : "disabled:opacity-50 disabled:cursor-not-allowed"
          }`}
        >
          {isSubmitting ? (
            <>
              <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
              <span>Sending your enquiry…</span>
            </>
          ) : (
            <>
              <Send aria-hidden="true" className="w-4 h-4" />
              <span>Send my enquiry</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
