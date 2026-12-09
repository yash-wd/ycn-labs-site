"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, CheckCircle2, Copy, Loader2 } from "lucide-react";
import {
  BRIEF_BUDGET_OPTIONS,
  BRIEF_BUSINESS_TYPE_OPTIONS,
  BRIEF_CONTENT_READINESS_OPTIONS,
  BRIEF_FEATURE_OPTIONS,
  BRIEF_GOAL_OPTIONS,
  BRIEF_PAGES_OPTIONS,
  BRIEF_SERVICE_OPTIONS,
  BRIEF_TIMELINE_OPTIONS,
  FORMS_COPY,
  optionLabel,
  optionLabels,
} from "@/lib/contact/forms-spec";
import { projectBriefUiSchema } from "@/lib/validation/contact";
import {
  FORM_NOTICE_V1_VERSION_ID,
  FORM_NOTICE_V2_VERSION_ID,
  PREVIEW_ONLY_FORM_MESSAGE,
  PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
  type EnquiryFormMode,
} from "@/lib/contact/notices";
import { evaluateContactResponse, generateUUID } from "@/components/ContactForm";
import { FormOptionGroup } from "./FormOptionGroup";
import { FormSubmitButton } from "./FormSubmitButton";

const TOTAL_STEPS = 5;

type BriefFieldKey =
  | "businessType"
  | "service"
  | "pages"
  | "contentReadiness"
  | "budgetRange"
  | "timeline"
  | "name"
  | "email"
  | "note";

interface BriefState {
  businessType: string;
  service: string;
  goals: string[];
  features: string[];
  pages: string;
  contentReadiness: string;
  budgetRange: string;
  timeline: string;
  name: string;
  email: string;
  note: string;
}

const INITIAL_BRIEF_STATE: BriefState = {
  businessType: "",
  service: "",
  goals: [],
  features: [],
  pages: "",
  contentReadiness: "",
  budgetRange: "",
  timeline: "",
  name: "",
  email: "",
  note: "",
};

type SubmitErrorKind = "validation" | "conflict" | "rate_limit" | "server" | "unavailable";

interface SubmitErrorState {
  kind: SubmitErrorKind;
  message: string;
  sequence: number;
}

const ERROR_TITLES: Record<SubmitErrorKind, string> = {
  validation: "Please check your details",
  conflict: "Already received",
  rate_limit: "Please wait a little",
  server: "Not confirmed yet",
  unavailable: "Form not available",
};

const TEMPORARY_FAILURE_MESSAGE =
  "We couldn't confirm your request. Please press “Send my enquiry” again (it won't create a duplicate), or contact us by email or WhatsApp.";
const CONFLICT_MESSAGE =
  "We already received an earlier version of this request. To send your changes as a new request, press “Send my enquiry” again, or email us at hello@ycnlabs.com.";
const RATE_LIMITED_MESSAGE =
  "You've sent several requests in a short time. Please try again a little later, or contact us directly by email or WhatsApp.";

function getHeaderClearancePx(): number {
  if (typeof document === "undefined") return 80;
  const header = document.querySelector("header");
  if (!header) return 80;
  const rect = header.getBoundingClientRect();
  return Math.max(72, Math.ceil(rect.bottom) + 12);
}

function scrollElementBelowHeader(el: HTMLElement | null) {
  if (!el || typeof window === "undefined") return;
  const clearance = getHeaderClearancePx();
  const rect = el.getBoundingClientRect();
  const targetTop = Math.max(0, window.scrollY + rect.top - clearance);
  window.scrollTo({ top: targetTop, behavior: "auto" });
}

function focusFieldBelowHeader(el: HTMLElement | null) {
  if (!el) return;
  scrollElementBelowHeader(el);
  if (typeof el.focus === "function") {
    el.focus({ preventScroll: true });
  }
}

function toggleMultiValue(current: string[], code: string, checked: boolean): string[] {
  if (checked) {
    return current.includes(code) ? current : [...current, code];
  }
  return current.filter((item) => item !== code);
}

export interface ProjectBriefFormProps {
  mode?: EnquiryFormMode;
  noticeVersion?: string | null;
}

