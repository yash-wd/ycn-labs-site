"use client";

import React from "react";
import { AlertCircle, Copy } from "lucide-react";
import { FORMS_COPY } from "@/lib/contact/forms-spec";

export type FormSubmitErrorKind =
  | "validation"
  | "conflict"
  | "rate_limit"
  | "server"
  | "unavailable";

export const FORM_ERROR_TITLES: Record<FormSubmitErrorKind, string> = {
  validation: "Please check your details",
  conflict: "Already received",
  rate_limit: "Too many attempts",
  server: "Not confirmed yet",
  unavailable: "Form not available",
};

export interface FormSubmitErrorBannerProps {
  kind: FormSubmitErrorKind;
  message: string;
  alertRef?: React.RefObject<HTMLDivElement | null>;
  testId?: string;
  onCopyAnswers?: () => void;
  copyStatus?: "idle" | "copied" | "failed";
  copyTestId?: string;
}

export function FormSubmitErrorBanner({
  kind,
  message,
  alertRef,
  testId,
  onCopyAnswers,
  copyStatus = "idle",
  copyTestId,
}: FormSubmitErrorBannerProps) {
  const isNeutral = kind === "conflict" || kind === "rate_limit";

  return (
    <div
      ref={alertRef}
      tabIndex={-1}
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
      data-testid={testId}
      className={`scroll-mt-24 p-4 rounded-xl flex items-start gap-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
        isNeutral
          ? "bg-[var(--bg-card)] border border-[var(--border-strong)] text-[var(--text-primary)]"
          : "bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300"
      }`}
    >
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="space-y-2 flex-1">
        <p className="font-semibold text-[var(--text-primary)]">{FORM_ERROR_TITLES[kind]}</p>
        <p className="leading-relaxed">{message}</p>
        {kind === "unavailable" && onCopyAnswers && (
          <div className="pt-1 space-y-1.5">
            <button
              type="button"
              onClick={onCopyAnswers}
              data-testid={copyTestId}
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
  );
}