export function ProjectBriefForm({
  mode = "active",
  noticeVersion,
}: ProjectBriefFormProps) {
  const isPreviewMode = mode === "preview";

  const [isMounted, setIsMounted] = useState(false);
  const [step, setStep] = useState<number>(1);
  const [returnToReview, setReturnToReview] = useState(false);
  const [brief, setBrief] = useState<BriefState>(INITIAL_BRIEF_STATE);
  const [stepErrors, setStepErrors] = useState<Partial<Record<BriefFieldKey, string>>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<SubmitErrorState | null>(null);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");

  const formRef = useRef<HTMLFormElement>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const firstBusinessInputRef = useRef<HTMLInputElement>(null);
  const firstServiceInputRef = useRef<HTMLInputElement>(null);
  const firstPagesInputRef = useRef<HTMLInputElement>(null);
  const firstContentInputRef = useRef<HTMLInputElement>(null);
  const firstBudgetInputRef = useRef<HTMLInputElement>(null);
  const firstTimelineInputRef = useRef<HTMLInputElement>(null);
  const errorAlertRef = useRef<HTMLDivElement>(null);
  const successCardRef = useRef<HTMLDivElement>(null);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  const idempotencyKeyRef = useRef<string>(generateUUID());
  const rotateKeyOnNextSubmitRef = useRef<boolean>(false);
  const inFlightRef = useRef<boolean>(false);
  const errorSequenceRef = useRef<number>(0);

  // Preserve pre-hydration Step 1 radio selection & mark ready
  useEffect(() => {
    setIsMounted(true);
    if (typeof performance !== "undefined" && typeof performance.mark === "function") {
      performance.mark("ycn-start-form-ready");
    }

    if (formRef.current) {
      const fd = new FormData(formRef.current);
      const preBusiness = String(fd.get("businessType") ?? "");
      if (preBusiness) {
        setBrief((prev) => ({ ...prev, businessType: preBusiness }));
      }
    }

    // Opening ?step=N directly with no answers starts at step 1 (#4 §3)
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      const param = Number(url.searchParams.get("step"));
      if (Number.isFinite(param) && param !== 1) {
        url.searchParams.delete("step");
        window.history.replaceState({ briefStep: 1 }, "", url.toString());
      } else {
        window.history.replaceState({ briefStep: 1 }, "", window.location.href);
      }
    }
  }, []);

  // Browser Back/Forward support using ?step=N history entries (#4 §3)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePopState = (event: PopStateEvent) => {
      const stateStep = Number((event.state as { briefStep?: unknown } | null)?.briefStep);
      const paramStep = Number(new URLSearchParams(window.location.search).get("step"));
      const candidate = Number.isFinite(stateStep) && stateStep >= 1
        ? stateStep
        : Number.isFinite(paramStep) && paramStep >= 1
          ? paramStep
          : 1;
      const clamped = Math.min(TOTAL_STEPS, Math.max(1, candidate));
      setStep(clamped);
      setStepErrors({});
      setSubmitError(null);
      window.requestAnimationFrame(() => {
        focusFieldBelowHeader(stepHeadingRef.current);
      });
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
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
      scrollElementBelowHeader(errorAlertRef.current);
      errorAlertRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [submitError]);

  const navigateToStep = useCallback((nextStep: number, options?: { fromReview?: boolean }) => {
    setStep(nextStep);
    setStepErrors({});
    setSubmitError(null);
    if (options?.fromReview !== undefined) {
      setReturnToReview(options.fromReview);
    }
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("step", String(nextStep));
      window.history.pushState({ briefStep: nextStep }, "", url.toString());
    }
    window.requestAnimationFrame(() => {
      focusFieldBelowHeader(stepHeadingRef.current);
    });
  }, []);

  const focusFirstFieldError = useCallback((errors: Partial<Record<BriefFieldKey, string>>) => {
    const order: BriefFieldKey[] = [
      "businessType",
      "service",
      "pages",
      "contentReadiness",
      "budgetRange",
      "timeline",
      "name",
      "email",
      "note",
    ];
    for (const key of order) {
      if (!errors[key]) continue;
      if (key === "businessType") return focusFieldBelowHeader(firstBusinessInputRef.current);
      if (key === "service") return focusFieldBelowHeader(firstServiceInputRef.current);
      if (key === "pages") return focusFieldBelowHeader(firstPagesInputRef.current);
      if (key === "contentReadiness") return focusFieldBelowHeader(firstContentInputRef.current);
      if (key === "budgetRange") return focusFieldBelowHeader(firstBudgetInputRef.current);
      if (key === "timeline") return focusFieldBelowHeader(firstTimelineInputRef.current);
      if (key === "name" || key === "email" || key === "note") {
        const el = document.getElementById(`brief-${key}`);
        return focusFieldBelowHeader(el);
      }
    }
  }, []);

  const validateCurrentStep = useCallback(
    (currentStep: number): Partial<Record<BriefFieldKey, string>> => {
      const errors: Partial<Record<BriefFieldKey, string>> = {};
      if (currentStep === 1) {
        if (!brief.businessType) {
          errors.businessType = FORMS_COPY.brief.businessError;
        }
      } else if (currentStep === 2) {
        if (!brief.service) {
          errors.service = FORMS_COPY.brief.serviceError;
        }
      } else if (currentStep === 3) {
        if (!brief.pages) {
          errors.pages = FORMS_COPY.brief.pagesError;
        }
        if (!brief.contentReadiness) {
          errors.contentReadiness = FORMS_COPY.brief.contentError;
        }
      } else if (currentStep === 4) {
        if (!brief.budgetRange) {
          errors.budgetRange = FORMS_COPY.brief.budgetError;
        }
        if (!brief.timeline) {
          errors.timeline = FORMS_COPY.brief.timelineError;
        }
      }
      return errors;
    },
    [brief]
  );

  const handleStepNext = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!isMounted) return;

    if (step < TOTAL_STEPS) {
      const errors = validateCurrentStep(step);
      if (Object.keys(errors).length > 0) {
        setStepErrors(errors);
        window.requestAnimationFrame(() => focusFirstFieldError(errors));
        return;
      }
      if (returnToReview) {
        navigateToStep(5, { fromReview: false });
      } else {
        navigateToStep(step + 1);
      }
      return;
    }

    // Step 5: final submit
    void handleFinalSubmit();
  };

  const handleFinalSubmit = async () => {
    if (inFlightRef.current || isSubmitting || isPreviewMode) return;

    const formEl = formRef.current;
    const fd = formEl ? new FormData(formEl) : null;
    const currentName = String(fd?.get("name") ?? brief.name);
    const currentEmail = String(fd?.get("email") ?? brief.email);
    const currentNote = String(fd?.get("note") ?? brief.note);
    const honeypot = String(fd?.get("honeypot") ?? "");

    setBrief((prev) => ({
      ...prev,
      name: currentName,
      email: currentEmail,
      note: currentNote,
    }));

    const parsed = projectBriefUiSchema.safeParse({
      kind: "brief",
      businessType: brief.businessType,
      service: brief.service,
      goals: brief.goals,
      features: brief.features,
      pages: brief.pages,
      contentReadiness: brief.contentReadiness,
      budgetRange: brief.budgetRange,
      timeline: brief.timeline,
      name: currentName,
      email: currentEmail,
      note: currentNote || undefined,
      honeypot,
    });

    if (!parsed.success) {
      const errors: Partial<Record<BriefFieldKey, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as BriefFieldKey | undefined;
        if (key && !errors[key]) {
          errors[key] = issue.message;
        }
      }
      setStepErrors(errors);
      window.requestAnimationFrame(() => focusFirstFieldError(errors));
      return;
    }

    setStepErrors({});
    setSubmitError(null);

    if (rotateKeyOnNextSubmitRef.current) {
      idempotencyKeyRef.current = generateUUID();
      rotateKeyOnNextSubmitRef.current = false;
    }

    inFlightRef.current = true;
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          ...parsed.data,
          noticeVersion: noticeVersion ?? FORM_NOTICE_V1_VERSION_ID,
        }),
      });

      const data = await response.json().catch(() => null);
      const isProduction = mode === "active";

      if (response.status === 409) {
        rotateKeyOnNextSubmitRef.current = true;
        errorSequenceRef.current += 1;
        setSubmitError({
          kind: "conflict",
          message: CONFLICT_MESSAGE,
          sequence: errorSequenceRef.current,
        });
        return;
      }

      if (response.status === 429) {
        errorSequenceRef.current += 1;
        setSubmitError({
          kind: "rate_limit",
          message: RATE_LIMITED_MESSAGE,
          sequence: errorSequenceRef.current,
        });
        return;
      }

      if (response.status === 503 && isProduction) {
        errorSequenceRef.current += 1;
        setSubmitError({
          kind: "unavailable",
          message: PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
          sequence: errorSequenceRef.current,
        });
        return;
      }

      const evaluation = evaluateContactResponse(response.ok, data, {
        status: response.status,
        isProduction,
      });

      if (!evaluation.shouldShowSuccess) {
        const isValidation = response.status === 400;
        errorSequenceRef.current += 1;
        setSubmitError({
          kind: isValidation ? "validation" : "server",
          message: evaluation.errorMessage || TEMPORARY_FAILURE_MESSAGE,
          sequence: errorSequenceRef.current,
        });
        return;
      }

      rotateKeyOnNextSubmitRef.current = true;
      setSubmitSuccess(true);
    } catch {
      errorSequenceRef.current += 1;
      setSubmitError({
        kind: "server",
        message: TEMPORARY_FAILURE_MESSAGE,
        sequence: errorSequenceRef.current,
      });
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleCopyAnswers = async () => {
    const lines = [
      "Project Brief — YCN Labs",
      `Business type: ${optionLabel(BRIEF_BUSINESS_TYPE_OPTIONS, brief.businessType)}`,
      `Service: ${optionLabel(BRIEF_SERVICE_OPTIONS, brief.service)}`,
      `Goals: ${optionLabels(BRIEF_GOAL_OPTIONS, brief.goals)}`,
      `Features: ${optionLabels(BRIEF_FEATURE_OPTIONS, brief.features)}`,
      `Pages: ${optionLabel(BRIEF_PAGES_OPTIONS, brief.pages)}`,
      `Content readiness: ${optionLabel(BRIEF_CONTENT_READINESS_OPTIONS, brief.contentReadiness)}`,
      `Budget range: ${optionLabel(BRIEF_BUDGET_OPTIONS, brief.budgetRange)}`,
      `Timeline: ${optionLabel(BRIEF_TIMELINE_OPTIONS, brief.timeline)}`,
      `Name: ${brief.name.trim()}`,
      `Email: ${brief.email.trim()}`,
      ...(brief.note.trim() ? [`Note: ${brief.note.trim()}`] : []),
    ];

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  };

  const useV2NoticeText = noticeVersion === FORM_NOTICE_V2_VERSION_ID;
  const stepErrorEntries = Object.entries(stepErrors).filter(([, msg]) => Boolean(msg));

  if (submitSuccess) {
    return (
      <div
        ref={successCardRef}
        data-testid="brief-form-success"
        className="p-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center space-y-4"
      >
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[var(--accent-soft)] text-[var(--action-blue)] mx-auto">
          <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
        </div>
        <h2
          ref={successHeadingRef}
          tabIndex={-1}
          className="text-xl font-bold text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-md"
        >
          {FORMS_COPY.brief.successHeading}
        </h2>
        <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
          {FORMS_COPY.brief.successBody}
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center px-5 py-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--action-blue)] min-h-[44px]"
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
      onSubmit={handleStepNext}
      className="space-y-6 max-w-[640px]"
      noValidate
    >
      {/* Progress indicator (#4 §3): visible text + 5-segment decorative bar */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--text-secondary)]">
          Step {step} of {TOTAL_STEPS}
        </p>
        <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full ${
                idx <= step ? "bg-[var(--action-blue)]" : "bg-[var(--border-subtle)]"
              }`}
            />
          ))}
        </div>
      </div>

      <h2
        ref={stepHeadingRef}
        tabIndex={-1}
        data-testid="brief-step-heading"
        className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] scroll-mt-[88px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-md"
        style={{ fontFamily: "var(--font-space-grotesk)" }}
      >
        {FORMS_COPY.brief.stepHeadings[step - 1]}
      </h2>

      {/* Multiple-error summary only when 2 or more errors on step (#4 §5) */}
      {stepErrorEntries.length >= 2 && (
        <div
          role="alert"
          data-testid="brief-step-error-summary"
          className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-700 dark:text-red-300 space-y-1"
        >
          <p className="font-semibold">Please check the highlighted questions below:</p>
          <ul className="list-disc pl-5 space-y-0.5">
            {stepErrorEntries.map(([key, msg]) => (
              <li key={key}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Submit-level error banner on Step 5 (conflict, rate limit, 503 unavailable, server) */}
      {submitError && (
        <div
          ref={errorAlertRef}
          tabIndex={-1}
          role="alert"
          aria-live="assertive"
          data-testid="brief-submit-error"
          className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-3 text-sm text-red-700 dark:text-red-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-2 flex-1">
            <p className="font-semibold text-[var(--text-primary)]">
              {ERROR_TITLES[submitError.kind]}
            </p>
            <p className="leading-relaxed">{submitError.message}</p>
            {submitError.kind === "unavailable" && (
              <div className="pt-1 space-y-1.5">
                <button
                  type="button"
                  onClick={handleCopyAnswers}
                  data-testid="brief-copy-answers"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--action-blue)] min-h-[44px]"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{FORMS_COPY.copyAnswersButton}</span>
                </button>
                {copyStatus === "copied" && (
                  <p role="status" className="text-xs font-medium text-[var(--text-primary)]">
                    {FORMS_COPY.answersCopied}
                  </p>
                )}
                {copyStatus === "failed" && (
                  <p role="status" className="text-xs font-medium text-red-700 dark:text-red-300">
                    {FORMS_COPY.answersCopyFailed}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 1 */}
      {step === 1 && (
        <FormOptionGroup
          name="businessType"
          type="radio"
          legend={FORMS_COPY.brief.businessLegend}
          hint={FORMS_COPY.brief.businessHint}
          options={BRIEF_BUSINESS_TYPE_OPTIONS}
          selectedValues={brief.businessType}
          onChange={(code) => {
            setBrief((prev) => ({ ...prev, businessType: code }));
            setStepErrors((prev) => ({ ...prev, businessType: undefined }));
          }}
          error={stepErrors.businessType}
          errorId="brief-businessType-error"
          firstInputRef={firstBusinessInputRef}
        />
      )}

      {/* STEP 2 */}
      {step === 2 && (
        <div className="space-y-6">
          <FormOptionGroup
            name="service"
            type="radio"
            legend={FORMS_COPY.brief.serviceLegend}
            hint={FORMS_COPY.brief.serviceHint}
            options={BRIEF_SERVICE_OPTIONS}
            selectedValues={brief.service}
            onChange={(code) => {
              setBrief((prev) => ({ ...prev, service: code }));
              setStepErrors((prev) => ({ ...prev, service: undefined }));
            }}
            error={stepErrors.service}
            errorId="brief-service-error"
            firstInputRef={firstServiceInputRef}
          />
          <FormOptionGroup
            name="goals"
            type="checkbox"
            legend={FORMS_COPY.brief.goalsLegend}
            hint={FORMS_COPY.brief.goalsHint}
            options={BRIEF_GOAL_OPTIONS}
            selectedValues={brief.goals}
            onChange={(code, checked) =>
              setBrief((prev) => ({ ...prev, goals: toggleMultiValue(prev.goals, code, checked) }))
            }
          />
        </div>
      )}

      {/* STEP 3 */}
      {step === 3 && (
        <div className="space-y-6">
          <FormOptionGroup
            name="features"
            type="checkbox"
            legend={FORMS_COPY.brief.featuresLegend}
            hint={FORMS_COPY.brief.featuresHint}
            options={BRIEF_FEATURE_OPTIONS}
            selectedValues={brief.features}
            onChange={(code, checked) =>
              setBrief((prev) => ({
                ...prev,
                features: toggleMultiValue(prev.features, code, checked),
              }))
            }
          />
          <FormOptionGroup
            name="pages"
            type="radio"
            legend={FORMS_COPY.brief.pagesLegend}
            hint={FORMS_COPY.brief.pagesHint}
            options={BRIEF_PAGES_OPTIONS}
            selectedValues={brief.pages}
            onChange={(code) => {
              setBrief((prev) => ({ ...prev, pages: code }));
              setStepErrors((prev) => ({ ...prev, pages: undefined }));
            }}
            error={stepErrors.pages}
            errorId="brief-pages-error"
            firstInputRef={firstPagesInputRef}
          />
          <FormOptionGroup
            name="contentReadiness"
            type="radio"
            legend={FORMS_COPY.brief.contentLegend}
            description={FORMS_COPY.brief.contentDescription}
            hint={FORMS_COPY.brief.contentHint}
            options={BRIEF_CONTENT_READINESS_OPTIONS}
            selectedValues={brief.contentReadiness}
            onChange={(code) => {
              setBrief((prev) => ({ ...prev, contentReadiness: code }));
              setStepErrors((prev) => ({ ...prev, contentReadiness: undefined }));
            }}
            error={stepErrors.contentReadiness}
            errorId="brief-contentReadiness-error"
            firstInputRef={firstContentInputRef}
          />
        </div>
      )}

      {/* STEP 4 */}
      {step === 4 && (
        <div className="space-y-6">
          <FormOptionGroup
            name="budgetRange"
            type="radio"
            legend={FORMS_COPY.brief.budgetLegend}
            description={FORMS_COPY.brief.budgetDescription}
            hint={FORMS_COPY.brief.budgetHint}
            options={BRIEF_BUDGET_OPTIONS}
            selectedValues={brief.budgetRange}
            onChange={(code) => {
              setBrief((prev) => ({ ...prev, budgetRange: code }));
              setStepErrors((prev) => ({ ...prev, budgetRange: undefined }));
            }}
            error={stepErrors.budgetRange}
            errorId="brief-budgetRange-error"
            firstInputRef={firstBudgetInputRef}
          />
          <FormOptionGroup
            name="timeline"
            type="radio"
            legend={FORMS_COPY.brief.timelineLegend}
            hint={FORMS_COPY.brief.timelineHint}
            options={BRIEF_TIMELINE_OPTIONS}
            selectedValues={brief.timeline}
            onChange={(code) => {
              setBrief((prev) => ({ ...prev, timeline: code }));
              setStepErrors((prev) => ({ ...prev, timeline: undefined }));
            }}
            error={stepErrors.timeline}
            errorId="brief-timeline-error"
            firstInputRef={firstTimelineInputRef}
          />
        </div>
      )}

      {/* STEP 5: Details + Review */}
      {step === 5 && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="brief-name" className="block text-sm font-medium text-[var(--text-primary)]">
                Your name <span className="text-[var(--action-blue)]">*</span>
              </label>
              <input
                id="brief-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                maxLength={100}
                defaultValue={brief.name}
                onChange={(e) => {
                  const val = e.currentTarget.value;
                  setBrief((prev) => ({ ...prev, name: val }));
                  if (stepErrors.name) setStepErrors((prev) => ({ ...prev, name: undefined }));
                }}
                aria-invalid={Boolean(stepErrors.name)}
                aria-describedby={stepErrors.name ? "brief-name-error" : undefined}
                placeholder="Your name"
                className="w-full px-4 py-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-sm placeholder:text-[var(--text-secondary)]/60 focus:outline-none focus:border-[var(--action-blue)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] min-h-[44px] scroll-mt-[88px]"
              />
              {stepErrors.name && (
                <p id="brief-name-error" role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">
                  {stepErrors.name}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="brief-email" className="block text-sm font-medium text-[var(--text-primary)]">
                Email address <span className="text-[var(--action-blue)]">*</span>
              </label>
              <input
                id="brief-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                defaultValue={brief.email}
                onChange={(e) => {
                  const val = e.currentTarget.value;
                  setBrief((prev) => ({ ...prev, email: val }));
                  if (stepErrors.email) setStepErrors((prev) => ({ ...prev, email: undefined }));
                }}
                aria-invalid={Boolean(stepErrors.email)}
                aria-describedby={stepErrors.email ? "brief-email-error" : undefined}
                placeholder="name@company.com"
                className="w-full px-4 py-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-sm placeholder:text-[var(--text-secondary)]/60 focus:outline-none focus:border-[var(--action-blue)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] min-h-[44px] scroll-mt-[88px]"
              />
              {stepErrors.email && (
                <p id="brief-email-error" role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">
                  {stepErrors.email}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor="brief-note" className="block text-sm font-medium text-[var(--text-primary)]">
                {FORMS_COPY.brief.noteLabel}
              </label>
              <span className="text-xs text-[var(--text-secondary)]">
                {FORMS_COPY.brief.noteHint}
              </span>
            </div>
            <textarea
              id="brief-note"
              name="note"
              rows={3}
              maxLength={1000}
              defaultValue={brief.note}
              onChange={(e) => {
                const val = e.currentTarget.value;
                setBrief((prev) => ({ ...prev, note: val }));
                if (stepErrors.note) setStepErrors((prev) => ({ ...prev, note: undefined }));
              }}
              aria-invalid={Boolean(stepErrors.note)}
              aria-describedby={stepErrors.note ? "brief-note-error" : undefined}
              className="w-full px-4 py-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-sm placeholder:text-[var(--text-secondary)]/60 focus:outline-none focus:border-[var(--action-blue)] focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] resize-y scroll-mt-[88px]"
            />
            {brief.note.length > 800 && (
              <p className="text-xs text-[var(--text-secondary)] text-right">
                {brief.note.length} / 1,000
              </p>
            )}
            {stepErrors.note && (
              <p id="brief-note-error" role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">
                {stepErrors.note}
              </p>
            )}
          </div>

          {/* Review Summary (#4 §3, #1 wording) */}
          <section
            aria-labelledby="brief-review-heading"
            data-testid="brief-review-section"
            className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] space-y-4"
          >
            <div>
              <h3
                id="brief-review-heading"
                className="text-base font-bold text-[var(--text-primary)]"
                style={{ fontFamily: "var(--font-space-grotesk)" }}
              >
                {FORMS_COPY.brief.reviewHeading}
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                {FORMS_COPY.brief.reviewText}
              </p>
            </div>

            <dl className="divide-y divide-[var(--border-subtle)] text-sm">
              <div className="py-3 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Business
                  </dt>
                  <dd className="text-[var(--text-primary)]">
                    {optionLabel(BRIEF_BUSINESS_TYPE_OPTIONS, brief.businessType)}
                  </dd>
                </div>
                <button
                  type="button"
                  onClick={() => navigateToStep(1, { fromReview: true })}
                  className="text-xs font-semibold text-[var(--action-blue)] hover:underline min-h-[44px] px-2 shrink-0"
                >
                  {FORMS_COPY.brief.changeButtons[0]}
                </button>
              </div>

              <div className="py-3 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Service and goals
                  </dt>
                  <dd className="text-[var(--text-primary)]">
                    {optionLabel(BRIEF_SERVICE_OPTIONS, brief.service)}
                    {brief.goals.length > 0 && (
                      <span className="block text-xs text-[var(--text-secondary)] mt-0.5">
                        Goals: {optionLabels(BRIEF_GOAL_OPTIONS, brief.goals)}
                      </span>
                    )}
                  </dd>
                </div>
                <button
                  type="button"
                  onClick={() => navigateToStep(2, { fromReview: true })}
                  className="text-xs font-semibold text-[var(--action-blue)] hover:underline min-h-[44px] px-2 shrink-0"
                >
                  {FORMS_COPY.brief.changeButtons[1]}
                </button>
              </div>

              <div className="py-3 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Features and content
                  </dt>
                  <dd className="text-[var(--text-primary)]">
                    <span>
                      {optionLabel(BRIEF_PAGES_OPTIONS, brief.pages)} ·{" "}
                      {optionLabel(BRIEF_CONTENT_READINESS_OPTIONS, brief.contentReadiness)}
                    </span>
                    {brief.features.length > 0 && (
                      <span className="block text-xs text-[var(--text-secondary)] mt-0.5">
                        Features: {optionLabels(BRIEF_FEATURE_OPTIONS, brief.features)}
                      </span>
                    )}
                  </dd>
                </div>
                <button
                  type="button"
                  onClick={() => navigateToStep(3, { fromReview: true })}
                  className="text-xs font-semibold text-[var(--action-blue)] hover:underline min-h-[44px] px-2 shrink-0"
                >
                  {FORMS_COPY.brief.changeButtons[2]}
                </button>
              </div>

              <div className="py-3 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Budget and timing
                  </dt>
                  <dd className="text-[var(--text-primary)]">
                    {optionLabel(BRIEF_BUDGET_OPTIONS, brief.budgetRange)} ·{" "}
                    {optionLabel(BRIEF_TIMELINE_OPTIONS, brief.timeline)}
                  </dd>
                </div>
                <button
                  type="button"
                  onClick={() => navigateToStep(4, { fromReview: true })}
                  className="text-xs font-semibold text-[var(--action-blue)] hover:underline min-h-[44px] px-2 shrink-0"
                >
                  {FORMS_COPY.brief.changeButtons[3]}
                </button>
              </div>

              <div className="py-3 flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Your details
                  </dt>
                  <dd className="text-[var(--text-primary)]">
                    <span>{brief.name.trim() || "—"} · {brief.email.trim() || "—"}</span>
                    {brief.note.trim() && (
                      <span className="block text-xs text-[var(--text-secondary)] mt-0.5">
                        Note: {brief.note.trim()}
                      </span>
                    )}
                  </dd>
                </div>
                <button
                  type="button"
                  onClick={() => focusFieldBelowHeader(document.getElementById("brief-name"))}
                  className="text-xs font-semibold text-[var(--action-blue)] hover:underline min-h-[44px] px-2 shrink-0"
                >
                  {FORMS_COPY.brief.changeButtons[4]}
                </button>
              </div>
            </dl>
          </section>

          {/* Honeypot — hidden from screen readers and keyboard */}
          <div aria-hidden="true" className="hidden">
            <label htmlFor="brief-website">Website</label>
            <input
              id="brief-website"
              name="honeypot"
              type="text"
              tabIndex={-1}
              autoComplete="off"
            />
          </div>

          {isPreviewMode && (
            <div
              role="note"
              data-testid="brief-form-preview-banner"
              className="p-3.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] leading-relaxed"
            >
              {PREVIEW_ONLY_FORM_MESSAGE}
            </div>
          )}

          {/* Approved Short Form Notice directly above Send (#1 F3, #4 §7) */}
          <p data-testid="form-privacy-notice" className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {useV2NoticeText ? (
              <>
                We use what you send only to read and reply to your enquiry, prepare a quote if you ask for one, and keep a record of what was sent. It is stored in our database and sent to our business mailbox.{" "}
                <Link href="/privacy" className="underline text-[var(--action-blue)] hover:opacity-80">
                  Privacy Policy
                </Link>
              </>
            ) : (
              <>
                We use these details only to respond to your enquiry.{" "}
                <Link href="/privacy" className="underline text-[var(--action-blue)] hover:opacity-80">
                  Privacy Policy
                </Link>
              </>
            )}
          </p>
        </div>
      )}

      {/* Navigation & Submit Controls */}
      {step < TOTAL_STEPS ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => {
                setReturnToReview(false);
                navigateToStep(step - 1);
              }}
              data-testid="brief-back-button"
              className="inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] min-h-[44px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-lg"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>{FORMS_COPY.backButton}</span>
            </button>
          ) : (
            <span aria-hidden="true" className="hidden sm:inline-block" />
          )}

          {!isMounted ? (
            <button
              type="button"
              aria-disabled="true"
              data-testid="form-preload-button"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-[var(--action-blue)] text-[var(--text-on-action)] font-semibold text-sm min-h-[44px] cursor-wait"
            >
              <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
              <span>{FORMS_COPY.loadingButton}</span>
            </button>
          ) : (
            <button
              type="submit"
              data-testid="brief-next-button"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-[var(--action-blue)] text-[var(--text-on-action)] font-semibold text-sm shadow-xs hover:bg-[var(--action-blue-hover)] min-h-[44px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <span>{returnToReview ? FORMS_COPY.backToReviewButton : FORMS_COPY.nextButton}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <button
              type="button"
              onClick={() => navigateToStep(4)}
              data-testid="brief-back-button"
              className="inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] min-h-[44px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-lg"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>{FORMS_COPY.backButton}</span>
            </button>
          </div>
          <FormSubmitButton
            isMounted={isMounted}
            isSubmitting={isSubmitting}
            isPreviewMode={isPreviewMode}
            previewTitle={PREVIEW_ONLY_FORM_MESSAGE}
            label={FORMS_COPY.submitButton}
          />
        </div>
      )}
    </form>
  );
}
